import re
from collections.abc import Callable

from app.checker.models import FindingSeverity, PanelLocation
from app.checker.normalizers import (
    extract_indian_pin,
    format_decimal_clean,
    has_email,
    has_phone,
    is_panel_tag_noise,
    levenshtein_distance,
    normalize_claim,
    normalize_for_compare,
    normalize_ingredient,
    normalize_whitespace,
    parse_ingredient_list,
    parse_month_year,
    parse_mrp,
    parse_net_quantity,
    unit_family,
)
from app.checker.schemas import (
    ClaimMatchVerdict,
    ExtractedClaim,
    ExtractedPackData,
    FindingDTO,
    OcrMetrics,
    ProductMasterSnapshot,
)

RuleFn = Callable[[ExtractedPackData, OcrMetrics, ProductMasterSnapshot], list[FindingDTO]]

CANONICAL_PACK_HEADINGS: tuple[str, ...] = (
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

_VALID_HEADING_VARIANTS: frozenset[str] = frozenset(
    {
        *CANONICAL_PACK_HEADINGS,
        "DIRECTION",
        "DIRECTIONS FOR USE",
        "HOW TO APPLY",
        "INGREDIENT",
        "FULL INGREDIENTS",
        "FULL INGREDIENT LIST",
        "KEY INGREDIENTS",
        "WARNING",
        "SAFETY INFORMATION",
        "STORAGE INSTRUCTIONS",
        "NET QUANTITY",
        "NET WT",
        "NET VOL",
        "BATCH NUMBER",
        "MFG",
        "MFD",
        "MFG. DATE",
        "MFD DATE",
        "MFD. DATE",
        "MANUFACTURING DATE",
        "DATE OF MANUFACTURING",
        "DATE OF MFG",
        "EXP",
        "EXP DATE",
        "EXP. DATE",
        "EXPIRY DATE",
        "BEST BEFORE",
        "MANUFACTURED BY",
        "MFD BY",
        "MARKETED BY",
        "CUSTOMER CARE",
        "CUSTOMER SUPPORT",
        "CONSUMER CARE",
        "MFG LIC NO",
        "MFG. LIC. NO",
        "MANUFACTURING LICENCE NO",
        "MANUFACTURING LICENSE NO",
    }
)

_BANNED_MEDICAL_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("cure", re.compile(r"\bcure(?:s|d|ing)?\b", re.IGNORECASE)),
    ("treat", re.compile(r"\btreat(?:s|ed|ing)?\b", re.IGNORECASE)),
    ("treatment", re.compile(r"\btreatments?\b", re.IGNORECASE)),
    ("heal", re.compile(r"\bheal(?:s|ed|ing)?\b", re.IGNORECASE)),
    ("prevent", re.compile(r"\bprevent(?:s|ed|ing)?\b", re.IGNORECASE)),
    ("disease", re.compile(r"\bdiseases?\b", re.IGNORECASE)),
    ("medicine", re.compile(r"\bmedicines?\b", re.IGNORECASE)),
    ("clinically proven", re.compile(r"\bclinically\s+proven\b", re.IGNORECASE)),
)

_BANNED_ABSOLUTE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("100%", re.compile(r"(?<!\w)100\s*%")),
    ("guaranteed", re.compile(r"\bguaranteed?\b", re.IGNORECASE)),
    ("permanent", re.compile(r"\bpermanent(?:ly)?\b", re.IGNORECASE)),
    ("instant results", re.compile(r"\binstant\s+results?\b", re.IGNORECASE)),
    ("miracle", re.compile(r"\bmiracles?\b", re.IGNORECASE)),
)

_EXPIRY_LABEL_RE = re.compile(r"\b(?:use\s+before|expiry|exp\.?)\b", re.IGNORECASE)


def _panel_label(panel: PanelLocation) -> str:
    if panel == PanelLocation.FRONT:
        return "Front panel"
    if panel == PanelLocation.BACK:
        return "Back panel"
    if panel == PanelLocation.BOTH:
        return "Front & Back panels"
    return "Artwork"


