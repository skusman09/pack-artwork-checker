from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.artworks.models import WorkflowStatus
from app.artworks.schemas import (
    ArtworkDetailResponse,
    ArtworkSummaryResponse,
    ArtworkUploadResponse,
)
from app.artworks.service import (
    export_all_artworks_csv,
    export_version_report_csv,
    get_artwork_detail,
    list_artworks,
    upload_artwork_version,
)
from app.auth.deps import (
    EXPORT_CONSOLIDATED_CSV_ROLES,
    UPLOAD_ARTWORK_ROLES,
    get_current_user,
    require_roles,
)
from app.auth.models import User, UserRole
from app.core.database import get_db

router = APIRouter(prefix="/api/artworks", tags=["artworks"])
versions_report_router = APIRouter(prefix="/api/versions", tags=["artworks"])


@router.get("", response_model=list[ArtworkSummaryResponse])
def list_artworks_endpoint(
    workflow_status: WorkflowStatus | None = Query(default=None, alias="status"),
    waiting_on_role: UserRole | None = Query(default=None),
    my_turn: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ArtworkSummaryResponse]:
    """List artworks with optional workflow status, waiting role, and my_turn filters."""
    return list_artworks(
        db,
        current_user=current_user,
        workflow_status=workflow_status,
        waiting_on_role=waiting_on_role,
        my_turn=my_turn,
    )


@router.post(
    "/upload",
    response_model=ArtworkUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_artwork_endpoint(
    file: UploadFile = File(...),
    product_code: str = Form(...),
    artwork_code: str | None = Form(default=None),
    title: str | None = Form(default=None),
    run_check: bool = Form(default=True),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(*UPLOAD_ARTWORK_ROLES)),
) -> ArtworkUploadResponse:
    """Upload a new artwork (v1) or revision (v2+) and start workflow fresh at Step 1."""
    return upload_artwork_version(
        db,
        file=file,
        product_code=product_code,
        artwork_code=artwork_code,
        title=title,
        uploader=current_user,
        run_check=run_check,
    )


# Registered strictly BEFORE /{artwork_code} so static route matching never collides.
@router.get("/export-csv")
def export_all_artworks_csv_endpoint(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(*EXPORT_CONSOLIDATED_CSV_ROLES)),
) -> Response:
    """Export consolidated compliance report CSV (artwork,error_type,detail)."""
    csv_content = export_all_artworks_csv(db)
    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="check_results.csv"'},
    )


@router.get("/{artwork_code}", response_model=ArtworkDetailResponse)
def get_artwork_detail_endpoint(
    artwork_code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ArtworkDetailResponse:
    """Fetch complete artwork metadata, linked product master, versions, decisions, and findings."""
    return get_artwork_detail(db, artwork_code=artwork_code, current_user=current_user)


@versions_report_router.get("/{version_id}/report.csv")
def export_version_report_csv_endpoint(
    version_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Response:
    """Export compliance report CSV (artwork,error_type,detail) for a specific artwork version."""
    filename, csv_content = export_version_report_csv(db, version_id=version_id)
    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
