import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'

const API_BASE = import.meta.env.VITE_API_BASE_URL || ''

function resolveWsUrl() {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}/ws/telemetry`
}

export function useTelemetryStream() {
  const [connected, setConnected] = useState(false)
  const [streamMode, setStreamMode] = useState('memory')
  const [scenario, setScenario] = useState('normal')
  const [metrics, setMetrics] = useState(null)
  const [history, setHistory] = useState([])
  const [services, setServices] = useState({})
  const [incidents, setIncidents] = useState([])
  const [logs, setLogs] = useState([])
  const [benchmarks, setBenchmarks] = useState(null)
  const [chaosLoading, setChaosLoading] = useState(false)

  const wsRef = useRef(null)
  const reconnectTimerRef = useRef(null)
  const retryDelayRef = useRef(1000)

  const fetchBenchmarks = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/benchmarks/summary`)
      setBenchmarks(data)
    } catch {
      // Backend may still be booting; ignore silently
    }
  }, [])

  useEffect(() => {
    fetchBenchmarks()
  }, [fetchBenchmarks])

  useEffect(() => {
    let unmounted = false

    function connect() {
      if (unmounted) return
      const ws = new WebSocket(resolveWsUrl())
      wsRef.current = ws

      ws.onopen = () => {
        if (unmounted) return
        setConnected(true)
        retryDelayRef.current = 1000
      }

      ws.onmessage = (event) => {
        if (unmounted) return
        try {
          const payload = JSON.parse(event.data)
          if (payload.type === 'pong') return

          if (payload.stream_mode) setStreamMode(payload.stream_mode)
          if (payload.scenario) setScenario(payload.scenario)
          if (payload.metrics) setMetrics(payload.metrics)
          if (Array.isArray(payload.history)) setHistory(payload.history)
          if (payload.services) setServices(payload.services)
          if (Array.isArray(payload.incidents)) setIncidents(payload.incidents)

          if (Array.isArray(payload.recent_logs) && payload.recent_logs.length > 0) {
            setLogs((prev) => {
              if (payload.type === 'snapshot') {
                return payload.recent_logs.slice(-300)
              }
              const merged = [...prev, ...payload.recent_logs]
              return merged.slice(-300)
            })
          }
        } catch {
          // Ignore malformed telemetry frame
        }
      }

      ws.onclose = () => {
        if (unmounted) return
        setConnected(false)
        const delay = retryDelayRef.current
        retryDelayRef.current = Math.min(5000, delay * 1.5)
        reconnectTimerRef.current = window.setTimeout(connect, delay)
      }

      ws.onerror = () => {
        ws.close()
      }
    }

    connect()

    const pingInterval = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send('ping')
      }
    }, 20000)

    return () => {
      unmounted = true
      window.clearInterval(pingInterval)
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current)
      }
      if (wsRef.current) {
        wsRef.current.close()
      }
    }
  }, [])

  const triggerChaos = useCallback(async (targetScenario) => {
    setChaosLoading(true)
    try {
      const { data } = await axios.post(`${API_BASE}/api/chaos/inject`, {
        scenario: targetScenario,
      })
      if (data?.active_scenario) {
        setScenario(data.active_scenario)
      }
      return data
    } finally {
      setChaosLoading(false)
    }
  }, [])

  const fetchIncidentRca = useCallback(async (incidentId) => {
    const { data } = await axios.post(`${API_BASE}/api/incidents/${incidentId}/rca`)
    if (data?.incident) {
      setIncidents((prev) =>
        prev.map((inc) => (inc.id === incidentId ? data.incident : inc)),
      )
    }
    return data
  }, [])

  return {
    connected,
    streamMode,
    scenario,
    metrics,
    history,
    services,
    incidents,
    logs,
    benchmarks,
    chaosLoading,
    triggerChaos,
    fetchIncidentRca,
  }
}
