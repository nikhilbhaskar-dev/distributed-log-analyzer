/**
 * KafkaJS producer targeting 'distributed-logs' with automatic in-memory async queue fallback.
 */
import { Kafka, logLevel } from 'kafkajs'

export class InMemoryAsyncQueue {
  constructor(maxSize = 50000) {
    this.maxSize = maxSize
    this.items = []
    this.waiters = []
  }

  enqueue(batch) {
    if (this.waiters.length > 0) {
      const resolve = this.waiters.shift()
      resolve(batch)
      return
    }
    if (this.items.length >= this.maxSize) {
      this.items.shift()
    }
    this.items.push(batch)
  }

  dequeue(timeoutMs = 500) {
    if (this.items.length > 0) {
      return Promise.resolve(this.items.shift())
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(onPush)
        if (idx !== -1) this.waiters.splice(idx, 1)
        resolve(null)
      }, timeoutMs)

      const onPush = (batch) => {
        clearTimeout(timer)
        resolve(batch)
      }
      this.waiters.push(onPush)
    })
  }
}

export class KafkaLogProducer {
  constructor({ brokers, topic, connectTimeoutMs = 2000 }) {
    this.brokers = brokers
    this.topic = topic
    this.connectTimeoutMs = connectTimeoutMs
    this.fallbackQueue = new InMemoryAsyncQueue()
    this._kafka = null
    this._producer = null
    this._mode = 'memory'
  }

  get mode() {
    return this._mode
  }

  get kafkaClient() {
    return this._kafka
  }

  async start() {
    try {
      const kafka = new Kafka({
        clientId: 'pulsetrace-producer',
        brokers: this.brokers,
        connectionTimeout: this.connectTimeoutMs,
        requestTimeout: this.connectTimeoutMs,
        retry: { retries: 1 },
        logLevel: logLevel.NOTHING,
      })
      const producer = kafka.producer()
      await Promise.race([
        producer.connect(),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Kafka connect timeout')),
            this.connectTimeoutMs,
          ),
        ),
      ])
      this._kafka = kafka
      this._producer = producer
      this._mode = 'kafka'
      console.log(
        `[KafkaProducer] Connected to ${this.brokers.join(',')} (topic=${this.topic})`,
      )
    } catch (err) {
      console.warn(
        `[KafkaProducer] Kafka unavailable (${err.message}). Using high-speed in-memory async queue fallback.`,
      )
      this._producer = null
      this._kafka = null
      this._mode = 'memory'
    }
    return this._mode
  }

  async stop() {
    if (this._producer) {
      try {
        await this._producer.disconnect()
      } catch {
        // Ignore disconnect error
      }
      this._producer = null
    }
  }

  async publishBatch(events) {
    if (!events || events.length === 0) return

    if (this._mode === 'kafka' && this._producer) {
      try {
        await this._producer.send({
          topic: this.topic,
          messages: events.map((ev) => ({
            key: ev.service,
            value: JSON.stringify(ev),
          })),
        })
        return
      } catch (err) {
        console.warn(
          `[KafkaProducer] Publish error (${err.message}); failing over to in-memory queue.`,
        )
        this._mode = 'memory'
      }
    }

    this.fallbackQueue.enqueue(events)
  }
}
