from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional
from pathlib import Path
import json

from app.core.database import get_db
from app.api.v1.deps import verify_apikey, optional_apikey
from app.services.union_find import UnionFind
from app.api.v1.assignments import TeamAssignmentsResponse, TeamAssignmentResponse, SubmissionDetail, FileInfo

router = APIRouter()


def _db_id_to_student_id(db_id: int) -> str | None:
    """Convert database id to student_id."""
    db = get_db()
    user = db.fetchone("SELECT student_id FROM users WHERE id = ?", (db_id,))
    return user["student_id"] if user else None


def _student_id_to_db_id(student_id: str) -> int | None:
    """Convert student_id to database id."""
    db = get_db()
    user = db.fetchone("SELECT id FROM users WHERE student_id = ?", (student_id,))
    return user["id"] if user else None

# --- Peer review response models ---

class TeamAssignmentPublic(BaseModel):
    """公开可见的作业提交摘要（不含文件详情）"""
    assignment_id: int
    team_id: int
    team_name: str
    title: str
    submitted: bool
    submitted_at: Optional[str] = None
    status: Optional[str] = None


class TeamAssignmentsPublicResponse(BaseModel):
    success: bool
    assignments: list[TeamAssignmentPublic]


class TeamAssignmentDetail(TeamAssignmentResponse):
    """带文件详情的作业提交（用于互评打分页）"""
    team_id: int
    team_name: str


class TeamAssignmentDetailResponse(BaseModel):
    success: bool
    assignment: Optional[TeamAssignmentDetail] = None


class MinAvailableResponse(BaseModel):
    success: bool
    assignment_id: Optional[int] = None
    message: str


class JoinRequest(BaseModel):
    student_id: str | None = None
    target_student_id: str | None = None
    # 兼容旧版参数名
    user_id: int | None = None
    target_user_id: int | None = None


class JoinResponse(BaseModel):
    success: bool
    message: str
    team_size: Optional[int] = None


class SetCaptainRequest(BaseModel):
    actor_student_id: str | None = None
    captain_student_id: str | None = None
    # 兼容旧版参数名
    user_id: int | None = None
    captain_id: int | None = None


class SetCaptainResponse(BaseModel):
    success: bool
    message: str


class LeaveRequest(BaseModel):
    student_id: str | None = None
    # 兼容旧版参数名
    user_id: int | None = None


class LeaveResponse(BaseModel):
    success: bool
    message: str


class UserInfo(BaseModel):
    id: int
    student_id: Optional[str]
    user_id: str
    platform: str
    name: Optional[str]
    nickname: Optional[str]
    is_captain: bool
    team_display_name: Optional[str] = None


class TeamResponse(BaseModel):
    captain: Optional[UserInfo]
    members: list[UserInfo]
    size: int


class TeamListResponse(BaseModel):
    success: bool
    teams: list[list[UserInfo]]


class RenameTeamRequest(BaseModel):
    student_id: str | None = None
    new_team_name: str
    # 兼容旧版参数名
    user_id: int | None = None


class RenameTeamResponse(BaseModel):
    success: bool
    message: str
    team_name: Optional[str] = None


@router.post("/join", response_model=JoinResponse)
async def join_team(request: JoinRequest, _: str = Depends(verify_apikey)):
    # 支持两种参数格式：student_id 或 user_id（数据库ID）
    if request.student_id and request.target_student_id:
        # 使用 student_id
        uf = UnionFind()
        success, message = uf.union(request.student_id, request.target_student_id)
    elif request.user_id is not None and request.target_user_id is not None:
        # 使用数据库ID，转换为 student_id
        my_sid = _db_id_to_student_id(request.user_id)
        target_sid = _db_id_to_student_id(request.target_user_id)
        
        if not my_sid or not target_sid:
            return JoinResponse(success=False, message="用户不存在或未绑定学号")
        
        uf = UnionFind()
        success, message = uf.union(my_sid, target_sid)
    else:
        return JoinResponse(success=False, message="缺少必要参数")

    if success:
        members = uf.get_team_members(request.student_id or _db_id_to_student_id(request.user_id))
        return JoinResponse(success=True, message=message, team_size=len(members))

    return JoinResponse(success=False, message=message)


