from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.database import get_db
from app.api.v1.deps import optional_apikey

router = APIRouter()


class UserInfo(BaseModel):
    id: int
    student_id: str | None
    user_id: str
    platform: str
    name: str | None
    nickname: str | None


class UsersResponse(BaseModel):
    success: bool
    users: list[UserInfo]


@router.get("/users", response_model=UsersResponse)
async def get_users(_: str = Depends(optional_apikey)):
    db = get_db()

    users = db.fetchall(
        "SELECT id, student_id, user_id, platform, name, nickname FROM users ORDER BY id",
    )

    return UsersResponse(
        success=True,
        users=[
            UserInfo(
                id=user["id"],
                student_id=user["student_id"],
                user_id=user["user_id"],
                platform=user["platform"],
                name=user["name"],
                nickname=user["nickname"],
            )
            for user in users
        ],
    )
