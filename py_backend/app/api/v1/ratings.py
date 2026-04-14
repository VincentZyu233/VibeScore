from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict
from collections import defaultdict
import json

from app.core.database import get_db
from app.api.v1.deps import verify_apikey, optional_apikey
from app.services.union_find import UnionFind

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


# ========== Peer Review Dynamic Dimension Models ==========

class RatingDimensionCreate(BaseModel):
    assignment_id: int
    name: str
    key: str
    weight: float = 1.0
    max_score: float = 100
    sort_order: int = 0


class RatingDimensionResponse(BaseModel):
    id: int
    assignment_id: int
    name: str
    key: str
    weight: float
    max_score: float
    sort_order: int


class RatingDimensionsResponse(BaseModel):
    success: bool
    dimensions: list[RatingDimensionResponse]


class DynamicRatingRequest(BaseModel):
    """动态维度评分请求 — 支持每个作业自定义评分维度"""
    rated_root_student_id: str  # Changed from rated_team_id: int
    assignment_id: int
    scores: Dict[str, float]  # {dimension_key: score}
    comment: Optional[str] = None


class DynamicRatingResponse(BaseModel):
    success: bool
    message: str
    rating_id: int | None = None
    total_score: float | None = None


class PeerReviewProgressResponse(BaseModel):
    user_id: int
    assignment_id: int
    reviewed_count: int
    total_targets: int


class PeerReviewStatusResponse(BaseModel):
    success: bool
    progress: PeerReviewProgressResponse
    remaining_targets: list[dict]  # [{team_id, team_name}]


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


# ========== Peer Review Dynamic Dimension Endpoints ==========

@router.get("/dimensions/{assignment_id}", response_model=RatingDimensionsResponse)
async def get_rating_dimensions(assignment_id: int, _: str = Depends(verify_apikey)):
    """获取指定作业的评分维度配置。"""
    db = get_db()
    rows = db.fetchall(
        "SELECT id, assignment_id, name, key, weight, max_score, sort_order "
        "FROM rating_dimensions WHERE assignment_id = ? ORDER BY sort_order",
        (assignment_id,),
    )
    return RatingDimensionsResponse(
        success=True,
        dimensions=[
            RatingDimensionResponse(
                id=r["id"],
                assignment_id=r["assignment_id"],
                name=r["name"],
                key=r["key"],
                weight=r["weight"],
                max_score=r["max_score"],
                sort_order=r["sort_order"],
            )
            for r in rows
        ],
    )


