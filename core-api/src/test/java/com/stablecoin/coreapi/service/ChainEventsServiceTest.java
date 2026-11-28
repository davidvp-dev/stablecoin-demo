package com.stablecoin.coreapi.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.stablecoin.coreapi.generated.model.MintOrderStatus;
import com.stablecoin.coreapi.infra.repository.PostgresLedgerRepository;
import com.stablecoin.coreapi.infra.repository.PostgresMintOrdersRepository;
import com.stablecoin.coreapi.infra.repository.PostgresProcessedEventsRepository;
import com.stablecoin.coreapi.models.MintOrderData;

import tools.jackson.databind.json.JsonMapper;

/**
 * The rules of docs/events.md, "Effect on core-api", with the repositories
 * mocked. The real MintOrderStateMachine is used, so the allowed transitions
 * are the production ones.
 */
class ChainEventsServiceTest {

	private static final UUID ORDER_ID = UUID.fromString("9b2e4c1a-7d3f-4e8b-9a2c-5d6e7f8a9b0c");
	private static final UUID EVENT_ID = UUID.fromString("aa601440-2636-57ca-a079-80c4a06cdd5f");
	private static final String WALLET = "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266";
	private static final String WALLET_EIP55 = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
	private static final String TX_HASH = "0x5d1c6f2a9e0b7d3c4a8f1e2b6c9d0a7e3f5b8c1d2e4f6a9b0c3d5e7f8a1b2c3d";

	private PostgresProcessedEventsRepository processedEvents;
	private PostgresMintOrdersRepository mintOrders;
	private PostgresLedgerRepository ledger;
	private ChainEventsService service;
	private MintOrderData order;

	@BeforeEach
	void setUp() {
		processedEvents = mock(PostgresProcessedEventsRepository.class);
		mintOrders = mock(PostgresMintOrdersRepository.class);
		ledger = mock(PostgresLedgerRepository.class);
		service = new ChainEventsService(JsonMapper.builder().build(), processedEvents, mintOrders, ledger,
				new MintOrderStateMachine(mintOrders));

		order = new MintOrderData();
		order.setId(ORDER_ID);
		order.setWalletAddress(WALLET);
		order.setAmountCents(1234L);

		when(processedEvents.markProcessed(any(), anyString())).thenReturn(true);
		when(mintOrders.findMintOrderByIdForUpdate(ORDER_ID)).thenReturn(Optional.of(order));
		when(mintOrders.updateMintOrderStatus(any(), any(), any(), any())).thenReturn(true);
	}

	@Test
	void mintSubmitted_movesApprovedToSubmittedAndStoresTheHash() {
		order.setStatus(MintOrderStatus.APPROVED);

		service.handle(event("MintSubmitted", ORDER_ID, "{\"txHash\":\"" + TX_HASH + "\",\"nonce\":7}"));

		assertEquals(MintOrderStatus.SUBMITTED, order.getStatus());
		verify(mintOrders).insertMintOrderStateTransition(ORDER_ID, "APPROVED", "SUBMITTED", "MintSubmitted",
				EVENT_ID, true);
		verify(mintOrders).updateMintOrderTxHash(ORDER_ID, TX_HASH);
	}

	@Test
	void mintConfirmed_completesASubmittedOrderAndBooksTheLedger() {
		order.setStatus(MintOrderStatus.SUBMITTED);

		service.handle(event("MintConfirmed", ORDER_ID, confirmedPayload(WALLET_EIP55, "1234")));

		assertEquals(MintOrderStatus.COMPLETED, order.getStatus());
		verify(ledger).insertMintEntry(ORDER_ID, 1234L);
	}

	@Test
	void mintConfirmed_alsoCompletesAnApprovedOrderWhenMintSubmittedWasLost() {
		order.setStatus(MintOrderStatus.APPROVED);

		service.handle(event("MintConfirmed", ORDER_ID, confirmedPayload(WALLET_EIP55, "1234")));

		assertEquals(MintOrderStatus.COMPLETED, order.getStatus());
		verify(ledger).insertMintEntry(ORDER_ID, 1234L);
		verify(mintOrders).updateMintOrderTxHash(ORDER_ID, TX_HASH);
	}

	@Test
	void mintConfirmed_withAnotherAmountIsRejectedAndNotBooked() {
		order.setStatus(MintOrderStatus.SUBMITTED);

		service.handle(event("MintConfirmed", ORDER_ID, confirmedPayload(WALLET_EIP55, "999")));

		assertEquals(MintOrderStatus.SUBMITTED, order.getStatus());
		verify(mintOrders).insertMintOrderStateTransition(ORDER_ID, "SUBMITTED", "COMPLETED",
				"MintConfirmedMismatch", EVENT_ID, false);
		verifyNoInteractions(ledger);
	}

