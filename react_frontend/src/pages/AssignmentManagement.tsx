import { useState, useEffect } from 'react'
import { getAssignments, type Assignment } from '../services/api'
import LoadingSpinner from '../components/LoadingSpinner'
import './AssignmentManagement.css'

export function AssignmentManagement() {
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [contentReady, setContentReady] = useState(false)

  useEffect(() => {
    const loadData = async () => {
      const data = await getAssignments()
      setAssignments(data)
      setLoading(false)
      requestAnimationFrame(() => setContentReady(true))
    }
    loadData()
  }, [])

  if (loading) {
    return <LoadingSpinner text="正在加载作业列表..." />
  }

  return (
    <div className={`assignment-mgmt-page ${contentReady ? 'content-visible' : ''}`}>
      <h2 className="page-title">作业列表</h2>

      {assignments.length === 0 ? (
        <div className="empty">
          <p>暂无作业</p>
        </div>
      ) : (
        <div className="assignments-table">
          <div className="table-header">
            <span>标题</span>
            <span>截止时间</span>
            <span>状态</span>
          </div>
          {assignments.map(a => (
            <div key={a.id} className="table-row">
              <span className="assignment-title">{a.title}</span>
              <span className="assignment-deadline">
                {a.deadline ? new Date(a.deadline).toLocaleString() : '未设置'}
              </span>
              <span className={`status-badge ${a.status}`}>
                {a.status === 'open' ? '开放' : '已关闭'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}