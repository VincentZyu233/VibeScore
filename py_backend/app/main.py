from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from contextlib import asynccontextmanager
from pathlib import Path

from app.config import load_config
from app.core.database import init_db
from app.api.v1 import router as api_v1_router
from app.config import get_config


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_config()
    init_db()

    config = get_config()
    upload_dir = Path(config.upload.directory)
    upload_dir.mkdir(parents=True, exist_ok=True)

    yield


app = FastAPI(title="VibeScore API", version="1.0.0", lifespan=lifespan)

# 添加CORS中间件
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_v1_router, prefix="/api/v1")

config = get_config()
upload_dir = Path(config.upload.directory)
if upload_dir.exists():
    app.mount("/uploads", StaticFiles(directory=str(upload_dir)), name="uploads")
