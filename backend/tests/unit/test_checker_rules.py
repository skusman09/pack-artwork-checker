from decimal import Decimal
from pathlib import Path
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session
from tenacity import wait_none

import app.checker.pipeline as pipeline_mod
import app.checker.vision_client as vision_mod
import app.core.storage as storage_mod
from app.artworks.models import ArtworkVersion, CheckStatus, WorkflowStatus
from app.audit.models import AuditLog
from app.checker.batch_evaluate import load_product_master, resolve_product_master
from app.checker.claim_matcher import match_claims_semantically
from app.checker.models import CheckFinding, CheckRun, CheckRunStatus, PanelLocation
from app.checker.normalizers import (
    extract_indian_pin,
    has_email,
    has_phone,
    levenshtein_distance,
    parse_ingredient_list,
    parse_month_year,
    parse_mrp,
    parse_net_quantity,
)
from app.checker.ocr_engine import extract_ocr_metrics_from_tokens
from app.checker.pipeline import run_check_pipeline
from app.checker.reconciler import reconcile_extraction
from app.checker.rules import (
    ALL_RULES,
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
from app.checker.schemas import (
    ClaimMatchResult,
    ClaimMatchVerdict,
    ExtractedClaim,
    ExtractedPackData,
    OcrMetrics,
    OcrToken,
    ProductMasterSnapshot,
    VisionExtractionResult,
)
from app.core.config import settings
from app.core.database import get_db
from app.core.seed import seed_all
from app.main import app

_REPO_ROOT = Path(__file__).resolve().parents[3]
_SAMPLE_PNG = _REPO_ROOT / "data" / "artworks" / "A01_Red_Vine_Face_Serum.png"
_TEST_PASSWORD = "TestOnlyPassword!123"


def _make_master(**overrides) -> ProductMasterSnapshot:
    base = dict(
        product_code="P1",
        product_name="Botanical Glow Face Serum",
        variant="with Vitamin B3",
        net_quantity="30 ml",
        mrp_inr=Decimal("649.00"),
        ingredients_in_order=[
            "Aqua",
            "Glycerin",
            "Niacinamide",
            "Sodium Hyaluronate",
            "Phenoxyethanol",
        ],
        approved_claims=[
            "Boosts radiance",
            "Lightweight, non-sticky",
            "Suitable for all skin types",
        ],
    )
    base.update(overrides)
    return ProductMasterSnapshot(**base)


def _make_extracted(**overrides) -> ExtractedPackData:
    base = dict(
        product_name_front="Botanical Glow Face Serum",
        variant_front="with Vitamin B3",
        net_qty_front="30 ml",
        net_qty_back="30 ml",
        mrp_raw="MRP Rs 649.00",
        mrp_value=Decimal("649.00"),
        inclusive_of_all_taxes_present=True,
        inclusive_of_all_taxes_near_mrp=True,
        batch_no_label_present=True,
        batch_no_value="BG2611A",
        mfg_date_raw="11/2026",
        expiry_label="Use before",
        expiry_date_raw="10/2028",
        manufacturer_name_and_address="Acme Cosmetics Pvt. Ltd., Plot 14, MIDC, Raigad 410208, Maharashtra",
        marketed_by_text="Brand Corp, Mumbai 400069",
        mfg_licence_no="MH/COS/2024/1187",
        customer_care_raw="care@example.com | 1800-000-0000 (Mon-Sat, 10am-6pm)",
        customer_care_email="care@example.com",
        customer_care_phone="1800-000-0000",
        ingredients_raw_list=[
            "Aqua",
            "Glycerin",
            "Niacinamide",
            "Sodium Hyaluronate",
            "Phenoxyethanol",
        ],
        directions_text="Apply 2-3 drops on clean skin daily.",
        cautions_text="For external use only. Do a patch test.",
        section_headings_raw=["DIRECTIONS", "INGREDIENTS", "CAUTION"],
        claims_found=[
            ExtractedClaim(text="Boosts radiance", panel=PanelLocation.FRONT),
            ExtractedClaim(text="Lightweight, non-sticky", panel=PanelLocation.FRONT),
        ],
        visual_mrp_smaller_than_ingredients=False,
        visual_net_qty_smaller_than_ingredients=False,
    )
    base.update(overrides)
    return ExtractedPackData(**base)


def _make_ocr_metrics(**overrides) -> OcrMetrics:
    base = dict(
        image_width=1200,
        image_height=950,
        is_dual_panel=True,
        ingredients_text_height_px=14.0,
        mrp_text_height_px=16.0,
        net_qty_text_height_px=15.0,
        raw_tokens=[],
    )
    base.update(overrides)
    return OcrMetrics(**base)


def _token(
    text: str,
    *,
    panel: PanelLocation = PanelLocation.BACK,
    confidence: float = 0.96,
    height_px: float = 14.0,
    center_x: float = 800.0,
    center_y: float = 200.0,
) -> OcrToken:
    return OcrToken(
        text=text,
        confidence=confidence,
        panel=panel,
        height_px=height_px,
        center_x=center_x,
        center_y=center_y,
        bbox=[],
    )


# ---------------------------------------------------------------------------
# Normalizer tests
# ---------------------------------------------------------------------------


def test_normalizers_parse_cleanly() -> None:
    assert parse_net_quantity("30 ml") == (Decimal("30"), "ml")
    assert parse_net_quantity("Net Qty: 50gm") == (Decimal("50"), "g")
    assert parse_net_quantity("1.5 Litres") == (Decimal("1.5"), "l")
    assert parse_net_quantity("2 kgs") == (Decimal("2"), "kg")
    assert parse_net_quantity("invalid") is None

    assert parse_mrp("MRP Rs 499.00") == (True, Decimal("499.00"))
    assert parse_mrp("MRP Rs. 1,249/-") == (True, Decimal("1249"))
    assert parse_mrp("MRP ₹549") == (True, Decimal("549"))
    assert parse_mrp("₹349.00 (Inclusive of all taxes)") == (True, Decimal("349.00"))
    assert parse_mrp("MRP 499") == (False, Decimal("499"))
    assert parse_mrp("Price: 499") == (False, Decimal("499"))

    assert parse_month_year("11/2026") == (2026, 11)
    assert parse_month_year("Nov 2026") == (2026, 11)
    assert parse_month_year("10-28") == (2028, 10)
    assert parse_month_year("13/2026") is None
    assert parse_month_year("2026") is None

    assert extract_indian_pin("Raigad 410208, Maharashtra") == "410208"
    assert extract_indian_pin("Plot 001234, Road 5") is None

    ing = parse_ingredient_list(
        ["Aqua, Vitis Vinifera (Red Vine) Extract; Glycerin."]
    )
    assert ing == ["Aqua", "Vitis Vinifera (Red Vine) Extract", "Glycerin"]

    assert has_email("care@example.com") is True
    assert has_email("no-email-here") is False
    assert has_phone("1800-000-0000") is True
    assert has_phone("Mon-Sat, 10am-6pm") is False
    assert levenshtein_distance("Niacinamide", "Niacinamde") == 1


# ---------------------------------------------------------------------------
# OCR spatial metrics tests
# ---------------------------------------------------------------------------


def test_ocr_metrics_panel_and_font_heights() -> None:
    tokens = [
        _token("Serum", panel=PanelLocation.FRONT, center_x=250, center_y=200, height_px=40.0),
        _token("DIRECTIONS", panel=PanelLocation.BACK, center_x=750, center_y=100, height_px=15.0),
        _token("Apply daily.", panel=PanelLocation.BACK, center_x=750, center_y=130, height_px=14.0),
        _token("INGREDIENTS", panel=PanelLocation.BACK, center_x=750, center_y=180, height_px=15.0),
        _token("Aqua, Glycerin, Niacinamide,", panel=PanelLocation.BACK, center_x=750, center_y=210, height_px=16.0),
        _token("Phenoxyethanol.", panel=PanelLocation.BACK, center_x=750, center_y=235, height_px=14.0),
        _token("CAUTION", panel=PanelLocation.BACK, center_x=750, center_y=280, height_px=15.0),
        _token("Net Qty:", panel=PanelLocation.BACK, center_x=700, center_y=350, height_px=12.0),
        _token("30 ml", panel=PanelLocation.BACK, center_x=780, center_y=351, height_px=10.5),
        _token("MRP Rs 649.00", panel=PanelLocation.BACK, center_x=720, center_y=385, height_px=11.0),
        _token("(Inclusive of all taxes)", panel=PanelLocation.BACK, center_x=860, center_y=386, height_px=8.0),
    ]
    metrics = extract_ocr_metrics_from_tokens(1200, 950, tokens)
    assert metrics.is_dual_panel is True
    assert metrics.ingredients_text_height_px == 15.0  # median of [16.0, 14.0]
    assert metrics.mrp_text_height_px == 11.0  # excludes "(Inclusive of all taxes)" 8.0 box
    assert metrics.net_qty_text_height_px == 10.5  # matched same-line value box
    assert "Serum" in metrics.front_text
    assert "DIRECTIONS" in metrics.back_text

    single_metrics = extract_ocr_metrics_from_tokens(800, 900, tokens)
    assert single_metrics.is_dual_panel is False


# ---------------------------------------------------------------------------
# Modular rule unit tests (Rules 1.1 through 3.3 + bonus checks)
# ---------------------------------------------------------------------------


def test_clean_pack_passes_all_rules() -> None:
    master = _make_master()
    extracted = _make_extracted()
    metrics = _make_ocr_metrics()
    for rule_fn in ALL_RULES:
        assert rule_fn(extracted, metrics, master) == [], f"{rule_fn.__name__} failed"


def test_rule_1_1_product_name() -> None:
    master = _make_master()
    metrics = _make_ocr_metrics()

    missing = rule_1_1_product_name(_make_extracted(product_name_front=None), metrics, master)
    assert missing[0].error_type == "MISSING_PRODUCT_NAME"
    assert missing[0].detail.startswith("Rule 1.1:")

    typo = rule_1_1_product_name(
        _make_extracted(product_name_front="Botanical Glow Face Serun"), metrics, master
    )
    assert typo[0].error_type == "PRODUCT_NAME_SPELLING_ERROR"
    assert "2.2" in typo[0].detail

    mismatch = rule_1_1_product_name(
        _make_extracted(product_name_front="Completely Different Wash"), metrics, master
    )
    assert mismatch[0].error_type == "PRODUCT_NAME_MISMATCH"


def test_rule_1_2_net_quantity() -> None:
    master = _make_master(net_quantity="30 ml")
    metrics = _make_ocr_metrics()

    assert rule_1_2_net_quantity(
        _make_extracted(net_qty_front="30.0 ml", net_qty_back="30 ml"), metrics, master
    ) == []

    missing = rule_1_2_net_quantity(
        _make_extracted(net_qty_front=None, net_qty_back=None), metrics, master
    )
    assert missing[0].error_type == "MISSING_NET_QUANTITY"

    panel_mismatch = rule_1_2_net_quantity(
        _make_extracted(net_qty_front="30 ml", net_qty_back="50 ml"), metrics, master
    )
    assert any(f.error_type == "NET_QUANTITY_PANEL_MISMATCH" for f in panel_mismatch)

    unit_mismatch = rule_1_2_net_quantity(
        _make_extracted(net_qty_front="30 g", net_qty_back="30 g"), metrics, master
    )
    assert unit_mismatch[0].error_type == "NET_QUANTITY_UNIT_MISMATCH"

    qty_mismatch = rule_1_2_net_quantity(
        _make_extracted(net_qty_front="50 ml", net_qty_back="50 ml"), metrics, master
    )
    assert qty_mismatch[0].error_type == "NET_QUANTITY_MISMATCH"


def test_rule_1_3_and_1_4_mrp_and_taxes() -> None:
    master = _make_master(mrp_inr=Decimal("499.00"))
    metrics = _make_ocr_metrics()

    assert rule_1_3_mrp(
        _make_extracted(mrp_raw="MRP ₹499", mrp_value=Decimal("499")), metrics, master
    ) == []

    assert rule_1_3_mrp(_make_extracted(mrp_raw=None, mrp_value=None), metrics, master)[0].error_type == "MISSING_MRP"

    bad_fmt = rule_1_3_mrp(_make_extracted(mrp_raw="MRP 499", mrp_value=Decimal("499")), metrics, master)
    assert bad_fmt[0].error_type == "INVALID_MRP_FORMAT"

    wrong_val = rule_1_3_mrp(_make_extracted(mrp_raw="MRP Rs 599", mrp_value=Decimal("599")), metrics, master)
    assert wrong_val[0].error_type == "MRP_MISMATCH"

    assert rule_1_4_inclusive_taxes(
        _make_extracted(inclusive_of_all_taxes_present=False, inclusive_of_all_taxes_near_mrp=False),
        metrics,
        master,
    )[0].error_type == "MISSING_INCLUSIVE_OF_TAXES"

    not_near = rule_1_4_inclusive_taxes(
        _make_extracted(inclusive_of_all_taxes_present=True, inclusive_of_all_taxes_near_mrp=False),
        metrics,
        master,
    )
    assert not_near[0].error_type == "MISSING_INCLUSIVE_OF_TAXES"
    assert "adjacent" in not_near[0].detail.lower()


def test_rules_1_5_to_1_10_and_1_12() -> None:
    master = _make_master()
    metrics = _make_ocr_metrics()

    assert rule_1_5_batch_no(_make_extracted(batch_no_label_present=False), metrics, master)[0].error_type == "MISSING_BATCH_NUMBER"
    assert rule_1_5_batch_no(_make_extracted(batch_no_value=None), metrics, master)[0].error_type == "MISSING_BATCH_NUMBER"

    assert rule_1_6_mfg_date(_make_extracted(mfg_date_raw=None), metrics, master)[0].error_type == "MISSING_MFG_DATE"
    assert rule_1_6_mfg_date(_make_extracted(mfg_date_raw="2026"), metrics, master)[0].error_type == "INVALID_MFG_DATE"

    assert rule_1_7_expiry_date(_make_extracted(expiry_date_raw=None), metrics, master)[0].error_type == "MISSING_EXPIRY_DATE"
    assert rule_1_7_expiry_date(_make_extracted(expiry_label=None), metrics, master)[0].error_type == "MISSING_EXPIRY_DATE"
    exp_before = rule_1_7_expiry_date(
        _make_extracted(mfg_date_raw="11/2026", expiry_date_raw="10/2026"), metrics, master
    )
    assert [f.error_type for f in exp_before] == ["EXPIRY_BEFORE_MFG_DATE"]

    # Marketed by alone must NEVER satisfy Rule 1.8.
    no_mfr = rule_1_8_manufacturer(
        _make_extracted(manufacturer_name_and_address=None, marketed_by_text="Pilgrim, Mumbai 400069"),
        metrics,
        master,
    )
    assert no_mfr[0].error_type == "MISSING_MANUFACTURER_DETAILS"
    assert "Marketed by" in no_mfr[0].detail

    no_pin = rule_1_8_manufacturer(
        _make_extracted(manufacturer_name_and_address="Acme Cosmetics, Plot 14, Raigad, Maharashtra"),
        metrics,
        master,
    )
    assert no_pin[0].error_type == "MISSING_MANUFACTURER_PIN"

    assert rule_1_9_mfg_licence(_make_extracted(mfg_licence_no=None), metrics, master)[0].error_type == "MISSING_MFG_LICENCE"

    assert rule_1_10_customer_care(
        _make_extracted(customer_care_raw="Mon-Sat 10am-6pm", customer_care_email=None, customer_care_phone=None),
        metrics,
        master,
    )[0].error_type == "MISSING_CUSTOMER_CARE"
    assert rule_1_10_customer_care(
        _make_extracted(customer_care_raw="care@example.com", customer_care_email=None, customer_care_phone=None),
        metrics,
        master,
    ) == []

    dir_caut = rule_1_12_directions_cautions(
        _make_extracted(directions_text=None, cautions_text=None), metrics, master
    )
    assert {f.error_type for f in dir_caut} == {"MISSING_DIRECTIONS", "MISSING_CAUTIONS"}


def test_rule_1_11_ingredients_spelling_missing_extra_duplicate_and_order() -> None:
    master = _make_master()
    metrics = _make_ocr_metrics()

    # Spelling typo aligns cleanly (no false MISSING + EXTRA double report).
    typo = rule_1_11_ingredients(
        _make_extracted(
            ingredients_raw_list=["Aqua", "Glycerin", "Niacinamde", "Sodium Hyaluronate", "Phenoxyethanol"]
        ),
        metrics,
        master,
    )
    assert [f.error_type for f in typo] == ["INGREDIENT_SPELLING_ERROR"]
    assert typo[0].rule_id == "2.2"

    # Missing + extra + duplicate detected independently.
    combo = rule_1_11_ingredients(
        _make_extracted(
            ingredients_raw_list=["Aqua", "Aqua", "Glycerin", "Niacinamide", "MysteryOil", "Phenoxyethanol"]
        ),
        metrics,
        master,
    )
    assert {f.error_type for f in combo} == {
        "DUPLICATE_INGREDIENT",
        "MISSING_INGREDIENT",
        "EXTRA_INGREDIENT",
    }

    # Out-of-order (even when spelling-aligned) caught accurately.
    reordered = rule_1_11_ingredients(
        _make_extracted(
            ingredients_raw_list=["Aqua", "Niacinamde", "Glycerin", "Sodium Hyaluronate", "Phenoxyethanol"]
        ),
        metrics,
        master,
    )
    assert {f.error_type for f in reordered} == {
        "INGREDIENT_SPELLING_ERROR",
        "INGREDIENT_ORDER_MISMATCH",
    }


def test_rule_2_1_legibility_font_size() -> None:
    master = _make_master()

    # OCR confirms MRP & Net Qty smaller than 0.82 * 14.0 = 11.48.
    small_ocr = rule_2_1_legibility_font_size(
        _make_extracted(),
        _make_ocr_metrics(ingredients_text_height_px=14.0, mrp_text_height_px=9.0, net_qty_text_height_px=10.0),
        master,
    )
    assert {f.error_type for f in small_ocr} == {"MRP_FONT_TOO_SMALL", "NET_QTY_FONT_TOO_SMALL"}

    # Guard against LLM false positive when OCR measured >= 0.92 * ingredients height.
    guarded = rule_2_1_legibility_font_size(
        _make_extracted(
            visual_mrp_smaller_than_ingredients=True,
            visual_net_qty_smaller_than_ingredients=True,
        ),
        _make_ocr_metrics(ingredients_text_height_px=14.0, mrp_text_height_px=13.5, net_qty_text_height_px=14.0),
        master,
    )
    assert guarded == []

    # When OCR couldn't measure height, visual flag still catches tiny text.
    visual_only = rule_2_1_legibility_font_size(
        _make_extracted(visual_mrp_smaller_than_ingredients=True),
        _make_ocr_metrics(ingredients_text_height_px=14.0, mrp_text_height_px=None),
        master,
    )
    assert [f.error_type for f in visual_only] == ["MRP_FONT_TOO_SMALL"]


def test_rule_2_2_headings_spelling() -> None:
    master = _make_master()
    metrics = _make_ocr_metrics()

    bad = rule_2_2_headings_spelling(
        _make_extracted(section_headings_raw=["DIRECTONS", "INGREDENTS", "CAUTIONS", "DIRECTIONS FOR USE"]),
        metrics,
        master,
    )
    assert len(bad) == 2
    assert all(f.error_type == "HEADING_SPELLING_ERROR" for f in bad)
    assert all(f.detail.startswith("Rule 2.2:") for f in bad)


def test_rule_3_claims_and_stage_4_selective_invocation() -> None:
    master = _make_master(
        approved_claims=["Boosts radiance", "Dermatologically tested", "Clinically proven hydration"]
    )
    extracted = _make_extracted(
        claims_found=[
            ExtractedClaim(text="Boosts radiance", panel=PanelLocation.FRONT),  # exact -> pass
            ExtractedClaim(text="Clinically proven hydration", panel=PanelLocation.FRONT),  # exact approved
            ExtractedClaim(text="Cures acne overnight", panel=PanelLocation.FRONT),  # 3.2 medical ban
            ExtractedClaim(text="100% guaranteed results", panel=PanelLocation.FRONT),  # 3.3 absolute ban
            ExtractedClaim(text="Gives skin a glowing look", panel=PanelLocation.FRONT),  # Stage 4 -> equiv
            ExtractedClaim(text="Erases wrinkles forever", panel=PanelLocation.FRONT),  # Stage 4 -> unapproved
            ExtractedClaim(text="10% active vitamin complex", panel=PanelLocation.FRONT),  # not 100% -> Stage 4
        ]
    )

    seen_candidates: list[str] = []

    def _mock_matcher(candidates: list[str], approved: list[str]) -> ClaimMatchResult:
        seen_candidates.extend(candidates)
        return ClaimMatchResult(
            verdicts=[
                ClaimMatchVerdict(claim="Gives skin a glowing look", equivalent=True, matched_approved_claim="Boosts radiance"),
                ClaimMatchVerdict(claim="Erases wrinkles forever", equivalent=False, reasoning="New anti-aging claim."),
                ClaimMatchVerdict(claim="10% active vitamin complex", equivalent=False, reasoning="Not in approved claims."),
            ],
            provider_used="gemini",
            cost_usd_estimate=Decimal("0.000120"),
        )

    result = run_check_pipeline(
        b"fake-bytes",
        master,
        ocr_fn=lambda _: _make_ocr_metrics(),
        vision_fn=lambda _: VisionExtractionResult(
            extracted=extracted,
            provider_used="gemini",
            cost_usd_estimate=Decimal("0.000500"),
            raw_json=extracted.model_dump(mode="json"),
        ),
        claim_matcher_fn=_mock_matcher,
    )

    # Exact matches and 3.2/3.3 banned claims must NOT be sent to Stage 4 LLM.
    assert seen_candidates == [
        "Gives skin a glowing look",
        "Erases wrinkles forever",
        "10% active vitamin complex",
    ]
    error_types = [f.error_type for f in result.findings]
    assert "BANNED_MEDICAL_CLAIM" in error_types
    assert "BANNED_ABSOLUTE_CLAIM" in error_types
    assert error_types.count("UNAPPROVED_CLAIM") == 2
    assert result.cost_usd_estimate == Decimal("0.000620")

    # Standalone rule_3_claims also works purely offline.
    offline = rule_3_claims(extracted, _make_ocr_metrics(), master)
    assert any(f.error_type == "BANNED_MEDICAL_CLAIM" for f in offline)


# ---------------------------------------------------------------------------
# Anti-autocorrect reconciler tests
# ---------------------------------------------------------------------------


def test_reconciler_catches_silent_llm_autocorrections() -> None:
    master = _make_master()
    # Vision silently autocorrected Serun -> Serum, DIRECTONS -> DIRECTIONS, Niacinamde -> Niacinamide.
    vision_extracted = _make_extracted(
        product_name_front="Botanical Glow Face Serum",
        section_headings_raw=["DIRECTIONS", "INGREDIENTS", "CAUTION"],
        ingredients_raw_list=["Aqua", "Glycerin", "Niacinamide", "Sodium Hyaluronate", "Phenoxyethanol"],
    )
    ocr_metrics = _make_ocr_metrics(
        raw_tokens=[
            _token("Botanical Glow Face Serun", panel=PanelLocation.FRONT, confidence=0.95),
            _token("DIRECTONS", panel=PanelLocation.BACK, confidence=0.98),
            _token("INGREDIENTS", panel=PanelLocation.BACK, confidence=0.99),
            _token("CAUTIONS", panel=PanelLocation.BACK, confidence=0.99),  # valid plural word -> no swap!
            _token("Niacinamde", panel=PanelLocation.BACK, confidence=0.92),
            _token("Glycern", panel=PanelLocation.BACK, confidence=0.50),  # below 0.70 threshold -> ignored!
        ]
    )

    reconciled, notes = reconcile_extraction(vision_extracted, ocr_metrics, master)
    assert reconciled.product_name_front == "Botanical Glow Face Serun"
    assert reconciled.section_headings_raw == ["DIRECTONS", "INGREDIENTS", "CAUTION"]
    assert "Niacinamde" in reconciled.ingredients_raw_list
    assert "Glycerin" in reconciled.ingredients_raw_list  # low-confidence OCR ignored
    assert len(notes) == 3

    assert rule_1_1_product_name(reconciled, ocr_metrics, master)[0].error_type == "PRODUCT_NAME_SPELLING_ERROR"
    assert rule_2_2_headings_spelling(reconciled, ocr_metrics, master)[0].error_type == "HEADING_SPELLING_ERROR"
    assert rule_1_11_ingredients(reconciled, ocr_metrics, master)[0].error_type == "INGREDIENT_SPELLING_ERROR"


def test_reconciler_section_scoping_concatenation_and_anti_hallucination() -> None:
    master = _make_master(
        ingredients_in_order=["Aqua", "Glycerin", "Ascorbyl Glucoside", "Cocos Nucifera Oil", "Phenoxyethanol"]
    )
    # Vision outputs exact 'Cocos' (OCR dropped space -> 'CocosNucifera') AND hallucinates 'Ascorbyil'
    # while high-conf OCR INGREDIENTS block contains exact 'AscorbylGlucoside'.
    # CAUTION block has 'cool' (edit_dist=2 from 'Cocos'), which must NEVER contaminate ingredients.
    vision_extracted = _make_extracted(
        ingredients_raw_list=["Aqua", "Glycerin", "Ascorbyil Glucoside", "Cocos Nucifera Oil", "Phenoxyethanol"],
    )
    ocr_metrics = _make_ocr_metrics(
        raw_tokens=[
            _token("INGREDIENTS", panel=PanelLocation.BACK, confidence=0.99, center_y=150),
            _token("Aqua,Glycerin,AscorbylGlucoside,", panel=PanelLocation.BACK, confidence=0.93, center_y=180),
            _token("CocosNucifera Oil,Phenoxyethanol.", panel=PanelLocation.BACK, confidence=0.97, center_y=200),
            _token("CAUTION", panel=PanelLocation.BACK, confidence=1.00, center_y=240),
            _token("Store in a cool, dry place.", panel=PanelLocation.BACK, confidence=0.99, center_y=270),
        ]
    )

    reconciled, notes = reconcile_extraction(vision_extracted, ocr_metrics, master)
    assert reconciled.ingredients_raw_list == [
        "Aqua",
        "Glycerin",
        "Ascorbyl Glucoside",
        "Cocos Nucifera Oil",
        "Phenoxyethanol",
    ]
    assert rule_1_11_ingredients(reconciled, ocr_metrics, master) == []
    assert len(notes) == 1
    assert "Anti-hallucination" in notes[0]
    assert "Ascorbyil" in notes[0]


def test_reconciler_strict_distance_for_short_words() -> None:
    master = _make_master(ingredients_in_order=["Cocos Nucifera Oil"])
    vision_extracted = _make_extracted(ingredients_raw_list=["Cocos Nucifera Oil"])
    ocr_metrics = _make_ocr_metrics(
        raw_tokens=[
            _token("INGREDIENTS", panel=PanelLocation.BACK, confidence=0.99, center_y=150),
            _token("cool Nucifera Oil", panel=PanelLocation.BACK, confidence=0.98, center_y=180),
        ]
    )
    reconciled, notes = reconcile_extraction(vision_extracted, ocr_metrics, master)
    # edit_dist=2 on a 5-letter word ('Cocos' vs 'cool') must NOT trigger replacement.
    assert reconciled.ingredients_raw_list == ["Cocos Nucifera Oil"]
    assert notes == []


def test_rule_3_ignores_exact_master_variant_subtitle() -> None:
    master = _make_master(
        product_name="Hyaluronic Gel",
        variant="72-hour hydration",
        approved_claims=["Long-lasting hydration"],
    )
    extracted = _make_extracted(
        product_name_front="Hyaluronic Gel",
        variant_front="72-hour hydration",
        claims_found=[
            ExtractedClaim(text="72-hour hydration", panel=PanelLocation.FRONT),
            ExtractedClaim(text="Long-lasting hydration", panel=PanelLocation.FRONT),
        ],
    )
    assert rule_3_claims(extracted, _make_ocr_metrics(), master) == []

    # A non-master unapproved claim must still be flagged.
    extracted_bad = _make_extracted(
        product_name_front="Hyaluronic Gel",
        variant_front="99-hour miracle hydration",
        claims_found=[ExtractedClaim(text="99-hour miracle hydration", panel=PanelLocation.FRONT)],
    )
    bad = rule_3_claims(extracted_bad, _make_ocr_metrics(), master)
    assert any(f.error_type == "BANNED_ABSOLUTE_CLAIM" for f in bad)


# ---------------------------------------------------------------------------
# Vision client retry, failover, cost estimate, and claim_matcher tests
# ---------------------------------------------------------------------------


def test_vision_client_retries_failover_and_cost_estimation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(vision_mod, "_RETRY_WAIT", wait_none())
    monkeypatch.setattr(settings, "VISION_PRIMARY_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(settings, "GEMINI_MODEL", "gemini-2.5-flash")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "test-openai-key")
    monkeypatch.setattr(settings, "OPENAI_MODEL", "gpt-4o-mini")

    assert vision_mod.is_api_key_configured("replace_with_gemini_api_key") is False
    assert vision_mod.is_api_key_configured("test-gemini-key") is True

    # Case 1: Gemini returns 429 -> 503 -> 200 (retries succeed with cost estimate).
    gemini_responses = iter(
        [
            httpx.Response(429, text="rate limited"),
            httpx.Response(503, text="service unavailable"),
            httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {"text": '{"product_name_front": "Test Serum"}'}
                                ]
                            }
                        }
                    ],
                    "usageMetadata": {"promptTokenCount": 1000, "candidatesTokenCount": 200},
                },
            ),
        ]
    )

    class _FakeClient1:
        def __init__(self, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            assert "x-goog-api-key" in headers
            return next(gemini_responses)

    monkeypatch.setattr(httpx, "Client", _FakeClient1)
    res1 = vision_mod.extract_pack_data(b"\x89PNG\r\n\x1a\nfake")
    assert res1.provider_used == "gemini"
    assert res1.extracted.product_name_front == "Test Serum"
    # 1000 * 0.30/1M + 200 * 2.50/1M = 0.0003 + 0.0005 = 0.000800
    assert res1.cost_usd_estimate == Decimal("0.000800")

    # Case 2: Gemini exhausts 500 retries -> automatic failover to OpenAI succeeds.
    calls: list[str] = []

    class _FakeClient2:
        def __init__(self, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            calls.append(url)
            if "generativelanguage.googleapis.com" in url:
                return httpx.Response(500, text="server error")
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": '{"product_name_front": "OpenAI Fallback Serum"}'
                            }
                        }
                    ],
                    "usage": {"prompt_tokens": 2000, "completion_tokens": 500},
                },
            )

    monkeypatch.setattr(httpx, "Client", _FakeClient2)
    res2 = vision_mod.extract_pack_data(b"\x89PNG\r\n\x1a\nfake")
    assert res2.provider_used == "openai"
    assert res2.extracted.product_name_front == "OpenAI Fallback Serum"
    assert len([u for u in calls if "googleapis" in u]) == 4  # 1 + 3 retries
    # 2000 * 0.15/1M + 500 * 0.60/1M = 0.0003 + 0.0003 = 0.000600
    assert res2.cost_usd_estimate == Decimal("0.000600")

    # Case 3: Both providers fail -> raises VisionProviderError.
    class _FakeClientFail:
        def __init__(self, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            return httpx.Response(502, text="bad gateway")

    monkeypatch.setattr(httpx, "Client", _FakeClientFail)
    with pytest.raises(vision_mod.VisionProviderError):
        vision_mod.extract_pack_data(b"\x89PNG\r\n\x1a\nfake")

    # Case 4: HTTP 429 insufficient_quota fails fast without wasting retries.
    quota_calls: list[str] = []

    class _FakeClientQuota:
        def __init__(self, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            quota_calls.append(url)
            return httpx.Response(
                429,
                json={"error": {"type": "insufficient_quota", "message": "You have no credits remaining."}},
            )

    monkeypatch.setattr(httpx, "Client", _FakeClientQuota)
    with pytest.raises(vision_mod.VisionProviderError, match="quota exhausted"):
        vision_mod.extract_pack_data(b"\x89PNG\r\n\x1a\nfake")
    assert len(quota_calls) == 2  # 1 attempt per provider, 0 retries wasted


def test_claim_matcher_fail_safe_on_omitted_claim(monkeypatch: pytest.MonkeyPatch) -> None:
    def _mock_generate_json(prompt: str, *, system_prompt: str | None = None):
        return (
            {
                "results": [
                    {
                        "claim": "Adds luminous glow",
                        "equivalent": True,
                        "matched_approved_claim": "Boosts radiance",
                        "reasoning": "Same meaning.",
                    }
                ]
            },
            "gemini",
            Decimal("0.000050"),
        )

    monkeypatch.setattr("app.checker.claim_matcher.generate_json_text", _mock_generate_json)
    result = match_claims_semantically(
        ["Adds luminous glow", "Omitted claim from LLM"],
        ["Boosts radiance"],
    )
    assert result.provider_used == "gemini"
    assert result.verdicts[0].equivalent is True
    assert result.verdicts[1].equivalent is False


# ---------------------------------------------------------------------------
# FastAPI + PostgreSQL integration tests (upload auto-check, failure resilience, recheck)
# ---------------------------------------------------------------------------


@pytest.fixture()
def checker_api_client(
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> TestClient:
    seed_all(db_session, default_password=_TEST_PASSWORD)
    monkeypatch.setattr(storage_mod, "get_local_uploads_dir", lambda: tmp_path / "uploads")
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    if not settings.JWT_SECRET_KEY:
        monkeypatch.setattr(settings, "JWT_SECRET_KEY", "test-only-jwt-secret-key-for-pytest-32b")

    def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def _login_headers(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"email": email, "password": _TEST_PASSWORD})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_upload_auto_check_and_failure_resilience_and_recheck(
    checker_api_client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = _login_headers(checker_api_client, "design1@example.invalid")
    regulatory_headers = _login_headers(checker_api_client, "regulatory@example.invalid")

    # 1. Simulate external Vision API failure during upload -> upload still returns 201!
    def _failing_vision(_bytes: bytes):
        raise vision_mod.VisionProviderError("Simulated 503 outage")

    monkeypatch.setattr(pipeline_mod, "run_ocr", lambda _bytes: _make_ocr_metrics())
    monkeypatch.setattr(pipeline_mod, "extract_pack_data", _failing_vision)

    with _SAMPLE_PNG.open("rb") as fh:
        fail_upload = checker_api_client.post(
            "/api/artworks/upload",
            headers=headers,
            data={"product_code": "P1", "artwork_code": "CHK1"},
            files={"file": (_SAMPLE_PNG.name, fh, "image/png")},
        )
    assert fail_upload.status_code == 201, fail_upload.text
    body = fail_upload.json()
    version_id = body["version_id"]
    assert body["check_status"] == CheckStatus.FAILED.value
    assert body["workflow_status"] == WorkflowStatus.IN_REVIEW.value
    assert body["current_step_index"] == 1

    # CHECK_FAILED audit event recorded and hash chain remains valid (verified by Regulatory).
    assert checker_api_client.get("/api/audit/verify", headers=headers).status_code == 403
    assert checker_api_client.get("/api/audit/verify", headers=regulatory_headers).json()["valid"] is True
    failed_events = db_session.execute(
        select(AuditLog).where(AuditLog.event_type == "CHECK_FAILED")
    ).scalars().all()
    assert len(failed_events) == 1

    # 2. Recover Vision API and call POST /api/versions/{version_id}/recheck -> PASS, workflow untouched!
    clean_extracted = _make_extracted(
        product_name_front="Red Vine Face Serum",
        variant_front="with Resveratrol & Niacinamide",
        net_qty_front="30 ml",
        net_qty_back="30 ml",
        mrp_raw="MRP Rs 649.00",
        mrp_value=Decimal("649.00"),
        ingredients_raw_list=[
            "Aqua",
            "Glycerin",
            "Niacinamide",
            "Vitis Vinifera (Red Vine) Extract",
            "Resveratrol",
            "Sodium Hyaluronate",
            "Phenoxyethanol",
            "Ethylhexylglycerin",
        ],
        claims_found=[ExtractedClaim(text="Boosts radiance", panel=PanelLocation.FRONT)],
    )
    monkeypatch.setattr(
        pipeline_mod,
        "extract_pack_data",
        lambda _bytes: VisionExtractionResult(
            extracted=clean_extracted,
            provider_used="gemini",
            cost_usd_estimate=Decimal("0.000450"),
            raw_json=clean_extracted.model_dump(mode="json"),
        ),
    )

    recheck_resp = checker_api_client.post(f"/api/versions/{version_id}/recheck", headers=headers)
    assert recheck_resp.status_code == 200, recheck_resp.text
    recheck_body = recheck_resp.json()
    assert recheck_body["status"] == CheckRunStatus.COMPLETED.value
    assert recheck_body["check_status"] == CheckStatus.PASS.value
    assert recheck_body["findings"] == []

    version_row = db_session.execute(
        select(ArtworkVersion).where(ArtworkVersion.id == UUID(version_id))
    ).scalar_one()
    assert version_row.check_status == CheckStatus.PASS
    assert version_row.workflow_status == WorkflowStatus.IN_REVIEW
    assert version_row.current_step_index == 1

    runs = db_session.execute(
        select(CheckRun).where(CheckRun.version_id == UUID(version_id))
    ).scalars().all()
    assert len(runs) == 2

    # 3. Recheck with an OCR-caught typo persists ISSUES_FOUND, CheckFinding, reconciliation_notes, CHECK_COMPLETED.
    monkeypatch.setattr(
        pipeline_mod,
        "run_ocr",
        lambda _bytes: _make_ocr_metrics(
            raw_tokens=[_token("DIRECTONS", panel=PanelLocation.BACK, confidence=0.97)]
        ),
    )
    issue_recheck = checker_api_client.post(f"/api/versions/{version_id}/recheck", headers=headers)
    assert issue_recheck.status_code == 200, issue_recheck.text
    issue_body = issue_recheck.json()
    assert issue_body["status"] == CheckRunStatus.COMPLETED.value
    assert issue_body["check_status"] == CheckStatus.ISSUES_FOUND.value
    assert [f["error_type"] for f in issue_body["findings"]] == ["HEADING_SPELLING_ERROR"]

    persisted_findings = db_session.execute(
        select(CheckFinding).where(CheckFinding.check_run_id == UUID(issue_body["id"]))
    ).scalars().all()
    assert len(persisted_findings) == 1

    persisted_run = db_session.execute(
        select(CheckRun).where(CheckRun.id == UUID(issue_body["id"]))
    ).scalar_one()
    assert len(persisted_run.ocr_metrics_json["reconciliation_notes"]) == 1

    completed_events = db_session.execute(
        select(AuditLog).where(AuditLog.event_type == "CHECK_COMPLETED")
    ).scalars().all()
    assert len(completed_events) == 2
    assert checker_api_client.get("/api/audit/verify", headers=regulatory_headers).json()["valid"] is True

    # Workflow status MUST still be IN_REVIEW at Step 1.
    db_session.refresh(version_row)
    assert version_row.workflow_status == WorkflowStatus.IN_REVIEW
    assert version_row.current_step_index == 1

    # 4. Unknown version_id on recheck -> 404.
    assert checker_api_client.post(f"/api/versions/{uuid4()}/recheck", headers=headers).status_code == 404


def test_batch_evaluate_dynamic_product_resolution() -> None:
    products = load_product_master(_REPO_ROOT / "data" / "product_master.csv")
    assert len(products) == 8

    # Exact match from extracted name.
    p, src = resolve_product_master(
        _make_extracted(product_name_front="Red Vine Face Serum"),
        Path("ANY_UNKNOWN_NAME.png"),
        products,
    )
    assert p.product_code == "P1"
    assert src == "exact_name"

    # Fuzzy match when product name has a typo.
    p2, src2 = resolve_product_master(
        _make_extracted(product_name_front="Rosemary Hair Grwth Oil"),
        Path("UNSEEN_FILE.png"),
        products,
    )
    assert p2.product_code == "P2"
    assert src2.startswith("fuzzy_name(")

    # Fallback when product name is missing entirely.
    p5, src5 = resolve_product_master(
        _make_extracted(product_name_front=None),
        Path("A10_Korean_Rice_Face_Wash.png"),
        products,
    )
    assert p5.product_code == "P5"
    assert src5 == "filename_fallback"


def test_rule_3_scans_non_master_variant_front_without_double_reporting() -> None:
    master = _make_master(variant="with Vitamin B3")
    metrics = _make_ocr_metrics()

    # 1. Exact master variant (case-insensitive) -> zero findings.
    clean_extracted = _make_extracted(variant_front="With Vitamin B3", claims_found=[])
    assert rule_3_claims(clean_extracted, metrics, master) == []

    # 2. Harmless non-master variant wording -> no false Rule 3.2/3.3 finding and no Stage 4 call.
    matcher_calls: list[list[str]] = []
    harmless_extracted = _make_extracted(variant_front="with B3 Complex", claims_found=[])
    pipe_res = run_check_pipeline(
        b"unused",
        master,
        ocr_fn=lambda _b: metrics,
        vision_fn=lambda _b: VisionExtractionResult(
            extracted=harmless_extracted,
            provider_used="gemini",
        ),
        claim_matcher_fn=lambda cands, _app: (
            matcher_calls.append(cands) or ClaimMatchResult(verdicts=[])
        ),
    )
    assert pipe_res.findings == []
    assert matcher_calls == []

    # 3. Banned medical + absolute claims tucked into non-master variant_front -> caught on FRONT.
    banned_variant = "Cures acne with 100% results"
    banned_extracted = _make_extracted(variant_front=banned_variant, claims_found=[])
    findings = rule_3_claims(banned_extracted, metrics, master)
    assert {(f.rule_id, f.error_type, f.panel) for f in findings} == {
        ("3.2", "BANNED_MEDICAL_CLAIM", PanelLocation.FRONT),
        ("3.3", "BANNED_ABSOLUTE_CLAIM", PanelLocation.FRONT),
    }
    assert all(f.location_hint == "Front panel variant subtitle" for f in findings)

    # 4. Identical banned text already in claims_found -> no double-reporting.
    dup_extracted = _make_extracted(
        variant_front=banned_variant,
        claims_found=[ExtractedClaim(text=banned_variant, panel=PanelLocation.FRONT)],
    )
    dup_findings = rule_3_claims(dup_extracted, metrics, master)
    assert len(dup_findings) == 2
    assert {(f.rule_id, f.error_type) for f in dup_findings} == {
        ("3.2", "BANNED_MEDICAL_CLAIM"),
        ("3.3", "BANNED_ABSOLUTE_CLAIM"),
    }


@pytest.mark.parametrize("text,banned", [
    ("Permanent results", True),
    ("PERMANENT results", True),
    ("Permanently smooth skin", True),
    ("Impermanent finish", False),
    ("Permanentl finish", False),
])
@pytest.mark.parametrize("as_variant", [False, True])
def test_rule_3_3_permanent_word_boundaries(text: str, banned: bool, as_variant: bool) -> None:
    extracted = _make_extracted(
        variant_front=text if as_variant else "with Vitamin B3",
        claims_found=[] if as_variant else [ExtractedClaim(text=text)],
    )
    findings = rule_3_claims(extracted, _make_ocr_metrics(), _make_master())
    absolute = [finding for finding in findings if finding.rule_id == "3.3"]
    assert bool(absolute) is banned
    assert all(finding.error_type == "BANNED_ABSOLUTE_CLAIM" for finding in absolute)


@pytest.mark.parametrize("equivalent,matched,expected", [
    ("false", "Boosts radiance", False),
    ("true", "Boosts radiance", False),
    (1, "Boosts radiance", False),
    (True, "Invented approved claim", False),
    (True, None, False),
    (False, "Boosts radiance", False),
    (True, "Boosts radiance", True),
])
def test_claim_matcher_requires_boolean_true_and_master_reference(
    monkeypatch: pytest.MonkeyPatch, equivalent, matched, expected: bool,
) -> None:
    monkeypatch.setattr(
        "app.checker.claim_matcher.generate_json_text",
        lambda *_args, **_kwargs: (
            {"results": [{
                "claim": "Adds luminous glow",
                "equivalent": equivalent,
                "matched_approved_claim": matched,
            }]},
            "gemini",
            Decimal("0"),
        ),
    )
    result = match_claims_semantically(["Adds luminous glow"], ["Boosts radiance"])
    assert result.verdicts[0].equivalent is expected
