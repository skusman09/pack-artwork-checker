import json
from decimal import Decimal

from app.checker.normalizers import normalize_claim
from app.checker.schemas import ClaimMatchResult, ClaimMatchVerdict
from app.checker.vision_client import generate_json_text

_SYSTEM_PROMPT = (
    "You are a strict cosmetics regulatory claims reviewer verifying Indian pack labelling "
    "under Rule 3.1. Determine whether each candidate claim says the SAME THING in different "
    "words as one of the product's approved claims. Be conservative: a new benefit, stronger "
    "efficacy promise, different target concern, or added claim is NOT equivalent."
)


def match_claims_semantically(
    candidate_claims: list[str],
    approved_claims: list[str],
) -> ClaimMatchResult:
    """Stage 4: Check semantic equivalence of unmatched claims against approved_claims via LLM."""
    if not candidate_claims:
        return ClaimMatchResult(verdicts=[], provider_used="none", cost_usd_estimate=Decimal("0"))

    if not approved_claims:
        return ClaimMatchResult(
            verdicts=[
                ClaimMatchVerdict(
                    claim=claim,
                    equivalent=False,
                    matched_approved_claim=None,
                    reasoning="Product master lists no approved claims.",
                )
                for claim in candidate_claims
            ],
            provider_used="none",
            cost_usd_estimate=Decimal("0"),
        )

    prompt = (
        "Compare each candidate claim against the SKU's approved_claims list.\n"
        "A candidate claim is equivalent=true ONLY if it expresses the exact same meaning as "
        "one of the approved claims in different words (paraphrase), without introducing any "
        "new, stronger, or different benefit.\n\n"
        f"approved_claims:\n{json.dumps(approved_claims, ensure_ascii=False, indent=2)}\n\n"
        f"candidate_claims:\n{json.dumps(candidate_claims, ensure_ascii=False, indent=2)}\n\n"
        "Return ONLY valid JSON in this exact format:\n"
        '{\n'
        '  "results": [\n'
        '    {\n'
        '      "claim": "<exact candidate claim text>",\n'
        '      "equivalent": true | false,\n'
        '      "matched_approved_claim": "<exact approved claim or null>",\n'
        '      "reasoning": "<concise 1-sentence justification>"\n'
        '    }\n'
        '  ]\n'
        '}'
    )

    raw_json, provider_used, cost = generate_json_text(prompt, system_prompt=_SYSTEM_PROMPT)
    raw_results = raw_json.get("results") or []

    approved_norms = {normalize_claim(claim) for claim in approved_claims}
    parsed_by_norm: dict[str, ClaimMatchVerdict] = {}
    for entry in raw_results:
        if not isinstance(entry, dict) or not entry.get("claim"):
            continue
        claim_text = str(entry["claim"]).strip()
        matched = entry.get("matched_approved_claim")
        # Only an explicit JSON true linked to a master claim can clear a finding.
        equivalent = (
            entry.get("equivalent") is True
            and isinstance(matched, str)
            and normalize_claim(matched) in approved_norms
        )
        reasoning = str(entry.get("reasoning") or "").strip()
        parsed_by_norm[normalize_claim(claim_text)] = ClaimMatchVerdict(
            claim=claim_text,
            equivalent=equivalent,
            matched_approved_claim=str(matched).strip() if matched else None,
            reasoning=reasoning,
        )

    # Fail-safe: any candidate claim omitted from LLM output is marked non-equivalent.
    verdicts: list[ClaimMatchVerdict] = []
    for candidate in candidate_claims:
        verdict = parsed_by_norm.get(normalize_claim(candidate))
        if verdict is None:
            verdicts.append(
                ClaimMatchVerdict(
                    claim=candidate,
                    equivalent=False,
                    matched_approved_claim=None,
                    reasoning="Claim equivalence could not be confirmed by the semantic matcher.",
                )
            )
        else:
            verdicts.append(
                ClaimMatchVerdict(
                    claim=candidate,
                    equivalent=verdict.equivalent,
                    matched_approved_claim=verdict.matched_approved_claim,
                    reasoning=verdict.reasoning,
                )
            )

    return ClaimMatchResult(
        verdicts=verdicts,
        provider_used=provider_used,
        cost_usd_estimate=cost,
    )
