from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.artworks.models import CheckStatus
from app.checker.models import CheckRunStatus, FindingSeverity, PanelLocation


class OcrToken(BaseModel):
    text: str
    confidence: float
    panel: PanelLocation = PanelLocation.UNKNOWN
    height_px: float
    center_x: float
    center_y: float
    bbox: list[list[float]] = Field(default_factory=list)


class OcrMetrics(BaseModel):
    image_width: int
    image_height: int
    is_dual_panel: bool
    ingredients_text_height_px: float | None = None
    mrp_text_height_px: float | None = None
    net_qty_text_height_px: float | None = None
    raw_tokens: list[OcrToken] = Field(default_factory=list)
    front_text: str = ""
    back_text: str = ""
    reconciliation_notes: list[str] = Field(default_factory=list)


class ExtractedClaim(BaseModel):
    text: str
    panel: PanelLocation = PanelLocation.FRONT

    @field_validator("panel", mode="before")
    @classmethod
    def _coerce_panel(cls, value: Any) -> PanelLocation:
        if isinstance(value, PanelLocation):
            return value
        raw = str(value or "").strip().upper()
        if raw in {p.value for p in PanelLocation}:
            return PanelLocation(raw)
        return PanelLocation.FRONT


class ExtractedPackData(BaseModel):
    product_name_front: str | None = None
    variant_front: str | None = None
    net_qty_front: str | None = None
    net_qty_back: str | None = None
    mrp_raw: str | None = None
    mrp_value: Decimal | None = None
    inclusive_of_all_taxes_present: bool = False
    inclusive_of_all_taxes_near_mrp: bool = False
    batch_no_label_present: bool = False
    batch_no_value: str | None = None
    mfg_date_raw: str | None = None
    expiry_label: str | None = None
    expiry_date_raw: str | None = None
    manufacturer_name_and_address: str | None = None
    marketed_by_text: str | None = None
    mfg_licence_no: str | None = None
    customer_care_raw: str | None = None
    customer_care_email: str | None = None
    customer_care_phone: str | None = None
    ingredients_raw_list: list[str] = Field(default_factory=list)
    directions_text: str | None = None
    cautions_text: str | None = None
    section_headings_raw: list[str] = Field(default_factory=list)
    claims_found: list[ExtractedClaim] = Field(default_factory=list)
    visual_mrp_smaller_than_ingredients: bool = False
    visual_net_qty_smaller_than_ingredients: bool = False

    @field_validator(
        "inclusive_of_all_taxes_present",
        "inclusive_of_all_taxes_near_mrp",
        "batch_no_label_present",
        "visual_mrp_smaller_than_ingredients",
        "visual_net_qty_smaller_than_ingredients",
        mode="before",
    )
    @classmethod
    def _coerce_bool(cls, value: Any) -> bool:
        if isinstance(value, bool):
            return value
        if value is None:
            return False
        if isinstance(value, str):
            return value.strip().lower() in {"true", "yes", "1"}
        return bool(value)

    @field_validator("mrp_value", mode="before")
    @classmethod
    def _coerce_mrp_value(cls, value: Any) -> Decimal | None:
        if value is None or value == "":
            return None
        if isinstance(value, Decimal):
            return value
        cleaned = str(value).replace(",", "").strip()
        for prefix in ("MRP", "mrp", "Rs.", "Rs", "RS.", "RS", "INR", "₹"):
            if cleaned.startswith(prefix):
                cleaned = cleaned[len(prefix) :].strip()
        cleaned = cleaned.rstrip("/-").strip()
        try:
            return Decimal(cleaned)
        except InvalidOperation:
            return None

    @field_validator("ingredients_raw_list", "section_headings_raw", mode="before")
    @classmethod
    def _coerce_str_list(cls, value: Any) -> list[str]:
        if value is None:
            return []
        if isinstance(value, str):
            return [value.strip()] if value.strip() else []
        return [str(item).strip() for item in value if item is not None and str(item).strip()]

    @field_validator("claims_found", mode="before")
    @classmethod
    def _coerce_claims(cls, value: Any) -> list[Any]:
        if not value:
            return []
        out: list[Any] = []
        for item in value:
            if isinstance(item, str):
                if item.strip():
                    out.append({"text": item.strip(), "panel": "FRONT"})
            elif isinstance(item, dict) and str(item.get("text", "")).strip():
                out.append(item)
            elif isinstance(item, ExtractedClaim) and item.text.strip():
                out.append(item)
        return out


class ProductMasterSnapshot(BaseModel):
    product_code: str
    product_name: str
    variant: str
    net_quantity: str
    mrp_inr: Decimal
    ingredients_in_order: list[str]
    approved_claims: list[str]


class FindingDTO(BaseModel):
    rule_id: str
    error_type: str
    severity: FindingSeverity = FindingSeverity.ERROR
    panel: PanelLocation = PanelLocation.UNKNOWN
    location_hint: str = ""
    detail: str


class VisionExtractionResult(BaseModel):
    extracted: ExtractedPackData
    provider_used: str
    cost_usd_estimate: Decimal = Decimal("0")
    input_tokens: int = 0
    output_tokens: int = 0
    raw_json: dict[str, Any] = Field(default_factory=dict)


class ClaimMatchVerdict(BaseModel):
    claim: str
    equivalent: bool
    matched_approved_claim: str | None = None
    reasoning: str = ""


class ClaimMatchResult(BaseModel):
    verdicts: list[ClaimMatchVerdict] = Field(default_factory=list)
    provider_used: str = "none"
    cost_usd_estimate: Decimal = Decimal("0")


class CheckPipelineResult(BaseModel):
    extracted: ExtractedPackData
    ocr_metrics: OcrMetrics
    findings: list[FindingDTO] = Field(default_factory=list)
    provider_used: str
    cost_usd_estimate: Decimal = Decimal("0")
    duration_ms: int
    raw_extraction_json: dict[str, Any] = Field(default_factory=dict)
    check_status: CheckStatus


class CheckFindingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    check_run_id: UUID
    rule_id: str
    error_type: str
    severity: FindingSeverity
    panel: PanelLocation
    location_hint: str
    detail: str


class CheckRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    version_id: UUID
    status: CheckRunStatus
    check_status: CheckStatus
    provider_used: str | None
    cost_usd_estimate: Decimal | None
    duration_ms: int | None
    error_message: str | None
    created_at: datetime
    findings: list[CheckFindingOut] = Field(default_factory=list)
