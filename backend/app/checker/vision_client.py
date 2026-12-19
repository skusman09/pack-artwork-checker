import base64
import json
import logging
import re
from decimal import Decimal
from typing import Any

import httpx
from tenacity import (
    Retrying,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from app.checker.schemas import ExtractedPackData, VisionExtractionResult
from app.core.config import settings

logger = logging.getLogger(__name__)

_GEMINI_ENDPOINT_TEMPLATE = (
    "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
)
_OPENAI_CHAT_ENDPOINT = "https://api.openai.com/v1/chat/completions"

# Published standard API token pricing in USD per 1,000,000 tokens (input, output).
# Sources:
#   Gemini Developer API pricing: https://ai.google.dev/gemini-api/docs/pricing
#     - gemini-2.5-flash: $0.30 / 1M input, $2.50 / 1M output (thinking tokens billed as output)
#     - gemini-2.0-flash: $0.10 / 1M input, $0.40 / 1M output
#     - gemini-2.5-pro:   $1.25 / 1M input, $10.00 / 1M output
#   OpenAI API pricing: https://openai.com/api/pricing/
#     - gpt-4o-mini:      $0.15 / 1M input, $0.60 / 1M output
#     - gpt-4o:           $2.50 / 1M input, $10.00 / 1M output
_MODEL_PRICING_PER_1M: dict[str, tuple[Decimal, Decimal]] = {
    "gemini-3.5-flash-lite": (Decimal("0.30"), Decimal("2.50")),
    "gemini-3.5-flash": (Decimal("1.50"), Decimal("9.00")),
    "gemini-2.5-flash": (Decimal("0.30"), Decimal("2.50")),
    "gemini-2.5-flash-lite": (Decimal("0.10"), Decimal("0.40")),
    "gemini-2.0-flash": (Decimal("0.10"), Decimal("0.40")),
    "gemini-2.5-pro": (Decimal("1.25"), Decimal("10.00")),
    "gpt-4o-mini": (Decimal("0.15"), Decimal("0.60")),
    "gpt-4o": (Decimal("2.50"), Decimal("10.00")),
}
_DEFAULT_PRICING: dict[str, tuple[Decimal, Decimal]] = {
    "gemini": (Decimal("0.30"), Decimal("2.50")),
    "openai": (Decimal("0.15"), Decimal("0.60")),
}

_REQUEST_TIMEOUT_SECONDS = 60.0
_MAX_ATTEMPTS = 4  # 1 initial attempt + 3 retries with exponential backoff
_RETRY_WAIT = wait_exponential(multiplier=1, min=1, max=8)
_CODE_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)