@router.post("/set_captain", response_model=SetCaptainResponse)
async def set_captain(request: SetCaptainRequest, _: str = Depends(verify_apikey)):
    # 支持两种参数格式：student_id 或 user_id（数据库ID）
    if request.actor_student_id and request.captain_student_id:
        # 使用 student_id
        uf = UnionFind()
        success, message = uf.set_captain(request.actor_student_id, request.captain_student_id)
    elif request.user_id is not None and request.captain_id is not None:
        # 使用数据库ID，转换为 student_id
        actor_sid = _db_id_to_student_id(request.user_id)
        captain_sid = _db_id_to_student_id(request.captain_id)
        
        if not actor_sid or not captain_sid:
            return SetCaptainResponse(success=False, message="用户不存在或未绑定学号")
        
        uf = UnionFind()
        success, message = uf.set_captain(actor_sid, captain_sid)
    else:
        return SetCaptainResponse(success=False, message="缺少必要参数")
    
    return SetCaptainResponse(success=success, message=message)


@router.post("/leave", response_model=LeaveResponse)
async def leave_team(request: LeaveRequest, _: str = Depends(verify_apikey)):
    # 支持两种参数格式：优先使用 student_id，其次使用 user_id（数据库ID）
    if request.student_id:
        target_student_id = request.student_id
    elif request.user_id is not None:
        # 将数据库ID转换为 student_id
        target_student_id = _db_id_to_student_id(request.user_id)
        if not target_student_id:
            return LeaveResponse(success=False, message="用户不存在或未绑定学号")
    else:
        return LeaveResponse(success=False, message="缺少必要参数")
    
    uf = UnionFind()
    success, message = uf.leave_team(target_student_id)
    return LeaveResponse(success=success, message=message)


@router.post("/rename", response_model=RenameTeamResponse)
async def rename_team(request: RenameTeamRequest, _: str = Depends(verify_apikey)):
    # 支持两种参数格式：优先使用 student_id，其次使用 user_id（数据库ID）
    if request.student_id:
        target_student_id = request.student_id
    elif request.user_id is not None:
        # 将数据库ID转换为 student_id
        target_student_id = _db_id_to_student_id(request.user_id)
        if not target_student_id:
            return RenameTeamResponse(success=False, message="用户不存在或未绑定学号")
    else:
        return RenameTeamResponse(success=False, message="缺少必要参数")
    
    uf = UnionFind()
    success, message = uf.set_team_display_name(target_student_id, request.new_team_name)
    if success:
        team_name = uf.get_team_display_name(target_student_id)
        return RenameTeamResponse(success=True, message=message, team_name=team_name)
    return RenameTeamResponse(success=False, message=message)


# ========== Static GET Routes (must come before dynamic routes) ==========

@router.get("/my", response_model=TeamResponse)
async def get_my_team(student_id: str | None = None, user_id: int | None = None, _: str = Depends(verify_apikey)):
    # 支持两种参数格式：优先使用 student_id，其次使用 user_id（数据库ID）
    if student_id:
        target_student_id = student_id
    elif user_id is not None:
        # 将数据库ID转换为 student_id
        target_student_id = _db_id_to_student_id(user_id)
        if not target_student_id:
            return TeamResponse(captain=None, members=[], size=0)
    else:
        return TeamResponse(captain=None, members=[], size=0)
    
    uf = UnionFind()
    members = uf.get_team_members(target_student_id)

    if not members:
        return TeamResponse(captain=None, members=[], size=0)

    captain = uf.get_captain(target_student_id)
    team_name = uf.get_team_display_name(target_student_id)
    
    return TeamResponse(
        captain=UserInfo(
            id=captain["id"],
            student_id=captain["student_id"],
            user_id=captain["user_id"],
            platform=captain["platform"],
            name=captain["name"],
            nickname=captain["nickname"],
            is_captain=captain["is_captain"],
            team_display_name=team_name,
        )
        if captain
        else None,
        members=[
            UserInfo(
                id=m["id"],
                student_id=m["student_id"],
                user_id=m["user_id"],
                platform=m["platform"],
                name=m["name"],
                nickname=m["nickname"],
                is_captain=m["is_captain"],
                team_display_name=team_name,
            )
            for m in members
        ],
        size=len(members),
    )


