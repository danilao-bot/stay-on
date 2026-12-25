# StayOn — Real-Time Telephony Fraud Guardian

A real-time three-way call guardian built on Twilio that joins suspicious phone calls silently (`muted=true`), flags social-engineering pressure via a dual-layer `max(rule_floor, llm_risk)` safety gate, texts a calm alert, and swaps in an AI decoy (`*9` or web/SMS trigger) to stall scammers and extract IOCs.

- **Track:** Track 1 — Voice AI Agent (Twilio Voice AI Hackathon)
- **License:** [MIT](LICENSE)
