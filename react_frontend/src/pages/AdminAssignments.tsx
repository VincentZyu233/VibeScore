import { useState, useEffect } from 'react'
import { getAssignments, createAssignment, updateAssignment, deleteAssignment, type Assignment, type CreateAssignmentRequest } from '../services/api'
import LoadingSpinner from '../components/LoadingSpinner'
import './AdminAssignments.css'

interface FileSlotConfig {
  type: 'plan' | 'report' | 'video'
  label: string
  count: number
  acceptedFormats: string[]
  maxSize: number
}

const DEFAULT_FILE_SLOTS: FileSlotConfig[] = [
  { type: 'plan', label: '调查计划', count: 1, acceptedFormats: ['.txt', '.md'], maxSize: 10 * 1024 * 1024 },
  { type: 'report', label: '总结报告', count: 1, acceptedFormats: ['.txt', '.md'], maxSize: 10 * 1024 * 1024 },
  { type: 'video', label: '调查视频', count: 1, acceptedFormats: ['.mp4', '.avi', '.mov', '.mkv'], maxSize: 1024 * 1024 * 1024 },
]

const TEXT_FORMATS = ['.txt', '.md', '.markdown', '.pdf', '.doc', '.docx']
const VIDEO_FORMATS = ['.mp4', '.avi', '.mov', '.mkv']

