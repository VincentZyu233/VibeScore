from fastapi import APIRouter

from app.api.v1.bind import router as bind_router
from app.api.v1.auth import router as auth_router
from app.api.v1.files import router as files_router
from app.api.v1.teams import router as teams_router
from app.api.v1.ratings import router as ratings_router
from app.api.v1.users import router as users_router

router = APIRouter()

router.include_router(bind_router, tags=["bind"])
router.include_router(auth_router, tags=["auth"])
router.include_router(files_router, tags=["files"])
router.include_router(teams_router, tags=["teams"])
router.include_router(ratings_router, tags=["ratings"])
router.include_router(users_router, tags=["users"])
