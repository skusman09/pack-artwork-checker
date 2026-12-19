import io
import re
import statistics
import threading
from typing import Any

from PIL import Image

from app.checker.models import PanelLocation
from app.checker.normalizers import levenshtein_distance, normalize_whitespace
from app.checker.schemas import OcrMetrics, OcrToken

_OCR_INSTANCE: Any = None
_OCR_LOCK = threading.Lock()

_STOP_HEADING_KEYWORDS = (
    "CAUTION",
    "CAUTIONS",
    "WARNING",
    "WARNINGS",
    "STORAGE",
    "NET QTY",
    "NET QUANTITY",
    "NET WT",
    "NET VOL",
    "MRP",
    "BATCH NO",
    "BATCH",
    "MFG DATE",
    "MFG.",
    "MFD",
    "USE BEFORE",
    "EXPIRY",
    "EXP.",
    "MANUFACTURED",
    "MARKETED BY",
    "CUSTOMER CARE",
    "DIRECTIONS",
    "HOW TO USE",
)
_FUZZY_HEADING_WORDS = ("INGREDIENTS", "CAUTION", "CAUTIONS", "DIRECTIONS", "WARNINGS")
_MRP_TOKEN_RE = re.compile(r"\bmrp\b", re.IGNORECASE)
_PRICE_TOKEN_RE = re.compile(r"(?:₹|\brs\.?\s*\d)", re.IGNORECASE)
_NET_QTY_LABEL_RE = re.compile(r"\bnet\s*(?:qty|quantity|wt|weight|vol|volume)\b", re.IGNORECASE)
_QTY_VALUE_RE = re.compile(r"\d+(?:\.\d+)?\s*(?:ml|l|g|gm|gms|kg)\b", re.IGNORECASE)


def _get_ocr_engine() -> Any:
    global _OCR_INSTANCE
    if _OCR_INSTANCE is None:
        with _OCR_LOCK:
            if _OCR_INSTANCE is None:
                from rapidocr_onnxruntime import RapidOCR

                _OCR_INSTANCE = RapidOCR()
    return _OCR_INSTANCE


def _classify_panel(center_x: float, width: int, height: int) -> PanelLocation:
    if width > height * 1.1:
        return PanelLocation.FRONT if center_x < width * 0.5 else PanelLocation.BACK
    return PanelLocation.UNKNOWN


def _matches_fuzzy_heading(text: str, target: str) -> bool:
    alpha = re.sub(r"[^A-Za-z]", "", text).upper()
    if len(alpha) < 5 or len(alpha) > len(target) + 2:
        return False
    return levenshtein_distance(alpha, target) <= 2


def _is_ingredients_heading(token_text: str) -> bool:
    cleaned = normalize_whitespace(token_text).rstrip(":").upper()
    if cleaned.startswith("INGREDIENT"):
        return True
    first_word = cleaned.split(" ", 1)[0]
    return _matches_fuzzy_heading(first_word, "INGREDIENTS")


def _is_stop_heading(token_text: str) -> bool:
    cleaned = normalize_whitespace(token_text).upper()
    if any(cleaned.startswith(keyword) for keyword in _STOP_HEADING_KEYWORDS):
        return True
    first_word = cleaned.rstrip(":").split(" ", 1)[0]
    return any(_matches_fuzzy_heading(first_word, kw) for kw in _FUZZY_HEADING_WORDS if kw != "INGREDIENTS")


def _select_declaration_tokens(tokens: list[OcrToken]) -> list[OcrToken]:
    back_tokens = [t for t in tokens if t.panel == PanelLocation.BACK]
    return back_tokens if back_tokens else tokens


def extract_ingredients_block_tokens(tokens: list[OcrToken]) -> list[OcrToken]:
    """Return OCR tokens situated below the INGREDIENTS heading and before the next heading."""
    ordered = sorted(tokens, key=lambda t: (t.center_y, t.center_x))
    heading_idx: int | None = None
    for idx, tok in enumerate(ordered):
        if _is_ingredients_heading(tok.text):
            heading_idx = idx
            break
    if heading_idx is None:
        return []

    heading_tok = ordered[heading_idx]
    block: list[OcrToken] = []
    for tok in ordered[heading_idx + 1 :]:
        if tok.center_y <= heading_tok.center_y + heading_tok.height_px * 0.45:
            continue
        if _is_stop_heading(tok.text):
            break
        if tok.text.strip():
            block.append(tok)
    return block


def _compute_ingredients_height(tokens: list[OcrToken]) -> float | None:
    block = extract_ingredients_block_tokens(tokens)
    candidate_heights = [tok.height_px for tok in block if len(tok.text.strip()) >= 3 and tok.height_px > 0]
    if not candidate_heights:
        return None
    return round(float(statistics.median(candidate_heights)), 2)


