/**
 * Thin Node.js IPC bridge to the Python Scikit-Learn EWMA + Isolation Forest worker.
 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WORKER_SCRIPT = path.resolve(__dirname, '../../ml/anomaly_detector.py')

export class HybridAnomalyDetector {
  constructor(pythonBin = process.env.PYTHON_BIN || 'python3') {
    this.pythonBin = pythonBin
    this._proc = null
    this._rl = null
    this._nextId = 1
    this._pending = new Map()
    this._startWorker()
  }

  _startWorker() {
    this._proc = spawn(this.pythonBin, ['-u', WORKER_SCRIPT, '--worker'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    this._rl = readline.createInterface({ input: this._proc.stdout })
    this._rl.on('line', (line) => {
      if (!line.trim()) return
      try {
        const msg = JSON.parse(line)
        const entry = this._pending.get(msg.id)
        if (!entry) return
        this._pending.delete(msg.id)
        clearTimeout(entry.timer)
        if (msg.error) entry.reject(new Error(msg.error))
        else entry.resolve(msg.result)
      } catch {
        // Ignore non-JSON stdout lines
      }
    })

    this._proc.stderr.on('data', (chunk) => {
      const text = chunk.toString().trim()
      if (text) console.warn(`[PythonML] ${text}`)
    })

    this._proc.on('exit', () => {
      for (const [id, entry] of this._pending.entries()) {
        clearTimeout(entry.timer)
        entry.reject(new Error('Python ML worker exited'))
        this._pending.delete(id)
      }
      this._proc = null
    })
  }

  evaluateSnapshot(snapshot) {
    if (!this._proc || this._proc.killed) {
      this._startWorker()
    }
    const id = this._nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id)
        reject(new Error('Python ML worker timeout'))
      }, 8000)

      this._pending.set(id, { resolve, reject, timer })
      this._proc.stdin.write(
        `${JSON.stringify({ id, cmd: 'evaluate_snapshot', snapshot })}\n`,
      )
    })
  }

  close() {
    if (this._rl) {
      this._rl.close()
      this._rl = null
    }
    if (this._proc && !this._proc.killed) {
      this._proc.kill('SIGTERM')
      this._proc = null
    }
  }
}