EXTRACTION_PROMPT = """You are a forensic packaging artwork transcriber for Indian cosmetics regulatory QA.
Analyze this packaging artwork image (usually a dual-panel flat layout: LEFT = FRONT panel, RIGHT = BACK panel) and return ONLY a single valid JSON object matching the exact schema below.

CRITICAL VERBATIM EXTRACTION RULES (follow strictly):
1. Transcribe every product name, section heading, marketing claim, and ingredient CHARACTER-FOR-CHARACTER VERBATIM as printed on the image. NEVER silently correct spelling errors, typos, or missing letters (e.g., if the pack prints "Niacinamde" or "DIRECTONS", output "Niacinamde" or "DIRECTONS" exactly).
2. Populate "manufacturer_name_and_address" ONLY from text labelled "Manufactured by" / "Mfd. by". NEVER populate it from "Marketed by". Put "Marketed by" text separately in "marketed_by_text".
3. Set "inclusive_of_all_taxes_present" to true ONLY if the phrase "Inclusive of all taxes" (or equivalent casing) appears on the pack. Set "inclusive_of_all_taxes_near_mrp" to true ONLY if it is visually adjacent to / immediately beside or under the MRP text.
4. Extract "claims_found" as a list of {"text": "...", "panel": "FRONT" | "BACK"} containing ONLY marketing/benefit claims (such as bullet points or tagline claims). Do NOT include brand logos, product title, variant subtitle (e.g., "with ..."), corner metadata labels (e.g., "A01 - FRONT"), net quantity, directions, cautions, or legal declaration box text.
5. Set "visual_mrp_smaller_than_ingredients" to true ONLY if the MRP text is visibly noticeably smaller in font size than the ingredient list text. Set "visual_net_qty_smaller_than_ingredients" to true ONLY if the back-panel net quantity text is visibly noticeably smaller than the ingredient list text. If font sizes look similar or larger, set false.
6. Return null for absent strings/numbers, false for absent booleans, and [] for absent lists. NEVER invent, guess, or fill in missing fields.

Required JSON schema:
{
  "product_name_front": string | null,
  "variant_front": string | null,
  "net_qty_front": string | null,
  "net_qty_back": string | null,
  "mrp_raw": string | null,
  "mrp_value": number | null,
  "inclusive_of_all_taxes_present": boolean,
  "inclusive_of_all_taxes_near_mrp": boolean,
  "batch_no_label_present": boolean,
  "batch_no_value": string | null,
  "mfg_date_raw": string | null,
  "expiry_label": string | null,
  "expiry_date_raw": string | null,
  "manufacturer_name_and_address": string | null,
  "marketed_by_text": string | null,
  "mfg_licence_no": string | null,
  "customer_care_raw": string | null,
  "customer_care_email": string | null,
  "customer_care_phone": string | null,
  "ingredients_raw_list": [string],
  "directions_text": string | null,
  "cautions_text": string | null,
  "section_headings_raw": [string],
  "claims_found": [{"text": string, "panel": "FRONT" | "BACK"}],
  "visual_mrp_smaller_than_ingredients": boolean,
  "visual_net_qty_smaller_than_ingredients": boolean
}

Notes on specific fields:
- "mrp_raw": exact printed MRP text (e.g., "MRP Rs 649.00" or "MRP ₹449"), excluding "(Inclusive of all taxes)" when easy to separate.
- "expiry_label": exact label if printed (e.g., "Use before" or "Expiry"), else null.
- "batch_no_label_present": true ONLY if the explicit label "Batch No." / "Batch No" is printed next to a batch number.
- "ingredients_raw_list": ordered list of every ingredient printed under the Ingredients heading, preserving exact spelling and printed order.
- "section_headings_raw": list of all section/block headings printed on the pack verbatim (e.g., "DIRECTIONS", "INGREDIENTS", "CAUTION").
"""


class VisionProviderError(RuntimeError):
    """Raised when Vision LLM extraction or JSON generation fails across configured providers."""


class _RetryableProviderError(RuntimeError):
    """Transient HTTP 429, 5xx, timeout, or transport error eligible for exponential retry."""


class _FatalProviderError(RuntimeError):
    """Non-retryable provider error (bad key, 400/401/403/404, malformed response)."""


def is_api_key_configured(api_key: str | None) -> bool:
    """Return True if an API key is non-empty and not an .env.example placeholder."""
    if not api_key:
        return False
    cleaned = api_key.strip()
    return bool(cleaned) and not cleaned.startswith("replace_with_")


def estimate_cost_usd(
    provider: str,
    model: str,
    input_tokens: int,
    output_tokens: int,
) -> Decimal:
    """Estimate request cost in USD from provider/model token counts."""
    in_rate, out_rate = _MODEL_PRICING_PER_1M.get(
        model.strip().lower(),
        _DEFAULT_PRICING.get(provider, (Decimal("0.30"), Decimal("2.50"))),
    )
    million = Decimal("1000000")
    cost = (Decimal(max(0, input_tokens)) * in_rate + Decimal(max(0, output_tokens)) * out_rate) / million
    return cost.quantize(Decimal("0.000001"))


def _detect_image_mime_type(image_bytes: bytes) -> str:
    if image_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    return "image/png"


def _strip_json_fences(raw_text: str) -> str:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = _CODE_FENCE_RE.sub("", cleaned).strip()
    return cleaned


