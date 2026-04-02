import { useState, useEffect, useRef, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ForceGraph2D from 'react-force-graph-2d'
import { getUsers, getCurrentUser } from '../services/api'
import type { UserInfo } from '../services/types'
import './Home.css'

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

export function Home() {
  const [users, setUsers] = useState<UserInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(null)
  const [showGraph, setShowGraph] = useState(false)
  const navigate = useNavigate()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const graphRef = useRef<any>()

  useEffect(() => {
    const loadData = async () => {
      const token = localStorage.getItem('vibescore_token') || sessionStorage.getItem('vibescore_token')
      const userId = localStorage.getItem('vibescore_user_id') || sessionStorage.getItem('vibescore_user_id')
      
      if (token && userId) {
        const user = await getCurrentUser(parseInt(userId))
        if (user) {
          setCurrentUser(user)
        }
      }

      const usersList = await getUsers()
      setUsers(usersList)
      setLoading(false)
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

  const graphData = useMemo(() => {
    const nodes: GraphNode[] = []
    const links: GraphLink[] = []
    const parentMap = new Map<number, number | null>()

    users.forEach(u => {
      parentMap.set(u.id, u.parent_id ? parseInt(u.parent_id) : null)
    })

    const findRoot = (id: number): number => {
      const parent = parentMap.get(id)
      if (parent === null || parent === id) return id
      return findRoot(parent)
    }

    const teamRoots = new Map<number, UserInfo[]>()
    users.forEach(u => {
      const root = findRoot(u.id)
      if (!teamRoots.has(root)) {
        teamRoots.set(root, [])
      }
      teamRoots.get(root)!.push(u)
    })

    teamRoots.forEach((members) => {
      const captain = members.find(m => m.is_captain) || members[0]
      members.forEach(member => {
        nodes.push({
          id: member.id,
          name: member.nickname || member.name || member.user_id,
          studentId: member.student_id || '-',
          isCaptain: member.is_captain,
          platform: member.platform,
          avatar: getAvatarUrl(member) || undefined,
        })

        if (captain && member.id !== captain.id) {
          links.push({ source: captain.id, target: member.id })
        }
      })
    })

    return { nodes, links }
  }, [users])

  return (
    <div className="home">
      <header className="home-header">
        <h1>VibeScore</h1>
        {currentUser ? (
          <div className="user-info">
            <img 
              src={getAvatarUrl(currentUser) || ''} 
              alt="avatar" 
              className="header-avatar"
            />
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

      <main className="home-content">
        <div className="content-tabs">
          <button 
            className={`tab-btn ${!showGraph ? 'active' : ''}`}
            onClick={() => setShowGraph(false)}
          >
            成员列表
          </button>
          <button 
            className={`tab-btn ${showGraph ? 'active' : ''}`}
            onClick={() => setShowGraph(true)}
          >
            小组关系图
          </button>
        </div>

        {loading ? (
          <p className="loading">加载中...</p>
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
                <span>昵称</span>
              </div>
              {users.map((user) => (
                <div key={user.id} className="table-row">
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
                  <span>{user.nickname || user.name || '-'}</span>
                </div>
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
              linkColor={() => '#94a3b8'}
              linkDirectionalArrowLength={3.5}
              linkDirectionalArrowRelPos={1}
              backgroundColor="#f8fafc"
              width={window.innerWidth - 80}
              height={500}
              cooldownTicks={100}
              onEngineStop={() => graphRef.current?.zoomToFit(400)}
              nodeCanvasObject={(node: GraphNode, ctx, globalScale) => {
                const label = node.name
                const subLabel = node.studentId
                const fontSize = 12 / globalScale
                const nodeSize = 6

                ctx.beginPath()
                ctx.arc(node.x!, node.y!, nodeSize, 0, 2 * Math.PI, false)
                ctx.fillStyle = node.isCaptain ? '#f59e0b' : '#3b82f6'
                ctx.fill()

                if (node.avatar) {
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

                ctx.font = `${fontSize}px Sans-Serif`
                ctx.textAlign = 'center'
                ctx.textBaseline = 'middle'
                ctx.fillStyle = '#333'
                ctx.fillText(label, node.x!, node.y! + nodeSize + fontSize * 0.8)
                ctx.fillStyle = '#666'
                ctx.fillText(subLabel, node.x!, node.y! + nodeSize + fontSize * 2)
              }}
            />
          </div>
        )}
      </main>

      <footer className="home-footer">
        <p>团队激励与沟通 小组作业 评分平台</p>
      </footer>
    </div>
  )
}
