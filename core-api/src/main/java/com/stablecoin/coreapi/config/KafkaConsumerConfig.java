package com.stablecoin.coreapi.config;

import java.time.Duration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.listener.CommonErrorHandler;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.util.backoff.FixedBackOff;

/**
 * What happens when ChainEventsListener throws. Business problems (late
 * events, mismatches, unknown orders) never get here: ChainEventsService logs
 * them and returns. What gets here is infrastructure, such as the database
 * being down.
 *
 * Spring's default handler would retry 9 times and then skip the message,
 * which would lose a MintConfirmed for good: the order would stay SUBMITTED
 * and the ledger would miss the mint. So the message is retried every backoff,
 * without limit, and its partition waits; the offset is committed only once it
 * succeeds. Spring Boot plugs this CommonErrorHandler bean into the listener.
 */
@Configuration
public class KafkaConsumerConfig {

	private static final Logger log = LoggerFactory.getLogger(KafkaConsumerConfig.class);

	@Bean
	public CommonErrorHandler kafkaErrorHandler(@Value("${app.kafka.listenerRetryBackoff:5s}") Duration backoff) {
		DefaultErrorHandler handler = new DefaultErrorHandler(
				new FixedBackOff(backoff.toMillis(), FixedBackOff.UNLIMITED_ATTEMPTS));
		handler.setRetryListeners((record, ex, attempt) -> log.warn(
				"Event at {}-{}@{} failed (attempt {}), retrying in {}: {}", record.topic(), record.partition(),
				record.offset(), attempt, backoff, ex.getMessage()));
		return handler;
	}
}
