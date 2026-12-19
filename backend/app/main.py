from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.artworks.router import router as artworks_router
from app.artworks.router import versions_report_router
from app.audit.router import router as audit_router
from app.auth.router import router as auth_router
from app.checker.router import router as checker_router
from app.core.config import settings
from app.core.database import get_db
from app.core.storage import get_local_uploads_dir
from app.products.router import router as products_router
from app.workflow.router import router as workflow_router

@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Validate critical runtime secrets before accepting requests."""
    settings.validate_jwt_secret()
    yield


app = FastAPI(title="PackGuard API", version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

if settings.STORAGE_BACKEND.strip().lower() == "local":
    uploads_dir = get_local_uploads_dir()
    uploads_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")

app.include_router(auth_router)
app.include_router(products_router)
app.include_router(artworks_router)
app.include_router(versions_report_router)
app.include_router(checker_router)
app.include_router(workflow_router)
app.include_router(audit_router)


@app.get("/")
def root_ping() -> dict[str, str]:
    """DB-free liveness ping so uptime workers do not wake auto-suspending databases."""
    return {"status": "ok", "service": "packguard-api"}


@app.get("/health")
def health_check(db: Session = Depends(get_db)) -> JSONResponse:
    """Liveness and live PostgreSQL connectivity check."""
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "error", "db": "unreachable"},
        )
    return JSONResponse(
        status_code=status.HTTP_200_OK,
        content={"status": "ok", "db": "connected"},
    )
