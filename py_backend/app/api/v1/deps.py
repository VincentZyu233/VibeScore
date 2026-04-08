from fastapi import Header, HTTPException, status
from typing import Optional
from app.config import get_config
from app.core.database import get_db


async def verify_apikey(x_api_key: str = Header(...)):
    config = get_config()
    if x_api_key != config.apikey:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key",
        )
    return x_api_key


async def optional_apikey(x_api_key: Optional[str] = Header(None)):
    if x_api_key is None:
        return None
    config = get_config()
    if x_api_key != config.apikey:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key",
        )
    return x_api_key


async def require_admin(user_id: int):
    config = get_config()
    db = get_db()
    user = db.fetchone("SELECT student_id FROM users WHERE id = ?", (user_id,))
    if not user or user["student_id"] not in config.admin.student_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="管理员权限不足",
        )
    return True
