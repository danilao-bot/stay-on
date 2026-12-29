import threading
import time
from collections import defaultdict, deque


class SlidingWindowLimiter:
    """Thread-safe in-memory sliding-window rate limiter and third-party API budget tracker."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._provider_counts: dict[str, int] = defaultdict(int)

    def allow_request(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        """Check and record a request; returns (allowed, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - q[0])))
                return False, retry_after
            q.append(now)
            return True, 0

    def allow_provider_call(self, provider: str, max_per_hour: int) -> bool:
        """Enforce hourly third-party API budget (OpenRouter / Deepgram / Twilio)."""
        ok, _ = self.allow_request(f"provider:{provider}", max_per_hour, 3600)
        if ok:
            with self._lock:
                self._provider_counts[provider] += 1
        return ok

    def snapshot(self) -> dict[str, int]:
        """Return cumulative provider call counts for observability."""
        with self._lock:
            return dict(self._provider_counts)


rate_limiter = SlidingWindowLimiter()
