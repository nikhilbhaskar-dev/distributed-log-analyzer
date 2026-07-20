/**
 * WebSocket /ws/telemetry server and client broadcaster.
 */
import { WebSocketServer } from 'ws'

export class TelemetryWebSocketHub {
  constructor() {
    this.clients = new Set()
    this.wss = null
    this.getInitialSnapshot = () => ({
      type: 'snapshot',
      stream_mode: 'initializing',
      scenario: 'normal',
      metrics: null,
      history: [],
      services: {},
      incidents: [],
      recent_logs: [],
    })
  }

  attach(httpServer, path = '/ws/telemetry') {
    this.wss = new WebSocketServer({ server: httpServer, path })
    this.wss.on('connection', (ws) => {
      this.clients.add(ws)
      try {
        ws.send(JSON.stringify(this.getInitialSnapshot()))
      } catch {
        // Ignore immediate send error
      }

      ws.on('message', (raw) => {
        if (raw.toString() === 'ping') {
          try {
            ws.send(JSON.stringify({ type: 'pong' }))
          } catch {
            // Ignore closed socket
          }
        }
      })

      ws.on('close', () => {
        this.clients.delete(ws)
      })

      ws.on('error', () => {
        this.clients.delete(ws)
      })
    })
  }

  broadcast(payload) {
    if (this.clients.size === 0) return
    const encoded = JSON.stringify(payload)
    for (const client of this.clients) {
      if (client.readyState === 1) {
        try {
          client.send(encoded)
        } catch {
          this.clients.delete(client)
        }
      } else if (client.readyState > 1) {
        this.clients.delete(client)
      }
    }
  }

  close() {
    if (this.wss) {
      this.wss.close()
    }
  }
}
