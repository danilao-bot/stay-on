import json
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Any, Protocol
from app.models import ALLOWED_TRANSITIONS, CallState, RISK_RANK

DEFAULT_IOCS: dict[str, list[str]] = {
    "callback_numbers": [],
    "account_refs": [],
    "claimed_orgs": [],
    "payment_rails": [],
    "urls": [],
    "crypto_addresses": [],
}

VALID_LABELS = {"victim", "monitor", "decoy"}


class SessionRepository(Protocol):
    """Repository interface for session state (SQLite locally, Postgres/Redis in multi-worker prod)."""

    def create_or_get(self, room: str, victim_phone: str = "", victim_call_sid: str = "") -> dict[str, Any]: ...
    def get(self, room: str) -> dict[str, Any] | None: ...
    def delete(self, room: str) -> bool: ...
    def list_sessions(self, limit: int = 20) -> list[dict[str, Any]]: ...
    def set_legs(self, room: str, monitor_sid: str | None = None, decoy_sid: str | None = None) -> None: ...
    def set_participant_joined(self, room: str, label: str, joined: bool, call_sid: str | None = None) -> None: ...
    def set_pending_swap(self, room: str, pending: bool) -> None: ...
    def transition(self, room: str, target: CallState) -> tuple[bool, str]: ...
    def update_risk(self, room: str, risk: str, tactic: str, quote: str) -> None: ...
    def mark_alerted_if_needed(self, room: str, risk: str, tactic: str, quote: str) -> bool: ...
    def append_transcript(self, room: str, speaker: str, text: str) -> None: ...
    def merge_iocs(self, room: str, delta: dict[str, list[str]]) -> dict[str, list[str]]: ...


