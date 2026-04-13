from fastapi import APIRouter, Depends
from typing import List
from pydantic import BaseModel

from app.core.database import get_db
from app.api.v1.deps import verify_apikey, optional_apikey

router = APIRouter()


class UserInfo(BaseModel):
    id: int
    student_id: str | None
    user_id: str
    platform: str
    name: str | None
    nickname: str | None
    is_captain: bool
    parent_id: str | None = None
    team_display_name: str | None = None


class UsersResponse(BaseModel):
    success: bool
    users: List[UserInfo]


@router.get("/", response_model=UsersResponse)
async def get_users(_: str = Depends(optional_apikey)) -> UsersResponse:
    """获取用户列表"""
    db = get_db()
    users = db.fetchall(
        "SELECT id, student_id, user_id, platform, name, nickname, is_captain, parent_id, team_display_name FROM users"
    )
    return UsersResponse(
        success=True,
        users=[
            UserInfo(
                id=u["id"],
                student_id=u["student_id"],
                user_id=u["user_id"],
                platform=u["platform"],
                name=u["name"],
                nickname=u["nickname"],
                is_captain=bool(u["is_captain"]),
                parent_id=u["parent_id"],
                team_display_name=u["team_display_name"],
            )
            for u in users
        ],
    )
