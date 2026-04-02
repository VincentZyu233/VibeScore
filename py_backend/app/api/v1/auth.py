import secrets
import datetime
import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional

from app.config import get_config
from app.core.database import get_db
from app.api.v1.deps import verify_apikey

router = APIRouter()


class LoginRequest(BaseModel):
    student_id: str


class LoginResponse(BaseModel):
    success: bool
    message: str
    code: Optional[str] = None
    expires_at: Optional[str] = None


class VerifyRequest(BaseModel):
    code: str


class VerifyResponse(BaseModel):
    success: bool
    message: str
    token: Optional[str] = None
    user_id: Optional[int] = None


_codes_store: dict[str, dict] = {}


def generate_code() -> str:
    return f"{secrets.randbelow(1000000):06d}"


def store_code(student_id: str, code: str):
    expires_at = datetime.datetime.now() + datetime.timedelta(minutes=5)
    _codes_store[code] = {
        "student_id": student_id,
        "expires_at": expires_at,
    }


def verify_code(code: str) -> Optional[str]:
    if code not in _codes_store:
        return None
    data = _codes_store[code]
    if datetime.datetime.now() > data["expires_at"]:
        del _codes_store[code]
        return None
    return data["student_id"]


@router.post("/auth/login", response_model=LoginResponse)
async def login(request: LoginRequest, _: str = Depends(verify_apikey)):
    db = get_db()

    user = db.fetchone(
        "SELECT id, name FROM users WHERE student_id = ?",
        (request.student_id,),
    )

    if not user:
        return LoginResponse(
            success=False,
            message="学号未绑定，请先使用 Bot 绑定学号",
        )

    code = generate_code()
    store_code(request.student_id, code)

    return LoginResponse(
        success=True,
        message="验证码已生成，请查看 Bot 消息",
        code=code,
        expires_at=_codes_store[code]["expires_at"].isoformat(),
    )


async def send_webhook(student_id: str, token: str, user_id: int):
    config = get_config()
    webhook_url = config.webhook.url

    try:
        async with httpx.AsyncClient() as client:
            await client.post(
                webhook_url,
                json={
                    "student_id": student_id,
                    "token": token,
                    "user_id": user_id,
                },
                timeout=5.0,
            )
    except Exception as e:
        print(f"Failed to send webhook: {e}")


@router.post("/auth/verify", response_model=VerifyResponse)
async def verify(request: VerifyRequest, _: str = Depends(verify_apikey)):
    student_id = verify_code(request.code)

    if not student_id:
        return VerifyResponse(
            success=False,
            message="验证码无效或已过期",
        )

    del _codes_store[request.code]

    db = get_db()
    user = db.fetchone(
        "SELECT id, name FROM users WHERE student_id = ?",
        (student_id,),
    )

    token = secrets.token_urlsafe(32)
    user_id = user["id"] if user else None

    if user_id:
        await send_webhook(student_id, token, user_id)

    return VerifyResponse(
        success=True,
        message="登录成功",
        token=token,
        user_id=user_id,
    )
