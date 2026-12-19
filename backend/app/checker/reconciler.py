import re

from app.checker.models import PanelLocation
from app.checker.normalizers import is_panel_tag_noise, levenshtein_distance
from app.checker.ocr_engine import extract_ingredients_block_tokens
from app.checker.schemas import ExtractedPackData, OcrMetrics, OcrToken, ProductMasterSnapshot

MIN_OCR_CONFIDENCE = 0.70
MIN_HALLUCINATION_CHECK_CONFIDENCE = 0.80
MIN_WORD_LENGTH = 5

CANONICAL_HEADINGS: tuple[str, ...] = (
    "DIRECTIONS",
    "INGREDIENTS",
    "CAUTION",
    "CAUTIONS",
    "HOW TO USE",
    "WARNINGS",
    "STORAGE",
    "NET QTY",
    "MRP",
    "BATCH NO",
    "MFG DATE",
    "USE BEFORE",
    "EXPIRY",
)

_WORD_RE = re.compile(r"[A-Za-z]+")


def _max_typo_distance(word_len: int) -> int:
    # Keep short words (5-6 chars) strict to avoid swapping unrelated words like 'Lotus' <-> 'focus'.
    return 1 if word_len <= 6 else 2


def _build_word_index(
    tokens: list[OcrToken],
    *,
    min_confidence: float = MIN_OCR_CONFIDENCE,
) -> tuple[dict[str, tuple[str, float]], str, float]:
    """Return (word_map, compact_alpha_text, max_token_conf) from OCR tokens.

    compact_alpha_text strips spaces/punctuation so concatenated RapidOCR outputs
    (e.g., 'BotanicalExtract' or 'ActiveComplex') still confirm exact printed spellings.
    """
    words: dict[str, tuple[str, float]] = {}
    compact_parts: list[str] = []
    max_conf = 0.0

    for tok in tokens:
        if tok.confidence < min_confidence:
            continue
        if is_panel_tag_noise(tok.text):
            continue
        max_conf = max(max_conf, tok.confidence)
        compact_parts.append(re.sub(r"[^a-z]", "", tok.text.lower()))
        for word in _WORD_RE.findall(tok.text):
            if len(word) < 4:
                continue
            key = word.lower()
            prev = words.get(key)
            if prev is None or tok.confidence > prev[1]:
                words[key] = (word, tok.confidence)

    return words, "".join(compact_parts), max_conf


def _select_panel_tokens(
    tokens: list[OcrToken],
    target_panel: PanelLocation,
    is_dual_panel: bool,
) -> list[OcrToken]:
    if is_dual_panel:
        return [t for t in tokens if t.panel == target_panel]
    return list(tokens)


def _collect_canonical_word_map(*phrases: str) -> dict[str, str]:
    """Map lowercase word -> canonical original casing for words of length >= MIN_WORD_LENGTH."""
    result: dict[str, str] = {}
    for phrase in phrases:
        for word in _WORD_RE.findall(phrase):
            if len(word) >= MIN_WORD_LENGTH:
                result.setdefault(word.lower(), word)
    return result


def _match_case_style(template: str, replacement: str) -> str:
    if template.isupper():
        return replacement.upper()
    if template.islower():
        return replacement.lower()
    return replacement


def _word_confirmed_in_ocr(
    word_lower: str,
    panel_words: dict[str, tuple[str, float]],
    compact_text: str,
) -> bool:
    if word_lower in panel_words:
        return True
    if word_lower and word_lower in compact_text:
        return True
    return False


