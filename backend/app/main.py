from fastapi import FastAPI

from .api.routes.health import router as health_router
from .api.routes.scans import router as scans_router

app = FastAPI(title="Family Anti-Scam API", version="0.1.0")
app.include_router(health_router)
app.include_router(scans_router)
