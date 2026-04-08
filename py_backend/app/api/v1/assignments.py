from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from pydantic import BaseModel
from typing import Optional
from pathlib import Path
import uuid

from app.core.database import get_db
from app.api.v1.deps import verify_apikey, require_admin
from app.services.union_find import UnionFind
from app.config import get_config

router = APIRouter()


class AssignmentResponse(BaseModel):
    id: int
    title: str
    description: Optional[str]
    deadline: Optional[str]
    status: str
    file_requirements: Optional[str] = None


class AssignmentListResponse(BaseModel):
    success: bool
    assignments: list[AssignmentResponse]


class SubmitResponse(BaseModel):
    success: bool
    message: str
    submission_id: Optional[int] = None


class FileInfo(BaseModel):
    file_type: str
    file_path: str
    file_name: str
    uuid_filename: str = ""


class SubmissionDetail(BaseModel):
    id: int
    assignment_id: int
    submitted_at: str
    status: str
    submission_message: str = ""
    files: list[FileInfo]


class TeamAssignmentResponse(BaseModel):
    assignment_id: int
    title: str
    description: Optional[str]
    deadline: Optional[str]
    status: str
    submitted: bool
    submission: Optional[SubmissionDetail] = None
    file_requirements: Optional[str] = None


class TeamAssignmentsResponse(BaseModel):
    success: bool
    assignments: list[TeamAssignmentResponse]


@router.get("/", response_model=AssignmentListResponse)
async def get_all_assignments(_: str = Depends(verify_apikey)):
    db = get_db()
    assignments = db.fetchall(
        "SELECT id, title, description, deadline, status, file_requirements FROM assignments ORDER BY created_at DESC"
    )
    return AssignmentListResponse(
        success=True,
        assignments=[
            AssignmentResponse(
                id=a["id"],
                title=a["title"],
                description=a["description"],
                deadline=a["deadline"],
                status=a["status"],
                file_requirements=a.get("file_requirements"),
            )
            for a in assignments
        ],
    )


@router.post("/submit", response_model=SubmitResponse)
async def submit_assignment(
    team_id: int = Form(...),
    assignment_id: int = Form(...),
    user_id: int = Form(...),
    submission_message: str = Form(""),
    plan: Optional[UploadFile] = File(None),
    report: Optional[UploadFile] = File(None),
    video: Optional[UploadFile] = File(None),
    _: str = Depends(verify_apikey),
):
    uf = UnionFind()
    members = uf.get_team_members(user_id)
    if not members:
        return SubmitResponse(success=False, message="用户不在任何小组中")

    root = uf.find(user_id)
    if root != team_id:
        return SubmitResponse(success=False, message="用户不在指定小组中")

    config = get_config()
    upload_dir = Path(config.upload.directory)
    upload_dir.mkdir(parents=True, exist_ok=True)

    db = get_db()

    submission = db.fetchone(
        "SELECT id FROM submissions WHERE team_id = ? AND assignment_id = ?",
        (team_id, assignment_id),
    )

    if submission:
        db.execute(
            "DELETE FROM files WHERE submission_id = ?",
            (submission["id"],),
        )
        db.execute(
            "DELETE FROM submissions WHERE id = ?",
            (submission["id"],),
        )
        sub_id = None
    else:
        sub_id = None

    cursor = db.execute(
        "INSERT INTO submissions (team_id, assignment_id, status, submission_message) VALUES (?, ?, ?, ?)",
        (team_id, assignment_id, 'submitted', submission_message[:300]),
    )
    sub_id = cursor.lastrowid

    files_to_save = []
    allowed_extensions = {
        "plan": {".pdf", ".doc", ".docx", ".txt", ".md", ".markdown"},
        "report": {".pdf", ".doc", ".docx", ".txt", ".md", ".markdown"},
        "video": {".mp4", ".avi", ".mov", ".mkv"},
    }

    for file_obj, file_type in [(plan, "plan"), (report, "report"), (video, "video")]:
        if file_obj and file_obj.filename:
            ext = Path(file_obj.filename).suffix.lower()
            if ext not in allowed_extensions.get(file_type, set()):
                return SubmitResponse(
                    success=False, message=f"{file_type}文件格式不支持"
                )

            file_name = f"{uuid.uuid4()}{ext}"
            file_path = upload_dir / file_name
            original_filename = file_obj.filename

            content = await file_obj.read()
            with open(file_path, "wb") as f:
                f.write(content)

            db.execute(
                "INSERT INTO files (submission_id, file_type, file_path, original_filename, file_size, mime_type, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    sub_id,
                    file_type,
                    str(file_path),
                    original_filename,
                    len(content),
                    file_obj.content_type,
                    user_id,
                ),
            )
            files_to_save.append(
                {"type": file_type, "path": str(file_path), "name": file_obj.filename}
            )

    return SubmitResponse(success=True, message="作业提交成功", submission_id=sub_id)


