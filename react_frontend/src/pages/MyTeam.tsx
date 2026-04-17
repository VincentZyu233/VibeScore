import { useState, useEffect } from 'react'
import { getAllTeams } from '../services/api'
import { getUserId } from '../utils/auth'
import type { UserInfo } from '../services/api'
import LoadingSpinner from '../components/LoadingSpinner'
import './MyTeam.css'

export function MyTeam() {
  const [teamMembers, setTeamMembers] = useState<UserInfo[]>([])
  const [teamName, setTeamName] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadMyTeam = async () => {
      try {
        setLoading(true)
        setError(null)
        
        // Get current user info from localStorage
        const userIdStr = getUserId()
        if (!userIdStr) {
          setError('请先登录')
          setLoading(false)
          return
        }

        // Get all teams and find the one containing current user
        const allTeams = await getAllTeams()
        const currentUserTeam = allTeams.find(team => 
          team.some(member => member.id.toString() === userIdStr)
        )

        if (currentUserTeam) {
          setTeamMembers(currentUserTeam)
          // 从第一个成员获取小组名称
          const displayName = currentUserTeam[0]?.team_display_name || ''
          setTeamName(displayName)
          
          // Save to localStorage for other components to use
          if (displayName) {
            localStorage.setItem('vibescore_team_name', displayName)
          }
        } else {
          setError('你还未加入任何小组')
        }
      } catch (err) {
        console.error('Failed to load my team:', err)
        setError('加载失败，请稍后重试')
      } finally {
        setLoading(false)
      }
    }

    loadMyTeam()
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
    return <div className="my-team-error">{error}</div>
  }

  const captain = teamMembers.find(m => m.is_captain)
  const teamSize = teamMembers.length

  return (
    <div className="my-team-container">
      <div className="my-team-header">
        <div className="header-main">
          <h2>我的小组</h2>
          <div className="team-info-section">
            <label className="team-label">我的小组名称：</label>
            {teamName && teamName.trim() ? (
              <div className="team-name-display">{teamName}</div>
            ) : (
              <div className="team-name-empty">
                <span>(未设置小组名称)</span>
                <a href="#" className="set-name-link">去设置 →</a>
              </div>
            )}
          </div>
        </div>
        <div className="team-meta">
          <div className="meta-card">
            <span className="meta-icon">👥</span>
            <div className="meta-content">
              <span className="meta-value">{teamSize}</span>
              <span className="meta-desc">小组成员</span>
            </div>
          </div>
          {captain && (
            <div className="meta-card captain-card">
              <span className="meta-icon">⭐</span>
              <div className="meta-content">
                <span className="meta-value">
                  {captain.name || '未绑定姓名'}
                  <span className="captain-nickname">(@{captain.nickname || '获取不到用户名'})</span>
                </span>
                <span className="meta-desc">小组长</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="members-grid">
        {teamMembers.map((member) => (
          <div key={member.id} className={`member-card ${member.is_captain ? 'captain' : ''}`}>
            <div className="member-avatar">
              {getAvatarUrl(member) ? (
                <img src={getAvatarUrl(member)!} alt="avatar" />
              ) : (
                <div className="avatar-placeholder" />
              )}
              {member.is_captain && <span className="captain-badge">⭐</span>}
            </div>
            <div className="member-info">
              <div className="member-name">
                {member.name || '未绑定姓名'}
              </div>
              <div className="member-nickname">
                @{member.nickname || '获取不到用户名'}
              </div>
              <div className="member-details">
                <span>ID: {member.user_id}</span>
                <span>学号: {member.student_id || '未设置'}</span>
                <span>平台: {member.platform}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
