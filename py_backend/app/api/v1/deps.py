from fastapi import Header, HTTPException, status
from typing import Optional
from app.config import get_config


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
