from fastapi import APIRouter, HTTPException, Request

from ...schemas import ScanRequest, ScanResult
from ...services.detection.rules import assess

router = APIRouter(prefix="/api/v1")


@router.post("/scans", response_model=ScanResult)
def scan(payload: ScanRequest, request: Request) -> ScanResult:
    # The local API is called from a Chrome extension or same-origin Swagger UI.
    origin = request.headers.get("origin")
    if origin and origin != str(request.base_url).rstrip("/") and not origin.startswith("chrome-extension://"):
        raise HTTPException(403, "Origin không được phép.")
    return assess(payload.text)
