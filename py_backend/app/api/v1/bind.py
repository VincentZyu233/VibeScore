from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.database import get_db
from app.api.v1.deps import verify_apikey

router = APIRouter()


class BindRequest(BaseModel):
    platform: str
    user_id: str
    student_id: str
    name: str | None = None
    nickname: str | None = None


class BindResponse(BaseModel):
    success: bool
    message: str
    user_id: int | None = None


class BindNameRequest(BaseModel):
    platform: str
    user_id: str
    name: str
    nickname: str | None = None


@router.post("/bind/student_id", response_model=BindResponse)
async def bind_student(request: BindRequest, _: str = Depends(verify_apikey)):
    db = get_db()

    existing_user = db.fetchone(
        "SELECT id FROM users WHERE platform = ? AND user_id = ?",
        (request.platform, request.user_id),
    )

    if existing_user:
        db.execute(
            """UPDATE users 
               SET student_id = ?, name = ?, nickname = ?, updated_at = CURRENT_TIMESTAMP 
               WHERE platform = ? AND user_id = ?""",
            (
                request.student_id,
                request.name,
                request.nickname,
                request.platform,
                request.user_id,
            ),
        )
        return BindResponse(
            success=True, message="更新绑定成功", user_id=existing_user["id"]
        )

    result = db.execute(
        """INSERT INTO users (platform, user_id, student_id, name, nickname, role) 
           VALUES (?, ?, ?, ?, ?, 'student')""",
        (
            request.platform,
            request.user_id,
            request.student_id,
            request.name,
            request.nickname,
        ),
    )
    return BindResponse(success=True, message="绑定成功", user_id=result.lastrowid)


@router.post("/bind/name", response_model=BindResponse)
async def bind_name(request: BindNameRequest, _: str = Depends(verify_apikey)):
    db = get_db()

    existing_user = db.fetchone(
        "SELECT id FROM users WHERE platform = ? AND user_id = ?",
        (request.platform, request.user_id),
    )

    if existing_user:
        db.execute(
            "UPDATE users SET name = ?, nickname = ?, updated_at = CURRENT_TIMESTAMP WHERE platform = ? AND user_id = ?",
            (request.name, request.nickname, request.platform, request.user_id),
        )
        return BindResponse(
            success=True, message="姓名绑定成功", user_id=existing_user["id"]
        )

    result = db.execute(
        "INSERT INTO users (platform, user_id, name, nickname, role) VALUES (?, ?, ?, ?, 'student')",
        (request.platform, request.user_id, request.name, request.nickname),
    )
    return BindResponse(
        success=True, message="用户创建并绑定姓名成功", user_id=result.lastrowid
    )