@router.get("/", response_model=TeamListResponse)
async def get_all_teams(_: str = Depends(optional_apikey)):
    uf = UnionFind()
    teams = uf.get_all_teams()

    return TeamListResponse(
        success=True,
        teams=[
            [
                UserInfo(
                    id=m["id"],
                    student_id=m["student_id"],
                    user_id=m["user_id"],
                    platform=m["platform"],
                    name=m["name"],
                    nickname=m["nickname"],
                    is_captain=m["is_captain"],
                    team_display_name=uf.get_team_display_name(m["student_id"]),
                )
                for m in team
            ]
            for team in teams
            if len(team) > 0
        ],
    )


@router.get("/all/assignments", response_model=TeamAssignmentsPublicResponse)
async def get_all_teams_assignments(assignment_id: Optional[int] = None, _: str = Depends(optional_apikey)):
    """公开接口：返回所有小组的作业提交摘要（不含文件详情），用于展示页。"""
    db = get_db()
    uf = UnionFind()

    # 获取所有小组
    all_teams = uf.get_all_teams()
    teams_info = []
    for team_members in all_teams:
        if not team_members:
            continue
        root_sid = uf.find(team_members[0]["student_id"])
        display_name = uf.get_team_display_name(root_sid)
        # Use root's database id as team_id for backward compatibility with frontend
        root_user = db.fetchone("SELECT id FROM users WHERE student_id = ?", (root_sid,))
        team_db_id = root_user["id"] if root_user else 0
        team_name = display_name or f"第{team_db_id}组"
        teams_info.append({"root_student_id": root_sid, "team_id": team_db_id, "team_name": team_name})

    # 获取作业列表
    if assignment_id is not None:
        assignments = db.fetchall(
            "SELECT id, title FROM assignments WHERE id = ?",
            (assignment_id,),
        )
    else:
        assignments = db.fetchall(
            "SELECT id, title FROM assignments ORDER BY created_at DESC"
        )

    result = []
    for a in assignments:
        for team in teams_info:
            # Query using root_student_id instead of team_id
            submission = db.fetchone(
                "SELECT id, submitted_at, status FROM submissions WHERE root_student_id = ? AND assignment_id = ?",
                (team["root_student_id"], a["id"]),
            )
            result.append(
                TeamAssignmentPublic(
                    assignment_id=a["id"],
                    team_id=team["team_id"],  # Keep team_id for backward compatibility
                    team_name=team["team_name"],
                    title=a["title"],
                    submitted=submission is not None,
                    submitted_at=submission["submitted_at"] if submission else None,
                    status=submission["status"] if submission else None,
                )
            )

    return TeamAssignmentsPublicResponse(success=True, assignments=result)


