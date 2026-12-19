import re
from decimal import Decimal, InvalidOperation

_WHITESPACE_RE = re.compile(r"\s+")
_LEADING_BULLET_RE = re.compile(r"^[\s•·▪▸\-*–—]+")
_TRAILING_PUNCT_RE = re.compile(r"[.,;:!?\s]+$")
_INDIAN_PIN_RE = re.compile(r"\b[1-9]\d{5}\b")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_CANDIDATE_RE = re.compile(r"(?:\+?\d[\d\s\-()]{6,}\d)")
_PANEL_TAG_RE = re.compile(r"^[A-Za-z]\d{1,3}(?:_v\d+)?\s*[-–—]\s*(?:FRONT|BACK)$", re.IGNORECASE)

_NET_QTY_RE = re.compile(
    r"(?P<val>\d+(?:\.\d+)?)\s*(?P<unit>ml|millilitres?|milliliters?|l|litres?|liters?|kg|kgs|kilograms?|g|gm|gms|grams?)\b",
    re.IGNORECASE,
)

_UNIT_CANONICAL_MAP: dict[str, str] = {
    "ml": "ml",
    "milliliter": "ml",
    "milliliters": "ml",
    "millilitre": "ml",
    "millilitres": "ml",
    "l": "l",
    "liter": "l",
    "liters": "l",
    "litre": "l",
    "litres": "l",
    "g": "g",
    "gm": "g",
    "gms": "g",
    "gram": "g",
    "grams": "g",
    "kg": "kg",
    "kgs": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
}

_UNIT_FAMILY_MAP: dict[str, str] = {
    "ml": "liquid",
    "l": "liquid",
    "g": "mass",
    "kg": "mass",
}

_MRP_VALID_RE = re.compile(
    r"^(?:MRP\s*(?:Rs\.?|₹)\s*|₹\s*)(?P<amount>\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*/-)?$",
    re.IGNORECASE,
)
_MRP_TRAILING_NOTE_RE = re.compile(r"\s*\(?\s*inclusive\s+of\s+all\s+taxes\s*\)?\s*$", re.IGNORECASE)
_MRP_NUMBER_RE = re.compile(r"(?P<amount>\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)")

_MONTH_NAME_MAP: dict[str, int] = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}

_NUMERIC_DATE_RE = re.compile(r"(?<!\d)(?P<month>\d{1,2})\s*[/\-.]\s*(?P<year>\d{4}|\d{2})(?!\d)")
_TEXT_DATE_RE = re.compile(
    r"\b(?P<month>[A-Za-z]{3,9})[\s\-.,']+?(?P<year>\d{4}|\d{2})\b",
    re.IGNORECASE,
)


def normalize_whitespace(text: str) -> str:
    return _WHITESPACE_RE.sub(" ", text).strip()


def normalize_for_compare(text: str) -> str:
    cleaned = normalize_whitespace(text).lower()
    return _TRAILING_PUNCT_RE.sub("", cleaned)


def levenshtein_distance(a: str, b: str) -> int:
    """Compute Levenshtein edit distance between two strings."""
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    if len(a) < len(b):
        a, b = b, a

    previous = list(range(len(b) + 1))
    for i, char_a in enumerate(a, start=1):
        current = [i]
        for j, char_b in enumerate(b, start=1):
            cost = 0 if char_a == char_b else 1
            current.append(
                min(
                    previous[j] + 1,      # deletion
                    current[j - 1] + 1,   # insertion
                    previous[j - 1] + cost,  # substitution
                )
            )
        previous = current
    return previous[-1]


def parse_net_quantity(raw: str | None) -> tuple[Decimal, str] | None:
    """Parse net quantity string into (Decimal value, canonical unit) or None."""
    if not raw:
        return None
    cleaned = normalize_whitespace(raw)
    match = _NET_QTY_RE.search(cleaned)
    if not match:
        return None
    raw_unit = match.group("unit").lower()
    canonical_unit = _UNIT_CANONICAL_MAP.get(raw_unit)
    if canonical_unit is None:
        return None
    try:
        value = Decimal(match.group("val"))
    except InvalidOperation:
        return None
    return value, canonical_unit


def unit_family(unit: str) -> str | None:
    return _UNIT_FAMILY_MAP.get(unit.lower())


def format_decimal_clean(value: Decimal) -> str:
    normalized = value.normalize()
    text = format(normalized, "f")
    return text


