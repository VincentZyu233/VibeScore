from fastapi import APIRouter

from app.api.v1.bind import router as bind_router
from app.api.v1.auth import router as auth_router
from app.api.v1.files import router as files_router
from app.api.v1.teams import router as teams_router
from app.api.v1.ratings import router as ratings_router
from app.api.v1.users import router as users_router
from app.api.v1.assignments import router as assignments_router

router = APIRouter()

router.include_router(bind_router, prefix="/bind", tags=["bind"])
router.include_router(auth_router, prefix="/auth", tags=["auth"])
router.include_router(files_router, prefix="/files", tags=["files"])
router.include_router(teams_router, prefix="/teams", tags=["teams"])
router.include_router(ratings_router, prefix="/ratings", tags=["ratings"])
router.include_router(users_router, prefix="/users", tags=["users"])
router.include_router(assignments_router, prefix="/assignments", tags=["assignments"])
