from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional

from app.core.database import get_db
from app.api.v1.deps import verify_apikey, optional_apikey
from app.services.union_find import UnionFind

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


@router.post("/teams/join", response_model=JoinResponse)
async def join_team(request: JoinRequest, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    success, message = uf.union(request.user_id, request.target_user_id)

    if success:
        members = uf.get_team_members(request.user_id)
        return JoinResponse(success=True, message=message, team_size=len(members))

    return JoinResponse(success=False, message=message)


@router.post("/teams/set_captain", response_model=SetCaptainResponse)
async def set_captain(request: SetCaptainRequest, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    success, message = uf.set_captain(request.user_id, request.captain_id)
    return SetCaptainResponse(success=success, message=message)


@router.post("/teams/leave", response_model=LeaveResponse)
async def leave_team(request: LeaveRequest, _: str = Depends(verify_apikey)):
    uf = UnionFind()
    success, message = uf.leave_team(request.user_id)
    return LeaveResponse(success=success, message=message)


@router.get("/teams/my", response_model=TeamResponse)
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


@router.get("/teams/{user_id}", response_model=TeamResponse)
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


@router.get("/teams", response_model=TeamListResponse)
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
