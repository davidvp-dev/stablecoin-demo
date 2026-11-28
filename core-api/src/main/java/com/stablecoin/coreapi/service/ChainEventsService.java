package com.stablecoin.coreapi.service;

import java.util.Locale;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.stablecoin.coreapi.generated.model.MintOrderStatus;
import com.stablecoin.coreapi.infra.repository.PostgresLedgerRepository;
import com.stablecoin.coreapi.infra.repository.PostgresMintOrdersRepository;
import com.stablecoin.coreapi.infra.repository.PostgresProcessedEventsRepository;
import com.stablecoin.coreapi.models.EventEnvelope;
import com.stablecoin.coreapi.models.KafkaInputEvent;
import com.stablecoin.coreapi.models.MintOrderData;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

/**
 * Applies the events of chain-events.v1 to the mint orders (CU-04, RF-CORE-11,
 * 16, 21, 22). The rules are in docs/events.md, "Effect on core-api".
 *
 * Each event is one database transaction: its eventId in processed_events, the
 * order's status change, the tx hash and the ledger entry are saved together or
 * not at all. If the transaction fails, the listener retries the event, and
 * processed_events doesn't have it yet, so nothing is applied twice.
 */
@Service
public class ChainEventsService {

	public static final String MINT_SUBMITTED = "MintSubmitted";
	public static final String MINT_CONFIRMED = "MintConfirmed";
	public static final String MINT_FAILED = "MintFailed";
	public static final String REDEEM_CONFIRMED = "RedeemConfirmed";

	static final String CAUSE_MINT_CONFIRMED_MISMATCH = "MintConfirmedMismatch";

	private static final Logger log = LoggerFactory.getLogger(ChainEventsService.class);

	private final ObjectMapper objectMapper;
	private final PostgresProcessedEventsRepository processedEventsRepository;
	private final PostgresMintOrdersRepository mintOrdersRepository;
	private final PostgresLedgerRepository ledgerRepository;
	private final MintOrderStateMachine stateMachine;

	public ChainEventsService(ObjectMapper objectMapper, PostgresProcessedEventsRepository processedEventsRepository,
			PostgresMintOrdersRepository mintOrdersRepository, PostgresLedgerRepository ledgerRepository,
			MintOrderStateMachine stateMachine) {
		this.objectMapper = objectMapper;
		this.processedEventsRepository = processedEventsRepository;
		this.mintOrdersRepository = mintOrdersRepository;
		this.ledgerRepository = ledgerRepository;
		this.stateMachine = stateMachine;
	}

	/**
	 * Entry point for one chain-events.v1 message, called by ChainEventsListener.
	 * Database errors are thrown, so the listener retries the message.
	 */
	@Transactional
	public void handle(String json) {
		Optional<KafkaInputEvent> parsed = parse(json);
		if (parsed.isEmpty()) {
			return;
		}
		KafkaInputEvent event = parsed.get();

		if (!processedEventsRepository.markProcessed(event.eventId(), event.eventType())) {
			log.info("Skipping {} {}: already processed", event.eventType(), event.eventId());
			return;
		}

		if (event.orderId() == null) {
			// A log whose bytes32 is not a core-api order: a mint or burn made
			// outside the system. Nothing to change; reconciliation will show it.
			log.error("{} {} has no core-api order (onchainId {}, txHash {}); needs manual review",
					event.eventType(), event.eventId(), event.text("onchainId"), event.text("txHash"));
			return;
		}
		Optional<MintOrderData> found = mintOrdersRepository.findMintOrderByIdForUpdate(event.orderId());
		if (found.isEmpty()) {
			log.error("{} {} refers to mint order {}, which doesn't exist; needs manual review",
					event.eventType(), event.eventId(), event.orderId());
			return;
		}
		MintOrderData order = found.get();

		switch (event.eventType()) {
			case MINT_SUBMITTED -> onMintSubmitted(order, event);
			case MINT_CONFIRMED -> onMintConfirmed(order, event);
			case MINT_FAILED -> onMintFailed(order, event);
			default -> throw new IllegalStateException("Unhandled event type " + event.eventType());
		}
	}