def _parse_json_object(raw_text: str) -> dict[str, Any]:
    cleaned = _strip_json_fences(raw_text)
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError(f"Expected JSON object from LLM, got {type(parsed).__name__}")
    return parsed


def _provider_order() -> list[str]:
    primary = settings.VISION_PRIMARY_PROVIDER.strip().lower()
    if primary == "openai":
        return ["openai", "gemini"]
    return ["gemini", "openai"]


def _execute_with_retry(fn):
    retrying = Retrying(
        reraise=True,
        stop=stop_after_attempt(_MAX_ATTEMPTS),
        wait=_RETRY_WAIT,
        retry=retry_if_exception_type(_RetryableProviderError),
    )
    for attempt in retrying:
        with attempt:
            return fn()


def _raise_for_http_status(response: httpx.Response, provider: str) -> None:
    status_code = response.status_code
    body_lower = response.text[:500].lower()
    if status_code == 429 and (
        "insufficient_quota" in body_lower or "no credits remaining" in body_lower
    ):
        raise _FatalProviderError(
            f"{provider} returned non-retryable HTTP 429 (quota exhausted): {response.text[:300]}"
        )
    if status_code == 429 or 500 <= status_code <= 599:
        raise _RetryableProviderError(
            f"{provider} returned transient HTTP {status_code}: {response.text[:300]}"
        )
    if status_code >= 400:
        raise _FatalProviderError(
            f"{provider} returned HTTP {status_code}: {response.text[:300]}"
        )


def _call_gemini(
    *,
    prompt: str,
    image_bytes: bytes | None,
    system_prompt: str | None = None,
) -> tuple[dict[str, Any], int, int, str]:
    api_key = settings.GEMINI_API_KEY
    model = settings.GEMINI_MODEL
    if not is_api_key_configured(api_key):
        raise _FatalProviderError("GEMINI_API_KEY is not configured.")

    url = _GEMINI_ENDPOINT_TEMPLATE.format(model=model)
    headers = {
        "x-goog-api-key": api_key.strip(),
        "Content-Type": "application/json",
    }
    parts: list[dict[str, Any]] = [{"text": prompt}]
    if image_bytes is not None:
        parts.append(
            {
                "inline_data": {
                    "mime_type": _detect_image_mime_type(image_bytes),
                    "data": base64.b64encode(image_bytes).decode("ascii"),
                }
            }
        )

    payload: dict[str, Any] = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "temperature": 0.0,
            "responseMimeType": "application/json",
        },
    }
    if system_prompt:
        payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}

    def _do_request() -> httpx.Response:
        try:
            with httpx.Client(timeout=_REQUEST_TIMEOUT_SECONDS) as client:
                response = client.post(url, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            raise _RetryableProviderError(f"gemini network error: {exc}") from exc
        _raise_for_http_status(response, "gemini")
        return response

    response = _execute_with_retry(_do_request)
    try:
        body = response.json()
        candidates = body.get("candidates") or []
        content_parts = (candidates[0].get("content") or {}).get("parts") or []
        text_chunks = [
            str(part["text"])
            for part in content_parts
            if isinstance(part, dict) and part.get("text") and not part.get("thought")
        ]
        raw_text = "\n".join(text_chunks)
        parsed = _parse_json_object(raw_text)
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise _FatalProviderError(f"gemini returned invalid JSON payload: {exc}") from exc

    usage = body.get("usageMetadata") or {}
    input_tokens = int(usage.get("promptTokenCount") or 0)
    output_tokens = int(usage.get("candidatesTokenCount") or 0) + int(
        usage.get("thoughtsTokenCount") or 0
    )
    return parsed, input_tokens, output_tokens, model


def _call_openai(
    *,
    prompt: str,
    image_bytes: bytes | None,
    system_prompt: str | None = None,
) -> tuple[dict[str, Any], int, int, str]:
    api_key = settings.OPENAI_API_KEY
    model = settings.OPENAI_MODEL
    if not is_api_key_configured(api_key):
        raise _FatalProviderError("OPENAI_API_KEY is not configured.")

    headers = {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json",
    }

    messages: list[dict[str, Any]] = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})

    if image_bytes is not None:
        mime_type = _detect_image_mime_type(image_bytes)
        b64 = base64.b64encode(image_bytes).decode("ascii")
        user_content: Any = [
            {"type": "text", "text": prompt},
            {
                "type": "image_url",
                "image_url": {"url": f"data:{mime_type};base64,{b64}", "detail": "high"},
            },
        ]
    else:
        user_content = prompt

    messages.append({"role": "user", "content": user_content})

    payload: dict[str, Any] = {
        "model": model,
        "temperature": 0.0,
        "response_format": {"type": "json_object"},
        "messages": messages,
    }

    def _do_request() -> httpx.Response:
        try:
            with httpx.Client(timeout=_REQUEST_TIMEOUT_SECONDS) as client:
                response = client.post(_OPENAI_CHAT_ENDPOINT, headers=headers, json=payload)
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            raise _RetryableProviderError(f"openai network error: {exc}") from exc
        _raise_for_http_status(response, "openai")
        return response

    response = _execute_with_retry(_do_request)
    try:
        body = response.json()
        raw_text = str(body["choices"][0]["message"]["content"])
        parsed = _parse_json_object(raw_text)
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise _FatalProviderError(f"openai returned invalid JSON payload: {exc}") from exc

    usage = body.get("usage") or {}
    input_tokens = int(usage.get("prompt_tokens") or 0)
    output_tokens = int(usage.get("completion_tokens") or 0)
    return parsed, input_tokens, output_tokens, model