@router.post("/dimensions", response_model=RatingDimensionResponse)
async def create_rating_dimension(
    data: RatingDimensionCreate,
    _: str = Depends(verify_apikey),
):
    """创建评分维度（管理员操作）。"""
    db = get_db()
    try:
        result = db.execute(
            "INSERT INTO rating_dimensions (assignment_id, name, key, weight, max_score, sort_order) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (data.assignment_id, data.name, data.key, data.weight, data.max_score, data.sort_order),
        )
        row = db.fetchone(
            "SELECT id, assignment_id, name, key, weight, max_score, sort_order "
            "FROM rating_dimensions WHERE id = ?",
            (result.lastrowid,),
        )
        return RatingDimensionResponse(
            id=row["id"],
            assignment_id=row["assignment_id"],
            name=row["name"],
            key=row["key"],
            weight=row["weight"],
            max_score=row["max_score"],
            sort_order=row["sort_order"],
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/dimensions/{dimension_id}", response_model=RatingDimensionResponse)
async def update_rating_dimension(
    dimension_id: int,
    data: RatingDimensionCreate,
    _: str = Depends(verify_apikey),
):
    """更新评分维度（管理员操作）。"""
    db = get_db()
    try:
        db.execute(
            "UPDATE rating_dimensions SET assignment_id = ?, name = ?, key = ?, weight = ?, max_score = ?, sort_order = ? "
            "WHERE id = ?",
            (data.assignment_id, data.name, data.key, data.weight, data.max_score, data.sort_order, dimension_id),
        )
        row = db.fetchone(
            "SELECT id, assignment_id, name, key, weight, max_score, sort_order "
            "FROM rating_dimensions WHERE id = ?",
            (dimension_id,),
        )
        if not row:
            raise HTTPException(status_code=404, detail="维度不存在")
        return RatingDimensionResponse(
            id=row["id"],
            assignment_id=row["assignment_id"],
            name=row["name"],
            key=row["key"],
            weight=row["weight"],
            max_score=row["max_score"],
            sort_order=row["sort_order"],
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/dimensions/{dimension_id}")
async def delete_rating_dimension(
    dimension_id: int,
    _: str = Depends(verify_apikey),
):
    """删除评分维度（管理员操作）。"""
    db = get_db()
    try:
        result = db.execute(
            "DELETE FROM rating_dimensions WHERE id = ?",
            (dimension_id,),
        )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="维度不存在")
        return {"success": True, "message": "维度删除成功"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/dynamic-rating", response_model=DynamicRatingResponse)
async def create_dynamic_rating(
    request: DynamicRatingRequest,
    student_id: str,
    _: str = Depends(verify_apikey),
):
    """动态维度评分 — 根据作业配置的维度进行评分。"""
    db = get_db()

    # Get user's database id for storing ratings
    user_record = db.fetchone("SELECT id FROM users WHERE student_id = ?", (student_id,))
    if not user_record:
        return DynamicRatingResponse(success=False, message="用户不存在")
    user_id = user_record["id"]

    # 获取该作业的评分维度
    dimensions = db.fetchall(
        "SELECT key, weight, max_score FROM rating_dimensions WHERE assignment_id = ? ORDER BY sort_order",
        (request.assignment_id,),
    )

    if not dimensions:
        # 回退到硬编码的5个维度
        dim_keys = ["team_work", "communication", "technical", "responsibility", "innovation"]
        dim_map = {k: {"weight": 1.0, "max_score": 100} for k in dim_keys}
    else:
        dim_map = {d["key"]: {"weight": d["weight"], "max_score": d["max_score"]} for d in dimensions}

    # 计算加权总分
    total_score = 0.0
    total_weight = 0.0
    for key, score in request.scores.items():
        if key in dim_map:
            total_score += score * dim_map[key]["weight"]
            total_weight += dim_map[key]["weight"]
    if total_weight > 0:
        total_score /= total_weight

    # 将 scores 序列化为 JSON 存入 dimension_scores 字段
    dimension_scores_json = json.dumps(request.scores, ensure_ascii=False)

    # 检查是否已经评分 - use rated_root_student_id instead of rated_team_id
    existing = db.fetchone(
        "SELECT id FROM ratings WHERE rater_id = ? AND rated_root_student_id = ? AND assignment_id = ?",
        (user_id, request.rated_root_student_id, request.assignment_id),
    )

    if existing:
        db.execute(
            """UPDATE ratings 
               SET dimension_scores = ?, total_score = ?, comment = ?, is_peer = 1, updated_at = CURRENT_TIMESTAMP
               WHERE id = ?""",
            (dimension_scores_json, total_score, request.comment, existing["id"]),
        )
        rating_id = existing["id"]
    else:
        result = db.execute(
            """INSERT INTO ratings (rater_id, rated_root_student_id, assignment_id, 
                                   dimension_scores, total_score, comment, is_peer) 
               VALUES (?, ?, ?, ?, ?, ?, 1)""",
            (user_id, request.rated_root_student_id, request.assignment_id,
             dimension_scores_json, total_score, request.comment),
        )
        rating_id = result.lastrowid

    # 更新互评进度
    db.execute(
        """INSERT OR IGNORE INTO peer_review_progress (user_id, assignment_id, reviewed_count, total_targets)
           VALUES (?, ?, 0, 0)""",
        (user_id, request.assignment_id),
    )
    db.execute(
        "UPDATE peer_review_progress SET reviewed_count = reviewed_count + 1 WHERE user_id = ? AND assignment_id = ?",
        (user_id, request.assignment_id),
    )

    return DynamicRatingResponse(
        success=True,
        message="评分成功",
        rating_id=rating_id,
        total_score=round(total_score, 2),
    )


@router.get("/peer-review-status", response_model=PeerReviewStatusResponse)
async def get_peer_review_status(
    student_id: str,
    assignment_id: int,
    _: str = Depends(verify_apikey),
):
    """获取用户互评进度和剩余待评目标。"""
    import traceback
    try:
        db = get_db()
        from app.services.union_find import UnionFind
        uf = UnionFind()

        # Get user's database id for querying ratings table
        user_record = db.fetchone("SELECT id FROM users WHERE student_id = ?", (student_id,))
        if not user_record:
            return PeerReviewStatusResponse(
                success=False,
                progress=PeerReviewProgressResponse(
                    user_id=0,
                    assignment_id=assignment_id,
                    reviewed_count=0,
                    total_targets=0,
                ),
                remaining_targets=[],
                message="用户不存在",
            )
        user_id = user_record["id"]

        # 获取进度
        progress = db.fetchone(
            "SELECT user_id, assignment_id, reviewed_count, total_targets "
            "FROM peer_review_progress WHERE user_id = ? AND assignment_id = ?",
            (user_id, assignment_id),
        )

        if not progress:
            progress = {"user_id": user_id, "assignment_id": assignment_id, "reviewed_count": 0, "total_targets": 0}

        # 获取已评目标
        rated_teams = db.fetchall(
            "SELECT rated_root_student_id FROM ratings WHERE rater_id = ? AND assignment_id = ? AND is_peer = 1",
            (user_id, assignment_id),
        )
        rated_team_ids = {r["rated_root_student_id"] for r in rated_teams}

        # 获取所有其他小组
        my_root = uf.find(student_id)
        all_teams = uf.get_all_teams()
        remaining_targets = []
        for team_members in all_teams:
            if not team_members:
                continue
            root = uf.find(team_members[0]["student_id"])
            if root == my_root or root in rated_team_ids:
                continue
            display_name = uf.get_team_display_name(root)
            # Get database id for team_id compatibility with ratings table
            root_user = db.fetchone("SELECT id FROM users WHERE student_id = ?", (root,))
            team_db_id = root_user["id"] if root_user else 0
            team_name = display_name or f"第{team_db_id}组"
            remaining_targets.append({"team_id": team_db_id, "team_name": team_name, "root_student_id": root})

        # 更新总目标数
        total_targets = len(remaining_targets) + progress["reviewed_count"]
        db.execute(
            "UPDATE peer_review_progress SET total_targets = ? WHERE user_id = ? AND assignment_id = ?",
            (total_targets, user_id, assignment_id),
        )

        return PeerReviewStatusResponse(
            success=True,
            progress=PeerReviewProgressResponse(
                user_id=user_id,
                assignment_id=assignment_id,
                reviewed_count=progress["reviewed_count"],
                total_targets=total_targets,
            ),
            remaining_targets=remaining_targets,
        )
    except Exception as e:
        traceback.print_exc()
        return PeerReviewStatusResponse(
            success=False,
            progress=PeerReviewProgressResponse(
                user_id=0,
                assignment_id=assignment_id,
                reviewed_count=0,
                total_targets=0,
            ),
            remaining_targets=[],
            message=f"获取状态失败: {str(e)}",
        )


class GivenRatingItem(BaseModel):
    root_student_id: str
    team_name: str
    dimension_scores: Dict[str, float]
    total_score: float
    comment: Optional[str]


class TeamAverageItem(BaseModel):
    root_student_id: str
    team_name: str
    reviewer_count: int
    total_score_avg: float
    dimension_averages: Dict[str, float]


@router.get("/my-given", response_model=List[GivenRatingItem])
async def get_my_given_ratings(
    student_id: str,
    assignment_id: int,
    _: str = Depends(verify_apikey),
):
    """返回当前用户对指定作业已评过的所有小组及各维度分数。"""
    db = get_db()
    uf = UnionFind()

    user_record = db.fetchone("SELECT id FROM users WHERE student_id = ?", (student_id,))
    if not user_record:
        return []
    user_id = user_record["id"]

    rows = db.fetchall(
        "SELECT rated_root_student_id, dimension_scores, total_score, comment "
        "FROM ratings WHERE rater_id = ? AND assignment_id = ? AND is_peer = 1",
        (user_id, assignment_id),
    )

    result = []
    for r in rows:
        dim_scores: Dict[str, float] = {}
        if r["dimension_scores"]:
            try:
                dim_scores = json.loads(r["dimension_scores"])
            except Exception:
                pass
        root = r["rated_root_student_id"]
        team_name = uf.get_team_display_name(root) or root
        result.append(GivenRatingItem(
            root_student_id=root,
            team_name=team_name,
            dimension_scores=dim_scores,
            total_score=round(r["total_score"], 2),
            comment=r["comment"],
        ))
    return result


@router.get("/team-averages/{assignment_id}", response_model=List[TeamAverageItem])
async def get_team_averages(
    assignment_id: int,
    _: str = Depends(verify_apikey),
):
    """返回指定作业中每个被评小组的各维度平均分和总平均分，按总分降序排列。"""
    db = get_db()
    uf = UnionFind()

    rows = db.fetchall(
        "SELECT rated_root_student_id, dimension_scores, total_score "
        "FROM ratings WHERE assignment_id = ? AND is_peer = 1",
        (assignment_id,),
    )

    team_records: Dict[str, list] = defaultdict(list)
    for r in rows:
        dim_scores: Dict[str, float] = {}
        if r["dimension_scores"]:
            try:
                dim_scores = json.loads(r["dimension_scores"])
            except Exception:
                pass
        team_records[r["rated_root_student_id"]].append({
            "dimension_scores": dim_scores,
            "total_score": r["total_score"],
        })

    result = []
    for root, records in team_records.items():
        total_avg = sum(r["total_score"] for r in records) / len(records)
        dim_totals: Dict[str, list] = defaultdict(list)
        for r in records:
            for key, val in r["dimension_scores"].items():
                dim_totals[key].append(val)
        dim_avgs = {k: round(sum(v) / len(v), 2) for k, v in dim_totals.items()}
        team_name = uf.get_team_display_name(root) or root
        result.append(TeamAverageItem(
            root_student_id=root,
            team_name=team_name,
            reviewer_count=len(records),
            total_score_avg=round(total_avg, 2),
            dimension_averages=dim_avgs,
        ))

    result.sort(key=lambda x: x.total_score_avg, reverse=True)
    return result


@router.get("/team/{team_id}", response_model=List[RatingInfo])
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


@router.get("/me", response_model=List[RatingInfo])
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
