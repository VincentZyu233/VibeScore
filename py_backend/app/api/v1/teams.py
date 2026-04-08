from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional
from pathlib import Path

from app.core.database import get_db
from app.api.v1.deps import verify_apikey, optional_apikey
from app.services.union_find import UnionFind
from app.api.v1.assignments import TeamAssignmentsResponse, TeamAssignmentResponse, SubmissionDetail, FileInfo

router = APIRouter()


class JoinRequest(BaseModel):
    user_id: int
    target_user_id: int


class JoinResponse(BaseModel):
    success: bool
    message: str
    team_size: Optional[int] = None


class SetCaptainRequest(BaseModel):
    user_id: int
    captain_id: int


class SetCaptainResponse(BaseModel):
    success: bool
    message: str


class LeaveRequest(BaseModel):
    user_id: int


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


class TeamResponse(BaseModel):
    captain: Optional[UserInfo]
    members: list[UserInfo]
    size: int


class TeamListResponse(BaseModel):
    success: bool
    teams: list[list[UserInfo]]


class RenameTeamRequest(BaseModel):
    user_id: int
    new_team_name: str


class RenameTeamResponse(BaseModel):
    success: bool
    message: str
    team_name: Optional[str] = None


@router.post("/join", response_model=JoinResponse)
async def join_team(request: JoinRequest, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    success, message = uf.union(request.user_id, request.target_user_id)

    if success:
        members = uf.get_team_members(request.user_id)
        return JoinResponse(success=True, message=message, team_size=len(members))

    return JoinResponse(success=False, message=message)


@router.post("/set_captain", response_model=SetCaptainResponse)
async def set_captain(request: SetCaptainRequest, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    success, message = uf.set_captain(request.user_id, request.captain_id)
    return SetCaptainResponse(success=success, message=message)


@router.post("/leave", response_model=LeaveResponse)
async def leave_team(request: LeaveRequest, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    success, message = uf.leave_team(request.user_id)
    return LeaveResponse(success=success, message=message)


@router.post("/rename", response_model=RenameTeamResponse)
async def rename_team(request: RenameTeamRequest, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    success, message = uf.set_team_display_name(request.user_id, request.new_team_name)
    if success:
        team_name = uf.get_team_display_name(request.user_id)
        return RenameTeamResponse(success=True, message=message, team_name=team_name)
    return RenameTeamResponse(success=False, message=message)


@router.get("/my", response_model=TeamResponse)
async def get_my_team(user_id: int, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    members = uf.get_team_members(user_id)

    if not members:
        return TeamResponse(captain=None, members=[], size=0)

    captain = uf.get_captain(user_id)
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


@router.get("/{user_id}", response_model=TeamResponse)
async def get_team(user_id: int, _: str = Depends(optional_apikey)):
    uf = UnionFind()
    members = uf.get_team_members(user_id)

    if not members:
        return TeamResponse(captain=None, members=[], size=0)

    captain = uf.get_captain(user_id)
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
                )
                for m in team
            ]
            for team in teams
            if len(team) > 0
        ],
    )


@router.get("/{team_id}/assignments", response_model=TeamAssignmentsResponse)
async def get_team_assignments(team_id: int, _: str = Depends(verify_apikey)):
    db = get_db()
    assignments = db.fetchall(
        "SELECT id, title, description, deadline, status, file_requirements FROM assignments ORDER BY created_at DESC"
    )

    result = []
    for a in assignments:
        submission = db.fetchone(
            "SELECT id, submitted_at, status, submission_message FROM submissions WHERE team_id = ? AND assignment_id = ?",
            (team_id, a["id"]),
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
