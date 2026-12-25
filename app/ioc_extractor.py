import re

PHONE_RE = re.compile(r"(?:\+?\d[\d\s\-().]{7,}\d)")
ACCT_RE = re.compile(r"\b(?:TX-\d+|ACCT-\d+|IBAN[A-Z0-9]+|ending in \d{4})\b", re.IGNORECASE)
ORG_RE = re.compile(
    r"\b(Chase|PayPal|Microsoft|IRS|DHL|Federal Fraud|Mobile Carrier|Treasury)\b",
    re.IGNORECASE,
)
RAIL_RE = re.compile(r"\b(Zelle|Venmo|Bitcoin|Gift Card|Wire|Cash App)\b", re.IGNORECASE)


def extract_iocs(text: str) -> dict[str, list[str]]:
    """Extract callback numbers, account references, claimed organizations, and payment rails."""
    return {
        "callback_numbers": sorted(set(m.group(0).strip() for m in PHONE_RE.finditer(text))),
        "account_refs": sorted(set(m.group(0).strip() for m in ACCT_RE.finditer(text))),
        "claimed_orgs": sorted(set(m.group(0).title() for m in ORG_RE.finditer(text))),
        "payment_rails": sorted(set(m.group(0).title() for m in RAIL_RE.finditer(text))),
    }
