# PulseTrace AI — Distributed Log Analyzer

A real-time **AI-Powered Distributed Log Analyzer** and **SRE Command Center** built with **Node.js (Express, WebSockets, KafkaJS)** for high-throughput streaming and correlation, **Python (Scikit-Learn, NumPy)** for EWMA + Isolation Forest anomaly detection and F1 validation, and **React (Vite, Tailwind CSS, Recharts, Lucide Icons)** for the dark observability UI.

---

## Project Structure

```text
AI-Powered-Log/
├── backend/
│   ├── ml/
│   │   ├── anomaly_detector.py         # Python Scikit-Learn Isolation Forest + EWMA worker
│   │   └── requirements.txt            # Minimal Python ML dependencies (numpy, scikit-learn)
│   ├── src/
│   │   ├── core/
│   │   │   └── config.js               # Kafka broker, topic, window size & AI API keys
│   │   ├── streaming/
│   │   │   ├── serviceSimulator.js     # Multi-service log generator + chaos failure cascades
│   │   │   ├── kafkaProducer.js        # KafkaJS producer with in-memory async queue fallback
│   │   │   └── kafkaConsumer.js        # KafkaJS + in-memory consumer feeding window processor
│   │   ├── analytics/
│   │   │   ├── windowAggregator.js     # 1-second rolling EPS, error rate & p95 latency stats
│   │   │   ├── anomalyDetector.js      # Node.js JSON-lines IPC bridge to Python ML worker
│   │   │   └── incidentCorrelator.js   # Directed service dependency DAG incident grouping
│   │   ├── ai_rca/
│   │   │   └── rcaAssistant.js         # OpenAI / Gemini / Trace-grounded AI RCA generator
│   │   ├── api/
│   │   │   ├── restRoutes.js           # REST API: /metrics, /incidents, /rca, /chaos/inject
│   │   │   └── wsTelemetry.js          # WebSocket /ws/telemetry live broadcaster
│   │   └── server.js                   # Express + HTTP + WebSocket entry point
│   ├── benchmarks/
│   │   ├── throughput1mTest.js         # 1,050,000+ JSON log ingestion benchmark (Node.js)
│   │   └── f1_validation.py            # Precision, Recall & Macro F1 validation (Python)
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   │   └── telemetryClient.js      # REST + auto-reconnecting WebSocket React hook
│   │   ├── components/
│   │   │   ├── Navbar.jsx              # Brand header, stream mode pill & chaos triggers
│   │   │   ├── TelemetryBar.jsx        # Live EPS, Total Logs, Active Incidents, MTTR cards
│   │   │   ├── ServiceTopology.jsx     # Interactive DAG topology with animated alert paths
│   │   │   ├── ThroughputChart.jsx     # Real-time Recharts EPS & error-spike timeline
│   │   │   ├── LiveLogTail.jsx         # Filterable streaming log console
│   │   │   └── RcaIncidentDrawer.jsx   # Slide-over AI RCA drawer with Copy Markdown
│   │   ├── pages/
│   │   │   └── SreCommandCenter.jsx    # Main observability command center
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── docker-compose.yml                  # Apache Kafka (KRaft) + Backend + React Frontend
├── PulseTrace_AI_Project_Guide.pdf     # Full visual architecture & code walkthrough PDF
└── README.md
```

---

## Verified Benchmark Results

### 1. High-Throughput 1M+ Log Pipeline (`backend/benchmarks/throughput1mTest.js`)

```text
====================================================================
PulseTrace AI — 1M+ Log Pipeline Throughput Benchmark (Node.js)
====================================================================
Total Events Processed : 1,050,000
Total Elapsed Time     : 0.5003 s
Sustained Throughput   : 2,098,809.45 events/sec
Target Requirement     : > 5,000 events/sec
Benchmark Status       : PASS
====================================================================
```

### 2. Python Scikit-Learn EWMA + Isolation Forest F1 Validation (`backend/benchmarks/f1_validation.py`)

```text
====================================================================
PulseTrace AI — Python Scikit-Learn EWMA + Isolation Forest F1
====================================================================
Evaluated Windows : 1470 (Normal=921, Anomaly=549)
Macro Precision   : 0.9249
Macro Recall      : 0.9473
Macro F1-Score    : 0.9316 (93.16%)
--------------------------------------------------------------------
              precision    recall  f1-score   support

      Normal     1.0000    0.8947    0.9444       921
     Anomaly     0.8498    1.0000    0.9188       549

    accuracy                         0.9340      1470
   macro avg     0.9249    0.9473    0.9316      1470
weighted avg     0.9439    0.9340    0.9349      1470

====================================================================
```

---

## Quick Start

### 1. Start the Backend (Node.js Streaming + Python ML Worker)

Install Node.js dependencies and ensure Python ML packages (`numpy`, `scikit-learn`) are installed:

```bash
cd backend
npm install
pip3 install -r ml/requirements.txt
npm start
```

*(Optional)* Add `backend/.env` with `OPENAI_API_KEY` or `GEMINI_API_KEY` for LLM-powered RCA; otherwise the built-in trace-grounded analytical engine runs automatically.

### 2. Start the React Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### 3. Run Benchmarks

```bash
cd backend
npm run bench:throughput
npm run bench:f1
```

### 4. Run with Apache Kafka (KRaft Mode)

```bash
docker compose up -d kafka
```

Once Kafka is running on `localhost:9092`, restart the backend and the UI status pill automatically switches to **`Kafka Stream`**.
