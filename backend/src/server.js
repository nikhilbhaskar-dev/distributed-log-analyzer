/**
 * Express + WebSocket entry point for PulseTrace AI Distributed Log Analyzer.
 */
import http from 'node:http'
import express from 'express'
import cors from 'cors'
import { settings } from './core/config.js'
import { TelemetryWebSocketHub } from './api/wsTelemetry.js'
import { createRestRouter } from './api/restRoutes.js'
import { ServiceLogSimulator } from './streaming/serviceSimulator.js'
import { KafkaLogProducer } from './streaming/kafkaProducer.js'
import { KafkaLogConsumer } from './streaming/kafkaConsumer.js'
import { WindowAggregator } from './analytics/windowAggregator.js'
import { HybridAnomalyDetector } from './analytics/anomalyDetector.js'
import { IncidentCorrelator } from './analytics/incidentCorrelator.js'
import { RcaAssistant } from './ai_rca/rcaAssistant.js'

export function createAppContext() {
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
  const aggregator = new WindowAggregator(
    settings.WINDOW_SIZE_MS / 1000,
    settings.HISTORY_WINDOW_COUNT,
  )
  const detector = new HybridAnomalyDetector()
  const correlator = new IncidentCorrelator()
  const rcaAssistant = new RcaAssistant(settings)
  const recentLogs = []

  const consumer = new KafkaLogConsumer({
    producer,
    topic: settings.KAFKA_TOPIC,
    groupId: settings.KAFKA_CONSUMER_GROUP,
    onBatch: async (events) => {
      aggregator.ingestBatch(events)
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

  app.use(
    '/api',
    createRestRouter({
      simulator,
      producer,
      aggregator,
      correlator,
      rcaAssistant,
    }),
  )

  const server = http.createServer(app)
  const wsHub = new TelemetryWebSocketHub()
  wsHub.getInitialSnapshot = () => ({
    type: 'snapshot',
    stream_mode: producer.mode,
    scenario: simulator.scenario,
    metrics: aggregator.latestSnapshot,
    history: aggregator.history.slice(-60),
    services: aggregator.latestSnapshot?.services || {},
    incidents: correlator.listIncidents(),
    recent_logs: recentLogs.slice(-100),
  })
  wsHub.attach(server, '/ws/telemetry')

  let generatorTimer = null
  let tickTimer = null

  async function start(port = settings.PORT) {
    await producer.start()
    await consumer.start()

    generatorTimer = setInterval(() => {
      const batchSize = Math.max(1, Math.floor(simulator.targetEps / 4))
      const events = simulator.generateBatch(batchSize)
      producer.publishBatch(events)
    }, 250)

    tickTimer = setInterval(async () => {
      const snapshot = aggregator.flushWindow()
      const anomalyEval = await detector.evaluateSnapshot(snapshot)

      for (const [svc, svcData] of Object.entries(snapshot.services)) {
        const info = anomalyEval.services[svc] || {}
        svcData.health = info.health || 'Healthy'
        svcData.is_anomaly = Boolean(info.is_anomaly)
        svcData.anomaly_score = info.anomaly_score || 0
        svcData.reasons = info.reasons || []
      }

      const history = aggregator.history
      if (history.length > 0 && anomalyEval.global_anomaly) {
        history[history.length - 1].is_anomaly = true
      }

      const { newlyCreated } = correlator.correlate(
        snapshot,
        anomalyEval,
        recentLogs,
      )
      for (const inc of newlyCreated) {
        try {
          const rca = await rcaAssistant.generateRca(inc)
          correlator.attachRca(inc.id, rca)
        } catch (err) {
          console.warn(`[AutoRCA] Failed for ${inc.id}: ${err.message}`)
        }
      }

      wsHub.broadcast({
        type: 'telemetry',
        stream_mode: producer.mode,
        scenario: simulator.scenario,
        metrics: snapshot,
        history: history.slice(-60),
        services: snapshot.services,
        incidents: correlator.listIncidents(),
        recent_logs: recentLogs.slice(-80),
      })
    }, settings.WINDOW_SIZE_MS)

    await new Promise((resolve) => server.listen(port, resolve))
    console.log(
      `[PulseTrace AI] Listening on http://localhost:${server.address().port} (mode=${producer.mode})`,
    )
    return server
  }

  async function stop() {
    if (generatorTimer) clearInterval(generatorTimer)
    if (tickTimer) clearInterval(tickTimer)
    await consumer.stop()
    await producer.stop()
    detector.close()
    wsHub.close()
    await new Promise((resolve) => server.close(resolve))
  }

  return { app, server, start, stop }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ctx = createAppContext()
  ctx.start()
}