	/** APPROVED → SUBMITTED, and the transaction hash. */
	private void onMintSubmitted(MintOrderData order, KafkaInputEvent event) {
		if (stateMachine.transition(order, MintOrderStatus.SUBMITTED, MINT_SUBMITTED, null, event.eventId())) {
			storeTxHash(order, event);
			log.info("Mint order {} SUBMITTED (tx {})", order.getId(), event.text("txHash"));
		}
	}

	/**
	 * SUBMITTED (or APPROVED, if MintSubmitted was lost) → COMPLETED, and the
	 * ledger entry. Only if the minted wallet and amount are the order's.
	 */
	private void onMintConfirmed(MintOrderData order, KafkaInputEvent event) {
		String wallet = event.text("wallet");
		Long amountCents = event.number("amountCents");
		boolean matches = wallet != null && wallet.toLowerCase(Locale.ROOT).equals(order.getWalletAddress())
				&& order.getAmountCents().equals(amountCents);
		if (!matches) {
			log.error("MintConfirmed {} for order {} minted {} cents to {}, but the order is {} cents to {}; "
					+ "not completed, needs manual review", event.eventId(), order.getId(), amountCents, wallet,
					order.getAmountCents(), order.getWalletAddress());
			stateMachine.reject(order, MintOrderStatus.COMPLETED, CAUSE_MINT_CONFIRMED_MISMATCH, event.eventId());
			return;
		}

		MintOrderStatus before = order.getStatus();
		if (stateMachine.transition(order, MintOrderStatus.COMPLETED, MINT_CONFIRMED, null, event.eventId())) {
			storeTxHash(order, event);
			ledgerRepository.insertMintEntry(order.getId(), order.getAmountCents());
			log.info("Mint order {} COMPLETED from {}: {} cents booked (tx {}, block {})", order.getId(), before,
					order.getAmountCents(), event.text("txHash"), event.number("blockNumber"));
		} else if (before == MintOrderStatus.FAILED) {
			// Tokens exist on-chain for an order core-api considers failed: the
			// ledger and the supply now disagree, and reconciliation will show it.
			log.error("MintConfirmed {} for order {}, which is FAILED: tokens were minted; needs manual review",
					event.eventId(), order.getId());
		}
	}

	/** APPROVED / SUBMITTED → FAILED, with the reason and the reverted tx, if any. */
	private void onMintFailed(MintOrderData order, KafkaInputEvent event) {
		String reason = Optional.ofNullable(event.text("reason")).orElse("mint failed (no reason given)");
		if (stateMachine.transition(order, MintOrderStatus.FAILED, MINT_FAILED, reason, event.eventId())) {
			storeTxHash(order, event);
			log.warn("Mint order {} FAILED: {}", order.getId(), reason);
		}
	}

	private void storeTxHash(MintOrderData order, KafkaInputEvent event) {
		String txHash = event.text("txHash");
		if (txHash != null) {
			mintOrdersRepository.updateMintOrderTxHash(order.getId(), txHash.toLowerCase(Locale.ROOT));
		}
	}

	/**
	 * Malformed messages, unknown event types and other versions are logged and
	 * skipped without being marked as processed: retrying them would never fix
	 * them, and a later version of core-api may know how to handle them.
	 */
	private Optional<KafkaInputEvent> parse(String json) {
		KafkaInputEvent event;
		try {
			event = objectMapper.readValue(json, KafkaInputEvent.class);
		} catch (JacksonException e) {
			log.error("Skipping unparsable message on chain-events.v1: {} ({})", e.getMessage(), json);
			return Optional.empty();
		}
		String problem = null;
		if (event.eventId() == null || event.eventType() == null) {
			problem = "eventId or eventType missing";
		} else if (!Integer.valueOf(EventEnvelope.VERSION).equals(event.version())) {
			problem = "unsupported version " + event.version();
		} else if (REDEEM_CONFIRMED.equals(event.eventType())) {
			problem = "RedeemConfirmed is not handled until the redeem flow exists (V1 Day 5)";
		} else if (!MINT_SUBMITTED.equals(event.eventType()) && !MINT_CONFIRMED.equals(event.eventType())
				&& !MINT_FAILED.equals(event.eventType())) {
			problem = "unknown eventType " + event.eventType();
		}
		if (problem != null) {
			log.warn("Skipping event on chain-events.v1: {} ({})", problem, json);
			return Optional.empty();
		}
		return Optional.of(event);
	}
}
