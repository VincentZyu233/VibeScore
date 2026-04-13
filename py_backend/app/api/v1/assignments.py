from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query
from pydantic import BaseModel
from typing import Optional
from pathlib import Path
import uuid
import os

from app.core.database import get_db
from app.api.v1.deps import verify_apikey, require_admin
from app.services.union_find import UnionFind
from app.config import get_config

router = APIRouter()


class FileActionResponse(BaseModel):
    success: bool
    message: str
    file_name: Optional[str] = None


ALLOWED_EXTENSIONS = {
    "plan": {".pdf", ".doc", ".docx", ".txt", ".md", ".markdown"},
    "report": {".pdf", ".doc", ".docx", ".txt", ".md", ".markdown"},
    "video": {".mp4", ".avi", ".mov", ".mkv"},
}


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
    assignment_id: int = Form(...),
    student_id: str = Form(...),
    submission_message: str = Form(""),
    plan: Optional[UploadFile] = File(None),
    report: Optional[UploadFile] = File(None),
    video: Optional[UploadFile] = File(None),
    root_student_id: Optional[str] = Form(None),
    _: str = Depends(verify_apikey),
):
    uf = UnionFind()
    members = uf.get_team_members(student_id)
    if not members:
        return SubmitResponse(success=False, message="用户不在任何小组中")

    # Always compute root server-side from UnionFind, ignore client-provided value
    root_student_id = uf.find(student_id)

    config = get_config()
    upload_dir = Path(config.upload.directory)
    upload_dir.mkdir(parents=True, exist_ok=True)

    db = get_db()
    submission = db.fetchone(
        "SELECT id FROM submissions WHERE root_student_id = ? AND assignment_id = ?",
        (root_student_id, assignment_id),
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

    cursor = db.execute(
        "INSERT INTO submissions (root_student_id, assignment_id, status, submission_message) VALUES (?, ?, ?, ?)",
        (root_student_id, assignment_id, 'submitted', submission_message[:300]),
    )
    sub_id = cursor.lastrowid

    files_to_save = []

    for file_obj, file_type in [(plan, "plan"), (report, "report"), (video, "video")]:
        if file_obj and file_obj.filename:
            ext = Path(file_obj.filename).suffix.lower()
            if ext not in ALLOWED_EXTENSIONS.get(file_type, set()):
                return SubmitResponse(
                    success=False, message=f"{file_type}文件格式不支持"
                )

            file_name = f"{uuid.uuid4()}{ext}"
            file_path = upload_dir / file_name
            original_filename = file_obj.filename

            content = await file_obj.read()
            with open(file_path, "wb") as f:
                f.write(content)

            # Get uploader's user ID from student_id
            uploader = db.fetchone("SELECT id FROM users WHERE student_id = ?", (student_id,))
            uploader_id = uploader["id"] if uploader else None

            db.execute(
                "INSERT INTO files (submission_id, file_type, file_path, original_filename, file_size, mime_type, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    sub_id,
                    file_type,
                    str(file_path),
                    original_filename,
                    len(content),
                    file_obj.content_type,
                    uploader_id,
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
    clear_deadline: bool = False
    status: Optional[str] = None
    file_requirements: Optional[str] = None


class AdminAssignmentResponse(BaseModel):
    success: bool
    message: str


@router.post("/admin/create", response_model=CreateAssignmentResponse)
async def create_assignment(
    request: CreateAssignmentRequest,
    student_id: str,
    _: str = Depends(verify_apikey),
):
    await require_admin(student_id)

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
    student_id: str,
    _: str = Depends(verify_apikey),
):
    await require_admin(student_id)

    db = get_db()
    updates = []
    params = []

    if request.title is not None:
        updates.append("title = ?")
        params.append(request.title)
    if request.description is not None:
        updates.append("description = ?")
        params.append(request.description)
    if request.clear_deadline:
        updates.append("deadline = NULL")
    elif request.deadline is not None:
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
    student_id: str,
    _: str = Depends(verify_apikey),
):
    await require_admin(student_id)

    db = get_db()
    db.execute(
        "DELETE FROM files WHERE submission_id IN (SELECT id FROM submissions WHERE assignment_id = ?)",
        (assignment_id,),
    )
    db.execute("DELETE FROM submissions WHERE assignment_id = ?", (assignment_id,))
    db.execute("DELETE FROM assignments WHERE id = ?", (assignment_id,))

    return AdminAssignmentResponse(success=True, message="作业删除成功")


