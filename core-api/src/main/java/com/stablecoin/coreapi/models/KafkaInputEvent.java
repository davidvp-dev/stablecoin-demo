package com.stablecoin.coreapi.models;

import java.util.Map;
import java.util.UUID;

/**
 * An event read from chain-events.v1: the envelope of docs/events.md, with the
 * payload left as a map because each eventType has its own fields.
 *
 * @param orderId null for a log whose bytes32 is not a core-api order id
 */
public record KafkaInputEvent(
        UUID eventId,
        String eventType,
        Integer version,
        String occurredAt,
        UUID orderId,
        Map<String, Object> payload) {

    /** A payload field as text, or null if it is missing. */
    public String text(String field) {
        Object value = payload == null ? null : payload.get(field);
        return value == null ? null : value.toString();
    }

    /** A payload field as a long, or null if it is missing or not a number. */
    public Long number(String field) {
        Object value = payload == null ? null : payload.get(field);
        return value instanceof Number n ? n.longValue() : null;
    }
}
