from fastapi import FastAPI, HTTPException, Request

from .schemas import ScanRequest, ScanResult
from .services.rules import assess

app = FastAPI(title="Family Anti-Scam API", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/v1/scans", response_model=ScanResult)
def scan(payload: ScanRequest, request: Request) -> ScanResult:
    # The local API is called from a Chrome extension or same-origin Swagger UI.
    origin = request.headers.get("origin")
    if origin and origin != str(request.base_url).rstrip("/") and not origin.startswith("chrome-extension://"):
        raise HTTPException(403, "Origin không được phép.")
    return assess(payload.text)
