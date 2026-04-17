import { useState, useEffect } from 'react'
import { getAllTeams } from '../services/api'
import type { UserInfo } from '../services/api'
import LoadingSpinner from '../components/LoadingSpinner'
import './TeamList.css'

export function TeamList() {
  const [teams, setTeams] = useState<UserInfo[][]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadTeams = async () => {
      try {
        setLoading(true)
        setError(null)
        
        const allTeams = await getAllTeams()
        setTeams(allTeams)
      } catch (err) {
        console.error('Failed to load teams:', err)
        setError('加载失败，请稍后重试')
      } finally {
        setLoading(false)
      }
    }

    loadTeams()
  }, [])

  const getAvatarUrl = (user: UserInfo) => {
    if (user.platform === 'onebot' || user.platform === 'qq') {
      return `https://q1.qlogo.cn/g?b=qq&nk=${user.user_id}&s=100`
    }
    return null
  }

  if (loading) {
    return <LoadingSpinner />
  }

  if (error) {
    return <div className="team-list-error">{error}</div>
  }

  if (teams.length === 0) {
    return <div className="team-list-empty">暂无小组</div>
  }

  const totalMembers = teams.reduce((sum, team) => sum + team.length, 0)
  const avgTeamSize = teams.length > 0 ? (totalMembers / teams.length).toFixed(1) : '0'

  return (
    <div className="team-list-container">
      <div className="team-list-header">
        <h2>小组列表</h2>
        <div className="team-stats-overview">
          <div className="stat-card">
            <div className="stat-value">{teams.length}</div>
            <div className="stat-label">小组总数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{totalMembers}</div>
            <div className="stat-label">成员总数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{avgTeamSize}</div>
            <div className="stat-label">平均人数</div>
          </div>
        </div>
      </div>

      <div className="teams-grid">
        {teams.map((team, index) => {
          const captain = team.find(m => m.is_captain)
          const captainName = captain ? (captain.name || '未绑定姓名') : '未命名'
          const captainNickname = captain ? (captain.nickname || '获取不到用户名') : ''
          
          const teamDisplayName = team[0]?.team_display_name || null

          return (
            <div key={index} className="team-card">
              <div className="team-header">
                <div className="team-title">
                  <div className={`team-name ${!teamDisplayName ? 'team-name-empty' : ''}`}>
                    {teamDisplayName ? teamDisplayName : `(未设置小组名称)`}
                  </div>
                  <div className="team-size">{team.length} 人</div>
                </div>
                <div className="team-captain">
                  组长：{captainName} <span className="captain-nickname">(@{captainNickname})</span>
                </div>
              </div>
              
              <div className="team-members">
                {team.map((member) => (
                  <div key={member.id} className={`member-item ${member.is_captain ? 'captain' : ''}`}>
                    <div className="member-avatar-small">
                      {getAvatarUrl(member) ? (
                        <img src={getAvatarUrl(member)!} alt="avatar" />
                      ) : (
                        <div className="avatar-placeholder-small" />
                      )}
                      {member.is_captain && <span className="captain-icon">⭐</span>}
                    </div>
                    <div className="member-info-small">
                      <div className="member-name-small">
                        {member.name || '未绑定姓名'}
                      </div>
                      <div className="member-nickname-small">
                        @{member.nickname || '获取不到用户名'}
                      </div>
                      <div className="member-details-small">
                        <span>ID: {member.user_id}</span>
                        <span>学号: {member.student_id || '未设置'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