def rule_1_1_product_name(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    actual_raw = normalize_whitespace(extracted.product_name_front or "")
    expected_raw = normalize_whitespace(product_master.product_name)
    if not actual_raw:
        return [
            FindingDTO(
                rule_id="1.1",
                error_type="MISSING_PRODUCT_NAME",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.FRONT,
                location_hint="Front panel title",
                detail=(
                    f"Rule 1.1: Front panel is missing the product name "
                    f"(expected '{expected_raw}')."
                ),
            )
        ]

    actual_norm = normalize_for_compare(actual_raw)
    expected_norm = normalize_for_compare(expected_raw)
    if actual_norm == expected_norm:
        return []

    dist = levenshtein_distance(actual_norm, expected_norm)
    if 1 <= dist <= 3:
        return [
            FindingDTO(
                rule_id="1.1",
                error_type="PRODUCT_NAME_SPELLING_ERROR",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.FRONT,
                location_hint="Front panel title",
                detail=(
                    f"Rule 1.1 (also Rule 2.2): Front panel product name spelling error — "
                    f"found '{actual_raw}', expected '{expected_raw}'."
                ),
            )
        ]

    return [
        FindingDTO(
            rule_id="1.1",
            error_type="PRODUCT_NAME_MISMATCH",
            severity=FindingSeverity.ERROR,
            panel=PanelLocation.FRONT,
            location_hint="Front panel title",
            detail=(
                f"Rule 1.1: Front panel product name mismatch — "
                f"found '{actual_raw}', expected '{expected_raw}'."
            ),
        )
    ]


def _check_net_qty_against_master(
    parsed: tuple,
    raw_value: str,
    panel: PanelLocation,
    master_val,
    master_unit: str,
    master_raw: str,
) -> list[FindingDTO]:
    p_val, p_unit = parsed
    p_family = unit_family(p_unit)
    m_family = unit_family(master_unit)
    panel_str = _panel_label(panel)

    if p_family != m_family:
        expected_units = "ml/l (liquid)" if m_family == "liquid" else "g/kg (cream/gel/solid)"
        actual_units = "ml/l (liquid)" if p_family == "liquid" else "g/kg (cream/gel/solid)"
        return [
            FindingDTO(
                rule_id="1.2",
                error_type="NET_QUANTITY_UNIT_MISMATCH",
                severity=FindingSeverity.ERROR,
                panel=panel,
                location_hint=f"{panel_str} net quantity",
                detail=(
                    f"Rule 1.2: {panel_str} net quantity unit mismatch — found '{raw_value}' "
                    f"({actual_units}), expected {expected_units} matching master '{master_raw}'."
                ),
            )
        ]

    if p_val != master_val or p_unit != master_unit:
        return [
            FindingDTO(
                rule_id="1.2",
                error_type="NET_QUANTITY_MISMATCH",
                severity=FindingSeverity.ERROR,
                panel=panel,
                location_hint=f"{panel_str} net quantity",
                detail=(
                    f"Rule 1.2: {panel_str} net quantity mismatch — found '{raw_value}', "
                    f"expected '{master_raw}'."
                ),
            )
        ]
    return []


def rule_1_2_net_quantity(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    master_raw = normalize_whitespace(product_master.net_quantity)
    master_parsed = parse_net_quantity(master_raw)
    if master_parsed is None:
        return []
    master_val, master_unit = master_parsed

    front_raw = normalize_whitespace(extracted.net_qty_front or "")
    back_raw = normalize_whitespace(extracted.net_qty_back or "")

    if not front_raw and not back_raw:
        return [
            FindingDTO(
                rule_id="1.2",
                error_type="MISSING_NET_QUANTITY",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BOTH,
                location_hint="Front and Back panels",
                detail=(
                    f"Rule 1.2: Front & Back panels are missing the mandatory net quantity "
                    f"(expected '{master_raw}')."
                ),
            )
        ]

    front_parsed = parse_net_quantity(front_raw) if front_raw else None
    back_parsed = parse_net_quantity(back_raw) if back_raw else None

    findings: list[FindingDTO] = []

    if front_raw and front_parsed is None:
        findings.append(
            FindingDTO(
                rule_id="1.2",
                error_type="NET_QUANTITY_MISMATCH",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.FRONT,
                location_hint="Front panel net quantity",
                detail=(
                    f"Rule 1.2: Front panel net quantity '{front_raw}' is not a valid "
                    f"number + unit (expected '{master_raw}')."
                ),
            )
        )
    if back_raw and back_parsed is None:
        findings.append(
            FindingDTO(
                rule_id="1.2",
                error_type="NET_QUANTITY_MISMATCH",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail=(
                    f"Rule 1.2: Back panel net quantity '{back_raw}' is not a valid "
                    f"number + unit (expected '{master_raw}')."
                ),
            )
        )

    if front_parsed is not None and back_parsed is not None:
        f_eq = (front_parsed[0].normalize(), front_parsed[1])
        b_eq = (back_parsed[0].normalize(), back_parsed[1])
        if f_eq != b_eq:
            findings.append(
                FindingDTO(
                    rule_id="1.2",
                    error_type="NET_QUANTITY_PANEL_MISMATCH",
                    severity=FindingSeverity.ERROR,
                    panel=PanelLocation.BOTH,
                    location_hint="Front vs Back panel net quantity",
                    detail=(
                        f"Rule 1.2: Front panel net quantity '{front_raw}' does not match "
                        f"Back panel net quantity '{back_raw}' (master: '{master_raw}')."
                    ),
                )
            )
            # Also report unit-family violation explicitly if the back declaration has wrong family.
            if unit_family(back_parsed[1]) != unit_family(master_unit):
                findings.extend(
                    _check_net_qty_against_master(
                        back_parsed, back_raw, PanelLocation.BACK, master_val, master_unit, master_raw
                    )
                )
            elif unit_family(front_parsed[1]) != unit_family(master_unit):
                findings.extend(
                    _check_net_qty_against_master(
                        front_parsed, front_raw, PanelLocation.FRONT, master_val, master_unit, master_raw
                    )
                )
            elif f_eq != (master_val.normalize(), master_unit) and b_eq != (master_val.normalize(), master_unit):
                findings.extend(
                    _check_net_qty_against_master(
                        back_parsed, back_raw, PanelLocation.BACK, master_val, master_unit, master_raw
                    )
                )
            return findings

        # Both panels agree — verify once against master (attributed to Back panel declaration).
        findings.extend(
            _check_net_qty_against_master(
                back_parsed, back_raw, PanelLocation.BACK, master_val, master_unit, master_raw
            )
        )
        return findings

    if back_parsed is not None:
        findings.extend(
            _check_net_qty_against_master(
                back_parsed, back_raw, PanelLocation.BACK, master_val, master_unit, master_raw
            )
        )
    elif front_parsed is not None:
        findings.extend(
            _check_net_qty_against_master(
                front_parsed, front_raw, PanelLocation.FRONT, master_val, master_unit, master_raw
            )
        )

    return findings


def rule_1_3_mrp(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    mrp_raw = normalize_whitespace(extracted.mrp_raw or "")
    if not mrp_raw and extracted.mrp_value is None:
        return [
            FindingDTO(
                rule_id="1.3",
                error_type="MISSING_MRP",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail=(
                    f"Rule 1.3: Back panel is missing the mandatory MRP declaration "
                    f"(expected 'MRP Rs {format_decimal_clean(product_master.mrp_inr)}')."
                ),
            )
        ]

    findings: list[FindingDTO] = []
    fmt_valid, parsed_val = parse_mrp(mrp_raw) if mrp_raw else (False, None)
    effective_val = parsed_val if parsed_val is not None else extracted.mrp_value

    if mrp_raw and not fmt_valid:
        findings.append(
            FindingDTO(
                rule_id="1.3",
                error_type="INVALID_MRP_FORMAT",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel MRP line",
                detail=(
                    f"Rule 1.3: Back panel MRP format is invalid — found '{mrp_raw}', "
                    f"expected format 'MRP Rs X' or 'MRP ₹X'."
                ),
            )
        )

    if effective_val is not None and effective_val != product_master.mrp_inr:
        findings.append(
            FindingDTO(
                rule_id="1.3",
                error_type="MRP_MISMATCH",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel MRP line",
                detail=(
                    f"Rule 1.3: Back panel MRP mismatch — found Rs {format_decimal_clean(effective_val)}, "
                    f"expected Rs {format_decimal_clean(product_master.mrp_inr)}."
                ),
            )
        )

    return findings


def rule_1_4_inclusive_taxes(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    if not extracted.inclusive_of_all_taxes_present:
        return [
            FindingDTO(
                rule_id="1.4",
                error_type="MISSING_INCLUSIVE_OF_TAXES",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel MRP line",
                detail=(
                    "Rule 1.4: Back panel is missing the mandatory "
                    "'Inclusive of all taxes' declaration next to the MRP."
                ),
            )
        ]

    if not extracted.inclusive_of_all_taxes_near_mrp:
        return [
            FindingDTO(
                rule_id="1.4",
                error_type="MISSING_INCLUSIVE_OF_TAXES",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel MRP line",
                detail=(
                    "Rule 1.4: Back panel contains 'Inclusive of all taxes', "
                    "but it is not printed adjacent to the MRP."
                ),
            )
        ]
    return []


def rule_1_5_batch_no(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    batch_val = normalize_whitespace(extracted.batch_no_value or "")
    if not extracted.batch_no_label_present and not batch_val:
        return [
            FindingDTO(
                rule_id="1.5",
                error_type="MISSING_BATCH_NUMBER",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail="Rule 1.5: Back panel is missing the batch number labelled 'Batch No.'.",
            )
        ]
    if not extracted.batch_no_label_present:
        return [
            FindingDTO(
                rule_id="1.5",
                error_type="MISSING_BATCH_NUMBER",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail=(
                    f"Rule 1.5: Back panel batch number '{batch_val}' is missing the "
                    "required 'Batch No.' label."
                ),
            )
        ]
    if not batch_val:
        return [
            FindingDTO(
                rule_id="1.5",
                error_type="MISSING_BATCH_NUMBER",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail="Rule 1.5: Back panel displays 'Batch No.' label without a batch value.",
            )
        ]
    return []


def rule_1_6_mfg_date(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    mfg_raw = normalize_whitespace(extracted.mfg_date_raw or "")
    if not mfg_raw:
        return [
            FindingDTO(
                rule_id="1.6",
                error_type="MISSING_MFG_DATE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail="Rule 1.6: Back panel is missing the manufacturing date (month and year).",
            )
        ]

    if parse_month_year(mfg_raw) is None:
        return [
            FindingDTO(
                rule_id="1.6",
                error_type="INVALID_MFG_DATE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel manufacturing date",
                detail=(
                    f"Rule 1.6: Back panel manufacturing date '{mfg_raw}' does not include "
                    "a valid month and year (e.g., MM/YYYY)."
                ),
            )
        ]
    return []


def rule_1_7_expiry_date(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    exp_label = normalize_whitespace(extracted.expiry_label or "")
    exp_raw = normalize_whitespace(extracted.expiry_date_raw or "")

    findings: list[FindingDTO] = []
    if not exp_raw:
        findings.append(
            FindingDTO(
                rule_id="1.7",
                error_type="MISSING_EXPIRY_DATE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail=(
                    "Rule 1.7: Back panel is missing the expiry date "
                    "('Use before' or 'Expiry' with month and year)."
                ),
            )
        )
        return findings

    exp_ym = parse_month_year(exp_raw)
    has_valid_label = bool(exp_label and _EXPIRY_LABEL_RE.search(exp_label))
    if not has_valid_label:
        findings.append(
            FindingDTO(
                rule_id="1.7",
                error_type="MISSING_EXPIRY_DATE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel expiry line",
                detail=(
                    f"Rule 1.7: Back panel expiry date '{exp_raw}' is missing the required "
                    "'Use before' or 'Expiry' label."
                ),
            )
        )
    elif exp_ym is None:
        findings.append(
            FindingDTO(
                rule_id="1.7",
                error_type="MISSING_EXPIRY_DATE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel expiry line",
                detail=(
                    f"Rule 1.7: Back panel expiry date '{exp_raw}' does not include "
                    "a valid month and year (e.g., MM/YYYY)."
                ),
            )
        )

    # Bonus chronological check: expiry must be strictly later than manufacturing date.
    mfg_ym = parse_month_year(extracted.mfg_date_raw)
    if mfg_ym is not None and exp_ym is not None and exp_ym <= mfg_ym:
        findings.append(
            FindingDTO(
                rule_id="1.7",
                error_type="EXPIRY_BEFORE_MFG_DATE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel declaration box",
                detail=(
                    f"Rule 1.7: Back panel expiry date ({exp_ym[1]:02d}/{exp_ym[0]}) "
                    f"must be later than manufacturing date ({mfg_ym[1]:02d}/{mfg_ym[0]})."
                ),
            )
        )

    return findings


def rule_1_8_manufacturer(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    mfr = normalize_whitespace(extracted.manufacturer_name_and_address or "")
    marketed = normalize_whitespace(extracted.marketed_by_text or "")

    if not mfr:
        note = (
            " ('Marketed by' details were found, which do not substitute for 'Manufactured by'.)"
            if marketed
            else ""
        )
        return [
            FindingDTO(
                rule_id="1.8",
                error_type="MISSING_MANUFACTURER_DETAILS",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel manufacturer block",
                detail=(
                    "Rule 1.8: Back panel is missing 'Manufactured by' name and full address "
                    f"with 6-digit PIN code.{note}"
                ),
            )
        ]

    if extract_indian_pin(mfr) is None:
        return [
            FindingDTO(
                rule_id="1.8",
                error_type="MISSING_MANUFACTURER_PIN",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel manufacturer address",
                detail=(
                    f"Rule 1.8: Back panel manufacturer address ('{mfr}') is missing "
                    "a valid 6-digit Indian PIN code."
                ),
            )
        ]
    return []


def rule_1_9_mfg_licence(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    lic = normalize_whitespace(extracted.mfg_licence_no or "")
    if not lic:
        return [
            FindingDTO(
                rule_id="1.9",
                error_type="MISSING_MFG_LICENCE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel manufacturer block",
                detail="Rule 1.9: Back panel is missing the manufacturing licence number.",
            )
        ]
    return []


def rule_1_10_customer_care(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    combined = " ".join(
        part
        for part in (
            extracted.customer_care_raw or "",
            extracted.customer_care_email or "",
            extracted.customer_care_phone or "",
        )
        if part.strip()
    )
    if not (has_email(combined) or has_phone(combined)):
        return [
            FindingDTO(
                rule_id="1.10",
                error_type="MISSING_CUSTOMER_CARE",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel customer care section",
                detail=(
                    "Rule 1.10: Back panel is missing customer care contact details "
                    "(valid email or phone/toll-free number)."
                ),
            )
        ]
    return []


def rule_1_11_ingredients(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    master = parse_ingredient_list(product_master.ingredients_in_order)
    printed_raw = parse_ingredient_list(extracted.ingredients_raw_list)

    if not printed_raw:
        return [
            FindingDTO(
                rule_id="1.11",
                error_type="MISSING_INGREDIENT",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel Ingredients section",
                detail=(
                    f"Rule 1.11: Back panel is missing the full ingredient list "
                    f"(expected {len(master)} ingredients in order)."
                ),
            )
        ]

    findings: list[FindingDTO] = []

    # Detect duplicate ingredients and deduplicate for downstream alignment.
    seen_norm: set[str] = set()
    printed: list[str] = []
    for ing in printed_raw:
        norm = normalize_ingredient(ing)
        if norm in seen_norm:
            findings.append(
                FindingDTO(
                    rule_id="1.11",
                    error_type="DUPLICATE_INGREDIENT",
                    severity=FindingSeverity.ERROR,
                    panel=PanelLocation.BACK,
                    location_hint="Back panel Ingredients section",
                    detail=f"Rule 1.11: Back panel ingredient list contains duplicate entry '{ing}'.",
                )
            )
        else:
            seen_norm.add(norm)
            printed.append(ing)

    printed_norms = [normalize_ingredient(p) for p in printed]
    master_norms = [normalize_ingredient(m) for m in master]

    matched_p_to_m: dict[int, int] = {}
    matched_m_to_p: dict[int, int] = {}

    # Pass 1: Exact case-insensitive matches.
    for p_idx, p_norm in enumerate(printed_norms):
        for m_idx, m_norm in enumerate(master_norms):
            if m_idx in matched_m_to_p:
                continue
            if p_norm == m_norm:
                matched_p_to_m[p_idx] = m_idx
                matched_m_to_p[m_idx] = p_idx
                break

    # Pass 2: Spelling near-misses (edit distance 1-2 on length >= 5).
    fuzzy_candidates: list[tuple[int, int, int]] = []
    for p_idx, p_norm in enumerate(printed_norms):
        if p_idx in matched_p_to_m:
            continue
        for m_idx, m_norm in enumerate(master_norms):
            if m_idx in matched_m_to_p:
                continue
            if len(m_norm) < 5 or len(p_norm) < 4:
                continue
            if abs(len(p_norm) - len(m_norm)) > 2:
                continue
            dist = levenshtein_distance(p_norm, m_norm)
            if 1 <= dist <= 2:
                fuzzy_candidates.append((dist, p_idx, m_idx))

    fuzzy_candidates.sort(key=lambda item: (item[0], abs(item[1] - item[2]), item[1], item[2]))
    for dist, p_idx, m_idx in fuzzy_candidates:
        if p_idx in matched_p_to_m or m_idx in matched_m_to_p:
            continue
        matched_p_to_m[p_idx] = m_idx
        matched_m_to_p[m_idx] = p_idx
        findings.append(
            FindingDTO(
                rule_id="2.2",
                error_type="INGREDIENT_SPELLING_ERROR",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel Ingredients section",
                detail=(
                    f"Rule 2.2 (also Rule 1.11): Back panel ingredient spelling error — "
                    f"found '{printed[p_idx]}', expected '{master[m_idx]}'."
                ),
            )
        )

    missing_indices = [m_idx for m_idx in range(len(master)) if m_idx not in matched_m_to_p]
    for m_idx in missing_indices:
        findings.append(
            FindingDTO(
                rule_id="1.11",
                error_type="MISSING_INGREDIENT",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel Ingredients section",
                detail=(
                    f"Rule 1.11: Back panel ingredient list is missing required ingredient "
                    f"'{master[m_idx]}'."
                ),
            )
        )

    extra_indices = [p_idx for p_idx in range(len(printed)) if p_idx not in matched_p_to_m]
    for p_idx in extra_indices:
        findings.append(
            FindingDTO(
                rule_id="1.11",
                error_type="EXTRA_INGREDIENT",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel Ingredients section",
                detail=(
                    f"Rule 1.11: Back panel ingredient list contains unexpected extra ingredient "
                    f"'{printed[p_idx]}'."
                ),
            )
        )

    # Order check once all master ingredients are accounted for (including spelling-aligned ones).
    if not missing_indices:
        aligned_order = [
            matched_p_to_m[p_idx]
            for p_idx in range(len(printed))
            if p_idx in matched_p_to_m
        ]
        if len(aligned_order) >= 2 and aligned_order != sorted(aligned_order):
            actual_names = [master[idx] for idx in aligned_order]
            findings.append(
                FindingDTO(
                    rule_id="1.11",
                    error_type="INGREDIENT_ORDER_MISMATCH",
                    severity=FindingSeverity.ERROR,
                    panel=PanelLocation.BACK,
                    location_hint="Back panel Ingredients section",
                    detail=(
                        "Rule 1.11: Back panel ingredients are out of order — "
                        f"printed order: {'; '.join(actual_names)} | "
                        f"expected order: {'; '.join(master)}."
                    ),
                )
            )

    return findings


def rule_1_12_directions_cautions(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    findings: list[FindingDTO] = []
    if not normalize_whitespace(extracted.directions_text or ""):
        findings.append(
            FindingDTO(
                rule_id="1.12",
                error_type="MISSING_DIRECTIONS",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel Directions section",
                detail="Rule 1.12: Back panel is missing directions for use.",
            )
        )
    if not normalize_whitespace(extracted.cautions_text or ""):
        findings.append(
            FindingDTO(
                rule_id="1.12",
                error_type="MISSING_CAUTIONS",
                severity=FindingSeverity.ERROR,
                panel=PanelLocation.BACK,
                location_hint="Back panel Caution section",
                detail="Rule 1.12: Back panel is missing cautions/safety instructions.",
            )
        )
    return findings


def _evaluate_font_size(
    target_px: float | None,
    ing_px: float | None,
    visual_flag: bool,
) -> tuple[bool, str]:
    if target_px is not None and ing_px is not None and ing_px > 0:
        if target_px < ing_px * 0.82:
            return True, f"OCR measured {target_px:.1f}px vs ingredients {ing_px:.1f}px"
        if visual_flag and target_px < ing_px * 0.92:
            return True, f"visually smaller; OCR measured {target_px:.1f}px vs ingredients {ing_px:.1f}px"
        return False, ""
    if visual_flag:
        return True, "visually noticeably smaller than ingredient list text"
    return False, ""


def rule_2_1_legibility_font_size(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    findings: list[FindingDTO] = []
    ing_px = ocr_metrics.ingredients_text_height_px

    has_mrp = bool(normalize_whitespace(extracted.mrp_raw or "") or extracted.mrp_value is not None)
    if has_mrp:
        too_small, reason = _evaluate_font_size(
            ocr_metrics.mrp_text_height_px,
            ing_px,
            extracted.visual_mrp_smaller_than_ingredients,
        )
        if too_small:
            findings.append(
                FindingDTO(
                    rule_id="2.1",
                    error_type="MRP_FONT_TOO_SMALL",
                    severity=FindingSeverity.ERROR,
                    panel=PanelLocation.BACK,
                    location_hint="Back panel MRP line",
                    detail=(
                        f"Rule 2.1: Back panel MRP text is printed smaller than the "
                        f"ingredient list text ({reason})."
                    ),
                )
            )

    has_back_net_qty = bool(normalize_whitespace(extracted.net_qty_back or ""))
    if has_back_net_qty or (ocr_metrics.net_qty_text_height_px is not None and extracted.net_qty_front):
        # Only compare back-panel net quantity when present, or OCR-measured net qty line.
        if has_back_net_qty or extracted.visual_net_qty_smaller_than_ingredients:
            too_small, reason = _evaluate_font_size(
                ocr_metrics.net_qty_text_height_px,
                ing_px,
                extracted.visual_net_qty_smaller_than_ingredients,
            )
            if too_small:
                findings.append(
                    FindingDTO(
                        rule_id="2.1",
                        error_type="NET_QTY_FONT_TOO_SMALL",
                        severity=FindingSeverity.ERROR,
                        panel=PanelLocation.BACK,
                        location_hint="Back panel Net Qty line",
                        detail=(
                            f"Rule 2.1: Back panel net quantity text is printed smaller than the "
                            f"ingredient list text ({reason})."
                        ),
                    )
                )

    return findings


def rule_2_2_headings_spelling(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    findings: list[FindingDTO] = []
    seen_reported: set[str] = set()

    for raw_heading in extracted.section_headings_raw:
        cleaned = normalize_whitespace(raw_heading).rstrip(":.,;").upper()
        if not cleaned or len(cleaned) < 4:
            continue
        if cleaned in _VALID_HEADING_VARIANTS:
            continue
        if any(cleaned.startswith(v + " ") for v in _VALID_HEADING_VARIANTS):
            continue

        best_match: tuple[int, str] | None = None
        for canon in CANONICAL_PACK_HEADINGS:
            if len(canon) < 5:
                continue
            if abs(len(cleaned) - len(canon)) > 2:
                continue
            dist = levenshtein_distance(cleaned, canon)
            if 1 <= dist <= 2:
                if best_match is None or dist < best_match[0]:
                    best_match = (dist, canon)

        if best_match is not None and cleaned not in seen_reported:
            seen_reported.add(cleaned)
            _, expected = best_match
            findings.append(
                FindingDTO(
                    rule_id="2.2",
                    error_type="HEADING_SPELLING_ERROR",
                    severity=FindingSeverity.ERROR,
                    panel=PanelLocation.BACK,
                    location_hint="Back panel section heading",
                    detail=(
                        f"Rule 2.2: Back panel section heading spelling error — "
                        f"found '{raw_heading.strip()}', expected '{expected}'."
                    ),
                )
            )

    return findings


def _is_term_exempt(pattern: re.Pattern[str], approved_combined: str) -> bool:
    return bool(approved_combined and pattern.search(approved_combined))


def _append_banned_claim_findings(
    raw_text: str,
    panel: PanelLocation,
    location_hint: str,
    approved_combined: str,
    findings: list[FindingDTO],
) -> bool:
    """Append Rule 3.2/3.3 findings for banned terms in raw_text. Returns True if any matched."""
    panel_str = _panel_label(panel)
    flagged = False

    for term_label, pattern in _BANNED_MEDICAL_PATTERNS:
        match = pattern.search(raw_text)
        if match and not _is_term_exempt(pattern, approved_combined):
            flagged = True
            findings.append(
                FindingDTO(
                    rule_id="3.2",
                    error_type="BANNED_MEDICAL_CLAIM",
                    severity=FindingSeverity.ERROR,
                    panel=panel,
                    location_hint=location_hint,
                    detail=(
                        f"Rule 3.2 (also Rule 3.1): {panel_str} uses prohibited medical/"
                        f"therapeutic word '{match.group(0)}' (rule term: '{term_label}') "
                        f"in claim '{raw_text}'."
                    ),
                )
            )

    for term_label, pattern in _BANNED_ABSOLUTE_PATTERNS:
        match = pattern.search(raw_text)
        if match and not _is_term_exempt(pattern, approved_combined):
            flagged = True
            findings.append(
                FindingDTO(
                    rule_id="3.3",
                    error_type="BANNED_ABSOLUTE_CLAIM",
                    severity=FindingSeverity.ERROR,
                    panel=panel,
                    location_hint=location_hint,
                    detail=(
                        f"Rule 3.3 (also Rule 3.1): {panel_str} uses prohibited absolute/"
                        f"guarantee term '{match.group(0)}' (rule term: '{term_label}') "
                        f"in claim '{raw_text}'."
                    ),
                )
            )

    return flagged


def evaluate_claims_deterministic(
    extracted: ExtractedPackData,
    product_master: ProductMasterSnapshot,
) -> tuple[list[FindingDTO], list[ExtractedClaim]]:
    """Evaluate exact Rule 3.1 matches, Rule 3.2 medical bans, and Rule 3.3 absolute bans.

    Also scans any non-master variant_front subtitle for Rule 3.2/3.3 banned terms.
    Returns (deterministic_findings, unmatched_claims_requiring_semantic_check).
    """
    approved_norms = {normalize_claim(c) for c in product_master.approved_claims if c.strip()}
    approved_combined = " | ".join(product_master.approved_claims)
    master_variant_norm = normalize_claim(product_master.variant) if product_master.variant else ""

    findings: list[FindingDTO] = []
    unmatched_claims: list[ExtractedClaim] = []
    seen_claims: set[str] = set()

    for claim in extracted.claims_found:
        raw_text = normalize_whitespace(claim.text)
        if not raw_text or is_panel_tag_noise(raw_text):
            continue
        norm_text = normalize_claim(raw_text)
        if not norm_text or norm_text in seen_claims:
            continue
        seen_claims.add(norm_text)

        # Ignore the SKU's own authoritative product variant subtitle if Vision listed it as a claim.
        if master_variant_norm and norm_text == master_variant_norm:
            continue

        if norm_text in approved_norms:
            continue

        panel_str = _panel_label(claim.panel)
        flagged_banned = _append_banned_claim_findings(
            raw_text,
            claim.panel,
            f"{panel_str} claim",
            approved_combined,
            findings,
        )

        if not flagged_banned:
            unmatched_claims.append(ExtractedClaim(text=raw_text, panel=claim.panel))

    # Guard against banned medical/absolute claims tucked into a non-master front variant subtitle.
    variant_raw = normalize_whitespace(extracted.variant_front or "")
    if variant_raw:
        variant_norm = normalize_claim(variant_raw)
        if variant_norm and variant_norm != master_variant_norm and variant_norm not in seen_claims:
            seen_claims.add(variant_norm)
            _append_banned_claim_findings(
                variant_raw,
                PanelLocation.FRONT,
                "Front panel variant subtitle",
                approved_combined,
                findings,
            )

    return findings, unmatched_claims


def build_unapproved_claim_findings(
    unmatched_claims: list[ExtractedClaim],
    verdicts: list[ClaimMatchVerdict],
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    """Convert Stage 4 ClaimMatchVerdict entries into Rule 3.1 findings."""
    verdict_by_norm = {normalize_claim(v.claim): v for v in verdicts}
    findings: list[FindingDTO] = []

    for claim in unmatched_claims:
        verdict = verdict_by_norm.get(normalize_claim(claim.text))
        if verdict is not None and verdict.equivalent:
            continue
        panel_str = _panel_label(claim.panel)
        reason_suffix = f" {verdict.reasoning}" if verdict and verdict.reasoning else ""
        findings.append(
            FindingDTO(
                rule_id="3.1",
                error_type="UNAPPROVED_CLAIM",
                severity=FindingSeverity.ERROR,
                panel=claim.panel,
                location_hint=f"{panel_str} claim",
                detail=(
                    f"Rule 3.1: {panel_str} claim '{claim.text}' is not in approved claims "
                    f"for {product_master.product_name}.{reason_suffix}"
                ),
            )
        )
    return findings


def rule_3_claims(
    extracted: ExtractedPackData,
    ocr_metrics: OcrMetrics,
    product_master: ProductMasterSnapshot,
) -> list[FindingDTO]:
    """Pure offline entry point for Rules 3.1/3.2/3.3 (no LLM call)."""
    findings, unmatched_claims = evaluate_claims_deterministic(extracted, product_master)
    if unmatched_claims:
        findings.extend(
            build_unapproved_claim_findings(unmatched_claims, [], product_master)
        )
    return findings


ALL_RULES: tuple[RuleFn, ...] = (
    rule_1_1_product_name,
    rule_1_2_net_quantity,
    rule_1_3_mrp,
    rule_1_4_inclusive_taxes,
    rule_1_5_batch_no,
    rule_1_6_mfg_date,
    rule_1_7_expiry_date,
    rule_1_8_manufacturer,
    rule_1_9_mfg_licence,
    rule_1_10_customer_care,
    rule_1_11_ingredients,
    rule_1_12_directions_cautions,
    rule_2_1_legibility_font_size,
    rule_2_2_headings_spelling,
    rule_3_claims,
)