@router.get("/other/assignments", response_model=TeamAssignmentsPublicResponse)
async def get_other_teams_assignments(
    student_id: str,
    assignment_id: Optional[int] = None,
    _: str = Depends(verify_apikey),
):
    """认证接口：返回除自己小组外的其他小组作业提交摘要，用于互评选择目标。"""
    db = get_db()
    uf = UnionFind()

    # 获取当前用户所在小组
    my_root = uf.find(student_id)
    my_display_name = uf.get_team_display_name(my_root)
    my_root_user = db.fetchone("SELECT id FROM users WHERE student_id = ?", (my_root,))
    my_team_db_id = my_root_user["id"] if my_root_user else 0
    my_team_name = my_display_name or f"第{my_team_db_id}组"

    # 获取所有其他小组
    all_teams = uf.get_all_teams()
    other_teams = []
    for team_members in all_teams:
        if not team_members:
            continue
        root_sid = uf.find(team_members[0]["student_id"])
        if root_sid == my_root:
            continue  # 跳过自己的小组
        display_name = uf.get_team_display_name(root_sid)
        root_user = db.fetchone("SELECT id FROM users WHERE student_id = ?", (root_sid,))
        team_db_id = root_user["id"] if root_user else 0
        team_name = display_name or f"第{team_db_id}组"
        other_teams.append({"root_student_id": root_sid, "team_id": team_db_id, "team_name": team_name})

    # 获取作业列表
    if assignment_id is not None:
        assignments = db.fetchall(
            "SELECT id, title FROM assignments WHERE id = ?",
            (assignment_id,),
        )
    else:
        assignments = db.fetchall(
            "SELECT id, title FROM assignments ORDER BY created_at DESC"
        )

    result = []
    for a in assignments:
        for team in other_teams:
            # Query using root_student_id instead of team_id
            submission = db.fetchone(
                "SELECT id, submitted_at, status FROM submissions WHERE root_student_id = ? AND assignment_id = ?",
                (team["root_student_id"], a["id"]),
            )
            result.append(
                TeamAssignmentPublic(
                    assignment_id=a["id"],
                    team_id=team["team_id"],  # Keep team_id for backward compatibility
                    team_name=team["team_name"],
                    title=a["title"],
                    submitted=submission is not None,
                    submitted_at=submission["submitted_at"] if submission else None,
                    status=submission["status"] if submission else None,
                )
            )

    return TeamAssignmentsPublicResponse(success=True, assignments=result)


@router.get("/min-available", response_model=MinAvailableResponse)
async def get_min_available_assignment():
    """获取最小可用的作业ID，用于前端默认路由。"""
    db = get_db()
    result = db.fetchone(
        "SELECT MIN(id) as min_id FROM assignments WHERE status = 'open'"
    )
    if result and result["min_id"] is not None:
        return MinAvailableResponse(
            success=True,
            assignment_id=result["min_id"],
            message="找到可用作业",
        )
    # 如果没有open状态的作业，返回所有作业中最小ID
    result = db.fetchone("SELECT MIN(id) as min_id FROM assignments")
    if result and result["min_id"] is not None:
        return MinAvailableResponse(
            success=True,
            assignment_id=result["min_id"],
            message="找到作业（非open状态）",
        )
    return MinAvailableResponse(
        success=False,
        assignment_id=None,
        message="暂无作业",
    )


# ========== Dynamic GET Routes (parametric, must come after static routes) ==========

@router.get("/{student_id}", response_model=TeamResponse)
async def get_team(student_id: str, _: str = Depends(optional_apikey)):
    if not student_id:
        return TeamResponse(captain=None, members=[], size=0)
    uf = UnionFind()
    members = uf.get_team_members(student_id)

    if not members:
        return TeamResponse(captain=None, members=[], size=0)

    captain = uf.get_captain(student_id)
    return TeamResponse(
        captain=UserInfo(
            id=captain["id"],
            student_id=captain["student_id"],
            user_id=captain["user_id"],
            platform=captain["platform"],
            name=captain["name"],
            nickname=captain["nickname"],
            is_captain=captain["is_captain"],
        )
        if captain
        else None,
        members=[
            UserInfo(
                id=m["id"],
                student_id=m["student_id"],
                user_id=m["user_id"],
                platform=m["platform"],
                name=m["name"],
                nickname=m["nickname"],
                is_captain=m["is_captain"],
            )
            for m in members
        ],
        size=len(members),
    )