def _invoke_with_failover(
    *,
    prompt: str,
    image_bytes: bytes | None = None,
    system_prompt: str | None = None,
) -> tuple[dict[str, Any], str, Decimal, int, int]:
    provider_calls = {
        "gemini": _call_gemini,
        "openai": _call_openai,
    }
    errors: list[str] = []

    configured = [
        p
        for p in _provider_order()
        if (p == "gemini" and is_api_key_configured(settings.GEMINI_API_KEY))
        or (p == "openai" and is_api_key_configured(settings.OPENAI_API_KEY))
    ]
    if not configured:
        raise VisionProviderError(
            "No valid Vision API key configured. Set GEMINI_API_KEY or OPENAI_API_KEY in .env."
        )

    for provider in configured:
        try:
            parsed, input_tokens, output_tokens, model = provider_calls[provider](
                prompt=prompt,
                image_bytes=image_bytes,
                system_prompt=system_prompt,
            )
            cost = estimate_cost_usd(provider, model, input_tokens, output_tokens)
            return parsed, provider, cost, input_tokens, output_tokens
        except (_RetryableProviderError, _FatalProviderError) as exc:
            logger.warning("Vision provider '%s' failed: %s", provider, exc)
            errors.append(f"{provider}: {exc}")

    raise VisionProviderError(
        "All configured Vision LLM providers failed. " + " | ".join(errors)
    )


def extract_pack_data(image_bytes: bytes) -> VisionExtractionResult:
    """Stage 2: Extract verbatim structured pack data from artwork image bytes."""
    raw_json, provider, cost, input_tokens, output_tokens = _invoke_with_failover(
        prompt=EXTRACTION_PROMPT,
        image_bytes=image_bytes,
    )
    extracted = ExtractedPackData.model_validate(raw_json)
    return VisionExtractionResult(
        extracted=extracted,
        provider_used=provider,
        cost_usd_estimate=cost,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        raw_json=raw_json,
    )


def generate_json_text(
    prompt: str,
    *,
    system_prompt: str | None = None,
) -> tuple[dict[str, Any], str, Decimal]:
    """Run a text-only structured JSON call through the same retry/failover client."""
    raw_json, provider, cost, _, _ = _invoke_with_failover(
        prompt=prompt,
        image_bytes=None,
        system_prompt=system_prompt,
    )
    return raw_json, provider, cost
