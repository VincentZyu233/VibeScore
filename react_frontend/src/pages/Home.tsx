import { useState, useEffect, useRef, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import ForceGraph2D from 'react-force-graph-2d'
import { getUsers, getCurrentUser, renameTeam, getAllTeams } from '../services/api'
import type { UserInfo } from '../services/types'
import LoadingSpinner from '../components/LoadingSpinner'
import { MyAssignments } from './MyAssignments'
import { AssignmentManagement } from './AssignmentManagement'
import { AdminAssignments } from './AdminAssignments'
import { AssignmentShow } from './AssignmentShow'
import { PeerReview } from './PeerReview'
import { MyTeam } from './MyTeam'
import { TeamList } from './TeamList'
import './Home.css'

interface UserNameRowProps {
  user: UserInfo
  getAvatarUrl: (user: UserInfo) => string | null
  showNickname: boolean
}

/** 姓名/昵称显示行组件，鼠标悬浮显示自定义tooltip */
function UserNameRow({ user, getAvatarUrl, showNickname }: UserNameRowProps) {
  const [tooltipVisible, setTooltipVisible] = useState(false)
  const nameCellRef = useRef<HTMLSpanElement>(null)

  const displayName = showNickname
    ? (user.nickname || user.name || '-')
    : (user.name || user.nickname || '-')

  const showUnboundName = !showNickname && !user.name

  return (
    <div className="table-row">
      <span>
        {getAvatarUrl(user) ? (
          <img
            src={getAvatarUrl(user)!}
            alt="avatar"
            className="avatar"
          />
        ) : (
          <div className="avatar placeholder" />
        )}
      </span>
      <span>{user.student_id || '-'}</span>
      <span>{user.platform}</span>
      <span>{user.user_id}</span>
      <span
        ref={nameCellRef}
        className="name-cell"
        onMouseEnter={() => setTooltipVisible(true)}
        onMouseLeave={() => setTooltipVisible(false)}
      >
        {showUnboundName ? (
          <span className="unbound-name">未绑定姓名</span>
        ) : (
          displayName
        )}
        {tooltipVisible && (
          <div className="custom-tooltip">
            <div className="tooltip-name">{user.name || '未设置姓名'}</div>
            <div className="tooltip-nickname">{user.nickname || '未设置昵称'}</div>
          </div>
        )}
      </span>
    </div>
  )
}

interface GraphNode {
  id: number
  name: string
  studentId: string
  userId: string
  isCaptain: boolean
  platform: string
  avatar?: string
  x?: number
  y?: number
}

interface GraphLink {
  source: number | GraphNode
  target: number | GraphNode
}

type TabType = 'members' | 'graph' | 'my-team' | 'team-list' | 'my-assignments' | 'assignment-mgmt' | 'admin-mgmt' | 'assignment-show' | 'peer-review'

const TAB_PARAM_MAP: Record<TabType, string> = {
  members: 'member_list',
  graph: 'relation_graph',
  'my-team': 'my_team',
  'team-list': 'team_list',
  'my-assignments': 'my_assignments',
  'assignment-mgmt': 'assignment_list',
  'admin-mgmt': 'admin_management',
  'assignment-show': 'assignment_show',
  'peer-review': 'peer_review',
}

const PARAM_TAB_MAP: Record<string, TabType> = Object.fromEntries(
  Object.entries(TAB_PARAM_MAP).map(([k, v]) => [v, k as TabType])
)

// Helper function to calculate bounding box of nodes
function getBoundingBox(nodes: GraphNode[]) {
  if (nodes.length === 0) return null
  
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  
  nodes.forEach(node => {
    if (node.x !== undefined && node.y !== undefined) {
      minX = Math.min(minX, node.x)
      maxX = Math.max(maxX, node.x)
      minY = Math.min(minY, node.y)
      maxY = Math.max(maxY, node.y)
    }
  })
  
  if (minX === Infinity) return null
  
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2
  }
}