class SessionStore:
    """Thread-safe SQLite SessionRepository with atomic BEGIN IMMEDIATE transactions."""

    def __init__(self, db_path: str = "stayon.db") -> None:
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False, isolation_level=None)
        self._conn.row_factory = sqlite3.Row
        self._init_db()

    def _init_db(self) -> None:
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                self._conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS sessions (
                        room TEXT PRIMARY KEY,
                        state TEXT NOT NULL,
                        victim_phone TEXT NOT NULL DEFAULT '',
                        victim_call_sid TEXT NOT NULL DEFAULT '',
                        monitor_sid TEXT,
                        decoy_sid TEXT,
                        victim_joined INTEGER NOT NULL DEFAULT 0,
                        monitor_joined INTEGER NOT NULL DEFAULT 0,
                        decoy_joined INTEGER NOT NULL DEFAULT 0,
                        pending_swap INTEGER NOT NULL DEFAULT 0,
                        alerted INTEGER NOT NULL DEFAULT 0,
                        max_risk TEXT NOT NULL DEFAULT 'low',
                        last_tactic TEXT NOT NULL DEFAULT 'none',
                        last_quote TEXT NOT NULL DEFAULT '',
                        transcript_json TEXT NOT NULL DEFAULT '[]',
                        iocs_json TEXT NOT NULL DEFAULT '{}',
                        updated_at TEXT NOT NULL
                    )
                    """
                )
                for col in ("victim_joined", "monitor_joined", "decoy_joined", "pending_swap"):
                    try:
                        self._conn.execute(f"ALTER TABLE sessions ADD COLUMN {col} INTEGER NOT NULL DEFAULT 0")
                    except sqlite3.OperationalError:
                        pass
                self._conn.execute("COMMIT")
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def create_or_get(self, room: str, victim_phone: str = "", victim_call_sid: str = "") -> dict[str, Any]:
        """Return existing session or initialize a new MONITORING session."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._conn.execute("SELECT * FROM sessions WHERE room = ?", (room,)).fetchone()
                if row is None:
                    self._conn.execute(
                        """
                        INSERT INTO sessions (room, state, victim_phone, victim_call_sid, iocs_json, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (room, CallState.MONITORING.value, victim_phone, victim_call_sid, json.dumps(DEFAULT_IOCS), now),
                    )
                    row = self._conn.execute("SELECT * FROM sessions WHERE room = ?", (room,)).fetchone()
                self._conn.execute("COMMIT")
                return self._row_to_dict(row)
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def get(self, room: str) -> dict[str, Any] | None:
        """Fetch a session snapshot by room ID."""
        with self._lock:
            row = self._conn.execute("SELECT * FROM sessions WHERE room = ?", (room,)).fetchone()
            return self._row_to_dict(row) if row else None

    def delete(self, room: str) -> bool:
        """Permanently delete a session and its transcript/IOCs (user data deletion)."""
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                cur = self._conn.execute("DELETE FROM sessions WHERE room = ?", (room,))
                self._conn.execute("COMMIT")
                return cur.rowcount > 0
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def list_sessions(self, limit: int = 20) -> list[dict[str, Any]]:
        """Return recent sessions ordered by last update descending."""
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM sessions ORDER BY updated_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [self._row_to_dict(r) for r in rows]

    def set_legs(self, room: str, monitor_sid: str | None = None, decoy_sid: str | None = None) -> None:
        """Persist Twilio CallSids for monitor and decoy conference legs."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                self._conn.execute(
                    """
                    UPDATE sessions
                    SET monitor_sid = COALESCE(?, monitor_sid),
                        decoy_sid = COALESCE(?, decoy_sid),
                        updated_at = ?
                    WHERE room = ?
                    """,
                    (monitor_sid, decoy_sid, now, room),
                )
                self._conn.execute("COMMIT")
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def set_participant_joined(
        self, room: str, label: str, joined: bool, call_sid: str | None = None
    ) -> None:
        """Track conference participant join/leave state and CallSid by label."""
        if label not in VALID_LABELS:
            return
        now = datetime.now(timezone.utc).isoformat()
        joined_col = f"{label}_joined"
        sid_col = "victim_call_sid" if label == "victim" else f"{label}_sid"
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                if call_sid and joined:
                    self._conn.execute(
                        f"UPDATE sessions SET {joined_col} = ?, {sid_col} = ?, updated_at = ? WHERE room = ?",
                        (1, call_sid, now, room),
                    )
                else:
                    self._conn.execute(
                        f"UPDATE sessions SET {joined_col} = ?, updated_at = ? WHERE room = ?",
                        (1 if joined else 0, now, room),
                    )
                self._conn.execute("COMMIT")
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def set_pending_swap(self, room: str, pending: bool) -> None:
        """Record or clear a queued decoy swap awaiting participant join."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                self._conn.execute(
                    "UPDATE sessions SET pending_swap = ?, updated_at = ? WHERE room = ?",
                    (1 if pending else 0, now, room),
                )
                self._conn.execute("COMMIT")
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def transition(self, room: str, target: CallState) -> tuple[bool, str]:
        """Enforce forward-only state transitions atomically."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._conn.execute("SELECT state FROM sessions WHERE room = ?", (room,)).fetchone()
                if row is None:
                    self._conn.execute("COMMIT")
                    return False, "unknown_room"
                current = CallState(row["state"])
                if current == target:
                    self._conn.execute("COMMIT")
                    return True, current.value
                if target not in ALLOWED_TRANSITIONS[current]:
                    self._conn.execute("COMMIT")
                    return False, current.value
                self._conn.execute(
                    "UPDATE sessions SET state = ?, updated_at = ? WHERE room = ?",
                    (target.value, now, room),
                )
                self._conn.execute("COMMIT")
                return True, target.value
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def update_risk(self, room: str, risk: str, tactic: str, quote: str) -> None:
        """Monotonically escalate max_risk and record the latest non-empty tactic/quote."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._conn.execute("SELECT max_risk FROM sessions WHERE room = ?", (room,)).fetchone()
                if row is not None:
                    current_rank = RISK_RANK.get(row["max_risk"], 0)
                    new_rank = RISK_RANK.get(risk, 0)
                    if new_rank >= current_rank:
                        self._conn.execute(
                            """
                            UPDATE sessions
                            SET max_risk = ?, last_tactic = ?, last_quote = ?, updated_at = ?
                            WHERE room = ?
                            """,
                            (risk, tactic, quote, now, room),
                        )
                self._conn.execute("COMMIT")
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def mark_alerted_if_needed(self, room: str, risk: str, tactic: str, quote: str) -> bool:
        """Idempotently mark session as alerted; returns True only on the first alert."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._conn.execute("SELECT alerted, state FROM sessions WHERE room = ?", (room,)).fetchone()
                if row is None or row["alerted"]:
                    self._conn.execute("COMMIT")
                    return False
                next_state = CallState.ALERTED.value if row["state"] == CallState.MONITORING.value else row["state"]
                self._conn.execute(
                    """
                    UPDATE sessions
                    SET alerted = 1, state = ?, max_risk = ?, last_tactic = ?, last_quote = ?, updated_at = ?
                    WHERE room = ?
                    """,
                    (next_state, risk, tactic, quote, now, room),
                )
                self._conn.execute("COMMIT")
                return True
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def append_transcript(self, room: str, speaker: str, text: str) -> None:
        """Append a transcript utterance, keeping the latest 100 entries."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._conn.execute("SELECT transcript_json FROM sessions WHERE room = ?", (room,)).fetchone()
                if row is not None:
                    items = json.loads(row["transcript_json"])
                    items.append({"ts": now, "speaker": speaker, "text": text})
                    self._conn.execute(
                        "UPDATE sessions SET transcript_json = ?, updated_at = ? WHERE room = ?",
                        (json.dumps(items[-100:]), now, room),
                    )
                self._conn.execute("COMMIT")
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    def merge_iocs(self, room: str, delta: dict[str, list[str]]) -> dict[str, list[str]]:
        """Merge new deterministic IOCs into existing sorted unique buckets."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute("BEGIN IMMEDIATE")
            try:
                row = self._conn.execute("SELECT iocs_json FROM sessions WHERE room = ?", (room,)).fetchone()
                if row is None:
                    self._conn.execute("COMMIT")
                    return {}
                current = json.loads(row["iocs_json"])
                for key, vals in delta.items():
                    bucket = set(current.get(key, []))
                    bucket.update(v for v in vals if v)
                    current[key] = sorted(bucket)
                self._conn.execute(
                    "UPDATE sessions SET iocs_json = ?, updated_at = ? WHERE room = ?",
                    (json.dumps(current), now, room),
                )
                self._conn.execute("COMMIT")
                return current
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        for flag in ("alerted", "victim_joined", "monitor_joined", "decoy_joined", "pending_swap"):
            d[flag] = bool(d.get(flag, 0))
        d["transcript"] = json.loads(d.pop("transcript_json"))
        raw_iocs = json.loads(d.pop("iocs_json"))
        for k, default_val in DEFAULT_IOCS.items():
            raw_iocs.setdefault(k, list(default_val))
        d["iocs"] = raw_iocs
        return d
