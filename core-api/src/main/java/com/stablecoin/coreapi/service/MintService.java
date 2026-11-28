package com.stablecoin.coreapi.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.web3j.crypto.Keys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.stablecoin.coreapi.generated.model.CreateMintOrderRequest;
import com.stablecoin.coreapi.generated.model.MintOrder;
import com.stablecoin.coreapi.generated.model.MintOrderDetail;
import com.stablecoin.coreapi.generated.model.MintOrderStatus;
import com.stablecoin.coreapi.generated.model.StatusTransition;
import com.stablecoin.coreapi.generated.model.Wallet;
import com.stablecoin.coreapi.generated.model.WalletStatus;
import com.stablecoin.coreapi.infra.repository.PostgresMintOrdersRepository;
import com.stablecoin.coreapi.infra.repository.PostgresWalletsRepository;
import com.stablecoin.coreapi.models.CreateMintOrderResult;
import com.stablecoin.coreapi.models.MintOrderData;
import com.stablecoin.coreapi.util.AddressUtils;
import com.stablecoin.coreapi.web.error.ApiException;
import com.stablecoin.coreapi.web.error.ErrorCode;

@Service
public class MintService {

	static final String CAUSE_EXPIRY_JOB = "ExpiryJob";

	private static final Logger log = LoggerFactory.getLogger(MintService.class);

	private final PostgresMintOrdersRepository mintOrdersRepository;
	private final PostgresWalletsRepository walletsRepository;
	private final MintOrderStateMachine stateMachine;
	private static final SecureRandom secureRandom = new SecureRandom();

	@Value("${app.issuerIban}")
	private String issuerIban;

	@Value("${app.sepaReferencePrefix}")
	private String sepaReferencePrefix;

	public MintService(PostgresMintOrdersRepository mintOrdersRepository, PostgresWalletsRepository walletsRepository,
			MintOrderStateMachine stateMachine) {
		this.mintOrdersRepository = mintOrdersRepository;
		this.walletsRepository = walletsRepository;
		this.stateMachine = stateMachine;
	}

	/**
	 * Creates a new mint order. The request is idempotent: if the same idempotency
	 * key is used again, the same order is returned (if the request body is
	 * identical) or an error is returned (if the request body differs).
	 * 
	 * @param idempotencyKey
	 * @param request
	 * @return
	 */
	@Transactional
	public CreateMintOrderResult createMintOrder(String idempotencyKey, CreateMintOrderRequest request) {
		String walletAddress = AddressUtils.normalizeAddress(request.getWalletAddress());
		Long amountCents = request.getAmountCents();
		String amountCentsStr = amountCents.toString();

		// 2. Compute request_hash: SHA-256 (hex, 64 chars) of the normalized request,
		String input = walletAddress + ":" + amountCentsStr;
		String requestHash = "";
		try {
			byte[] hash = MessageDigest.getInstance("SHA-256")
					.digest(input.getBytes(StandardCharsets.UTF_8));
			requestHash = HexFormat.of().formatHex(hash);
		} catch (NoSuchAlgorithmException e) {
			throw new ApiException(ErrorCode.INTERNAL_ERROR, "SHA-256 algorithm not available");
		}

		// Check if the idempotency key has been used before. If so, check if the
		// request_hash matches.
		Optional<MintOrderData> existingOrder = mintOrdersRepository.findMintOrderByIdempotencyKey(idempotencyKey);
		if (existingOrder.isPresent()) {
			return replay(existingOrder.get(), requestHash);
		}

		// 4. Check the wallet: it must exist in `wallets` with status VERIFIED,
		Optional<Wallet> wallet = walletsRepository.getWalletByAddress(walletAddress);
		if (!(wallet.isPresent() && wallet.get().getStatus().equals(WalletStatus.VERIFIED))) {
			throw new ApiException(ErrorCode.WALLET_NOT_VERIFIED, "Wallet is not verified");
		}

		// 5. Build the new order values:
		String sepaReference = sepaReferencePrefix + generateRandomAlphanumeric(8);
		MintOrderData mintOrderData = new MintOrderData();
		mintOrderData.setWalletAddress(walletAddress);
		mintOrderData.setAmountCents(amountCents);
		mintOrderData.setSepaReference(sepaReference);
		mintOrderData.setIdempotencyKey(idempotencyKey);
		mintOrderData.setRequestHash(requestHash);
		mintOrderData.setExpiresAt(OffsetDateTime.now(ZoneOffset.UTC).plusHours(24));

		// 6. INSERT into mint_orders (wallet_address, amount_cents, sepa_reference,
		Optional<UUID> insertedId = mintOrdersRepository.insertMintOrder(mintOrderData);
		if (insertedId.isEmpty()) {
			// A concurrent request with the same Idempotency-Key committed its order
			// between our lookup and our insert. Its row is visible now (READ
			// COMMITTED), so treat this request as a replay of that one.
			MintOrderData concurrentOrder = mintOrdersRepository.findMintOrderByIdempotencyKey(idempotencyKey)
					.orElseThrow(() -> new ApiException(ErrorCode.INTERNAL_ERROR,
							"Mint order conflict on Idempotency-Key but no order found"));
			return replay(concurrentOrder, requestHash);
		}
		UUID orderId = insertedId.get();

		// 7. INSERT the initial row in order_state_transitions:
		mintOrdersRepository.insertMintOrderStateTransition(orderId,
				null, MintOrderStatus.CREATED.getValue(), "CreateMintOrder", null, true);

		// 8. Map to MintOrder. insertMintOrder already copied id, status and created_at
		// into mintOrderData. created = true, so the controller answers 201.
		return CreateMintOrderResult.created(toMintOrder(mintOrderData));
	}