class CreateAssignmentRequest(BaseModel):
    title: str
    description: Optional[str] = None
    deadline: Optional[str] = None
    status: str = "open"
    file_requirements: Optional[str] = None


class CreateAssignmentResponse(BaseModel):
    success: bool
    message: str
    assignment_id: Optional[int] = None


class UpdateAssignmentRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    deadline: Optional[str] = None
    status: Optional[str] = None
    file_requirements: Optional[str] = None


class AdminAssignmentResponse(BaseModel):
    success: bool
    message: str


@router.post("/admin/create", response_model=CreateAssignmentResponse)
async def create_assignment(
    request: CreateAssignmentRequest,
    user_id: int,
    _: str = Depends(verify_apikey),
):
    await require_admin(user_id)

    db = get_db()
    cursor = db.execute(
        "INSERT INTO assignments (title, description, deadline, status, file_requirements) VALUES (?, ?, ?, ?, ?)",
        (request.title, request.description, request.deadline, request.status, request.file_requirements),
    )

    return CreateAssignmentResponse(
        success=True,
        message="作业创建成功",
        assignment_id=cursor.lastrowid,
    )


@router.post("/admin/update/{assignment_id}", response_model=AdminAssignmentResponse)
async def update_assignment(
    assignment_id: int,
    request: UpdateAssignmentRequest,
    user_id: int,
    _: str = Depends(verify_apikey),
):
    await require_admin(user_id)

    db = get_db()
    updates = []
    params = []

    if request.title is not None:
        updates.append("title = ?")
        params.append(request.title)
    if request.description is not None:
        updates.append("description = ?")
        params.append(request.description)
    if request.deadline is not None:
        updates.append("deadline = ?")
        params.append(request.deadline)
    if request.status is not None:
        updates.append("status = ?")
        params.append(request.status)
    if request.file_requirements is not None:
        updates.append("file_requirements = ?")
        params.append(request.file_requirements)

    if not updates:
        return AdminAssignmentResponse(success=False, message="没有需要更新的内容")

    params.append(assignment_id)
    db.execute(
        f"UPDATE assignments SET {', '.join(updates)}, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        tuple(params),
    )

    return AdminAssignmentResponse(success=True, message="作业更新成功")


@router.post("/admin/delete/{assignment_id}", response_model=AdminAssignmentResponse)
async def delete_assignment(
    assignment_id: int,
    user_id: int,
    _: str = Depends(verify_apikey),
):
    await require_admin(user_id)

    db = get_db()
    db.execute(
        "DELETE FROM files WHERE submission_id IN (SELECT id FROM submissions WHERE assignment_id = ?)",
        (assignment_id,),
    )
    db.execute("DELETE FROM submissions WHERE assignment_id = ?", (assignment_id,))
    db.execute("DELETE FROM assignments WHERE id = ?", (assignment_id,))

    return AdminAssignmentResponse(success=True, message="作业删除成功")
