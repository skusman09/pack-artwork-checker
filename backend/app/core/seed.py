import csv
from decimal import Decimal
from pathlib import Path

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth.models import User, UserRole
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.products.models import Product

_BACKEND_ROOT = Path(__file__).resolve().parents[2]
_REPO_ROOT = Path(__file__).resolve().parents[3]


def resolve_product_csv_path() -> Path:
    """Resolve data/product_master.csv from repo root or container /app/data/."""
    for candidate in (
        _REPO_ROOT / "data" / "product_master.csv",
        _BACKEND_ROOT / "data" / "product_master.csv",
    ):
        if candidate.exists():
            return candidate
    return _REPO_ROOT / "data" / "product_master.csv"


DEFAULT_PRODUCT_CSV = resolve_product_csv_path()

SEED_USERS: list[tuple[str, str, UserRole]] = [
    ("SEED_DESIGN_LEAD_1_EMAIL", "Aarav Mehta — Design Lead 1", UserRole.DESIGN_LEAD),
    ("SEED_DESIGN_LEAD_2_EMAIL", "Diya Nair — Design Lead 2", UserRole.DESIGN_LEAD),
    ("SEED_BRAND_MANAGER_EMAIL", "Rohan Kapoor — Brand Manager", UserRole.BRAND_MANAGER),
    ("SEED_REGULATORY_EMAIL", "Meera Iyer — Regulatory Lead", UserRole.REGULATORY),
    ("SEED_QUALITY_EMAIL", "Kabir Shah — Quality Assurance", UserRole.QUALITY),
    ("SEED_PRINT_VENDOR_EMAIL", "Vikram Rao — Print Vendor", UserRole.PRINT_VENDOR),
]


def get_seed_users() -> list[tuple[str, str, UserRole]]:
    users = []
    seen_emails: set[str] = set()
    for setting_name, full_name, role in SEED_USERS:
        email = getattr(settings, setting_name).strip().lower()
        if not email or email.startswith("replace_with_") or email.count("@") != 1:
            raise ValueError(f"{setting_name} must contain a reviewer email address.")
        local_part, domain = email.split("@")
        if not local_part or not domain or any(char.isspace() for char in email):
            raise ValueError(f"{setting_name} must contain a reviewer email address.")
        if email in seen_emails:
            raise ValueError("Seed reviewer email addresses must be distinct.")
        seen_emails.add(email)
        users.append((email, full_name, role))
    return users


def _split_semicolon_list(raw: str) -> list[str]:
    return [item.strip() for item in raw.split(";") if item.strip()]


def seed_products(db: Session, csv_path: Path = DEFAULT_PRODUCT_CSV) -> int:
    """Idempotently upsert products from data/product_master.csv."""
    if not csv_path.exists():
        raise FileNotFoundError(f"Product master CSV not found: {csv_path}")

    count = 0
    with csv_path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            code = row["product_code"].strip()
            values = {
                "product_code": code,
                "product_name": row["product_name"].strip(),
                "variant": row["variant"].strip(),
                "net_quantity": row["net_quantity"].strip(),
                "mrp_inr": Decimal(row["mrp_inr"].strip()).quantize(Decimal("0.01")),
                "ingredients_in_order": _split_semicolon_list(row["ingredients_in_order"]),
                "approved_claims": _split_semicolon_list(row["approved_claims"]),
            }
            stmt = (
                insert(Product)
                .values(**values)
                .on_conflict_do_update(
                    index_elements=[Product.product_code],
                    set_={
                        "product_name": values["product_name"],
                        "variant": values["variant"],
                        "net_quantity": values["net_quantity"],
                        "mrp_inr": values["mrp_inr"],
                        "ingredients_in_order": values["ingredients_in_order"],
                        "approved_claims": values["approved_claims"],
                    },
                )
            )
            db.execute(stmt)
            count += 1
    return count


def seed_users(db: Session, default_password: str | None = None) -> int:
    """Idempotently upsert the 6 seeded test role accounts."""
    password = settings.SEED_DEFAULT_PASSWORD if default_password is None else default_password
    if not password or not password.strip():
        raise RuntimeError(
            "SEED_DEFAULT_PASSWORD is not set or empty. Set it in .env before running the seeder."
        )

    users = get_seed_users()
    password_hash = hash_password(password)
    count = 0
    for email, full_name, role in users:
        normalized_email = email.lower().strip()
        stmt = (
            insert(User)
            .values(
                email=normalized_email,
                full_name=full_name,
                role=role,
                password_hash=password_hash,
                is_active=True,
            )
            .on_conflict_do_update(
                index_elements=[User.email],
                set_={
                    "full_name": full_name,
                    "role": role,
                    "password_hash": password_hash,
                    "is_active": True,
                },
            )
        )
        db.execute(stmt)
        count += 1
    return count


def seed_all(
    db: Session,
    csv_path: Path = DEFAULT_PRODUCT_CSV,
    default_password: str | None = None,
) -> tuple[int, int]:
    """Run product and user seeders atomically in one transaction."""
    product_count = seed_products(db, csv_path=csv_path)
    user_count = seed_users(db, default_password=default_password)
    db.commit()
    return product_count, user_count


def main() -> None:
    seed_error = None
    if not settings.SEED_DEFAULT_PASSWORD or not settings.SEED_DEFAULT_PASSWORD.strip():
        seed_error = "SEED_DEFAULT_PASSWORD is unset."
    else:
        try:
            get_seed_users()
        except ValueError as exc:
            seed_error = str(exc)
    if seed_error:
        with SessionLocal() as db:
            product_count = seed_products(db)
            db.commit()
        print(
            f"WARNING: {seed_error} Upserted {product_count} products and skipped "
            "reviewer seeding; existing accounts are unchanged. Fresh installs need "
            "SEED_DEFAULT_PASSWORD and all six SEED_*_EMAIL settings."
        )
        return
    with SessionLocal() as db:
        product_count, user_count = seed_all(db)
    print(f"Seed complete: upserted {product_count} products and {user_count} users.")


if __name__ == "__main__":
    main()
