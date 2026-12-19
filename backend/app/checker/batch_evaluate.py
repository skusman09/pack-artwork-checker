"""CLI batch evaluator running the generalized 4-stage PackGuard checker on data/artworks/.

Usage:
    backend\\.venv\\Scripts\\python.exe -m app.checker.batch_evaluate
"""

import argparse
import csv
import re
import sys
import time
from decimal import Decimal
from pathlib import Path

from app.checker.normalizers import levenshtein_distance, normalize_for_compare
from app.checker.ocr_engine import run_ocr
from app.checker.pipeline import run_check_pipeline
from app.checker.schemas import (
    CheckPipelineResult,
    ExtractedPackData,
    ProductMasterSnapshot,
    VisionExtractionResult,
)
from app.checker.vision_client import (
    VisionProviderError,
    extract_pack_data,
    is_api_key_configured,
)
from app.core.config import settings

_REPO_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_ARTWORKS_DIR = _REPO_ROOT / "data" / "artworks"
_DEFAULT_MASTER_CSV = _REPO_ROOT / "data" / "product_master.csv"
_DEFAULT_OUTPUT_CSV = _REPO_ROOT / "output" / "check_results.csv"

_MAIN_ARTWORK_RE = re.compile(r"^(A\d{2})_(?!v\d+_).+\.(?:png|jpg|jpeg)$", re.IGNORECASE)
_VERSIONED_ARTWORK_RE = re.compile(r"^(A\d{2}_v\d+)_.+\.(?:png|jpg|jpeg)$", re.IGNORECASE)


def load_product_master(csv_path: Path) -> list[ProductMasterSnapshot]:
    products: list[ProductMasterSnapshot] = []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            ingredients = [i.strip() for i in row["ingredients_in_order"].split(";") if i.strip()]
            claims = [c.strip() for c in row["approved_claims"].split(";") if c.strip()]
            products.append(
                ProductMasterSnapshot(
                    product_code=row["product_code"].strip(),
                    product_name=row["product_name"].strip(),
                    variant=row["variant"].strip(),
                    net_quantity=row["net_quantity"].strip(),
                    mrp_inr=Decimal(row["mrp_inr"].strip()),
                    ingredients_in_order=ingredients,
                    approved_claims=claims,
                )
            )
    return products


def _slugify_for_match(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower().replace("pct", "%")).strip()