def _compute_mrp_height(tokens: list[OcrToken]) -> float | None:
    ordered = sorted(tokens, key=lambda t: (t.center_y, t.center_x))
    mrp_tokens = [t for t in ordered if _MRP_TOKEN_RE.search(t.text)]
    if mrp_tokens:
        # Exclude pure "inclusive of all taxes" fragments if any matched accidentally.
        primary = [t for t in mrp_tokens if "inclusive" not in t.text.lower() or _PRICE_TOKEN_RE.search(t.text)]
        pool = primary if primary else mrp_tokens
        return round(float(max(t.height_px for t in pool)), 2)

    price_tokens = [t for t in ordered if _PRICE_TOKEN_RE.search(t.text) and "inclusive" not in t.text.lower()]
    if price_tokens:
        return round(float(max(t.height_px for t in price_tokens)), 2)
    return None


def _compute_net_qty_height(decl_tokens: list[OcrToken], all_tokens: list[OcrToken]) -> float | None:
    label_tokens = [t for t in decl_tokens if _NET_QTY_LABEL_RE.search(t.text)]
    if label_tokens:
        label_tok = label_tokens[0]
        # Prefer box that contains both the label and numeric quantity, otherwise inspect same-line neighbor.
        if _QTY_VALUE_RE.search(label_tok.text):
            return round(float(label_tok.height_px), 2)
        same_line = [
            t
            for t in decl_tokens
            if t is not label_tok
            and abs(t.center_y - label_tok.center_y) <= max(label_tok.height_px, t.height_px) * 0.8
            and _QTY_VALUE_RE.search(t.text)
        ]
        if same_line:
            return round(float(max(t.height_px for t in same_line)), 2)
        return round(float(label_tok.height_px), 2)

    # Fallback: standalone net quantity value on the front panel if back declaration absent.
    front_qty = [
        t
        for t in all_tokens
        if t.panel == PanelLocation.FRONT
        and _QTY_VALUE_RE.fullmatch(normalize_whitespace(t.text))
    ]
    if front_qty:
        return round(float(max(t.height_px for t in front_qty)), 2)
    return None


def _join_panel_text(tokens: list[OcrToken], panel: PanelLocation) -> str:
    subset = [t for t in tokens if t.panel == panel]
    subset.sort(key=lambda t: (round(t.center_y / 10.0), t.center_x))
    return "\n".join(t.text for t in subset)


def extract_ocr_metrics_from_tokens(
    image_width: int,
    image_height: int,
    raw_tokens: list[OcrToken],
) -> OcrMetrics:
    """Compute panel attribution, spatial font-height metrics, and panel text from OCR tokens."""
    is_dual = image_width > image_height * 1.1
    decl_tokens = _select_declaration_tokens(raw_tokens)

    return OcrMetrics(
        image_width=image_width,
        image_height=image_height,
        is_dual_panel=is_dual,
        ingredients_text_height_px=_compute_ingredients_height(decl_tokens),
        mrp_text_height_px=_compute_mrp_height(decl_tokens),
        net_qty_text_height_px=_compute_net_qty_height(decl_tokens, raw_tokens),
        raw_tokens=raw_tokens,
        front_text=_join_panel_text(raw_tokens, PanelLocation.FRONT),
        back_text=_join_panel_text(raw_tokens, PanelLocation.BACK),
    )


def run_ocr(image_bytes: bytes) -> OcrMetrics:
    """Stage 1: Run local RapidOCR on artwork image bytes and extract spatial metrics."""
    import numpy as np

    with Image.open(io.BytesIO(image_bytes)) as img:
        rgb_img = img.convert("RGB")
        width, height = rgb_img.size
        img_array = np.array(rgb_img)

    engine = _get_ocr_engine()
    ocr_result, _ = engine(img_array)

    raw_tokens: list[OcrToken] = []
    if ocr_result:
        for item in ocr_result:
            if not item or len(item) < 3:
                continue
            bbox, text, confidence = item[0], item[1], item[2]
            cleaned_text = str(text).strip()
            if not cleaned_text:
                continue
            try:
                pts = [[float(pt[0]), float(pt[1])] for pt in bbox]
                y1, y2, y3, y4 = pts[0][1], pts[1][1], pts[2][1], pts[3][1]
                height_px = ((y4 - y1) + (y3 - y2)) / 2.0
                center_x = sum(pt[0] for pt in pts) / 4.0
                center_y = sum(pt[1] for pt in pts) / 4.0
                conf_val = float(confidence)
            except (TypeError, ValueError, IndexError):
                continue

            raw_tokens.append(
                OcrToken(
                    text=cleaned_text,
                    confidence=round(conf_val, 4),
                    panel=_classify_panel(center_x, width, height),
                    height_px=round(max(0.0, height_px), 2),
                    center_x=round(center_x, 2),
                    center_y=round(center_y, 2),
                    bbox=pts,
                )
            )

    return extract_ocr_metrics_from_tokens(width, height, raw_tokens)
