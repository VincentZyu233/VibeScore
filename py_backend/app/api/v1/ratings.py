from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import List, Optional

from app.core.database import get_db
from app.api.v1.deps import verify_apikey

router = APIRouter()


class RatingRequest(BaseModel):
    rated_team_id: int
    assignment_id: int
    team_work: float
    communication: float
    technical: float
    responsibility: float
    innovation: float
    comment: Optional[str] = None
    is_peer: bool = True


class RatingResponse(BaseModel):
    success: bool
    message: str
    rating_id: int | None = None
    total_score: float | None = None


class RatingInfo(BaseModel):
    id: int
    rater_id: int
    rated_team_id: int
    assignment_id: int
    team_work: float
    communication: float
    technical: float
    responsibility: float
    innovation: float
    total_score: float
    comment: Optional[str]
    is_peer: bool
    created_at: str


@router.post("/ratings", response_model=RatingResponse)
async def create_rating(
    request: RatingRequest,
    _: str = Depends(verify_apikey)
):
    db = get_db()
    
    # 计算总分
    total_score = (request.team_work + request.communication + 
                  request.technical + request.responsibility + 
                  request.innovation) / 5
    
    # 检查是否已经评分
    existing = db.fetchone(
        """SELECT id FROM ratings 
           WHERE rater_id = ? AND rated_team_id = ? AND assignment_id = ?""",
        (1, request.rated_team_id, request.assignment_id)  # 暂时使用固定rater_id
    )
    
    if existing:
        # 更新评分
        db.execute(
            """UPDATE ratings 
               SET team_work = ?, communication = ?, technical = ?, 
                   responsibility = ?, innovation = ?, total_score = ?, 
                   comment = ?, is_peer = ? 
               WHERE id = ?""",
            (request.team_work, request.communication, request.technical,
             request.responsibility, request.innovation, total_score,
             request.comment, request.is_peer, existing["id"])
        )
        rating_id = existing["id"]
    else:
        # 创建新评分
        result = db.execute(
            """INSERT INTO ratings (rater_id, rated_team_id, assignment_id, 
                                   team_work, communication, technical, 
                                   responsibility, innovation, total_score, 
                                   comment, is_peer) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (1, request.rated_team_id, request.assignment_id,
             request.team_work, request.communication, request.technical,
             request.responsibility, request.innovation, total_score,
             request.comment, request.is_peer)
        )
        rating_id = result.lastrowid
    
    return RatingResponse(
        success=True,
        message="评分成功",
        rating_id=rating_id,
        total_score=total_score
    )


@router.get("/ratings/team/{team_id}", response_model=List[RatingInfo])
async def get_team_ratings(
    team_id: int,
    assignment_id: Optional[int] = None,
    _: str = Depends(verify_apikey)
):
    db = get_db()
    
    if assignment_id:
        ratings = db.fetchall(
            """SELECT id, rater_id, rated_team_id, assignment_id, 
                      team_work, communication, technical, 
                      responsibility, innovation, total_score, 
                      comment, is_peer, created_at 
               FROM ratings 
               WHERE rated_team_id = ? AND assignment_id = ?""",
            (team_id, assignment_id)
        )
    else:
        ratings = db.fetchall(
            """SELECT id, rater_id, rated_team_id, assignment_id, 
                      team_work, communication, technical, 
                      responsibility, innovation, total_score, 
                      comment, is_peer, created_at 
               FROM ratings 
               WHERE rated_team_id = ?""",
            (team_id,)
        )
    
    return [RatingInfo(**rating) for rating in ratings]


@router.get("/ratings/me", response_model=List[RatingInfo])
async def get_my_ratings(
    assignment_id: Optional[int] = None,
    _: str = Depends(verify_apikey)
):
    db = get_db()
    
    if assignment_id:
        ratings = db.fetchall(
            """SELECT id, rater_id, rated_team_id, assignment_id, 
                      team_work, communication, technical, 
                      responsibility, innovation, total_score, 
                      comment, is_peer, created_at 
               FROM ratings 
               WHERE rater_id = ? AND assignment_id = ?""",
            (1, assignment_id)  # 暂时使用固定rater_id
        )
    else:
        ratings = db.fetchall(
            """SELECT id, rater_id, rated_team_id, assignment_id, 
                      team_work, communication, technical, 
                      responsibility, innovation, total_score, 
                      comment, is_peer, created_at 
               FROM ratings 
               WHERE rater_id = ?""",
            (1,)  # 暂时使用固定rater_id
        )
    
    return [RatingInfo(**rating) for rating in ratings]
