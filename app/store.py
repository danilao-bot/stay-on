import json
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Any
from app.models import ALLOWED_TRANSITIONS, CallState, RISK_RANK


class SessionStore:
    """Thread-safe SQLite store (swap for Postgres/Redis in multi-worker production)."""

    def __init__(self, db_path: str = "stayon.db") -> None:
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_db()

    def _init_db(self) -> None:
        with self._lock:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    room TEXT PRIMARY KEY,
                    state TEXT NOT NULL,
                    victim_phone TEXT NOT NULL DEFAULT '',
                    victim_call_sid TEXT NOT NULL DEFAULT '',
                    monitor_sid TEXT,
                    decoy_sid TEXT,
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
            self._conn.commit()

    def create_or_get(self, room: str, victim_phone: str = "", victim_call_sid: str = "") -> dict[str, Any]:
        """Return existing session or initialize a new MONITORING session."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            row = self._conn.execute("SELECT * FROM sessions WHERE room = ?", (room,)).fetchone()
            if row is None:
                default_iocs = {
                    "callback_numbers": [],
                    "account_refs": [],
                    "claimed_orgs": [],
                    "payment_rails": [],
                }
                self._conn.execute(
                    """
                    INSERT INTO sessions (room, state, victim_phone, victim_call_sid, iocs_json, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (room, CallState.MONITORING.value, victim_phone, victim_call_sid, json.dumps(default_iocs), now),
                )
                self._conn.commit()
                row = self._conn.execute("SELECT * FROM sessions WHERE room = ?", (room,)).fetchone()
            return self._row_to_dict(row)

    def get(self, room: str) -> dict[str, Any] | None:
        """Fetch a session snapshot by room ID."""
        with self._lock:
            row = self._conn.execute("SELECT * FROM sessions WHERE room = ?", (room,)).fetchone()
            return self._row_to_dict(row) if row else None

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
            self._conn.commit()

    def transition(self, room: str, target: CallState) -> tuple[bool, str]:
        """Enforce forward-only state transitions."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            row = self._conn.execute("SELECT state FROM sessions WHERE room = ?", (room,)).fetchone()
            if row is None:
                return False, "unknown_room"
            current = CallState(row["state"])
            if current == target:
                return True, current.value
            if target not in ALLOWED_TRANSITIONS[current]:
                return False, current.value
            self._conn.execute(
                "UPDATE sessions SET state = ?, updated_at = ? WHERE room = ?",
                (target.value, now, room),
            )
            self._conn.commit()
            return True, target.value

    def update_risk(self, room: str, risk: str, tactic: str, quote: str) -> None:
        """Monotonically escalate max_risk and record the latest non-empty tactic/quote."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            row = self._conn.execute("SELECT max_risk FROM sessions WHERE room = ?", (room,)).fetchone()
            if row is None:
                return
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
                self._conn.commit()

    def mark_alerted_if_needed(self, room: str, risk: str, tactic: str, quote: str) -> bool:
        """Idempotently mark session as alerted; returns True only on the first alert."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            row = self._conn.execute("SELECT alerted, state FROM sessions WHERE room = ?", (room,)).fetchone()
            if row is None or row["alerted"]:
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
            self._conn.commit()
            return True

    def append_transcript(self, room: str, speaker: str, text: str) -> None:
        """Append a transcript utterance, keeping the latest 100 entries."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            row = self._conn.execute("SELECT transcript_json FROM sessions WHERE room = ?", (room,)).fetchone()
            if row is None:
                return
            items = json.loads(row["transcript_json"])
            items.append({"ts": now, "speaker": speaker, "text": text})
            self._conn.execute(
                "UPDATE sessions SET transcript_json = ?, updated_at = ? WHERE room = ?",
                (json.dumps(items[-100:]), now, room),
            )
            self._conn.commit()

    def merge_iocs(self, room: str, delta: dict[str, list[str]]) -> dict[str, list[str]]:
        """Merge new IOCs into existing sorted unique buckets."""
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            row = self._conn.execute("SELECT iocs_json FROM sessions WHERE room = ?", (room,)).fetchone()
            if row is None:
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
            self._conn.commit()
            return current

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        d["alerted"] = bool(d["alerted"])
        d["transcript"] = json.loads(d.pop("transcript_json"))
        d["iocs"] = json.loads(d.pop("iocs_json"))
        return d
