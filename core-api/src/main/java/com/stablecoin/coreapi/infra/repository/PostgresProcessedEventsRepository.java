package com.stablecoin.coreapi.infra.repository;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.stablecoin.coreapi.util.Constants;

/** processed_events: the eventIds core-api has already consumed (RF-CORE-21). */
@Repository
public class PostgresProcessedEventsRepository {

    private final JdbcClient jdbc;

    public PostgresProcessedEventsRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Records the event as processed. Must run in the same transaction as the
     * change the event causes, so both are saved or neither is.
     *
     * @return false if the event was already processed (a redelivery)
     */
    public boolean markProcessed(UUID eventId, String eventType) {
        return jdbc.sql(Constants.INSERT_PROCESSED_EVENT_QUERY)
                .param("eventId", eventId)
                .param("eventType", eventType)
                .update() == 1;
    }
}
