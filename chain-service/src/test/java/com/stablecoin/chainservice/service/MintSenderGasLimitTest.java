package com.stablecoin.chainservice.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigInteger;

import org.junit.jupiter.api.Test;

/** The gas limit of a mint: the node's estimate plus a margin, under a cap. */
class MintSenderGasLimitTest {

	private static final BigInteger CAP = BigInteger.valueOf(500_000);

	@Test
	void addsTheMarginRoundingUp() throws Exception {
		assertEquals(BigInteger.valueOf(437_306), MintSender.gasLimit(BigInteger.valueOf(364_421), 20, CAP));
		assertEquals(BigInteger.valueOf(120_000), MintSender.gasLimit(BigInteger.valueOf(100_000), 20, CAP));
	}

	@Test
	void neverGoesAboveTheCap() throws Exception {
		assertEquals(CAP, MintSender.gasLimit(BigInteger.valueOf(450_000), 20, CAP));
		assertEquals(CAP, MintSender.gasLimit(CAP, 20, CAP));
	}

	@Test
	void anEstimateAboveTheCapIsNotSent() {
		MintSender.MintAttemptException e = assertThrows(MintSender.MintAttemptException.class,
				() -> MintSender.gasLimit(BigInteger.valueOf(500_001), 20, CAP));
		assertTrue(e.getMessage().contains("500001"));
	}
}
