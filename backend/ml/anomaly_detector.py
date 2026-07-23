"""Hybrid EWMA + Scikit-Learn Isolation Forest anomaly detector & persistent JSON worker."""

from __future__ import annotations

import json
import sys
from collections import deque
from dataclasses import dataclass
from typing import Any

import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

SERVICES: tuple[str, ...] = (
    "api-gateway",
    "auth-service",
    "order-service",
    "payment-gateway",
    "inventory-db",
)


@dataclass
class _ServiceEWMAState:
    """Tracks exponentially weighted moving mean and variance per microservice."""

    alpha: float = 0.20
    lat_mean: float = 25.0
    lat_var: float = 100.0
    err_mean: float = 0.008
    err_var: float = 0.0002
    eps_mean: float = 10.0
    initialized: bool = False

    def update(self, error_rate: float, p95_latency: float, eps: float) -> None:
        if not self.initialized:
            self.lat_mean = max(p95_latency, 10.0)
            self.lat_var = max((p95_latency * 0.25) ** 2, 25.0)
            self.err_mean = min(error_rate, 0.02)
            self.err_var = 0.0002
            self.eps_mean = max(eps, 5.0)
            self.initialized = True
            return

        a = self.alpha
        lat_diff = p95_latency - self.lat_mean
        self.lat_mean = (1 - a) * self.lat_mean + a * p95_latency
        self.lat_var = max(16.0, (1 - a) * self.lat_var + a * (lat_diff ** 2))

        err_diff = error_rate - self.err_mean
        self.err_mean = (1 - a) * self.err_mean + a * error_rate
        self.err_var = max(0.0001, (1 - a) * self.err_var + a * (err_diff ** 2))

        self.eps_mean = (1 - a) * self.eps_mean + a * eps

    def z_scores(self, error_rate: float, p95_latency: float) -> tuple[float, float]:
        err_std = max(float(np.sqrt(self.err_var)), 0.015)
        lat_std = max(float(np.sqrt(self.lat_var)), 12.0)
        err_z = (error_rate - self.err_mean) / err_std
        lat_z = (p95_latency - self.lat_mean) / lat_std
        return err_z, lat_z


