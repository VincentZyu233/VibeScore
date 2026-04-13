import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { getApiBaseUrl } from '../utils/config'
import { getUsers } from '../services/api'
import LoadingSpinner from '../components/LoadingSpinner'
import './PeerReview.css'

const { baseUrl, apikey } = getApiBaseUrl()

interface TeamSummary {
  assignment_id: number
  team_id: number
  team_name: string
  title: string
  submitted: boolean
  submitted_at: string | null
  status: string | null
}

interface TeamsResponse {
  success: boolean
  assignments: TeamSummary[]
}

interface RatingDimension {
  id: number
  assignment_id: number
  name: string
  key: string
  weight: number
  max_score: number
  sort_order: number
}

interface DimensionsResponse {
  success: boolean
  dimensions: RatingDimension[]
}

interface PeerReviewProgress {
  user_id: number
  assignment_id: number
  reviewed_count: number
  total_targets: number
}

interface PeerReviewStatusResponse {
  success: boolean
  progress: PeerReviewProgress
  remaining_targets: { team_id: number; team_name: string; root_student_id: string }[]
}

interface GivenRatingItem {
  root_student_id: string
  team_name: string
  dimension_scores: Record<string, number>
  total_score: number
  comment: string | null
}

// 默认维度配置（当没有自定义维度时使用）
const DEFAULT_DIMENSIONS: RatingDimension[] = [
  { id: 1, assignment_id: 0, name: '团队协作', key: 'team_work', weight: 1.0, max_score: 100, sort_order: 0 },
  { id: 2, assignment_id: 0, name: '沟通交流', key: 'communication', weight: 1.0, max_score: 100, sort_order: 1 },
  { id: 3, assignment_id: 0, name: '技术能力', key: 'technical', weight: 1.0, max_score: 100, sort_order: 2 },
  { id: 4, assignment_id: 0, name: '责任意识', key: 'responsibility', weight: 1.0, max_score: 100, sort_order: 3 },
  { id: 5, assignment_id: 0, name: '创新思维', key: 'innovation', weight: 1.0, max_score: 100, sort_order: 4 },
]

type ReviewPhase = 'select' | 'view' | 'rate'

