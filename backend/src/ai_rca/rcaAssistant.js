/**
 * Structured AI Root-Cause Analysis & remediation generator (OpenAI / Gemini / Trace Engine).
 */

const RCA_SYSTEM_PROMPT =
  'You are a Principal SRE AI incident responder. Given a correlated microservice incident ' +
  'and sample distributed error traces, return strict JSON with keys: ' +
  'root_cause_service (string), cascading_impact_chain (array of strings), ' +
  'key_error_signatures (array of strings), immediate_remediation_steps (array of strings), ' +
  'executive_summary (string).'

export class RcaAssistant {
  constructor(settings) {
    this.settings = settings
  }

  async generateRca(incident) {
    const prompt = this._buildPrompt(incident)

    if (this.settings.OPENAI_API_KEY) {
      const llmReport = await this._callOpenAi(prompt)
      if (llmReport) {
        return this._finalizeReport(incident, llmReport, 'openai')
      }
    }

    if (this.settings.GEMINI_API_KEY) {
      const llmReport = await this._callGemini(prompt)
      if (llmReport) {
        return this._finalizeReport(incident, llmReport, 'gemini')
      }
    }

    const analytical = this._traceGroundedFallback(incident)
    return this._finalizeReport(incident, analytical, 'trace-grounded-engine')
  }

  _buildPrompt(incident) {
    return JSON.stringify(
      {
        incident_id: incident.id,
        root_cause_service: incident.root_cause_service,
        propagation_path: incident.propagation_path,
        affected_services: incident.affected_services,
        peak_error_rate: incident.peak_error_rate,
        peak_p95_ms: incident.peak_p95_ms,
        sample_traces: (incident.sample_traces || []).slice(0, 6),
      },
      null,
      2,
    )
  }

  async _callOpenAi(prompt) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.settings.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: this.settings.OPENAI_MODEL,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: RCA_SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
          temperature: 0.2,
        }),
        signal: AbortSignal.timeout(12000),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const data = await resp.json()
      return JSON.parse(data.choices[0].message.content)
    } catch (err) {
      console.warn(`[RcaAssistant] OpenAI failed (${err.message}); using fallback.`)
      return null
    }
  }

  async _callGemini(prompt) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.settings.GEMINI_MODEL}:generateContent?key=${this.settings.GEMINI_API_KEY}`
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: `${RCA_SYSTEM_PROMPT}\n\nIncident Payload:\n${prompt}` },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
        signal: AbortSignal.timeout(12000),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const data = await resp.json()
      const text = data.candidates[0].content.parts[0].text
      return JSON.parse(text)
    } catch (err) {
      console.warn(`[RcaAssistant] Gemini failed (${err.message}); using fallback.`)
      return null
    }
  }

  _traceGroundedFallback(incident) {
    const root = incident.root_cause_service || 'unknown-service'
    const path = incident.propagation_path || [root]
    const traces = incident.sample_traces || []
    const peakErrPct = ((incident.peak_error_rate || 0) * 100).toFixed(1)
    const peakP95 = Number(incident.peak_p95_ms || 0).toFixed(1)

    const signatures = []
    const seen = new Set()
    for (const t of traces) {
      const msg = `[${t.service} | HTTP ${t.status_code}] ${t.message}`
      if (!seen.has(msg)) {
        seen.add(msg)
        signatures.push(msg)
      }
      if (signatures.length >= 4) break
    }
    if (signatures.length === 0) {
      signatures.push(
        `[${root}] Anomalous error/latency burst (error_rate=${peakErrPct}%, p95=${peakP95}ms)`,
      )
    }

    const chain = path.map((svc, idx) =>
      idx === 0
        ? `${svc} (downstream failure origin)`
        : `${svc} (upstream 502/504 cascade)`,
    )

    let remediation
    let summary

    if (root === 'inventory-db') {
      remediation = [
        'Increase inventory-db PgBouncer/connection pool max_connections and enable statement_timeout=1500ms.',
        'Activate circuit breaker on order-service -> inventory-db with fast-fail 503 shedding to protect api-gateway threads.',
        'Inspect long-running lock contention on `inventory_locks` / `stock_reservations` and terminate blocking idle-in-transaction sessions.',
        'Scale read-replica pool or enable short-TTL SKU availability cache during burst checkout load.',
      ]
      summary =
        `Connection pool saturation in \`inventory-db\` (${peakErrPct}% error rate, ` +
        `${peakP95}ms p95) starved \`order-service\` reservation queries, cascading into ` +
        `502/504 gateway timeouts at \`api-gateway\`.`
    } else if (root === 'payment-gateway') {
      remediation = [
        'Fail over `payment-gateway` egress routing from degraded primary PSP region to secondary PSP endpoint.',
        'Enforce strict 1800ms connect/read timeout with exponential jittered retry budget on `order-service` payment calls.',
        'Trip `payment-gateway` circuit breaker and queue asynchronous payment capture sagas to prevent thread exhaustion at `api-gateway`.',
        'Verify outbound TLS session ticket reuse and NAT gateway ephemeral port availability.',
      ]
      summary =
        `External PSP TLS/handshake timeouts in \`payment-gateway\` (${peakErrPct}% error rate, ` +
        `${peakP95}ms p95) stalled checkout sagas in \`order-service\`, triggering 504/502 ` +
        `cascades at \`api-gateway\`.`
    } else {
      remediation = [
        `Enable adaptive token-bucket rate limiting and load shedding at \`${root}\` ingress.`,
        'Autoscale horizontal replicas for `api-gateway` and `order-service` to absorb >5K EPS burst.',
        'Tighten downstream deadline propagation (`X-Request-Deadline`) so timed-out requests abort early.',
        'Monitor EWMA + Isolation Forest drift until error rate normalizes below 1%.',
      ]
      summary =
        `High-concurrency saturation originating in \`${root}\` (${peakErrPct}% error rate, ` +
        `${peakP95}ms p95) elevated tail latency and triggered upstream 429/503 shedding.`
    }

    return {
      root_cause_service: root,
      cascading_impact_chain: chain,
      key_error_signatures: signatures,
      immediate_remediation_steps: remediation,
      executive_summary: summary,
    }
  }

  _finalizeReport(incident, data, provider) {
    const root = data.root_cause_service || incident.root_cause_service
    const chain = data.cascading_impact_chain || []
    const sigs = data.key_error_signatures || []
    const steps = data.immediate_remediation_steps || []
    const summary = data.executive_summary || ''

    const markdownLines = [
      `# Root-Cause Analysis: ${incident.id} — \`${root}\``,
      '',
      `**Severity:** ${incident.severity}  |  **Status:** ${incident.status}  |  **Analyzer:** \`${provider}\``,
      '',
      `## Executive Summary\n${summary}`,
      '',
      `## Root Cause Service\n- **\`${root}\`** (Peak Error Rate: \`${((incident.peak_error_rate || 0) * 100).toFixed(1)}%\`, Peak p95: \`${incident.peak_p95_ms || 0}ms\`)`,
      '',
      '## Cascading Impact Chain',
      ...chain.map((item, i) => `${i + 1}. ${item}`),
      '',
      '## Key Error Signatures',
      ...sigs.map((sig) => `- \`${sig}\``),
      '',
      '## Immediate Remediation Steps',
      ...steps.map((step, i) => `${i + 1}. ${step}`),
    ]

    return {
      incident_id: incident.id,
      provider,
      executive_summary: summary,
      root_cause_service: root,
      cascading_impact_chain: chain,
      key_error_signatures: sigs,
      immediate_remediation_steps: steps,
      markdown_summary: markdownLines.join('\n'),
    }
  }
}
