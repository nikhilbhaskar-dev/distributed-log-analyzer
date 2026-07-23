"""Standalone F1 validation benchmark for the Python EWMA + Isolation Forest detector."""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import numpy as np
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]
ML_DIR = BACKEND_DIR / "ml"
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from anomaly_detector import HybridAnomalyDetector

_NORMAL_MEANS = {
    "api-gateway": (18.0, 7.0),
    "auth-service": (12.0, 4.5),
    "order-service": (34.0, 11.0),
    "payment-gateway": (62.0, 18.0),
    "inventory-db": (9.5, 3.2),
}


def _simulate_service_window(
    service: str,
    mode: str = "normal",
    count: int = 18,
    partial_ratio: float = 0.0,
) -> dict[str, float | int]:
    """Generate a realistic 1-second microservice window matching ServiceLogSimulator."""
    mean_lat, std_lat = _NORMAL_MEANS[service]
    errors = 0
    warns = 0
    latencies: list[float] = []

    for _ in range(count):
        is_cascade = False
        if mode == "db_pool_exhaustion" and service in (
            "inventory-db",
            "order-service",
            "api-gateway",
        ):
            is_cascade = random.random() >= partial_ratio
        elif mode == "payment_gateway_timeout" and service in (
            "payment-gateway",
            "order-service",
            "api-gateway",
        ):
            is_cascade = random.random() >= partial_ratio

        if is_cascade and random.random() < 0.72:
            errors += 1
            base = 2400.0 if mode == "db_pool_exhaustion" else 3500.0
            latencies.append(random.uniform(base, base + 2200.0))
        else:
            lat = max(1.5, random.gauss(mean_lat, std_lat))
            roll = random.random()
            if roll < 0.004:
                errors += 1
                lat *= 3.5
            elif roll < 0.025:
                warns += 1
                lat *= 2.1
            latencies.append(lat)

    latencies.sort()
    p95_idx = min(len(latencies) - 1, math.ceil(0.95 * len(latencies)) - 1)
    return {
        "events_per_sec": float(count),
        "event_count": count,
        "error_count": errors,
        "warn_count": warns,
        "error_rate": round(errors / count, 4),
        "avg_latency_ms": round(sum(latencies) / count, 2),
        "p95_latency_ms": round(latencies[p95_idx], 2),
    }


def _generate_labeled_windows(seed: int = 42) -> tuple[list[dict], list[int]]:
    """Generate labeled normal (0) and production-failure (1) 1-sec service windows."""
    random.seed(seed)
    np.random.seed(seed)

    windows: list[dict] = []
    labels: list[int] = []

    # 1. Warmup + noisy healthy windows (~8% transient jitter)
    for idx in range(220):
        for svc in ("inventory-db", "order-service", "api-gateway"):
            m = _simulate_service_window(svc, mode="normal", count=18)
            if idx > 40 and random.random() < 0.08:
                m["p95_latency_ms"] = round(random.uniform(135.0, 215.0), 2)
                m["warn_count"] = int(m["warn_count"]) + 2
            windows.append({"service": svc, "metrics": m})
            labels.append(0)

    # 2. DB pool exhaustion windows (including gradual ramp-in)
    for idx in range(90):
        partial = 0.55 if idx < 12 else 0.0
        for svc in ("inventory-db", "order-service", "api-gateway"):
            m = _simulate_service_window(
                svc, mode="db_pool_exhaustion", count=18, partial_ratio=partial
            )
            windows.append({"service": svc, "metrics": m})
            labels.append(1)

    # 3. Recovery healthy windows
    for _ in range(110):
        for svc in ("payment-gateway", "order-service", "api-gateway"):
            m = _simulate_service_window(svc, mode="normal", count=18)
            windows.append({"service": svc, "metrics": m})
            labels.append(0)

    # 4. Payment gateway timeout windows (including gradual onset)
    for idx in range(85):
        partial = 0.55 if idx < 10 else 0.0
        for svc in ("payment-gateway", "order-service", "api-gateway"):
            m = _simulate_service_window(
                svc, mode="payment_gateway_timeout", count=18, partial_ratio=partial
            )
            windows.append({"service": svc, "metrics": m})
            labels.append(1)

    # 5. Subtle brownout edge cases
    for _ in range(45):
        m = _simulate_service_window("order-service", mode="normal", count=18)
        degraded = random.random() < 0.45
        if degraded:
            m["error_count"] = 2
            m["error_rate"] = round(2 / 18, 4)
            m["p95_latency_ms"] = round(random.uniform(175.0, 360.0), 2)
        windows.append({"service": "order-service", "metrics": m})
        labels.append(1 if degraded else 0)

    return windows, labels


def run_f1_validation() -> dict:
    """Evaluate HybridAnomalyDetector on labeled test windows and report Macro F1."""
    windows, y_true = _generate_labeled_windows(seed=42)
    warmup_count = 90

    detector = HybridAnomalyDetector(ewma_alpha=0.20, contamination=0.04, random_state=42)
    baseline_features = [
        detector.extract_features(w["metrics"]) for w in windows[:warmup_count]
    ]
    detector.fit(baseline_features)

    for w in windows[:warmup_count]:
        detector.score_window(w["service"], w["metrics"], update_ewma=True)

    eval_true = y_true[warmup_count:]
    eval_pred = [
        1 if detector.score_window(w["service"], w["metrics"], update_ewma=True)["is_anomaly"] else 0
        for w in windows[warmup_count:]
    ]

    precision = float(precision_score(eval_true, eval_pred, average="macro", zero_division=0))
    recall = float(recall_score(eval_true, eval_pred, average="macro", zero_division=0))
    macro_f1 = float(f1_score(eval_true, eval_pred, average="macro", zero_division=0))
    cm = confusion_matrix(eval_true, eval_pred).tolist()
    report = classification_report(
        eval_true,
        eval_pred,
        target_names=["Normal", "Anomaly"],
        digits=4,
    )

    return {
        "total_eval_windows": len(eval_true),
        "normal_windows": int(sum(1 for y in eval_true if y == 0)),
        "anomaly_windows": int(sum(1 for y in eval_true if y == 1)),
        "macro_precision": round(precision, 4),
        "macro_recall": round(recall, 4),
        "macro_f1_score": round(macro_f1, 4),
        "confusion_matrix": cm,
        "report": report,
    }


if __name__ == "__main__":
    print("=" * 68)
    print("PulseTrace AI — Python Scikit-Learn EWMA + Isolation Forest F1")
    print("=" * 68)
    results = run_f1_validation()
    print(
        f"Evaluated Windows : {results['total_eval_windows']} "
        f"(Normal={results['normal_windows']}, Anomaly={results['anomaly_windows']})"
    )
    print(f"Macro Precision   : {results['macro_precision']:.4f}")
    print(f"Macro Recall      : {results['macro_recall']:.4f}")
    print(
        f"Macro F1-Score    : {results['macro_f1_score']:.4f} "
        f"({results['macro_f1_score'] * 100:.2f}%)"
    )
    print("-" * 68)
    print(results["report"])
    print("=" * 68)