export function PeerReview() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState<number | null>(null)
  const [studentId, setStudentId] = useState<string | null>(null)

  // 作业选择
  const [availableAssignments, setAvailableAssignments] = useState<TeamSummary[]>([])
  const [selectedAssignment, setSelectedAssignment] = useState<number | null>(null)

  // 互评进度
  const [reviewedCount, setReviewedCount] = useState(0)
  const [totalTargets, setTotalTargets] = useState(0)
  const [remainingTargets, setRemainingTargets] = useState<{ team_id: number; team_name: string; root_student_id: string }[]>([])

  // 评分阶段
  const [phase, setPhase] = useState<ReviewPhase>('select')
  const [targetTeam, setTargetTeam] = useState<{ team_id: number; team_name: string; root_student_id: string } | null>(null)
  const [dimensions, setDimensions] = useState<RatingDimension[]>(DEFAULT_DIMENSIONS)
  const [scores, setScores] = useState<Record<string, number>>({})
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitResult, setSubmitResult] = useState<{ success: boolean; message: string; score?: number } | null>(null)
  const [givenRatings, setGivenRatings] = useState<GivenRatingItem[]>([])

  // 加载可选作业列表
  const loadAvailableAssignments = useCallback(async (sid: string) => {
    try {
      const response = await axios.get<TeamsResponse>(
        `${baseUrl}/api/v1/teams/other/assignments?student_id=${sid}`,
        { headers: { 'X-API-Key': apikey } }
      )
      // 去重：只保留唯一的 assignment_id + title
      const seen = new Set<number>()
      const unique = response.data.assignments.filter(a => {
        if (seen.has(a.assignment_id)) return false
        seen.add(a.assignment_id)
        return true
      })
      setAvailableAssignments(unique)
      if (unique.length > 0 && !selectedAssignment) {
        setSelectedAssignment(unique[0].assignment_id)
      }
    } catch (err) {
      console.error('Failed to load available assignments:', err)
    }
  }, [])

  // 初始化：获取当前用户信息
  useEffect(() => {
    const token = localStorage.getItem('vibescore_token')
    const userIdStr = localStorage.getItem('vibescore_user_id')

    if (!token || !userIdStr) {
      navigate('/login')
      return
    }

    const uid = parseInt(userIdStr)
    setUserId(uid)
    
    // Get student_id from users list
    getUsers().then(usersList => {
      const currentUser = usersList.find(u => u.id === uid)
      if (currentUser && currentUser.student_id) {
        setStudentId(currentUser.student_id)
        loadAvailableAssignments(currentUser.student_id)
      }
    })
    
    setLoading(false)
  }, [navigate])

  // 加载互评进度
  const loadReviewStatus = useCallback(async (sid: string, aid: number) => {
    try {
      const response = await axios.get<PeerReviewStatusResponse>(
        `${baseUrl}/api/v1/ratings/peer-review-status?student_id=${sid}&assignment_id=${aid}`,
        { headers: { 'X-API-Key': apikey } }
      )
      setReviewedCount(response.data.progress.reviewed_count)
      setTotalTargets(response.data.progress.total_targets)
      setRemainingTargets(response.data.remaining_targets)
    } catch (err) {
      console.error('Failed to load review status:', err)
    }
  }, [])

  // 加载评分维度
  const loadDimensions = useCallback(async (aid: number) => {
    try {
      const response = await axios.get<DimensionsResponse>(
        `${baseUrl}/api/v1/ratings/dimensions/${aid}`,
        { headers: { 'X-API-Key': apikey } }
      )
      if (response.data.dimensions.length > 0) {
        setDimensions(response.data.dimensions)
      } else {
        setDimensions(DEFAULT_DIMENSIONS)
      }
    } catch (err) {
      console.error('Failed to load dimensions:', err)
      setDimensions(DEFAULT_DIMENSIONS)
    }
  }, [apikey])

  // 加载已评分记录
  const loadGivenRatings = useCallback(async (sid: string, aid: number) => {
    try {
      const response = await axios.get<GivenRatingItem[]>(
        `${baseUrl}/api/v1/ratings/my-given?student_id=${sid}&assignment_id=${aid}`,
        { headers: { 'X-API-Key': apikey } }
      )
      setGivenRatings(response.data)
    } catch (err) {
      console.error('Failed to load given ratings:', err)
    }
  }, [apikey])

  // 当选中的作业变化时，刷新数据
  useEffect(() => {
    if (studentId && selectedAssignment) {
      loadReviewStatus(studentId, selectedAssignment)
      loadDimensions(selectedAssignment)
      loadGivenRatings(studentId, selectedAssignment)
    }
  }, [studentId, selectedAssignment, loadReviewStatus, loadDimensions, loadGivenRatings])

  // 选择待评小组 → 进入查看阶段
  const handleSelectTeam = (team: { team_id: number; team_name: string; root_student_id: string }) => {
    setTargetTeam(team)
    setPhase('view')
  }

  // 从查看阶段进入评分阶段
  const handleStartRating = () => {
    setPhase('rate')
    setScores(Object.fromEntries(dimensions.map(d => [d.key, 50]))) // 默认50分
    setComment('')
    setSubmitResult(null)
  }

  // 提交评分
  const handleSubmitRating = async () => {
    if (!studentId || !selectedAssignment || !targetTeam) return
    setSubmitting(true)

    try {
      const response = await axios.post(
        `${baseUrl}/api/v1/ratings/dynamic-rating?student_id=${studentId}`,
        {
          rated_root_student_id: targetTeam.root_student_id,
          assignment_id: selectedAssignment,
          scores,
          comment,
        },
        { headers: { 'X-API-Key': apikey } }
      )

      setSubmitResult({
        success: response.data.success,
        message: response.data.message,
        score: response.data.total_score,
      })

      // 刷新进度
      if (response.data.success) {
        setReviewedCount(prev => prev + 1)
        setRemainingTargets(prev => prev.filter(t => t.team_id !== targetTeam.team_id))
        if (studentId && selectedAssignment) {
          loadGivenRatings(studentId, selectedAssignment)
        }
      }
    } catch (err: any) {
      setSubmitResult({
        success: false,
        message: err.response?.data?.detail || '评分提交失败',
      })
    } finally {
      setSubmitting(false)
    }
  }

  // 返回选择阶段
  const handleBackToSelect = () => {
    setPhase('select')
    setTargetTeam(null)
    setSubmitResult(null)
  }

  if (loading) {
    return <LoadingSpinner />
  }

  if (!userId) {
    return (
      <div className="peer-review">
        <div className="pr-login-prompt">
          <h2>请先登录</h2>
          <p>互评功能需要登录后才能使用</p>
          <button onClick={() => navigate('/login')} className="pr-login-btn">前往登录</button>
        </div>
      </div>
    )
  }

  // ========== 选择阶段 ==========
  if (phase === 'select') {
    return (
      <div className="peer-review">
        <h2 className="pr-title">📝 同伴互评</h2>
        
        {/* 作业选择 */}
        <div className="pr-assignment-select">
          <label>选择作业：</label>
          <select
            value={selectedAssignment ?? ''}
            onChange={e => {
              setSelectedAssignment(Number(e.target.value))
              setPhase('select')
            }}
          >
            {availableAssignments.map(a => (
              <option key={a.assignment_id} value={a.assignment_id}>{a.title}</option>
            ))}
          </select>
        </div>

        {/* 进度条 */}
        {totalTargets > 0 && (
          <div className="pr-progress">
            <div className="pr-progress-header">
              <span>互评进度</span>
              <span>{reviewedCount} / {totalTargets}</span>
            </div>
            <div className="pr-progress-bar">
              <div
                className="pr-progress-fill"
                style={{ width: `${totalTargets > 0 ? (reviewedCount / totalTargets) * 100 : 0}%` }}
              />
            </div>
          </div>
        )}

        {/* 待评列表 */}
        {remainingTargets.length > 0 ? (
          <div className="pr-target-list">
            <h3>待评小组 ({remainingTargets.length})</h3>
            {remainingTargets.map(team => (
              <div key={team.team_id} className="pr-target-card" onClick={() => handleSelectTeam(team)}>
                <span className="pr-target-name">{team.team_name}</span>
                <span className="pr-target-action">点击查看并评分 →</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="pr-empty">
            {totalTargets > 0 ? '🎉 所有互评已完成！' : '暂无可评价的小组'}
          </div>
        )}

        {/* 已评小组 */}
        {givenRatings.length > 0 && (
          <div className="pr-given-list">
            <h3>已评小组 ({givenRatings.length})</h3>
            {givenRatings.map(item => (
              <div key={item.root_student_id} className="pr-given-card">
                <div className="pr-given-header">
                  <span className="pr-given-name">{item.team_name}</span>
                  <span className="pr-given-total">总分 {item.total_score}</span>
                </div>
                <div className="pr-given-scores">
                  {dimensions.map(dim => (
                    <span key={dim.key} className="pr-given-dim">
                      {dim.name}: <strong>{item.dimension_scores[dim.key] ?? '-'}</strong>
                    </span>
                  ))}
                </div>
                {item.comment && (
                  <p className="pr-given-comment">"{item.comment}"</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  // ========== 查看阶段 ==========
  if (phase === 'view' && targetTeam) {
    return (
      <div className="peer-review">
        <button className="pr-back-btn" onClick={handleBackToSelect}>← 返回列表</button>
        <h2 className="pr-title">查看 {targetTeam.team_name} 的提交</h2>
        
        <div className="pr-view-placeholder">
          <p>这里将显示该小组提交的作业文件（计划、报告、视频等）。</p>
          <p className="pr-hint">查看完成后，点击下方按钮开始评分。</p>
          <button className="pr-start-rate-btn" onClick={handleStartRating}>开始评分</button>
        </div>
      </div>
    )
  }

  // ========== 评分阶段 ==========
  if (phase === 'rate' && targetTeam) {
    return (
      <div className="peer-review">
        <button className="pr-back-btn" onClick={handleBackToSelect}>← 返回列表</button>
        <h2 className="pr-title">为 {targetTeam.team_name} 评分</h2>

        {/* 维度评分表单 */}
        <div className="pr-rating-form">
          {dimensions.map(dim => (
            <div key={dim.key} className="pr-dimension-row">
              <label className="pr-dimension-label">
                {dim.name}
                <span className="pr-dimension-max">(满分 {dim.max_score})</span>
              </label>
              <div className="pr-dimension-input">
                <input
                  type="range"
                  min={0}
                  max={dim.max_score}
                  step={1}
                  value={scores[dim.key] ?? 50}
                  onChange={e => setScores(prev => ({ ...prev, [dim.key]: Number(e.target.value) }))}
                />
                <span className="pr-dimension-value">{scores[dim.key] ?? 50}</span>
              </div>
            </div>
          ))}

          {/* 评语 */}
          <div className="pr-comment-row">
            <label className="pr-dimension-label">评语（可选）</label>
            <textarea
              className="pr-comment-input"
              value={comment}
              onChange={e => setComment(e.target.value)}
              placeholder="写下你的评价..."
              rows={3}
            />
          </div>

          {/* 提交按钮 */}
          <button
            className="pr-submit-btn"
            onClick={handleSubmitRating}
            disabled={submitting}
          >
            {submitting ? '提交中...' : '提交评分'}
          </button>

          {/* 提交结果 */}
          {submitResult && (
            <div className={`pr-result ${submitResult.success ? 'success' : 'error'}`}>
              {submitResult.success
                ? `✅ ${submitResult.message} — 总分: ${submitResult.score}`
                : `❌ ${submitResult.message}`
              }
            </div>
          )}
        </div>
      </div>
    )
  }

  return null
}
