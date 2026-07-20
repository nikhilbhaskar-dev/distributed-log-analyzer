/**
 * Centralized configuration for Kafka, sliding windows, streaming, and AI RCA keys.
 */
import dotenv from 'dotenv'

dotenv.config()

export const settings = {
  APP_NAME: 'PulseTrace AI — Distributed Log Analyzer',
  APP_VERSION: '1.0.0',
  PORT: Number(process.env.PORT || 8000),

  // Kafka settings (comma-separated brokers)
  KAFKA_BOOTSTRAP_SERVERS: (process.env.KAFKA_BOOTSTRAP_SERVERS || 'localhost:9092')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  KAFKA_TOPIC: process.env.KAFKA_TOPIC || 'distributed-logs',
  KAFKA_CONSUMER_GROUP: process.env.KAFKA_CONSUMER_GROUP || 'pulsetrace-analyzer-group',
  KAFKA_CONNECT_TIMEOUT_MS: Number(process.env.KAFKA_CONNECT_TIMEOUT_MS || 2000),

  // Sliding-window & stream settings
  WINDOW_SIZE_MS: Number(process.env.WINDOW_SIZE_MS || 1000),
  HISTORY_WINDOW_COUNT: Number(process.env.HISTORY_WINDOW_COUNT || 120),
  RECENT_LOGS_BUFFER_SIZE: Number(process.env.RECENT_LOGS_BUFFER_SIZE || 500),
  BASE_EVENTS_PER_SEC: Number(process.env.BASE_EVENTS_PER_SEC || 48),
  BURST_EVENTS_PER_SEC: Number(process.env.BURST_EVENTS_PER_SEC || 5200),

  // Optional AI RCA keys (rich trace-grounded analytical fallback used if unset)
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  OPENAI_MODEL: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
}
