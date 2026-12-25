import asyncio
import json
import statistics
import time
from pathlib import Path
from app.risk_engine import evaluate_risk


async def run_suite(enable_llm: bool) -> dict[str, float | int]:
    """Run all 48 FBI/FTC-categorized cases under a given mode and return summary metrics."""
    cases_path = Path(__file__).with_name("cases_48.json")
    cases = json.loads(cases_path.read_text(encoding="utf-8"))

    scam_caught = 0
    scam_total = 0
    legit_flagged = 0
    legit_total = 0
    latencies_ms: list[float] = []

    for c in cases:
        t0 = time.perf_counter()
        verdict = await evaluate_risk(c["transcript"], enable_llm=enable_llm)
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        flagged = verdict.final_risk == "high"
        if c["label"] == "scam":
            scam_total += 1
            if flagged:
                scam_caught += 1
        else:
            legit_total += 1
            if flagged:
                legit_flagged += 1

    return {
        "scam_caught": scam_caught,
        "scam_total": scam_total,
        "legit_flagged": legit_flagged,
        "legit_total": legit_total,
        "median_s": statistics.median(latencies_ms) / 1000.0,
    }


async def main() -> None:
    """Print Rules Alone vs. Rules + Gemini benchmark table."""
    for mode, enable_llm in [("Rules Alone", False), ("Rules + Gemini", True)]:
        m = await run_suite(enable_llm=enable_llm)
        recall = 100 * m["scam_caught"] / max(1, m["scam_total"])
        fpr = 100 * m["legit_flagged"] / max(1, m["legit_total"])
        print(
            f"{mode:15s} | Recall: {m['scam_caught']}/{m['scam_total']} ({recall:.1f}%) | "
            f"False Alarms: {m['legit_flagged']}/{m['legit_total']} ({fpr:.1f}%) | "
            f"Median Latency: {m['median_s']:.3f}s"
        )


if __name__ == "__main__":
    asyncio.run(main())
