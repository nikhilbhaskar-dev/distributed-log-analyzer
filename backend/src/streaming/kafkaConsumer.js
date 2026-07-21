/**
 * KafkaJS stream consumer with seamless in-memory async queue fallback reader.
 */
import { logLevel } from 'kafkajs'

export class KafkaLogConsumer {
  constructor({ producer, topic, groupId, onBatch }) {
    this.producer = producer
    this.topic = topic
    this.groupId = groupId
    this.onBatch = onBatch
    this._consumer = null
    this._running = false
    this._loopPromise = null
  }

  async start() {
    this._running = true
    if (this.producer.mode === 'kafka' && this.producer.kafkaClient) {
      try {
        const consumer = this.producer.kafkaClient.consumer({
          groupId: this.groupId,
          logLevel: logLevel.NOTHING,
        })
        await consumer.connect()
        await consumer.subscribe({ topic: this.topic, fromBeginning: false })
        this._consumer = consumer
        await consumer.run({
          eachBatch: async ({ batch }) => {
            const events = []
            for (const msg of batch.messages) {
              if (!msg.value) continue
              try {
                events.push(JSON.parse(msg.value.toString('utf8')))
              } catch {
                // Skip malformed message
              }
            }
            if (events.length > 0) {
              await this.onBatch(events)
            }
          },
        })
        console.log(`[KafkaConsumer] Subscribed to topic '${this.topic}'`)
        return
      } catch (err) {
        console.warn(
          `[KafkaConsumer] Kafka consumer failed (${err.message}); using in-memory queue.`,
        )
      }
    }

    this._loopPromise = this._consumeMemoryLoop()
    console.log('[KafkaConsumer] In-memory async queue stream consumer active.')
  }

  async _consumeMemoryLoop() {
    while (this._running) {
      const batch = await this.producer.fallbackQueue.dequeue(400)
      if (batch && batch.length > 0) {
        await this.onBatch(batch)
      }
    }
  }

  async stop() {
    this._running = false
    if (this._consumer) {
      try {
        await this._consumer.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      this._consumer = null
    }
    if (this._loopPromise) {
      await this._loopPromise
      this._loopPromise = null
    }
  }
}
