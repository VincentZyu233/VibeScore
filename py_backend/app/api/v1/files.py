from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException
from pydantic import BaseModel
import os
from pathlib import Path
from typing import Optional

from app.core.database import get_db
from app.api.v1.deps import verify_apikey

router = APIRouter()


class FileResponse(BaseModel):
    success: bool
    message: str
    file_id: int | None = None
    file_path: str | None = None


class FileInfo(BaseModel):
    id: int
    file_type: str
    file_path: str
    file_size: int | None
    mime_type: str | None
    uploaded_by: int
    uploaded_at: str


@router.post("/files/upload", response_model=FileResponse)
async def upload_file(
    assignment_id: int = Form(...),
    file_type: str = Form(..., pattern="^(plan|video|report)$"),
    file: UploadFile = File(...),
    _: str = Depends(verify_apikey)
):
    db = get_db()
    
    # 检查作业是否存在
    assignment = db.fetchone("SELECT id FROM assignments WHERE id = ?", (assignment_id,))
    if not assignment:
        raise HTTPException(status_code=404, detail="作业不存在")
    
    # 检查文件格式
    if file_type == "report":
        # 报告文件只能是txt或md格式
        allowed_extensions = [".txt", ".md"]
        file_ext = Path(file.filename).suffix.lower()
        if file_ext not in allowed_extensions:
            raise HTTPException(status_code=400, detail="报告文件只能是txt或md格式")
    elif file_type == "video":
        # 视频文件限制
        allowed_extensions = [".mp4", ".mov", ".avi"]
        file_ext = Path(file.filename).suffix.lower()
        if file_ext not in allowed_extensions:
            raise HTTPException(status_code=400, detail="视频文件格式不支持")
    
    # 创建上传目录
    upload_dir = Path(f"uploads/assignment_{assignment_id}")
    upload_dir.mkdir(parents=True, exist_ok=True)
    
    # 保存文件
    file_path = upload_dir / f"{file_type}{Path(file.filename).suffix}"
    
    with open(file_path, "wb") as f:
        content = await file.read()
        f.write(content)
    
    # 检查是否已有提交记录
    submission = db.fetchone(
        "SELECT id FROM submissions WHERE assignment_id = ?",
        (assignment_id,)
    )
    
    if not submission:
        # 创建新提交记录
        result = db.execute(
            "INSERT INTO submissions (team_id, assignment_id) VALUES (?, ?)",
            (1, assignment_id)  # 暂时使用固定team_id，后续需要根据用户获取
        )
        submission_id = result.lastrowid
    else:
        submission_id = submission["id"]
    
    # 检查是否已有同类型文件
    existing_file = db.fetchone(
        "SELECT id FROM files WHERE submission_id = ? AND file_type = ?",
        (submission_id, file_type)
    )
    
    if existing_file:
        # 更新文件
        db.execute(
            """UPDATE files 
               SET file_path = ?, file_size = ?, mime_type = ?, uploaded_at = CURRENT_TIMESTAMP 
               WHERE id = ?""",
            (str(file_path), len(content), file.content_type, existing_file["id"])
        )
        file_id = existing_file["id"]
    else:
        # 插入新文件记录
        result = db.execute(
            """INSERT INTO files (submission_id, file_type, file_path, file_size, mime_type, uploaded_by) 
               VALUES (?, ?, ?, ?, ?, ?)""",
            (submission_id, file_type, str(file_path), len(content), file.content_type, 1)  # 暂时使用固定user_id
        )
        file_id = result.lastrowid
    
    return FileResponse(
        success=True,
        message="文件上传成功",
        file_id=file_id,
        file_path=str(file_path)
    )


@router.get("/files/{file_id}", response_model=FileInfo)
async def get_file_info(
    file_id: int,
    _: str = Depends(verify_apikey)
):
    db = get_db()
    
    file = db.fetchone(
        """SELECT id, file_type, file_path, file_size, mime_type, uploaded_by, uploaded_at 
           FROM files WHERE id = ?""",
        (file_id,)
    )
    
    if not file:
        raise HTTPException(status_code=404, detail="文件不存在")
    
    return FileInfo(**file)
