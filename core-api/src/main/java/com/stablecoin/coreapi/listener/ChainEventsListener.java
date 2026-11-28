package com.stablecoin.coreapi.listener;

import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import com.stablecoin.coreapi.service.ChainEventsService;
import com.stablecoin.coreapi.util.Constants;

/**
 * Consumes chain-events.v1 (group core-api). The offset is committed after
 * this method returns; if it throws, KafkaConsumerConfig's error handler
 * redelivers the message.
 *
 * The listener only delegates: ChainEventsService.handle is @Transactional, and
 * calling it through the Spring proxy of another bean is what makes the
 * transaction apply (a call from inside the same class would skip it).
 */
@Component
public class ChainEventsListener {

	private final ChainEventsService chainEventsService;

	public ChainEventsListener(ChainEventsService chainEventsService) {
		this.chainEventsService = chainEventsService;
	}

	@KafkaListener(topics = Constants.CHAIN_EVENTS_TOPIC)
	public void onChainEvent(ConsumerRecord<String, String> record) {
		chainEventsService.handle(record.value());
	}
}
