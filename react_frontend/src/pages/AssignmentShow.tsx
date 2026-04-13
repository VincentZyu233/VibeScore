import { useState, useEffect } from 'react'
import axios from 'axios'
import { getApiBaseUrl } from '../utils/config'
import LoadingSpinner from '../components/LoadingSpinner'
import './AssignmentShow.css'

const { baseUrl, apikey } = getApiBaseUrl()

interface TeamAssignmentSummary {
  assignment_id: number
  team_id: number
  team_name: string
  title: string
  submitted: boolean
  submitted_at: string | null
  status: string | null
}

interface AssignmentShowResponse {
  success: boolean
  assignments: TeamAssignmentSummary[]
}

interface AssignmentGroup {
  assignment_id: number
  title: string
  teams: TeamAssignmentSummary[]
}

interface TeamAverageItem {
  root_student_id: string
  team_name: string
  reviewer_count: number
  total_score_avg: number
  dimension_averages: Record<string, number>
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

const DEFAULT_DIMENSION_KEYS = ['team_work', 'communication', 'technical', 'responsibility', 'innovation']
const DEFAULT_DIMENSION_NAMES: Record<string, string> = {
  team_work: '团队协作',
  communication: '沟通交流',
  technical: '技术能力',
  responsibility: '责任意识',
  innovation: '创新思维',
}

export function AssignmentShow() {
  const [data, setData] = useState<TeamAssignmentSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedAssignment, setSelectedAssignment] = useState<number | null>(null)
  const [teamAverages, setTeamAverages] = useState<TeamAverageItem[]>([])
  const [dimensions, setDimensions] = useState<RatingDimension[]>([])

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await axios.get<AssignmentShowResponse>(`${baseUrl}/api/v1/teams/all/assignments`)
        setData(response.data.assignments)
        if (response.data.assignments.length > 0) {
          setSelectedAssignment(response.data.assignments[0].assignment_id)
        }
      } catch (err) {
        console.error('Failed to fetch assignments:', err)
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [])

  // 当选中作业变化时，拉取评分均值和评分维度配置
  useEffect(() => {
    if (!selectedAssignment) return

    const fetchAverages = async () => {
      try {
        const [avgRes, dimRes] = await Promise.all([
          axios.get<TeamAverageItem[]>(
            `${baseUrl}/api/v1/ratings/team-averages/${selectedAssignment}`,
            { headers: { 'X-API-Key': apikey } }
          ),
          axios.get<DimensionsResponse>(
            `${baseUrl}/api/v1/ratings/dimensions/${selectedAssignment}`,
            { headers: { 'X-API-Key': apikey } }
          ),
        ])
        setTeamAverages(avgRes.data)
        setDimensions(dimRes.data.dimensions)
      } catch (err) {
        console.error('Failed to fetch averages/dimensions:', err)
        setTeamAverages([])
        setDimensions([])
      }
    }
    fetchAverages()
  }, [selectedAssignment])

  // 按作业分组
  const assignmentGroups: AssignmentGroup[] = []
  const assignmentMap = new Map<number, { title: string; teams: TeamAssignmentSummary[] }>()
  for (const item of data) {
    if (!assignmentMap.has(item.assignment_id)) {
      assignmentMap.set(item.assignment_id, { title: item.title, teams: [] })
    }
    assignmentMap.get(item.assignment_id)!.teams.push(item)
  }
  for (const [aid, info] of assignmentMap) {
    assignmentGroups.push({ assignment_id: aid, title: info.title, teams: info.teams })
  }

  const currentTeams = selectedAssignment
    ? data.filter(d => d.assignment_id === selectedAssignment)
    : []
  const submittedCount = currentTeams.filter(t => t.submitted).length
  const totalCount = currentTeams.length

  // Build dimension key → name map
  const dimKeys = dimensions.length > 0
    ? dimensions.map(d => d.key)
    : DEFAULT_DIMENSION_KEYS
  const dimName = (key: string) => {
    const found = dimensions.find(d => d.key === key)
    return found ? found.name : (DEFAULT_DIMENSION_NAMES[key] ?? key)
  }

  // Build averages map keyed by team_name for quick lookup
  const avgByName = new Map<string, TeamAverageItem>()
  for (const avg of teamAverages) {
    avgByName.set(avg.team_name, avg)
  }

  const hasRatings = teamAverages.length > 0

  // Dynamic grid columns when ratings exist: team + status + time + total + reviewers + N dims
  const ratingGridCols = hasRatings
    ? `2fr 1fr 1.5fr 1fr 1fr ${dimKeys.map(() => '1fr').join(' ')}`
    : undefined

  if (loading) {
    return <LoadingSpinner />
  }

  return (
    <div className="assignment-show">
      <h2 className="page-title">📋 作业提交展示</h2>

      {/* 作业选择器 */}
      {assignmentGroups.length > 1 && (
        <div className="assignment-selector">
          <label>选择作业：</label>
          <select
            value={selectedAssignment ?? ''}
            onChange={e => setSelectedAssignment(Number(e.target.value))}
          >
            {assignmentGroups.map(ag => (
              <option key={ag.assignment_id} value={ag.assignment_id}>
                {ag.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* 统计信息 */}
      {totalCount > 0 && (
        <div className="stats-bar">
          <span>共 {totalCount} 个小组</span>
          <span className="stat-submitted">已提交 {submittedCount} 组</span>
          <span className="stat-pending">未提交 {totalCount - submittedCount} 组</span>
          {hasRatings && <span className="stat-rated">已收到评分 {teamAverages.length} 组</span>}
        </div>
      )}

      {/* 提交情况 + 评分均值表格 */}
      {totalCount > 0 ? (
        <div className="submission-table">
          <div className={`table-header ${hasRatings ? 'has-ratings' : ''}`}
               style={ratingGridCols ? { gridTemplateColumns: ratingGridCols } : undefined}>
            <span className="col-team">小组</span>
            <span className="col-status">提交状态</span>
            <span className="col-time">提交时间</span>
            {hasRatings && (
              <>
                <span className="col-score">总分均值</span>
                <span className="col-reviewers">评价人数</span>
                {dimKeys.map(k => (
                  <span key={k} className="col-dim">{dimName(k)}</span>
                ))}
              </>
            )}
          </div>
          {currentTeams.map(team => {
            const avg = avgByName.get(team.team_name)
            return (
              <div key={team.team_id} className={`table-row ${hasRatings ? 'has-ratings' : ''}`}
                   style={ratingGridCols ? { gridTemplateColumns: ratingGridCols } : undefined}>
                <span className="col-team">{team.team_name}</span>
                <span className={`col-status ${team.submitted ? 'status-submitted' : 'status-pending'}`}>
                  {team.submitted ? '✅ 已提交' : '⏳ 未提交'}
                </span>
                <span className="col-time">
                  {team.submitted_at ? new Date(team.submitted_at).toLocaleString('zh-CN') : '-'}
                </span>
                {hasRatings && (
                  <>
                    <span className="col-score">
                      {avg ? <strong className="score-value">{avg.total_score_avg}</strong> : <span className="score-empty">-</span>}
                    </span>
                    <span className="col-reviewers">
                      {avg ? avg.reviewer_count : '-'}
                    </span>
                    {dimKeys.map(k => (
                      <span key={k} className="col-dim">
                        {avg ? (avg.dimension_averages[k] ?? '-') : '-'}
                      </span>
                    ))}
                  </>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="empty-message">暂无作业数据</p>
      )}
    </div>
  )
}