@router.get("/{student_id}/assignments", response_model=TeamAssignmentsResponse)
async def get_team_assignments(student_id: str, _: str = Depends(verify_apikey)):
    db = get_db()
    uf = UnionFind()
    
    # Find the root student_id for this student's team
    root_student_id = uf.find(student_id)
    
    assignments = db.fetchall(
        "SELECT id, title, description, deadline, status, file_requirements FROM assignments ORDER BY created_at DESC"
    )

    result = []
    for a in assignments:
        submission = db.fetchone(
            "SELECT id, submitted_at, status, submission_message FROM submissions WHERE root_student_id = ? AND assignment_id = ?",
            (root_student_id, a["id"]),
        )

        files = []
        if submission:
            file_rows = db.fetchall(
                "SELECT file_type, file_path, original_filename FROM files WHERE submission_id = ?",
                (submission["id"],),
            )
            for f in file_rows:
                files.append(
                    FileInfo(
                        file_type=f["file_type"],
                        file_path=f["file_path"],
                        file_name=f["original_filename"] or Path(f["file_path"]).name,
                        uuid_filename=Path(f["file_path"]).name,
                    )
                )

        result.append(
            TeamAssignmentResponse(
                assignment_id=a["id"],
                title=a["title"],
                description=a["description"],
                deadline=a["deadline"],
                status=a["status"],
                submitted=submission is not None,
                file_requirements=a.get("file_requirements"),
                submission=(
                    SubmissionDetail(
                        id=submission["id"],
                        assignment_id=a["id"],
                        submitted_at=submission["submitted_at"],
                        status=submission["status"],
                        submission_message=submission.get("submission_message", ""),
                        files=files,
                    )
                    if submission
                    else None
                ),
            )
        )

    return TeamAssignmentsResponse(success=True, assignments=result)


@router.get("/{student_id}/assignments/{assignment_id}", response_model=TeamAssignmentDetailResponse)
async def get_team_assignment_detail(
    student_id: str,
    assignment_id: int,
    _: str = Depends(verify_apikey),
):
    """获取指定小组在特定作业上的提交详情（含文件），用于互评打分时查看。"""
    db = get_db()
    uf = UnionFind()

    # Find the root student_id for this student's team
    root_student_id = uf.find(student_id)
    
    # Get team members to verify the team exists
    team_members = uf.get_team_members(student_id)
    if not team_members:
        return TeamAssignmentDetailResponse(success=False, message="小组不存在")
    
    # Get team display name
    display_name = uf.get_team_display_name(root_student_id)
    team_name = display_name or f"组{root_student_id}"

    # 获取作业信息
    assignment = db.fetchone(
        "SELECT id, title, description, deadline, status, file_requirements FROM assignments WHERE id = ?",
        (assignment_id,),
    )
    if not assignment:
        return TeamAssignmentDetailResponse(success=False, message="作业不存在")

    # 获取提交记录 - use root_student_id instead of team_id
    submission = db.fetchone(
        "SELECT id, submitted_at, status, submission_message FROM submissions WHERE root_student_id = ? AND assignment_id = ?",
        (root_student_id, assignment_id),
    )

    if not submission:
        return TeamAssignmentDetailResponse(
            success=True,
            assignment=TeamAssignmentDetail(
                assignment_id=assignment_id,
                title=assignment["title"],
                description=assignment["description"],
                deadline=assignment["deadline"],
                status=assignment["status"],
                submitted=False,
                file_requirements=assignment.get("file_requirements"),
                submission=None,
                team_id=int(root_student_id) if root_student_id.isdigit() else 0,
                team_name=team_name,
            ),
        )

    # 获取文件列表
    files = []
    file_rows = db.fetchall(
        "SELECT file_type, file_path, original_filename FROM files WHERE submission_id = ?",
        (submission["id"],),
    )
    for f in file_rows:
        files.append(
            FileInfo(
                file_type=f["file_type"],
                file_path=f["file_path"],
                file_name=f["original_filename"] or Path(f["file_path"]).name,
                uuid_filename=Path(f["file_path"]).name,
            )
        )

    return TeamAssignmentDetailResponse(
        success=True,
        assignment=TeamAssignmentDetail(
            assignment_id=assignment_id,
            title=assignment["title"],
            description=assignment["description"],
            deadline=assignment["deadline"],
            status=assignment["status"],
            submitted=True,
            file_requirements=assignment.get("file_requirements"),
            submission=SubmissionDetail(
                id=submission["id"],
                assignment_id=assignment_id,
                submitted_at=submission["submitted_at"],
                status=submission["status"],
                submission_message=submission.get("submission_message", ""),
                files=files,
            ),
            team_id=int(root_student_id) if root_student_id.isdigit() else 0,
            team_name=team_name,
        ),
    )
