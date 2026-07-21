/**
 * Multi-service structured JSON log simulator with injectable failure cascades.
 */
import crypto from 'node:crypto'

export const SERVICES = [
  'api-gateway',
  'auth-service',
  'order-service',
  'payment-gateway',
  'inventory-db',
]

export const SERVICE_DEPENDENCIES = {
  'api-gateway': ['auth-service', 'order-service'],
  'auth-service': [],
  'order-service': ['payment-gateway', 'inventory-db'],
  'payment-gateway': [],
  'inventory-db': [],
}

export const VALID_SCENARIOS = new Set([
  'normal',
  'db_pool_exhaustion',
  'payment_gateway_timeout',
  'traffic_burst_5k',
  'recover_all',
])

const NORMAL_PROFILES = {
  'api-gateway': {
    mean: 18,
    std: 7,
    messages: [
      'GET /api/v1/catalog 200 OK',
      'POST /api/v1/orders 201 Created',
      'GET /api/v1/health 200 OK',
      'POST /api/v1/auth/session 200 OK',
    ],
  },
  'auth-service': {
    mean: 12,
    std: 4.5,
    messages: [
      'JWT signature verified for subject=usr_4821',
      'OAuth2 token introspection succeeded',
      'Session cache hit in Redis cluster',
    ],
  },
  'order-service': {
    mean: 34,
    std: 11,
    messages: [
      'Order saga initialized and inventory reserved',
      'Dispatched order confirmation event',
      'Validated cart items and pricing rules',
    ],
  },
  'payment-gateway': {
    mean: 62,
    std: 18,
    messages: [
      'Card authorization captured via primary PSP',
      'Idempotency key verified for charge request',
      'Webhook signature validated',
    ],
  },
  'inventory-db': {
    mean: 9.5,
    std: 3.2,
    messages: [
      'SELECT sku, available_qty FROM inventory_locks completed',
      'UPDATE stock_reservations committed in 1 row',
      'Connection pool utilization nominal (18/100)',
    ],
  },
}

function gaussian(mean, std) {
  let u = 0
  let v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v)
  return mean + z * std
}

function uniform(min, max) {
  return min + Math.random() * (max - min)
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}

export class ServiceLogSimulator {
  constructor(baseEps = 48, burstEps = 5200) {
    this.baseEps = baseEps
    this.burstEps = burstEps
    this._scenario = 'normal'
  }

  get scenario() {
    return this._scenario
  }

  get targetEps() {
    if (this._scenario === 'traffic_burst_5k') return this.burstEps
    if (
      this._scenario === 'db_pool_exhaustion' ||
      this._scenario === 'payment_gateway_timeout'
    ) {
      return Math.max(this.baseEps, 75)
    }
    return this.baseEps
  }

  setScenario(scenario) {
    if (!VALID_SCENARIOS.has(scenario)) {
      throw new Error(`Unsupported chaos scenario: ${scenario}`)
    }
    this._scenario = scenario === 'recover_all' ? 'normal' : scenario
    return this._scenario
  }

  _newTraceId() {
    return `tr-${crypto.randomBytes(6).toString('hex')}`
  }

  _buildNormalEvent(service, tsEpoch, tsIso, traceId) {
    const profile = NORMAL_PROFILES[service]
    let latency = Math.max(1.5, gaussian(profile.mean, profile.std))
    const roll = Math.random()
    let level = 'INFO'
    let statusCode = 200
    let message = pick(profile.messages)

    if (roll < 0.004) {
      level = 'ERROR'
      statusCode = 500
      message = `Transient internal error in ${service} request pipeline`
      latency *= 3.5
    } else if (roll < 0.025) {
      level = 'WARN'
      statusCode = service === 'api-gateway' ? 429 : 200
      message = `Elevated tail latency observed in ${service} worker`
      latency *= 2.1
    }

    return {
      timestamp: tsIso,
      ts_epoch: tsEpoch,
      trace_id: traceId,
      service,
      level,
      status_code: statusCode,
      latency_ms: Math.round(latency * 100) / 100,
      message,
    }
  }

  _buildDbExhaustionCascade(tsEpoch, tsIso) {
    const traceId = this._newTraceId()
    const dbLat = Math.round(uniform(2200, 4600) * 100) / 100
    const orderLat = Math.round((dbLat + uniform(120, 480)) * 100) / 100
    const gwLat = Math.round((orderLat + uniform(45, 180)) * 100) / 100

    return [
      {
        timestamp: tsIso,
        ts_epoch: tsEpoch,
        trace_id: traceId,
        service: 'inventory-db',
        level: 'ERROR',
        status_code: 503,
        latency_ms: dbLat,
        message:
          'Connection pool exhausted: max_connections=100 reached (acquire_timeout=3000ms)',
      },
      {
        timestamp: tsIso,
        ts_epoch: tsEpoch,
        trace_id: traceId,
        service: 'order-service',
        level: 'ERROR',
        status_code: 504,
        latency_ms: orderLat,
        message: `Upstream inventory-db query timed out after ${Math.round(dbLat)}ms on reserveStock`,
      },
      {
        timestamp: tsIso,
        ts_epoch: tsEpoch,
        trace_id: traceId,
        service: 'api-gateway',
        level: 'ERROR',
        status_code: 502,
        latency_ms: gwLat,
        message:
          '502 Bad Gateway calling downstream order-service POST /api/v1/orders',
      },
    ]
  }