def _find_near_miss_ocr_word(
    target_word: str,
    panel_words: dict[str, tuple[str, float]],
    compact_text: str,
    known_valid_words: set[str],
) -> tuple[str, int, float] | None:
    """If target_word is absent from high-confidence OCR, return closest misspelled OCR word."""
    lower = target_word.lower()
    if _word_confirmed_in_ocr(lower, panel_words, compact_text):
        return None

    allowed_dist = _max_typo_distance(len(lower))
    best_candidate: tuple[str, int, float] | None = None
    for ocr_lower, (raw_word, conf) in panel_words.items():
        if ocr_lower in known_valid_words:
            continue
        if abs(len(ocr_lower) - len(lower)) > allowed_dist:
            continue
        dist = levenshtein_distance(lower, ocr_lower)
        if 1 <= dist <= allowed_dist:
            if (
                best_candidate is None
                or dist < best_candidate[1]
                or (dist == best_candidate[1] and conf > best_candidate[2])
            ):
                best_candidate = (raw_word, dist, conf)
    return best_candidate


def _find_hallucinated_vision_fix(
    vision_word: str,
    guarded_map: dict[str, str],
    high_conf_words: dict[str, tuple[str, float]],
    high_conf_compact: str,
    high_conf_max: float,
    known_valid_words: set[str],
) -> tuple[str, int, float] | None:
    """If Vision emitted a typo while high-conf OCR read the exact canonical word, restore it."""
    lower = vision_word.lower()
    if lower in known_valid_words:
        return None

    best_match: tuple[str, int, float] | None = None
    for canon_lower, canon_word in guarded_map.items():
        allowed_dist = _max_typo_distance(len(canon_lower))
        if abs(len(lower) - len(canon_lower)) > allowed_dist:
            continue
        dist = levenshtein_distance(lower, canon_lower)
        if 1 <= dist <= allowed_dist:
            if _word_confirmed_in_ocr(canon_lower, high_conf_words, high_conf_compact):
                conf = (
                    high_conf_words[canon_lower][1]
                    if canon_lower in high_conf_words
                    else high_conf_max
                )
                if best_match is None or dist < best_match[1]:
                    best_match = (canon_word, dist, conf)
    return best_match


def _reconcile_phrase(
    text: str,
    *,
    field_label: str,
    panel: PanelLocation,
    panel_words: dict[str, tuple[str, float]],
    compact_text: str,
    high_conf_words: dict[str, tuple[str, float]],
    high_conf_compact: str,
    high_conf_max: float,
    guarded_map: dict[str, str],
    known_valid_words: set[str],
    notes: list[str],
) -> str:
    updated = text
    seen_words: set[str] = set()
    for match in _WORD_RE.finditer(text):
        word = match.group(0)
        word_lower = word.lower()
        if len(word) < MIN_WORD_LENGTH or word_lower in seen_words:
            continue
        seen_words.add(word_lower)

        # Direction A: Anti-autocorrect (Vision wrote exact canonical word, OCR shows typo).
        if word_lower in guarded_map:
            near_miss = _find_near_miss_ocr_word(
                word, panel_words, compact_text, known_valid_words
            )
            if near_miss is not None:
                raw_word, dist, conf = near_miss
                replacement = _match_case_style(word, raw_word)
                updated = re.sub(rf"\b{re.escape(word)}\b", replacement, updated)
                notes.append(
                    f"Anti-autocorrect ({panel.value} panel, {field_label}): "
                    f"Vision '{word}' -> raw OCR '{replacement}' (edit_dist={dist}, conf={conf:.2f})"
                )
            continue

        # Direction B: Anti-hallucination (Vision hallucinated a typo, high-conf OCR read exact word).
        ocr_exact = _find_hallucinated_vision_fix(
            word,
            guarded_map,
            high_conf_words,
            high_conf_compact,
            high_conf_max,
            known_valid_words,
        )
        if ocr_exact is not None:
            canon_word, dist, conf = ocr_exact
            replacement = _match_case_style(word, canon_word)
            updated = re.sub(rf"\b{re.escape(word)}\b", replacement, updated)
            notes.append(
                f"Anti-hallucination ({panel.value} panel, {field_label}): "
                f"Vision '{word}' -> raw OCR exact '{replacement}' (edit_dist={dist}, conf={conf:.2f})"
            )
    return updated


