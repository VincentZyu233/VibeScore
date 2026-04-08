import { useState, useEffect, useRef, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import ForceGraph2D from 'react-force-graph-2d'
import { getUsers, getCurrentUser, renameTeam } from '../services/api'
import type { UserInfo } from '../services/types'
import LoadingSpinner from '../components/LoadingSpinner'
import { MyAssignments } from './MyAssignments'
import { AssignmentManagement } from './AssignmentManagement'
import { AdminAssignments } from './AdminAssignments'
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

type TabType = 'members' | 'graph' | 'my-assignments' | 'assignment-mgmt' | 'admin-mgmt'

const TAB_PARAM_MAP: Record<TabType, string> = {
  members: 'member_list',
  graph: 'relation_graph',
  'my-assignments': 'my_assignments',
  'assignment-mgmt': 'assignment_list',
  'admin-mgmt': 'admin_management',
}

const PARAM_TAB_MAP: Record<string, TabType> = Object.fromEntries(
  Object.entries(TAB_PARAM_MAP).map(([k, v]) => [v, k as TabType])
)

export function Home() {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const activeTab: TabType = PARAM_TAB_MAP[urlTab || ''] || 'members'
  const [users, setUsers] = useState<UserInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [contentReady, setContentReady] = useState(false)
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(null)
  const [teamName, setTeamName] = useState<string>('')
  const [editingName, setEditingName] = useState(false)
  const [newTeamName, setNewTeamName] = useState('')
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
        const parentId = parseInt(u.parent_id)
        if (u.id === hoveredNodeId || parentId === hoveredNodeId) {
          connected.add(u.id)
          connected.add(parentId)
          connectedLinks.add(`${u.id}-${parentId}`)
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
        const userId = parseInt(userIdStr)
        const user = await getCurrentUser(userId)
        if (user) {
          setCurrentUser(user)
          localStorage.setItem('vibescore_team_id', user.parent_id || user.id.toString())
          
          // 检查是否是管理员
          if (user.student_id === '202221332097') {
            setIsAdmin(true)
            localStorage.setItem('vibescore_is_admin', 'true')
          }
        }
      }

      const usersList = await getUsers()
      setUsers(usersList)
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
    if (!newTeamName.trim() || !currentUser) return
    const rawId = currentUser.parent_id || String(currentUser.id)
    const userId = parseInt(rawId)
    if (isNaN(userId)) return
    const result = await renameTeam(userId, newTeamName.trim())
    if (result.success) {
      setTeamName(newTeamName.trim())
    }
    setEditingName(false)
  }

  const graphData = useMemo(() => {
    const nodes: GraphNode[] = []
    const links: GraphLink[] = []

    console.log('Users data:', users.map(u => ({ id: u.id, parent_id: u.parent_id, type: typeof u.parent_id })))

    users.forEach(u => {
      nodes.push({
        id: u.id,
        name: u.nickname || u.name || u.user_id,
        studentId: u.student_id || '-',
        isCaptain: u.is_captain || false,
        platform: u.platform,
        avatar: getAvatarUrl(u) || undefined,
      })

      // Direct parent edge from member to parent
      if (u.parent_id && u.parent_id.trim() !== '') {
        const parentId = parseInt(u.parent_id)
        console.log(`Adding link: ${u.id} -> ${parentId} (parent_id="${u.parent_id}")`)
        links.push({ source: u.id, target: parentId })
      } else {
        console.log(`Skipping user ${u.id}: parent_id="${u.parent_id}" (empty or falsy)`)
      }
    })

    console.log('Graph data:', { nodesCount: nodes.length, linksCount: links.length, links })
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
              成员列表
            </button>
            <button 
              className={`nav-item ${activeTab === 'graph' ? 'active' : ''}`}
              onClick={() => setSearchParams({ tab: 'relation_graph' })}
            >
              小组关系图
            </button>
            {currentUser && (
              <>
                <button 
                  className={`nav-item ${activeTab === 'my-assignments' ? 'active' : ''}`}
                  onClick={() => setSearchParams({ tab: 'my_assignments' })}
                >
                  我的作业
                </button>
                <button 
                  className={`nav-item ${activeTab === 'assignment-mgmt' ? 'active' : ''}`}
                  onClick={() => setSearchParams({ tab: 'assignment_list' })}
                >
                  作业列表
                </button>
                {isAdmin && (
                  <button 
                    className={`nav-item nav-item-admin ${activeTab === 'admin-mgmt' ? 'active' : ''}`}
                    onClick={() => setSearchParams({ tab: 'admin_management' })}
                  >
                    作业管理
                    <span className="admin-tag">管理only</span>
                  </button>
                )}
              </>
            )}
          </nav>

          {currentUser && (
            <div className="team-section">
              <div className="team-name-label">小组名称</div>
              {editingName ? (
                <div className="team-name-edit">
                  <input
                    type="text"
                    value={newTeamName}
                    onChange={e => setNewTeamName(e.target.value)}
                    placeholder="输入新组名"
                  />
                  <button onClick={handleRenameTeam}>确定</button>
                  <button onClick={() => setEditingName(false)}>取消</button>
                </div>
              ) : (
                <div className="team-name-display" onClick={() => {
                  setEditingName(true)
                  setNewTeamName(teamName || '')
                }}>
                  {teamName || '点击修改组名'}
                </div>
              )}
            </div>
          )}
        </aside>

        <main className={`home-content ${contentReady ? 'content-visible' : ''}`}>
          {loading ? (
            <LoadingSpinner />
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
                nodeRelSize={6}
                linkColor={(link: GraphLink) => {
                  const sourceId = typeof link.source === 'object' ? (link.source as GraphNode).id : link.source
                  const targetId = typeof link.target === 'object' ? (link.target as GraphNode).id : link.target
                  const linkKey = `${sourceId}-${targetId}`
                  const isHighlighted = connectedNodes === null || connectedNodes.links.has(linkKey)
                  return isHighlighted ? '#64748b' : '#cbd5e1'
                }}
                linkDirectionalArrowLength={6}
                linkDirectionalArrowRelPos={1}
                linkWidth={(link: GraphLink) => {
                  const sourceId = typeof link.source === 'object' ? (link.source as GraphNode).id : link.source
                  const targetId = typeof link.target === 'object' ? (link.target as GraphNode).id : link.target
                  const linkKey = `${sourceId}-${targetId}`
                  const isHighlighted = connectedNodes === null || connectedNodes.links.has(linkKey)
                  return isHighlighted ? 3 : 2
                }}
                backgroundColor="#f8fafc"
                width={window.innerWidth - 280}
                height={Math.max(window.innerHeight - 180, 600)}
                cooldownTicks={200}
                d3AlphaDecay={0.02}
                d3VelocityDecay={0.4}
                linkDirectionalParticles={2}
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

                  // Labels - only show for highlighted nodes
                  if (isHighlighted) {
                    ctx.font = `${fontSize}px Sans-Serif`
                    ctx.textAlign = 'center'
                    ctx.textBaseline = 'middle'
                    ctx.fillStyle = '#333'
                    ctx.fillText(label, node.x!, node.y! + nodeSize + fontSize * 0.8)
                    ctx.fillStyle = '#666'
                    ctx.fillText(subLabel, node.x!, node.y! + nodeSize + fontSize * 2)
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
