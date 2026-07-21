/**
 * Express + WebSocket entry point for PulseTrace AI Distributed Log Analyzer.
 */
import http from 'node:http'
import express from 'express'
import cors from 'cors'
import { settings } from './core/config.js'
import { TelemetryWebSocketHub } from './api/wsTelemetry.js'
import { ServiceLogSimulator } from './streaming/serviceSimulator.js'
import { KafkaLogProducer } from './streaming/kafkaProducer.js'
import { KafkaLogConsumer } from './streaming/kafkaConsumer.js'

const app = express()
app.use(cors())
app.use(express.json())

const simulator = new ServiceLogSimulator(
  settings.BASE_EVENTS_PER_SEC,
  settings.BURST_EVENTS_PER_SEC,
)
const producer = new KafkaLogProducer({
  brokers: settings.KAFKA_BOOTSTRAP_SERVERS,
  topic: settings.KAFKA_TOPIC,
  connectTimeoutMs: settings.KAFKA_CONNECT_TIMEOUT_MS,
})
const recentLogs = []

const consumer = new KafkaLogConsumer({
  producer,
  topic: settings.KAFKA_TOPIC,
  groupId: settings.KAFKA_CONSUMER_GROUP,
  onBatch: async (events) => {
    const tail = events.slice(-80)
    recentLogs.push(...tail)
    if (recentLogs.length > settings.RECENT_LOGS_BUFFER_SIZE) {
      recentLogs.splice(0, recentLogs.length - settings.RECENT_LOGS_BUFFER_SIZE)
    }
  },
})

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: settings.APP_NAME,
    stream_mode: producer.mode,
  })
})

const server = http.createServer(app)
const wsHub = new TelemetryWebSocketHub()
wsHub.getInitialSnapshot = () => ({
  type: 'snapshot',
  stream_mode: producer.mode,
  scenario: simulator.scenario,
  metrics: null,
  history: [],
  services: {},
  incidents: [],
  recent_logs: recentLogs.slice(-100),
})
wsHub.attach(server, '/ws/telemetry')

async function start() {
  await producer.start()
  await consumer.start()

  setInterval(() => {
    const batchSize = Math.max(1, Math.floor(simulator.targetEps / 4))
    const events = simulator.generateBatch(batchSize)
    producer.publishBatch(events)
  }, 250)

  server.listen(settings.PORT, () => {
    console.log(
      `[PulseTrace AI] Listening on http://localhost:${settings.PORT} (mode=${producer.mode})`,
    )
  })
}

start()
