from fastapi import FastAPI

from .api.scans import router as scans_router

app = FastAPI(title="Family Anti-Scam API", version="0.1.0")
app.include_router(scans_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
