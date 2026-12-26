import re

# Match real NANP / E.164 phone numbers (and explicit +1-555-XXXX test numbers);
# exclude dates (YYYY-MM-DD), dollar amounts ($3999), and short codes (123456).
PHONE_RE = re.compile(
    r"(?<!\$)(?<!\d)"
    r"(?:\+1[-.\s]?(?:\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|555[-.\s]\d{4})"
    r"|\+\d{1,3}[-.\s]?(?:\(?\d{2,4}\)?[-.\s]?){2,3}\d{3,4}"
    r"|(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4})"
    r"(?!\d)"
)
DATE_LIKE_RE = re.compile(r"^\d{4}[-/]\d{2}[-/]\d{2}$")

ACCT_RE = re.compile(r"\b(?:TX-\d+|ACCT-\d+|IBAN[A-Z0-9]+|ending in \d{4})\b", re.IGNORECASE)
ORG_RE = re.compile(
    r"\b(Chase|PayPal|Microsoft|IRS|DHL|Federal Fraud|Mobile Carrier|Treasury)\b",
    re.IGNORECASE,
)
RAIL_RE = re.compile(r"\b(Zelle|Venmo|Bitcoin|Gift Card|Wire|Cash App)\b", re.IGNORECASE)
URL_RE = re.compile(r"\b(?:https?://[^\s<>\"']+|(?:[a-z0-9-]+\.)+(?:com|org|net|io|co|us|info)(?:/[^\s<>\"']*)?)\b", re.IGNORECASE)
CRYPTO_RE = re.compile(r"\b(?:bc1[a-z0-9]{25,59}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40})\b")


def extract_iocs(text: str) -> dict[str, list[str]]:
    """Extract deterministic IOCs without false-matching dates, dollar amounts, or short codes."""
    phones: set[str] = set()
    for m in PHONE_RE.finditer(text):
        cand = m.group(0).strip()
        digits = re.sub(r"\D", "", cand)
        is_555_test = cand.startswith("+1") and "555" in digits and len(digits) == 8
        if DATE_LIKE_RE.match(cand) or (not is_555_test and not (10 <= len(digits) <= 15)):
            continue
        phones.add(cand)

    return {
        "callback_numbers": sorted(phones),
        "account_refs": sorted(set(m.group(0).strip() for m in ACCT_RE.finditer(text))),
        "claimed_orgs": sorted(set(m.group(0).title() for m in ORG_RE.finditer(text))),
        "payment_rails": sorted(set(m.group(0).title() for m in RAIL_RE.finditer(text))),
        "urls": sorted(set(m.group(0).rstrip(".,;)") for m in URL_RE.finditer(text))),
        "crypto_addresses": sorted(set(m.group(0) for m in CRYPTO_RE.finditer(text))),
    }