def reconcile_extraction(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> tuple[ExtractedPackData, list[str]]:
    """Stage 2.5: Bidirectional reconciliation between Vision output and section-scoped RapidOCR."""
    reconciled = extracted.model_copy(deep=True)
    notes: list[str] = []

    if not ocr_metrics.raw_tokens:
        return reconciled, notes

    front_tokens = _select_panel_tokens(
        ocr_metrics.raw_tokens, PanelLocation.FRONT, ocr_metrics.is_dual_panel
    )
    back_tokens = _select_panel_tokens(
        ocr_metrics.raw_tokens, PanelLocation.BACK, ocr_metrics.is_dual_panel
    )

    # Scope ingredients strictly to the INGREDIENTS section so unrelated words in CAUTION
    # (e.g., "Store in a cool, dry place.") can never contaminate ingredient reconciliation.
    ing_block_tokens = extract_ingredients_block_tokens(back_tokens)
    ing_tokens = ing_block_tokens if ing_block_tokens else back_tokens

    # Scope headings strictly to short heading-like lines (<= 3 words).
    heading_tokens = [t for t in back_tokens if len(t.text.split()) <= 3]
    if not heading_tokens:
        heading_tokens = back_tokens

    front_words, front_compact, _ = _build_word_index(front_tokens)
    front_hi_words, front_hi_compact, front_hi_max = _build_word_index(
        front_tokens, min_confidence=MIN_HALLUCINATION_CHECK_CONFIDENCE
    )

    heading_words, heading_compact, _ = _build_word_index(heading_tokens)
    heading_hi_words, heading_hi_compact, heading_hi_max = _build_word_index(
        heading_tokens, min_confidence=MIN_HALLUCINATION_CHECK_CONFIDENCE
    )

    ing_words, ing_compact, _ = _build_word_index(ing_tokens)
    ing_hi_words, ing_hi_compact, ing_hi_max = _build_word_index(
        ing_tokens, min_confidence=MIN_HALLUCINATION_CHECK_CONFIDENCE
    )

    heading_map = _collect_canonical_word_map(*CANONICAL_HEADINGS)
    product_name_map = _collect_canonical_word_map(product_master.product_name)
    ingredient_map = _collect_canonical_word_map(*product_master.ingredients_in_order)

    all_known_valid = (
        set(heading_map)
        | set(product_name_map)
        | set(ingredient_map)
        | {
            "caution",
            "cautions",
            "direction",
            "directions",
            "warning",
            "warnings",
            "ingredient",
            "ingredients",
        }
    )

    if reconciled.product_name_front:
        reconciled.product_name_front = _reconcile_phrase(
            reconciled.product_name_front,
            field_label="product_name",
            panel=PanelLocation.FRONT,
            panel_words=front_words,
            compact_text=front_compact,
            high_conf_words=front_hi_words,
            high_conf_compact=front_hi_compact,
            high_conf_max=front_hi_max,
            guarded_map=product_name_map,
            known_valid_words=all_known_valid,
            notes=notes,
        )

    if reconciled.section_headings_raw:
        reconciled.section_headings_raw = [
            _reconcile_phrase(
                heading,
                field_label="heading",
                panel=PanelLocation.BACK,
                panel_words=heading_words,
                compact_text=heading_compact,
                high_conf_words=heading_hi_words,
                high_conf_compact=heading_hi_compact,
                high_conf_max=heading_hi_max,
                guarded_map=heading_map,
                known_valid_words=all_known_valid,
                notes=notes,
            )
            for heading in reconciled.section_headings_raw
        ]

    if reconciled.ingredients_raw_list:
        reconciled.ingredients_raw_list = [
            _reconcile_phrase(
                item,
                field_label="ingredient",
                panel=PanelLocation.BACK,
                panel_words=ing_words,
                compact_text=ing_compact,
                high_conf_words=ing_hi_words,
                high_conf_compact=ing_hi_compact,
                high_conf_max=ing_hi_max,
                guarded_map=ingredient_map,
                known_valid_words=all_known_valid,
                notes=notes,
            )
            for item in reconciled.ingredients_raw_list
        ]

    return reconciled, notes