  _buildPaymentTimeoutCascade(tsEpoch, tsIso) {
    const traceId = this._newTraceId()
    const pspLat = Math.round(uniform(3400, 6200) * 100) / 100
    const orderLat = Math.round((pspLat + uniform(90, 320)) * 100) / 100
    const gwLat = Math.round((orderLat + uniform(40, 150)) * 100) / 100

    return [
      {
        timestamp: tsIso,
        ts_epoch: tsEpoch,
        trace_id: traceId,
        service: 'payment-gateway',
        level: 'ERROR',
        status_code: 504,
        latency_ms: pspLat,
        message:
          'External PSP TLS handshake timeout after 5000ms (upstream=stripe-eu-west)',
      },
      {
        timestamp: tsIso,
        ts_epoch: tsEpoch,
        trace_id: traceId,
        service: 'order-service',
        level: 'ERROR',
        status_code: 502,
        latency_ms: orderLat,
        message:
          'Payment authorization failed: payment-gateway returned 504 Gateway Timeout',
      },
      {
        timestamp: tsIso,
        ts_epoch: tsEpoch,
        trace_id: traceId,
        service: 'api-gateway',
        level: 'ERROR',
        status_code: 504,
        latency_ms: gwLat,
        message:
          '504 Gateway Timeout on POST /api/v1/checkout (upstream order-service)',
      },
    ]
  }

  _buildBurstEvent(service, tsEpoch, tsIso, traceId) {
    const profile = NORMAL_PROFILES[service]
    let latency = Math.max(3, gaussian(profile.mean * 2.4, profile.std * 2.0))
    const roll = Math.random()
    let level = 'INFO'
    let statusCode = 200
    let message = pick(profile.messages)

    if (
      (service === 'api-gateway' || service === 'order-service') &&
      roll < 0.09
    ) {
      level = 'WARN'
      statusCode = 429
      message = `Rate limiter shedding burst traffic on ${service} (queue_depth>85%)`
    } else if (roll < 0.03) {
      level = 'ERROR'
      statusCode = 503
      message = `Thread pool saturation during 5K EPS spike in ${service}`
      latency *= 2.8
    }

    return {
      timestamp: tsIso,
      ts_epoch: tsEpoch,
      trace_id: traceId,
      service,
      level,
      status_code: statusCode,
      latency_ms: Math.round(latency * 100) / 100,
      message,
    }
  }

  generateBatch(count, tsEpoch = null) {
    const nowSec = tsEpoch !== null ? tsEpoch : Date.now() / 1000
    const tsIso = new Date(nowSec * 1000).toISOString()
    const events = []

    if (this._scenario === 'db_pool_exhaustion') {
      const healthySvcs = ['auth-service', 'payment-gateway', 'api-gateway']
      while (events.length < count) {
        if (Math.random() < 0.62) {
          events.push(...this._buildDbExhaustionCascade(nowSec, tsIso))
        } else {
          events.push(
            this._buildNormalEvent(
              pick(healthySvcs),
              nowSec,
              tsIso,
              this._newTraceId(),
            ),
          )
        }
      }
      return events.slice(0, count)
    }

    if (this._scenario === 'payment_gateway_timeout') {
      const healthySvcs = ['auth-service', 'inventory-db', 'api-gateway']
      while (events.length < count) {
        if (Math.random() < 0.62) {
          events.push(...this._buildPaymentTimeoutCascade(nowSec, tsIso))
        } else {
          events.push(
            this._buildNormalEvent(
              pick(healthySvcs),
              nowSec,
              tsIso,
              this._newTraceId(),
            ),
          )
        }
      }
      return events.slice(0, count)
    }

    if (this._scenario === 'traffic_burst_5k') {
      for (let i = 0; i < count; i++) {
        const svc = SERVICES[i % SERVICES.length]
        events.push(
          this._buildBurstEvent(
            svc,
            nowSec,
            tsIso,
            `tr-${i.toString(16).padStart(8, '0')}`,
          ),
        )
      }
      return events
    }

    for (let i = 0; i < count; i++) {
      const svc = SERVICES[i % SERVICES.length]
      events.push(
        this._buildNormalEvent(svc, nowSec, tsIso, this._newTraceId()),
      )
    }
    return events
  }
}