export function Home() {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const activeTab: TabType = PARAM_TAB_MAP[urlTab || ''] || 'members'
  const [users, setUsers] = useState<UserInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [contentReady, setContentReady] = useState(false)
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(null)
  const [teamName, setTeamName] = useState<string>('')
  const [pendingTeamName, setPendingTeamName] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [showNickname, setShowNickname] = useState(true)
  const navigate = useNavigate()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const graphRef = useRef<any>(null)
  const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null)

  // Compute connected subgraph for hover highlight
  const connectedNodes = useMemo(() => {
    if (hoveredNodeId === null) return null
    const connected = new Set<number>([hoveredNodeId])
    const connectedLinks = new Set<string>()
    users.forEach(u => {
      if (u.parent_id !== null && u.parent_id !== undefined) {
        // Find the database id of the parent (parent_id is now student_id)
        const parent = users.find(p => p.student_id === u.parent_id)
        if (parent && (u.id === hoveredNodeId || parent.id === hoveredNodeId)) {
          connected.add(u.id)
          connected.add(parent.id)
          connectedLinks.add(`${u.id}-${parent.id}`)
        }
      }
    })
    return { nodes: connected, links: connectedLinks }
  }, [hoveredNodeId, users])

  useEffect(() => {
    const loadData = async () => {
      const token = localStorage.getItem('vibescore_token') || sessionStorage.getItem('vibescore_token')
      const userIdStr = localStorage.getItem('vibescore_user_id') || sessionStorage.getItem('vibescore_user_id')
      
      if (token && userIdStr) {
        // First get all users to find the current user's student_id
        const usersList = await getUsers()
        setUsers(usersList)
        
        const currentUserData = usersList.find(u => u.id.toString() === userIdStr)
        if (currentUserData && currentUserData.student_id) {
          const user = await getCurrentUser(currentUserData.student_id)
          if (user) {
            setCurrentUser(user)
            // Store student_id as team identifier
            localStorage.setItem('vibescore_team_id', user.parent_id || user.student_id || user.id.toString())
            
            // Get team name from getAllTeams API (more reliable than getCurrentUser)
            let initialTeamName = ''
            try {
              console.log('Calling getAllTeams to get team name...')
              const allTeams = await getAllTeams()
              console.log('getAllTeams result:', allTeams)
              const currentUserTeam = allTeams.find(team => 
                team.some(member => member.id.toString() === userIdStr)
              )
              console.log('Found user team:', currentUserTeam)
              if (currentUserTeam && currentUserTeam.length > 0) {
                initialTeamName = currentUserTeam[0]?.team_display_name || ''
                console.log('Got team name from getAllTeams:', initialTeamName)
              } else {
                console.warn('Could not find current user in any team')
              }
            } catch (err) {
              console.error('Failed to get team name from getAllTeams:', err)
            }
            
            // Fallback to API response or localStorage
            if (!initialTeamName) {
              initialTeamName = user.team_display_name || ''
            }
            if (!initialTeamName) {
              const savedTeamName = localStorage.getItem('vibescore_team_name')
              if (savedTeamName) {
                initialTeamName = savedTeamName
                console.log('Using team name from localStorage:', savedTeamName)
              }
            }
            
            console.log('Initializing team name:', { 
              team_display_name: user.team_display_name,
              initialTeamName,
              user 
            })
            
            setTeamName(initialTeamName)
            setPendingTeamName(initialTeamName)
            
            // Save to localStorage for future use
            if (initialTeamName) {
              localStorage.setItem('vibescore_team_name', initialTeamName)
            }
            
            // Check if admin
            if (user.student_id === '202221332097') {
              setIsAdmin(true)
              localStorage.setItem('vibescore_is_admin', 'true')
            }
          }
        }
      } else {
        const usersList = await getUsers()
        setUsers(usersList)
      }
      setLoading(false)
      requestAnimationFrame(() => setContentReady(true))
    }
    loadData()
  }, [])

  const getAvatarUrl = (user: UserInfo) => {
    if (user.platform === 'onebot' || user.platform === 'qq') {
      return `https://q1.qlogo.cn/g?b=qq&nk=${user.user_id}&s=100`
    }
    return null
  }

  const handleLogout = () => {
    localStorage.clear()
    sessionStorage.clear()
    setCurrentUser(null)
    navigate('/home')
  }

  const handleRenameTeam = async () => {
    console.log('handleRenameTeam called', { pendingTeamName, currentUser })
    if (!pendingTeamName.trim() || !currentUser) {
      console.warn('Cannot rename: missing team name or user')
      return
    }
    // Use student_id for rename API
    try {
      const result = await renameTeam(currentUser.student_id, pendingTeamName.trim())
      console.log('Rename result:', result)
      if (result.success) {
        setTeamName(pendingTeamName.trim())
        alert('小组名称修改成功！')
      } else {
        alert('修改失败：' + (result.message || '未知错误'))
      }
    } catch (error) {
      console.error('Error renaming team:', error)
      alert('修改失败，请重试')
    }
  }

  const graphData = useMemo(() => {
    const nodes: GraphNode[] = []
    const links: GraphLink[] = []

    // Build a map from student_id to database id for link resolution
    const sidToDbId = new Map<string, number>()
    users.forEach(u => sidToDbId.set(u.student_id, u.id))

    console.log('Building graph data:', {
      totalUsers: users.length,
      sidToDbId: Array.from(sidToDbId.entries()),
    })

    users.forEach(u => {
      // Determine display name: use nickname/name if available, otherwise show "未绑定姓名"
      const displayName = (u.nickname || u.name) ? (u.nickname || u.name) : '未绑定姓名'
      
      nodes.push({
        id: u.id,
        name: displayName,
        studentId: u.student_id || '-',
        userId: u.user_id || '-',
        isCaptain: u.is_captain || false,
        platform: u.platform,
        avatar: getAvatarUrl(u) || undefined,
      })

      // Direct parent edge from member to parent (parent_id is now student_id)
      if (u.parent_id && u.parent_id.trim() !== '') {
        const parentDbId = sidToDbId.get(u.parent_id)
        console.log(`User ${u.student_id} has parent_id=${u.parent_id}, resolved to dbId=${parentDbId}`)
        if (parentDbId !== undefined) {
          links.push({ source: u.id, target: parentDbId })
        } else {
          console.warn(`Could not resolve parent_id=${u.parent_id} for user ${u.student_id}`)
        }
      }
    })

    console.log('Final graph data:', { nodesCount: nodes.length, linksCount: links.length, links })
    return { nodes, links }
  }, [users])

  useEffect(() => {
    const g = graphRef.current
    if (g && g.d3Force) {
      // Strong center gravity to keep few nodes anchored in view
      g.d3Force('center', g.d3Force('center').strength(0.15))
      g.d3Force('charge', g.d3Force('charge').strength(-40))
    }
  }, [graphData])

  const showGraph = activeTab === 'graph'

  return (
    <div className="home">
      <header className="home-header">
        <h1>VibeScore</h1>
        {currentUser ? (
          <div className="user-info">
            {getAvatarUrl(currentUser) && (
              <img 
                src={getAvatarUrl(currentUser)!} 
                alt="avatar" 
                className="header-avatar"
              />
            )}
            <div className="user-details">
              <span className="user-name">{currentUser.nickname || currentUser.name || currentUser.user_id}</span>
              <span className="user-meta">
                {currentUser.student_id || '-'} | {currentUser.platform} | {currentUser.user_id}
              </span>
            </div>
            <button onClick={handleLogout} className="logout-btn">退出</button>
          </div>
        ) : (
          <Link to="/login" className="login-btn">登录</Link>
        )}
      </header>

      <div className="home-layout">
        <aside className="sidebar">
          <nav className="sidebar-nav">
            <button 
              className={`nav-item ${activeTab === 'members' ? 'active' : ''}`}
              onClick={() => setSearchParams({ tab: 'member_list' })}
            >
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
              <span>成员列表</span>
            </button>
            <button 
              className={`nav-item ${activeTab === 'graph' ? 'active' : ''}`}
              onClick={() => setSearchParams({ tab: 'relation_graph' })}
            >
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="18" cy="5" r="3"/>
                <circle cx="6" cy="12" r="3"/>
                <circle cx="18" cy="19" r="3"/>
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
              </svg>
              <span>小组关系图</span>
            </button>
            <button 
              className={`nav-item ${activeTab === 'my-team' ? 'active' : ''}`}
              onClick={() => setSearchParams({ tab: 'my_team' })}
            >
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                <polyline points="9 22 9 12 15 12 15 22"/>
              </svg>
              <span>我的小组</span>
            </button>
            <button 
              className={`nav-item ${activeTab === 'team-list' ? 'active' : ''}`}
              onClick={() => setSearchParams({ tab: 'team_list' })}
            >
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7"/>
                <rect x="14" y="3" width="7" height="7"/>
                <rect x="14" y="14" width="7" height="7"/>
                <rect x="3" y="14" width="7" height="7"/>
              </svg>
              <span>小组列表</span>
            </button>
            {currentUser && (
              <>
                <button 
                  className={`nav-item ${activeTab === 'my-assignments' ? 'active' : ''}`}
                  onClick={() => setSearchParams({ tab: 'my_assignments' })}
                >
                  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="16" y1="13" x2="8" y2="13"/>
                    <line x1="16" y1="17" x2="8" y2="17"/>
                    <polyline points="10 9 9 9 8 9"/>
                  </svg>
                  <span>我的作业</span>
                </button>
                <button 
                  className={`nav-item ${activeTab === 'assignment-mgmt' ? 'active' : ''}`}
                  onClick={() => setSearchParams({ tab: 'assignment_list' })}
                >
                  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="12" y1="18" x2="12" y2="12"/>
                    <line x1="9" y1="15" x2="15" y2="15"/>
                  </svg>
                  <span>作业列表</span>
                </button>
                <button 
                  className={`nav-item ${activeTab === 'assignment-show' ? 'active' : ''}`}
                  onClick={() => setSearchParams({ tab: 'assignment_show' })}
                >
                  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                  </svg>
                  <span>作业展示</span>
                </button>
                <button 
                  className={`nav-item ${activeTab === 'peer-review' ? 'active' : ''}`}
                  onClick={() => setSearchParams({ tab: 'peer_review' })}
                >
                  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                    <circle cx="9" cy="7" r="4"/>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                  </svg>
                  <span>同伴互评</span>
                </button>
                {isAdmin && (
                  <button 
                    className={`nav-item ${activeTab === 'admin-mgmt' ? 'active' : ''} nav-item-admin`}
                    onClick={() => setSearchParams({ tab: 'admin_management' })}
                    title="作业管理 [仅管理员可见]"
                  >
                    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                      <path d="M9 12l2 2 4-4"/>
                    </svg>
                    <span>作业管理</span>
                    <span className="admin-tag">管理</span>
                  </button>
                )}
              </>
            )}
          </nav>

          {currentUser && (
            <div className="team-section">
              <div className="team-name-label">↓修改小组名称</div>
              <div className="team-name-edit">
                <input
                  type="text"
                  value={pendingTeamName}
                  onChange={e => setPendingTeamName(e.target.value)}
                  placeholder="输入新组名"
                  onClick={(e) => {
                    console.log('Input clicked', e)
                    e.stopPropagation()
                  }}
                />
                <button 
                  onClick={(e) => {
                    console.log('Button clicked', e)
                    e.stopPropagation()
                    handleRenameTeam()
                  }}
                >
                  保存
                </button>
              </div>
            </div>
          )}
        </aside>

        <main className={`home-content ${contentReady ? 'content-visible' : ''}`}>
          {loading ? (
            <LoadingSpinner />
          ) : activeTab === 'my-team' ? (
            <div className="tab-content">
              <MyTeam />
            </div>
          ) : activeTab === 'team-list' ? (
            <div className="tab-content">
              <TeamList />
            </div>
          ) : activeTab === 'my-assignments' ? (
            <div className="tab-content">
              <MyAssignments />
            </div>
          ) : activeTab === 'assignment-mgmt' ? (
            <div className="tab-content">
              <AssignmentManagement />
            </div>
          ) : activeTab === 'admin-mgmt' ? (
            <div className="tab-content">
              <AdminAssignments />
            </div>
          ) : activeTab === 'assignment-show' ? (
            <div className="tab-content">
              <AssignmentShow />
            </div>
          ) : activeTab === 'peer-review' ? (
            <div className="tab-content">
              <PeerReview />
            </div>
          ) : !showGraph ? (
            users.length === 0 ? (
              <p className="empty">暂无成员数据</p>
            ) : (
              <div className="users-table">
                <div className="table-header">
                  <span>头像</span>
                  <span>学号</span>
                  <span>平台</span>
                  <span>用户ID</span>
                  <span
                    className="clickable-hint"
                    onClick={() => setShowNickname(prev => !prev)}
                    style={{ cursor: 'pointer' }}
                  >
                    {showNickname ? '昵称' : '姓名'} ▾
                  </span>
                </div>
                {users.map((user) => (
                  <UserNameRow key={user.id} user={user} getAvatarUrl={getAvatarUrl} showNickname={showNickname} />
                ))}
              </div>
            )
          ) : (
            <div className="graph-container">
              <ForceGraph2D
                ref={graphRef}
                graphData={graphData}
                nodeLabel={(node: GraphNode) => `${node.name} (${node.studentId})`}
                nodeColor={(node: GraphNode) => node.isCaptain ? '#f59e0b' : '#3b82f6'}
                nodeRelSize={10}
                linkColor={() => '#94a3b8'}
                linkDirectionalArrowLength={10}
                linkDirectionalArrowRelPos={1}
                linkWidth={3}
                backgroundColor="#f8fafc"
                width={window.innerWidth - 280}
                height={Math.max(window.innerHeight - 180, 600)}
                cooldownTicks={150}
                d3AlphaDecay={0.03}
                d3VelocityDecay={0.5}
                d3ForceChargeStrength={-100}
                d3ForceLinkDistance={80}
                linkDirectionalParticles={2}
                linkDirectionalParticleSpeed={0.008}
                autoPauseRedraw={false}
                onEngineStop={() => {
                  // Auto zoom to fit all nodes when simulation stops
                  if (graphRef.current && graphData.nodes.length > 0) {
                    const bbox = getBoundingBox(graphData.nodes)
                    if (bbox) {
                      const padding = 100
                      const scaleX = (window.innerWidth - 280 - padding * 2) / (bbox.width || 1)
                      const scaleY = (Math.max(window.innerHeight - 180, 600) - padding * 2) / (bbox.height || 1)
                      const scale = Math.min(scaleX, scaleY, 2)
                      graphRef.current.zoomToFit(400, padding, () => scale)
                    }
                  }
                }}
                onNodeDrag={(node) => {
                  node.fx = node.x
                  node.fy = node.y
                }}
                onNodeDragEnd={(node) => {
                  node.fx = node.x
                  node.fy = node.y
                }}
                nodeCanvasObject={(node: GraphNode, ctx, globalScale) => {
                  const label = node.name
                  const subLabel = node.studentId
                  const fontSize = 12 / globalScale
                  const isHighlighted = connectedNodes === null || connectedNodes.nodes.has(node.id)
                  const isHovered = hoveredNodeId === node.id
                  const nodeSize = isHovered ? 8 : 6
                  const borderWidth = isHovered ? 2 : 1.5
                  const opacity = isHighlighted ? 1 : 0.2

                  ctx.globalAlpha = opacity

                  // Draw border ring
                  ctx.beginPath()
                  ctx.arc(node.x!, node.y!, nodeSize + borderWidth, 0, 2 * Math.PI, false)
                  ctx.strokeStyle = node.isCaptain ? '#d97706' : '#9ca3af'
                  ctx.lineWidth = borderWidth
                  ctx.stroke()

                  // Draw filled circle
                  ctx.beginPath()
                  ctx.arc(node.x!, node.y!, nodeSize, 0, 2 * Math.PI, false)
                  ctx.fillStyle = node.isCaptain ? '#f59e0b' : '#3b82f6'
                  ctx.fill()

                  if (node.avatar && isHighlighted) {
                    ctx.save()
                    ctx.beginPath()
                    ctx.arc(node.x!, node.y!, nodeSize, 0, 2 * Math.PI, false)
                    ctx.clip()
                    const img = new Image()
                    img.src = node.avatar
                    if (img.complete) {
                      ctx.drawImage(img, node.x! - nodeSize, node.y! - nodeSize, nodeSize * 2, nodeSize * 2)
                    }
                    ctx.restore()
                  }

                  // Draw captain star badge
                  if (node.isCaptain && isHighlighted) {
                    ctx.font = `${fontSize * 2}px Sans-Serif`
                    ctx.textAlign = 'left'
                    ctx.textBaseline = 'top'
                    ctx.fillText('⭐', node.x! + nodeSize - 3, node.y! - nodeSize - 2)
                  }

                  // Labels - only show for highlighted nodes
                  if (isHighlighted) {
                    ctx.font = `${fontSize}px Sans-Serif`
                    ctx.textAlign = 'center'
                    ctx.textBaseline = 'middle'
                    
                    // Name label
                    ctx.fillStyle = '#333'
                    ctx.fillText(label, node.x!, node.y! + nodeSize + fontSize * 0.8)
                    
                    // Student ID label
                    ctx.fillStyle = '#666'
                    ctx.fillText(subLabel, node.x!, node.y! + nodeSize + fontSize * 2)
                    
                    // Platform + User ID label
                    const platformUserInfo = `${node.platform} ${node.userId}`
                    ctx.fillStyle = '#94a3b8'
                    ctx.font = `${fontSize * 0.85}px Sans-Serif`
                    ctx.fillText(platformUserInfo, node.x!, node.y! + nodeSize + fontSize * 3.2)
                    
                    // Database ID label (on a new line)
                    const dbIdInfo = `DB ID: ${node.id}`
                    ctx.fillStyle = '#cbd5e1'
                    ctx.font = `${fontSize * 0.75}px Sans-Serif`
                    ctx.fillText(dbIdInfo, node.x!, node.y! + nodeSize + fontSize * 4.2)
                  }

                  ctx.globalAlpha = 1
                }}
                onNodeHover={(node) => {
                  setHoveredNodeId(node ? (node as GraphNode).id : null)
                }}
              />
            </div>
          )}
        </main>
      </div>

      <footer className="home-footer">
        <p>团队激励与沟通 小组作业 评分平台</p>
      </footer>
    </div>
  )
}