export function AdminAssignments() {
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [contentReady, setContentReady] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    deadline: '',
    noDeadline: false,
    status: 'open',
  })

  const [fileSlots, setFileSlots] = useState<FileSlotConfig[]>([...DEFAULT_FILE_SLOTS])
  const [showFileConfig, setShowFileConfig] = useState(false)

  const userId = localStorage.getItem('vibescore_user_id')
  const studentId = localStorage.getItem('vibescore_student_id') || ''

  useEffect(() => {
    loadAssignments()
  }, [])

  const loadAssignments = async () => {
    const data = await getAssignments()
    setAssignments(data)
    setLoading(false)
    requestAnimationFrame(() => setContentReady(true))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId) return

    setMessage(null)
    const fileReqsStr = JSON.stringify(fileSlots)
    const payload: CreateAssignmentRequest = {
      title: formData.title,
      description: formData.description,
      status: formData.status,
      file_requirements: fileReqsStr,
      clear_deadline: formData.noDeadline,
    }
    if (!formData.noDeadline && formData.deadline) {
      payload.deadline = formData.deadline
    }
    
    let result
    if (editingId) {
      result = await updateAssignment(studentId, editingId, payload)
    } else {
      result = await createAssignment(studentId, payload)
    }

    if (result.success) {
      setMessage({ type: 'success', text: editingId ? '作业更新成功' : '作业创建成功' })
      setShowForm(false)
      setEditingId(null)
      setFormData({ title: '', description: '', deadline: '', noDeadline: false, status: 'open' })
      setFileSlots([...DEFAULT_FILE_SLOTS])
      setShowFileConfig(false)
      loadAssignments()
    } else {
      setMessage({ type: 'error', text: String(result.message) })
    }
  }

  const handleEdit = (assignment: Assignment) => {
    setFormData({
      title: assignment.title,
      description: assignment.description || '',
      deadline: assignment.deadline || '',
      noDeadline: !assignment.deadline,
      status: assignment.status,
    })
    
    // Parse file_requirements if exists
    if (assignment.file_requirements) {
      try {
        setFileSlots(JSON.parse(assignment.file_requirements))
      } catch {
        setFileSlots([...DEFAULT_FILE_SLOTS])
      }
    } else {
      setFileSlots([...DEFAULT_FILE_SLOTS])
    }
    
    setEditingId(assignment.id)
    setShowForm(true)
  }

  const handleDelete = async (id: number) => {
    if (!studentId) return
    if (!confirm('确定要删除这个作业吗？此操作不可恢复。')) return

    const result = await deleteAssignment(studentId, id)
    if (result.success) {
      setMessage({ type: 'success', text: '作业删除成功' })
      loadAssignments()
    } else {
      setMessage({ type: 'error', text: String(result.message) })
    }
  }

  const handleCancel = () => {
    setShowForm(false)
    setEditingId(null)
    setFormData({ title: '', description: '', deadline: '', noDeadline: false, status: 'open' })
  }

  if (loading) {
    return <LoadingSpinner text="正在加载管理数据..." />
  }

  return (
    <div className={`admin-page ${contentReady ? 'content-visible' : ''}`}>
      <h2 className="page-title">作业管理</h2>

      {message && (
        <div className={`message ${message.type}`}>
          {typeof message.text === 'object' ? JSON.stringify(message.text) : message.text}
        </div>
      )}

      {!showForm && (
        <button className="add-btn" onClick={() => setShowForm(true)}>
          + 创建新作业
        </button>
      )}

      {showForm && (
        <form className="assignment-form" onSubmit={handleSubmit}>
          <h3>{editingId ? '编辑作业' : '创建新作业'}</h3>
          
          <div className="form-group">
            <label>作业标题 *</label>
            <input
              type="text"
              value={formData.title}
              onChange={e => setFormData({ ...formData, title: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>描述</label>
            <textarea
              value={formData.description}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              rows={3}
            />
          </div>

          <div className="form-row">
            <div className="form-group half">
              <label>截止时间</label>
              <input
                type="datetime-local"
                value={formData.deadline}
                onChange={e => setFormData({ ...formData, deadline: e.target.value, noDeadline: false })}
                disabled={formData.noDeadline}
              />
            </div>
            <div className="form-group half checkbox-group">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.noDeadline}
                  onChange={e => setFormData({ ...formData, noDeadline: e.target.checked, deadline: e.target.checked ? '' : formData.deadline })}
                />
                无截止日期
              </label>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group half">
              <label>状态</label>
              <select
                value={formData.status}
                onChange={e => setFormData({ ...formData, status: e.target.value })}
              >
                <option value="open">开放</option>
                <option value="closed">已关闭</option>
              </select>
            </div>
          </div>

          {/* File slot configuration */}
          <div className="form-group">
            <div className="file-config-toggle" onClick={() => setShowFileConfig(!showFileConfig)}>
              <span>📁 文件要求配置</span>
              <span className={`toggle-arrow ${showFileConfig ? 'open' : ''}`}>▼</span>
            </div>
            
            {showFileConfig && (
              <div className="file-config-panel">
                {fileSlots.map((slot, idx) => (
                  <div key={idx} className="file-slot-row">
                    <div className="file-slot-header">
                      <strong>{slot.label}</strong>
                      <button 
                        type="button" 
                        className="remove-slot-btn"
                        onClick={() => setFileSlots(prev => prev.filter((_, i) => i !== idx))}
                      >
                        ✕
                      </button>
                    </div>
                    
                    <div className="file-slot-fields">
                      <div className="field-group">
                        <label>标题</label>
                        <input
                          type="text"
                          value={slot.label}
                          onChange={e => setFileSlots(prev => prev.map((s, i) => i === idx ? { ...s, label: e.target.value } : s))}
                          placeholder="文件标题"
                        />
                      </div>
                      
                      <div className="field-group">
                        <label>数量</label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={slot.count}
                          onChange={e => setFileSlots(prev => prev.map((s, i) => i === idx ? { ...s, count: parseInt(e.target.value) || 1 } : s))}
                        />
                      </div>
                      
                      <div className="field-group">
                        <label>最大大小 (MB)</label>
                        <input
                          type="number"
                          min={1}
                          value={Math.round(slot.maxSize / 1024 / 1024)}
                          onChange={e => setFileSlots(prev => prev.map((s, i) => i === idx ? { ...s, maxSize: (parseInt(e.target.value) || 10) * 1024 * 1024 } : s))}
                        />
                      </div>
                      
                      <div className="field-group full-width">
                        <label>允许格式（逗号分隔）</label>
                        <input
                          type="text"
                          value={slot.acceptedFormats.join(', ')}
                          onChange={e => {
                            const formats = e.target.value.split(',').map(f => f.trim()).filter(Boolean)
                            // Auto-detect type from formats
                            const isVideo = formats.some(f => VIDEO_FORMATS.includes(f.toLowerCase()))
                            const autoType: 'plan' | 'report' | 'video' = isVideo ? 'video' : 'plan'
                            setFileSlots(prev => prev.map((s, i) => i === idx ? { ...s, acceptedFormats: formats, type: autoType } : s))
                          }}
                          placeholder=".txt, .md"
                        />
                      </div>
                    </div>
                  </div>
                ))}
                
                <button 
                  type="button" 
                  className="add-slot-btn"
                  onClick={() => setFileSlots(prev => [...prev, { type: 'plan', label: '新的文件类型', count: 1, acceptedFormats: ['.txt', '.md'], maxSize: 10 * 1024 * 1024 }])}
                >
                  + 添加文件要求
                </button>
              </div>
            )}
          </div>

          <div className="form-actions">
            <button type="submit" className="submit-btn">
              {editingId ? '保存修改' : '创建作业'}
            </button>
            <button type="button" className="cancel-btn" onClick={handleCancel}>
              取消
            </button>
          </div>
        </form>
      )}

      <div className="assignments-table">
        <div className="table-header">
          <span>标题</span>
          <span>描述</span>
          <span>截止时间</span>
          <span>状态</span>
          <span>操作</span>
        </div>
        {assignments.map(a => (
          <div key={a.id} className="table-row">
            <span className="title">{a.title}</span>
            <span className="desc">{a.description || '-'}</span>
            <span className="deadline">
              {a.deadline ? new Date(a.deadline).toLocaleString() : '未设置'}
            </span>
            <span className={`status-badge ${a.status}`}>
              {a.status === 'open' ? '开放' : '已关闭'}
            </span>
            <span className="actions">
              <button onClick={() => handleEdit(a)}>编辑</button>
              <button className="delete" onClick={() => handleDelete(a.id)}>删除</button>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}