class HybridAnomalyDetector:
    """Combines EWMA drift thresholds with Scikit-Learn Isolation Forest outlier scoring."""

    def __init__(
        self,
        ewma_alpha: float = 0.20,
        contamination: float = 0.05,
        random_state: int = 42,
    ) -> None:
        self.ewma_alpha = ewma_alpha
        self.contamination = contamination
        self.random_state = random_state
        self._states: dict[str, _ServiceEWMAState] = {
            svc: _ServiceEWMAState(alpha=ewma_alpha) for svc in SERVICES
        }
        self._scaler = StandardScaler()
        self._iso_forest = IsolationForest(
            n_estimators=80,
            contamination=contamination,
            random_state=random_state,
            n_jobs=1,
        )
        self._is_fitted = False
        self._baseline_buffer: deque[list[float]] = deque(maxlen=600)
        self._fit_default_baseline()

    @staticmethod
    def extract_features(metrics: dict[str, Any]) -> list[float]:
        eps = float(metrics.get("events_per_sec", 0.0))
        err_rate = float(metrics.get("error_rate", 0.0))
        p95_lat = float(metrics.get("p95_latency_ms", 0.0))
        avg_lat = float(metrics.get("avg_latency_ms", 0.0))
        event_count = max(1.0, float(metrics.get("event_count", 1.0)))
        warn_ratio = float(metrics.get("warn_count", 0.0)) / event_count
        return [eps, err_rate, p95_lat, avg_lat, warn_ratio]

    def _fit_default_baseline(self) -> None:
        """Seed Isolation Forest with healthy microservice window distributions."""
        rng = np.random.default_rng(self.random_state)
        samples = []
        for _ in range(300):
            eps = float(rng.normal(12.0, 4.5))
            err = float(np.clip(rng.normal(0.006, 0.008), 0.0, 0.045))
            avg_l = float(np.clip(rng.normal(28.0, 14.0), 5.0, 95.0))
            p95_l = float(avg_l * rng.uniform(1.35, 2.15))
            warn_r = float(np.clip(rng.normal(0.02, 0.015), 0.0, 0.08))
            samples.append([max(1.0, eps), err, p95_l, avg_l, warn_r])
        self.fit(samples)

    def fit(self, feature_rows: list[list[float]] | np.ndarray) -> None:
        """Fit StandardScaler and Isolation Forest on reference healthy window vectors."""
        arr = np.asarray(feature_rows, dtype=np.float64)
        if arr.ndim != 2 or len(arr) < 10:
            return
        scaled = self._scaler.fit_transform(arr)
        self._iso_forest.fit(scaled)
        self._is_fitted = True

    def score_window(
        self,
        service: str,
        metrics: dict[str, Any],
        update_ewma: bool = True,
    ) -> dict[str, Any]:
        """Evaluate a 1-second service window using EWMA + Isolation Forest."""
        state = self._states.setdefault(service, _ServiceEWMAState(alpha=self.ewma_alpha))
        eps = float(metrics.get("events_per_sec", 0.0))
        err_rate = float(metrics.get("error_rate", 0.0))
        p95_lat = float(metrics.get("p95_latency_ms", 0.0))
        warn_count = int(metrics.get("warn_count", 0))
        event_count = max(1, int(metrics.get("event_count", 1)))
        warn_ratio = warn_count / event_count

        err_z, lat_z = state.z_scores(err_rate, p95_lat)
        ewma_triggered = (err_z >= 2.6 and err_rate >= 0.045) or (
            lat_z >= 3.0 and p95_lat >= 160.0
        )

        features = np.asarray([self.extract_features(metrics)], dtype=np.float64)
        if self._is_fitted:
            scaled = self._scaler.transform(features)
            decision = float(self._iso_forest.decision_function(scaled)[0])
            iso_outlier = decision < 0.0
        else:
            decision = 0.1
            iso_outlier = False

        iso_risk = float(np.clip(0.5 - decision * 1.8, 0.0, 1.0))
        ewma_risk = float(np.clip(max(err_z, lat_z * 0.85) / 6.0, 0.0, 1.0))
        combined_score = round(0.55 * ewma_risk + 0.45 * iso_risk, 4)

        burst_stress = eps >= 400.0 and (warn_ratio >= 0.05 or p95_lat >= 110.0)
        hard_error_spike = err_rate >= 0.08 or (err_rate >= 0.05 and p95_lat >= 200.0)

        is_anomaly = bool(
            hard_error_spike
            or (ewma_triggered and (iso_outlier or combined_score >= 0.42))
            or (iso_outlier and (err_rate >= 0.035 or p95_lat >= 180.0 or burst_stress))
            or burst_stress
        )

        reasons: list[str] = []
        if err_rate >= 0.05:
            reasons.append(f"Error rate spike ({err_rate * 100:.1f}%, EWMA z={err_z:.1f})")
        if p95_lat >= 180.0:
            reasons.append(f"p95 latency surge ({p95_lat:.0f}ms, EWMA z={lat_z:.1f})")
        if burst_stress:
            reasons.append(
                f"Throughput saturation ({eps:.0f} EPS, {warn_ratio * 100:.1f}% 429/warn)"
            )
        if iso_outlier and not reasons:
            reasons.append(f"IsolationForest multivariate outlier (score={combined_score:.2f})")

        if is_anomaly and (err_rate >= 0.18 or p95_lat >= 900.0):
            health = "Critical"
        elif is_anomaly or err_rate >= 0.03 or p95_lat >= 150.0:
            health = "Degraded"
        else:
            health = "Healthy"

        if update_ewma and not is_anomaly:
            state.update(err_rate, p95_lat, eps)

        return {
            "service": service,
            "is_anomaly": is_anomaly,
            "health": health,
            "anomaly_score": combined_score,
            "ewma_err_z": round(err_z, 2),
            "ewma_lat_z": round(lat_z, 2),
            "iso_outlier": iso_outlier,
            "reasons": reasons,
        }

    def evaluate_snapshot(self, snapshot: dict[str, Any]) -> dict[str, Any]:
        """Score every microservice in a flushed 1-second snapshot."""
        services_data = snapshot.get("services", {})
        results: dict[str, dict[str, Any]] = {}
        any_anomaly = False

        for svc, svc_metrics in services_data.items():
            scored = self.score_window(svc, svc_metrics, update_ewma=True)
            results[svc] = scored
            if scored["is_anomaly"]:
                any_anomaly = True

        return {
            "global_anomaly": any_anomaly,
            "services": results,
        }


def _run_worker() -> None:
    """Persistent stdin/stdout JSON-lines ML worker for the Node.js backend."""
    detector = HybridAnomalyDetector()
    while True:
        raw_line = sys.stdin.readline()
        if not raw_line:
            break
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            req_id = req.get("id")
            cmd = req.get("cmd")
            if cmd == "evaluate_snapshot":
                res = detector.evaluate_snapshot(req.get("snapshot", {}))
            elif cmd == "ping":
                res = {"status": "ok"}
            else:
                res = {"error": f"Unknown command: {cmd}"}
            sys.stdout.write(json.dumps({"id": req_id, "result": res}) + "\n")
            sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write(json.dumps({"id": None, "error": str(exc)}) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    if "--worker" in sys.argv:
        _run_worker()
