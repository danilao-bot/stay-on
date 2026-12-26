export type CallState = "MONITORING" | "ALERTED" | "DECOY_ACTIVE" | "COMPLETED";

export type RiskLevel = "low" | "medium" | "high";

export interface IOCRecord {
  callback_numbers: string[];
  account_refs: string[];
  claimed_orgs: string[];
  payment_rails: string[];
  urls: string[];
  crypto_addresses: string[];
}

export interface TranscriptLine {
  ts: string;
  speaker: "caller" | "scammer" | "decoy" | "system";
  text: string;
}

export interface Session {
  room: string;
  state: CallState;
  victim_phone: string;
  victim_call_sid: string;
  monitor_sid: string | null;
  decoy_sid: string | null;
  alerted: boolean;
  max_risk: RiskLevel;
  last_tactic: string;
  last_quote: string;
  transcript: TranscriptLine[];
  iocs: IOCRecord;
  updated_at: string;
}

export interface Scenario {
  id: string;
  label: "scam" | "legit";
  category: string;
  transcript: string;
}