def resolve_product_master(
    extracted: ExtractedPackData,
    image_path: Path,
    products: list[ProductMasterSnapshot],
) -> tuple[ProductMasterSnapshot, str]:
    """Match an artwork dynamically to product_master.csv without hardcoded artwork-ID maps."""
    name_norm = normalize_for_compare(extracted.product_name_front or "")
    if name_norm:
        for product in products:
            if normalize_for_compare(product.product_name) == name_norm:
                return product, "exact_name"

        best = min(
            products,
            key=lambda p: levenshtein_distance(name_norm, normalize_for_compare(p.product_name)),
        )
        best_dist = levenshtein_distance(name_norm, normalize_for_compare(best.product_name))
        if best_dist <= max(4, len(name_norm) // 3):
            return best, f"fuzzy_name(dist={best_dist})"

    # Fallback only if product name was missing/illegible on the artwork image itself.
    stem = re.sub(r"^A\d{2}(?:_v\d+)?_", "", image_path.stem, flags=re.IGNORECASE)
    stem_norm = _slugify_for_match(stem)
    best_by_slug = min(
        products,
        key=lambda p: levenshtein_distance(stem_norm, _slugify_for_match(p.product_name)),
    )
    return best_by_slug, "filename_fallback"


def _evaluate_file(
    image_path: Path,
    products: list[ProductMasterSnapshot],
) -> tuple[ProductMasterSnapshot, str, CheckPipelineResult]:
    total_start = time.perf_counter()
    image_bytes = image_path.read_bytes()

    # Run Stage 1 & Stage 2 once, resolve SKU dynamically, then reuse extraction inside pipeline.
    cached_vision: list[VisionExtractionResult] = []
    ocr_metrics = run_ocr(image_bytes)
    vision_result = extract_pack_data(image_bytes)
    cached_vision.append(vision_result)

    product, match_source = resolve_product_master(vision_result.extracted, image_path, products)

    result = run_check_pipeline(
        image_bytes,
        product,
        ocr_fn=lambda _bytes: ocr_metrics,
        vision_fn=lambda _bytes: cached_vision[0],
    )
    end_to_end_ms = max(0, int((time.perf_counter() - total_start) * 1000))
    return product, match_source, result.model_copy(update={"duration_ms": end_to_end_ms})


def _write_results_csv(output_path: Path, rows: list[tuple[str, str, str]]) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.writer(fh, lineterminator="\n")
        writer.writerow(("artwork", "error_type", "detail"))
        writer.writerows(rows)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run PackGuard's generalized 4-stage checker across data/artworks/."
    )
    parser.add_argument("--artworks-dir", type=Path, default=_DEFAULT_ARTWORKS_DIR)
    parser.add_argument("--master-csv", type=Path, default=_DEFAULT_MASTER_CSV)
    parser.add_argument("--output-csv", type=Path, default=_DEFAULT_OUTPUT_CSV)
    parser.add_argument("--skip-versioned", action="store_true")
    args = parser.parse_args(argv)

    has_gemini = is_api_key_configured(settings.GEMINI_API_KEY)
    has_openai = is_api_key_configured(settings.OPENAI_API_KEY)
    if not (has_gemini or has_openai):
        print(
            "ERROR: No valid Vision API key configured. "
            "Set GEMINI_API_KEY or OPENAI_API_KEY in .env before running batch_evaluate.",
            file=sys.stderr,
        )
        return 2

    products = load_product_master(args.master_csv)
    all_files = sorted(args.artworks_dir.iterdir())

    main_artworks: list[tuple[str, Path]] = []
    versioned_artworks: list[tuple[str, Path]] = []
    for path in all_files:
        if not path.is_file():
            continue
        m_main = _MAIN_ARTWORK_RE.match(path.name)
        if m_main:
            main_artworks.append((m_main.group(1).upper(), path))
            continue
        m_ver = _VERSIONED_ARTWORK_RE.match(path.name)
        if m_ver:
            versioned_artworks.append((m_ver.group(1), path))

    if not main_artworks:
        print(f"ERROR: No numbered artworks found in {args.artworks_dir}", file=sys.stderr)
        return 1

    csv_rows: list[tuple[str, str, str]] = []
    total_cost = Decimal("0")
    total_duration_ms = 0
    evaluated_count = 0
    findings_by_code: dict[str, list[tuple[str, str]]] = {}

    print(
        f"Evaluating {len(main_artworks)} numbered artworks "
        f"(primary={settings.VISION_PRIMARY_PROVIDER}, gemini={has_gemini}, openai={has_openai})..."
    )
    print("-" * 100)
    print(f"{'Artwork':<10} {'SKU':<5} {'Match':<20} {'Status':<13} {'#':>3} {'Provider':<8} {'Cost $':>10} {'ms':>7}")
    print("-" * 100)

    try:
        for code, path in main_artworks:
            product, match_source, result = _evaluate_file(path, products)
            total_cost += result.cost_usd_estimate
            total_duration_ms += result.duration_ms
            evaluated_count += 1
            findings_by_code[code] = [(f.error_type, f.detail) for f in result.findings]

            if not result.findings:
                csv_rows.append((code, "NONE", "No compliance issues found."))
            else:
                for finding in result.findings:
                    csv_rows.append((code, finding.error_type, finding.detail))

            print(
                f"{code:<10} {product.product_code:<5} {match_source:<20} "
                f"{result.check_status.value:<13} {len(result.findings):>3} "
                f"{result.provider_used:<8} {result.cost_usd_estimate:>10.6f} {result.duration_ms:>7}"
            )
            if result.ocr_metrics.reconciliation_notes:
                for note in result.ocr_metrics.reconciliation_notes:
                    print(f"   [reconciler] {note}")
    except VisionProviderError as exc:
        print(f"ERROR: Vision API failed during batch evaluation: {exc}", file=sys.stderr)
        return 3

    _write_results_csv(args.output_csv, csv_rows)
    print("-" * 100)
    print(f"Wrote {len(csv_rows)} rows to {args.output_csv}")

    if not args.skip_versioned and versioned_artworks:
        print("\nEvaluating versioned artwork(s):")
        print("-" * 100)
        for ver_code, path in versioned_artworks:
            product, match_source, result = _evaluate_file(path, products)
            total_cost += result.cost_usd_estimate
            total_duration_ms += result.duration_ms
            evaluated_count += 1
            print(
                f"{ver_code:<10} {product.product_code:<5} {match_source:<20} "
                f"{result.check_status.value:<13} {len(result.findings):>3} "
                f"{result.provider_used:<8} {result.cost_usd_estimate:>10.6f} {result.duration_ms:>7}"
            )
            base_code = ver_code.split("_", 1)[0].upper()
            base_errors = {err for err, _ in findings_by_code.get(base_code, [])}
            ver_errors = {f.error_type for f in result.findings}
            if base_code in findings_by_code:
                print(
                    f"   Comparison {base_code} -> {ver_code}: "
                    f"resolved={sorted(base_errors - ver_errors)}, "
                    f"remaining={sorted(ver_errors)}"
                )
            for finding in result.findings:
                print(f"   - [{finding.rule_id}] {finding.error_type}: {finding.detail}")

    avg_ms = (total_duration_ms / evaluated_count) if evaluated_count else 0.0
    avg_cost = (total_cost / evaluated_count) if evaluated_count else Decimal("0")
    print(f"\nEvaluated {evaluated_count} artwork(s) | Avg duration: {avg_ms:.0f} ms/artwork")
    print(f"Total estimated LLM cost: ${total_cost:.6f} (avg ${avg_cost:.6f}/artwork)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
