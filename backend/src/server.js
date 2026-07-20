/**
 * Express + WebSocket entry point for PulseTrace AI Distributed Log Analyzer.
 */
import http from 'node:http'
import express from 'express'
import cors from 'cors'
import { settings } from './core/config.js'
import { TelemetryWebSocketHub } from './api/wsTelemetry.js'

const app = express()
app.use(cors())
app.use(express.json())

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: settings.APP_NAME })
})

const server = http.createServer(app)
const wsHub = new TelemetryWebSocketHub()
wsHub.attach(server, '/ws/telemetry')

server.listen(settings.PORT, () => {
  console.log(`[PulseTrace AI] Server listening on http://localhost:${settings.PORT}`)
})
