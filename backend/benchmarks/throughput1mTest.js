/**
 * Standalone benchmark deserializing and processing 1,000,000+ structured JSON logs.
 */
import { performance } from 'node:perf_hooks'
import { WindowAggregator } from '../src/analytics/windowAggregator.js'
import { SERVICES } from '../src/streaming/serviceSimulator.js'

export function runThroughputBenchmark(totalEvents = 1_050_000, batchSize = 10_000) {
  const aggregator = new WindowAggregator(1.0, 120)

  const rawBatch = Array.from({ length: batchSize }, (_, i) => ({
    timestamp: '2026-07-22T18:10:00.000Z',
    ts_epoch: 1784743800.0,
    trace_id: `tr-bench-${String(i).padStart(4, '0')}`,
    service: SERVICES[i % SERVICES.length],
    level: i % 50 === 0 ? 'ERROR' : i % 25 === 0 ? 'WARN' : 'INFO',
    status_code: i % 50 === 0 ? 503 : i % 25 === 0 ? 429 : 200,
    latency_ms: i % 50 === 0 ? 245.0 : 14.5 + (i % 35),
    message: `Processed distributed request span #${i % 100}`,
  }))

  const encodedBatch = JSON.stringify(rawBatch)
  const batches = Math.floor(totalEvents / batchSize)
  const remainder = totalEvents % batchSize

  const start = performance.now()
  for (let b = 0; b < batches; b++) {
    const decoded = JSON.parse(encodedBatch)
    aggregator.ingestBatch(decoded)
    if ((b + 1) % 10 === 0) {
      aggregator.flushWindow(1784743800 + Math.floor(b / 10))
    }
  }
  if (remainder > 0) {
    const decoded = JSON.parse(encodedBatch).slice(0, remainder)
    aggregator.ingestBatch(decoded)
  }
  const finalSnapshot = aggregator.flushWindow(1784743812)
  const elapsedSec = (performance.now() - start) / 1000
  const eps = Math.round((aggregator.totalLogsProcessed / elapsedSec) * 100) / 100

  return {
    total_events_processed: aggregator.totalLogsProcessed,
    elapsed_seconds: Math.round(elapsedSec * 10000) / 10000,
    sustained_events_per_sec: eps,
    target_threshold_eps: 5000,
    passed: eps >= 5000 && aggregator.totalLogsProcessed >= 1_000_000,
    final_window_p95_ms: finalSnapshot.p95_latency_ms,
    final_window_error_rate: finalSnapshot.error_rate,
  }
}

console.log('====================================================================')
console.log('PulseTrace AI — 1M+ Log Pipeline Throughput Benchmark (Node.js)')
console.log('====================================================================')
const stats = runThroughputBenchmark()
console.log(`Total Events Processed : ${stats.total_events_processed.toLocaleString()}`)
console.log(`Total Elapsed Time     : ${stats.elapsed_seconds.toFixed(4)} s`)
console.log(`Sustained Throughput   : ${stats.sustained_events_per_sec.toLocaleString()} events/sec`)
console.log('Target Requirement     : > 5,000 events/sec')
console.log(`Benchmark Status       : ${stats.passed ? 'PASS' : 'FAIL'}`)
console.log('====================================================================')