	/**
	 * Same key and same body: return the existing order (the API answers 200, not
	 * 201). Same key with a different body: the client reused the key by mistake.
	 */
	private CreateMintOrderResult replay(MintOrderData existingOrder, String requestHash) {
		if (!existingOrder.getRequestHash().equals(requestHash)) {
			throw new ApiException(ErrorCode.IDEMPOTENCY_KEY_REUSED,
					"Idempotency key reused with different request");
		}
		return CreateMintOrderResult.replayed(toMintOrder(existingOrder));
	}

	/**
	 * Maps a mint_orders row to the API response. Used by both the new-order and
	 * the replay paths, so a replay returns exactly the same body as the first
	 * call.
	 */
	private MintOrder toMintOrder(MintOrderData orderData) {
		MintOrder mintOrder = new MintOrder();
		mintOrder.setId(orderData.getId());
		mintOrder.setWalletAddress(Keys.toChecksumAddress(orderData.getWalletAddress()));
		mintOrder.setAmountCents(orderData.getAmountCents());
		mintOrder.setStatus(orderData.getStatus());
		mintOrder.setSepaReference(orderData.getSepaReference());
		mintOrder.setIssuerIban(issuerIban);
		mintOrder.setTxHash(orderData.getTxHash());
		mintOrder.setFailureReason(orderData.getFailureReason());
		mintOrder.setCreatedAt(orderData.getCreatedAt());
		mintOrder.setExpiresAt(orderData.getExpiresAt());
		return mintOrder;
	}

	/**
	 * The order and its status history. Read-only, but both queries run in one
	 * transaction so the history can't be ahead of the order's status.
	 */
	@Transactional(readOnly = true)
	public MintOrderDetail getMintOrder(UUID id) {
		MintOrderData orderData = mintOrdersRepository.findMintOrderById(id)
				.orElseThrow(() -> new ApiException(ErrorCode.ORDER_NOT_FOUND, "Mint order not found: " + id));
		List<StatusTransition> history = mintOrdersRepository.findMintOrderStateTransitions(id);

		MintOrderDetail detail = new MintOrderDetail();
		detail.setId(orderData.getId());
		detail.setWalletAddress(Keys.toChecksumAddress(orderData.getWalletAddress()));
		detail.setAmountCents(orderData.getAmountCents());
		detail.setStatus(orderData.getStatus());
		detail.setSepaReference(orderData.getSepaReference());
		detail.setIssuerIban(issuerIban);
		detail.setTxHash(orderData.getTxHash());
		detail.setFailureReason(orderData.getFailureReason());
		detail.setCreatedAt(orderData.getCreatedAt());
		detail.setExpiresAt(orderData.getExpiresAt());
		detail.setHistory(history);
		return detail;
	}

	/**
	 * Moves up to {@code batchSize} unpaid orders whose expires_at has passed to
	 * EXPIRED (RF-CORE-09). Run by MintOrderExpiryJob. An order being paid at the
	 * same moment is skipped (its row is locked) and, if the payment fails, is
	 * expired on the next run.
	 *
	 * @return how many orders were expired
	 */
	@Transactional
	public int expireOverdueMintOrders(int batchSize) {
		int expired = 0;
		for (MintOrderData order : mintOrdersRepository.lockExpiredCreatedMintOrders(batchSize)) {
			if (stateMachine.transition(order, MintOrderStatus.EXPIRED, CAUSE_EXPIRY_JOB, null)) {
				expired++;
			}
		}
		if (expired > 0) {
			log.info("Expired {} unpaid mint orders", expired);
		}
		return expired;
	}

	private static String generateRandomAlphanumeric(int length) {
		String chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
		StringBuilder sb = new StringBuilder(length);
		for (int i = 0; i < length; i++) {
			int index = secureRandom.nextInt(chars.length());
			sb.append(chars.charAt(index));
		}
		return sb.toString();
	}
}