def parse_mrp(raw: str | None) -> tuple[bool, Decimal | None]:
    """Validate MRP format and parse its numeric value.

    Returns (format_valid, amount). Valid formats:
    'MRP Rs X', 'MRP Rs. X', 'MRP ₹X', or '₹X' (optional trailing '/-' and decimal places).
    """
    if not raw:
        return False, None
    cleaned = normalize_whitespace(raw)
    cleaned = _MRP_TRAILING_NOTE_RE.sub("", cleaned).strip()
    cleaned = cleaned.rstrip(".,;:").strip()

    valid_match = _MRP_VALID_RE.match(cleaned)
    if valid_match:
        amount_str = valid_match.group("amount").replace(",", "")
        try:
            return True, Decimal(amount_str)
        except InvalidOperation:
            return False, None

    num_match = _MRP_NUMBER_RE.search(cleaned)
    if num_match:
        try:
            return False, Decimal(num_match.group("amount").replace(",", ""))
        except InvalidOperation:
            return False, None
    return False, None


def parse_month_year(raw: str | None) -> tuple[int, int] | None:
    """Parse month and year from MM/YYYY, MM-YYYY, MM.YYYY, MM/YY, or Mon YYYY."""
    if not raw:
        return None
    cleaned = normalize_whitespace(raw)

    num_match = _NUMERIC_DATE_RE.search(cleaned)
    if num_match:
        month = int(num_match.group("month"))
        year = int(num_match.group("year"))
        if year < 100:
            year += 2000
        if 1 <= month <= 12 and 1900 <= year <= 2200:
            return (year, month)

    text_match = _TEXT_DATE_RE.search(cleaned)
    if text_match:
        month = _MONTH_NAME_MAP.get(text_match.group("month").lower())
        year = int(text_match.group("year"))
        if year < 100:
            year += 2000
        if month is not None and 1900 <= year <= 2200:
            return (year, month)

    return None


def extract_indian_pin(text: str | None) -> str | None:
    if not text:
        return None
    match = _INDIAN_PIN_RE.search(text)
    return match.group(0) if match else None


def _split_top_level(text: str, delimiters: set[str]) -> list[str]:
    parts: list[str] = []
    current: list[str] = []
    depth = 0
    for ch in text:
        if ch == "(":
            depth += 1
            current.append(ch)
        elif ch == ")":
            depth = max(0, depth - 1)
            current.append(ch)
        elif ch in delimiters and depth == 0:
            piece = "".join(current).strip()
            if piece:
                parts.append(piece)
            current = []
        else:
            current.append(ch)
    tail = "".join(current).strip()
    if tail:
        parts.append(tail)
    return parts


def parse_ingredient_list(raw_items: list[str] | str | None) -> list[str]:
    """Parse ingredient list into clean individual ingredient strings."""
    if raw_items is None:
        return []
    sources = [raw_items] if isinstance(raw_items, str) else list(raw_items)
    result: list[str] = []
    for item in sources:
        if not item:
            continue
        cleaned_item = _LEADING_BULLET_RE.sub("", normalize_whitespace(item))
        # Strip leading "INGREDIENTS:" label if accidentally included.
        cleaned_item = re.sub(r"^ingredients?\s*:\s*", "", cleaned_item, flags=re.IGNORECASE)
        for piece in _split_top_level(cleaned_item, {",", ";"}):
            trimmed = piece.strip().rstrip(".").strip()
            if trimmed:
                result.append(trimmed)
    return result


def normalize_ingredient(name: str) -> str:
    cleaned = normalize_whitespace(name).lower().rstrip(".")
    cleaned = re.sub(r"\(\s+", "(", cleaned)
    cleaned = re.sub(r"\s+\)", ")", cleaned)
    return cleaned


def normalize_claim(text: str) -> str:
    cleaned = _LEADING_BULLET_RE.sub("", normalize_whitespace(text))
    cleaned = cleaned.strip("\"'“”‘’")
    cleaned = _TRAILING_PUNCT_RE.sub("", cleaned)
    return cleaned.lower()


def has_email(text: str | None) -> bool:
    return bool(text and _EMAIL_RE.search(text))


def has_phone(text: str | None) -> bool:
    if not text:
        return False
    for match in _PHONE_CANDIDATE_RE.finditer(text):
        digits = re.sub(r"\D", "", match.group(0))
        if len(digits) >= 7:
            return True
    return False


def is_panel_tag_noise(text: str) -> bool:
    return bool(_PANEL_TAG_RE.match(normalize_whitespace(text)))