def _get_submission_and_check(db, submission_id: int, student_id: str):
    """查 submission，校验归属和 assignment open 状态，返回 submission row 或抛异常。"""
    submission = db.fetchone(
        "SELECT s.id, s.root_student_id, s.assignment_id, a.status AS assignment_status "
        "FROM submissions s JOIN assignments a ON s.assignment_id = a.id "
        "WHERE s.id = ?",
        (submission_id,),
    )
    if not submission:
        raise HTTPException(status_code=404, detail="提交记录不存在")
    if submission["assignment_status"] != "open":
        raise HTTPException(status_code=403, detail="作业已关闭，无法修改提交")
    uf = UnionFind()
    actual_root = uf.find(student_id)
    if actual_root != submission["root_student_id"]:
        raise HTTPException(status_code=403, detail="无权操作此提交")
    return submission


@router.delete("/submissions/{submission_id}", response_model=FileActionResponse)
async def delete_submission(
    submission_id: int,
    student_id: str = Query(...),
    _: str = Depends(verify_apikey),
):
    """删除整次提交（含全部文件）。"""
    db = get_db()
    _get_submission_and_check(db, submission_id, student_id)

    files = db.fetchall("SELECT file_path FROM files WHERE submission_id = ?", (submission_id,))
    for f in files:
        try:
            if os.path.exists(f["file_path"]):
                os.remove(f["file_path"])
        except OSError:
            pass

    db.execute("DELETE FROM files WHERE submission_id = ?", (submission_id,))
    db.execute("DELETE FROM submissions WHERE id = ?", (submission_id,))

    return FileActionResponse(success=True, message="提交已删除")


@router.delete("/submissions/{submission_id}/files/{file_type}", response_model=FileActionResponse)
async def delete_submission_file(
    submission_id: int,
    file_type: str,
    student_id: str = Query(...),
    _: str = Depends(verify_apikey),
):
    """删除提交中的单个文件。"""
    if file_type not in ("plan", "report", "video"):
        raise HTTPException(status_code=400, detail="无效的文件类型")

    db = get_db()
    _get_submission_and_check(db, submission_id, student_id)

    file_row = db.fetchone(
        "SELECT file_path FROM files WHERE submission_id = ? AND file_type = ?",
        (submission_id, file_type),
    )
    if not file_row:
        raise HTTPException(status_code=404, detail="文件不存在")

    try:
        if os.path.exists(file_row["file_path"]):
            os.remove(file_row["file_path"])
    except OSError:
        pass

    db.execute(
        "DELETE FROM files WHERE submission_id = ? AND file_type = ?",
        (submission_id, file_type),
    )

    return FileActionResponse(success=True, message="文件已删除")


@router.post("/submissions/{submission_id}/files/{file_type}", response_model=FileActionResponse)
async def replace_submission_file(
    submission_id: int,
    file_type: str,
    student_id: str = Form(...),
    file: UploadFile = File(...),
    _: str = Depends(verify_apikey),
):
    """替换提交中的单个文件。"""
    if file_type not in ("plan", "report", "video"):
        raise HTTPException(status_code=400, detail="无效的文件类型")

    ext = Path(file.filename).suffix.lower() if file.filename else ""
    if ext not in ALLOWED_EXTENSIONS.get(file_type, set()):
        raise HTTPException(status_code=400, detail=f"不支持的文件格式，请上传 {', '.join(ALLOWED_EXTENSIONS[file_type])} 格式")

    db = get_db()
    _get_submission_and_check(db, submission_id, student_id)

    old_file = db.fetchone(
        "SELECT file_path FROM files WHERE submission_id = ? AND file_type = ?",
        (submission_id, file_type),
    )
    if old_file:
        try:
            if os.path.exists(old_file["file_path"]):
                os.remove(old_file["file_path"])
        except OSError:
            pass
        db.execute(
            "DELETE FROM files WHERE submission_id = ? AND file_type = ?",
            (submission_id, file_type),
        )

    config = get_config()
    upload_dir = Path(config.upload.directory)
    upload_dir.mkdir(parents=True, exist_ok=True)

    file_name = f"{uuid.uuid4()}{ext}"
    file_path = upload_dir / file_name
    content = await file.read()
    with open(file_path, "wb") as fp:
        fp.write(content)

    uploader = db.fetchone("SELECT id FROM users WHERE student_id = ?", (student_id,))
    uploader_id = uploader["id"] if uploader else None

    db.execute(
        "INSERT INTO files (submission_id, file_type, file_path, original_filename, file_size, mime_type, uploaded_by) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (submission_id, file_type, str(file_path), file.filename, len(content), file.content_type, uploader_id),
    )

    return FileActionResponse(success=True, message="文件替换成功", file_name=file.filename)
