from fastapi import FastAPI

app = FastAPI(title="PackGuard API", version="0.1.0")


@app.get("/health")
def health_check() -> dict[str, str]:
    """Minimal Step 1 liveness stub."""
    return {"status": "ok"}
