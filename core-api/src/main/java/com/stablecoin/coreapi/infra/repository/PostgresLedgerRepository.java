package com.stablecoin.coreapi.infra.repository;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.stablecoin.coreapi.util.Constants;

/** ledger_entries: append-only double-entry ledger (RF-CORE-16). */
@Repository
public class PostgresLedgerRepository {

    private final JdbcClient jdbc;

    public PostgresLedgerRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Books a completed mint: debit BANK_RESERVE, credit EURD_CIRCULATION. */
    public void insertMintEntry(UUID mintOrderId, long amountCents) {
        jdbc.sql(Constants.INSERT_MINT_LEDGER_ENTRY_QUERY)
                .param("mintOrderId", mintOrderId)
                .param("amountCents", amountCents)
                .update();
    }
}