	@Test
	void mintConfirmed_withNullAmountIsRejected() {
		order.setStatus(MintOrderStatus.SUBMITTED);

		service.handle(event("MintConfirmed", ORDER_ID, confirmedPayload(WALLET_EIP55, "null")));

		assertEquals(MintOrderStatus.SUBMITTED, order.getStatus());
		verifyNoInteractions(ledger);
	}

	@Test
	void lateMintSubmittedOnACompletedOrderIsARejectedTransition() {
		order.setStatus(MintOrderStatus.COMPLETED);

		service.handle(event("MintSubmitted", ORDER_ID, "{\"txHash\":\"" + TX_HASH + "\",\"nonce\":7}"));

		assertEquals(MintOrderStatus.COMPLETED, order.getStatus());
		verify(mintOrders).insertMintOrderStateTransition(ORDER_ID, "COMPLETED", "SUBMITTED", "MintSubmitted",
				EVENT_ID, false);
		verify(mintOrders, never()).updateMintOrderStatus(any(), any(), any(), any());
		verify(mintOrders, never()).updateMintOrderTxHash(any(), any());
	}

	@Test
	void mintFailed_storesTheReason() {
		order.setStatus(MintOrderStatus.SUBMITTED);

		service.handle(event("MintFailed", ORDER_ID,
				"{\"reason\":\"transaction reverted on-chain in block 9\",\"txHash\":\"" + TX_HASH + "\"}"));

		assertEquals(MintOrderStatus.FAILED, order.getStatus());
		verify(mintOrders).updateMintOrderStatus(ORDER_ID, MintOrderStatus.SUBMITTED, MintOrderStatus.FAILED,
				"transaction reverted on-chain in block 9");
		verify(mintOrders).updateMintOrderTxHash(ORDER_ID, TX_HASH);
	}

	@Test
	void anEventAlreadyProcessedIsSkipped() {
		when(processedEvents.markProcessed(any(), anyString())).thenReturn(false);
		order.setStatus(MintOrderStatus.SUBMITTED);

		service.handle(event("MintConfirmed", ORDER_ID, confirmedPayload(WALLET_EIP55, "1234")));

		verify(mintOrders, never()).findMintOrderByIdForUpdate(any());
		verifyNoInteractions(ledger);
	}

	@Test
	void anEventWithoutOrderIsMarkedProcessedAndChangesNothing() {
		service.handle(event("MintConfirmed", null, confirmedPayload(WALLET_EIP55, "1234")));

		verify(processedEvents).markProcessed(EVENT_ID, "MintConfirmed");
		verify(mintOrders, never()).findMintOrderByIdForUpdate(any());
		verifyNoInteractions(ledger);
	}

	@Test
	void redeemConfirmedAndOtherVersionsAreSkippedWithoutMarkingThem() {
		service.handle(event("RedeemConfirmed", ORDER_ID, "{}"));
		service.handle("{\"eventId\":\"" + EVENT_ID + "\",\"eventType\":\"MintConfirmed\",\"version\":2,"
				+ "\"orderId\":\"" + ORDER_ID + "\",\"payload\":{}}");
		service.handle("not json");

		verifyNoInteractions(processedEvents, ledger);
		verify(mintOrders, never()).insertMintOrderStateTransition(any(), any(), any(), any(), any(),
				anyBoolean());
		verify(ledger, never()).insertMintEntry(any(), anyLong());
		verify(mintOrders, never()).updateMintOrderTxHash(any(), isNull());
		verify(mintOrders, never()).findMintOrderByIdForUpdate(eq(ORDER_ID));
	}

	private static String event(String type, UUID orderId, String payload) {
		return "{\"eventId\":\"" + EVENT_ID + "\",\"eventType\":\"" + type + "\",\"version\":1,"
				+ "\"occurredAt\":\"2026-11-28T10:00:00Z\",\"orderId\":"
				+ (orderId == null ? "null" : "\"" + orderId + "\"") + ",\"payload\":" + payload + "}";
	}

	private static String confirmedPayload(String wallet, String amountCents) {
		return "{\"wallet\":\"" + wallet + "\",\"amountCents\":" + amountCents + ",\"amountUnits\":\"12340000\","
				+ "\"onchainId\":\"0x000000000000000000000000000000009b2e4c1a7d3f4e8b9a2c5d6e7f8a9b0c\","
				+ "\"txHash\":\"" + TX_HASH + "\",\"blockNumber\":42,\"confirmations\":1}";
	}
}
