import { useState, useEffect } from 'react'
import { getAssignments, createAssignment, updateAssignment, deleteAssignment, type Assignment, type CreateAssignmentRequest, type RatingDimension } from '../services/api'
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

  // 评分维度配置
  const [dimensions, setDimensions] = useState<RatingDimension[]>([
    { id: 1, assignment_id: 0, name: '团队协作', key: 'team_work', weight: 1.0, max_score: 20, sort_order: 0 },
    { id: 2, assignment_id: 0, name: '沟通交流', key: 'communication', weight: 1.0, max_score: 20, sort_order: 1 },
    { id: 3, assignment_id: 0, name: '技术能力', key: 'technical', weight: 1.0, max_score: 20, sort_order: 2 },
    { id: 4, assignment_id: 0, name: '责任意识', key: 'responsibility', weight: 1.0, max_score: 20, sort_order: 3 },
    { id: 5, assignment_id: 0, name: '创新思维', key: 'innovation', weight: 1.0, max_score: 20, sort_order: 4 },
  ])
  const [showDimensionConfig, setShowDimensionConfig] = useState(false)
  const [totalScore, setTotalScore] = useState(100)

  // 计算权重总和和分数总和
  const totalWeight = dimensions.reduce((sum, dim) => sum + dim.weight, 0)
  const totalMaxScore = dimensions.reduce((sum, dim) => sum + dim.max_score, 0)
  
  // 计算每个维度的权重百分比
  const calculateWeightPercentage = (weight: number) => {
    if (totalWeight === 0) return 0
    return Math.round((weight / totalWeight) * 100)
  }
  
  // 验证分数总和
  const scoreValid = totalMaxScore === totalScore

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
              rows={6}
              placeholder="请输入作业的详细描述..."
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
                无截止日期（永不过期）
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

          {/* 评分维度配置 */}
          <div className="form-group">
            <div className="dimension-config-toggle" onClick={() => setShowDimensionConfig(!showDimensionConfig)}>
              <span>📊 评分维度配置</span>
              <span className={`toggle-arrow ${showDimensionConfig ? 'open' : ''}`}>▼</span>
            </div>
            
            {showDimensionConfig && (
              <div className="dimension-config-panel">
                <div className="total-score-config">
                  <label>总分：</label>
                  <input
                    type="number"
                    value={totalScore}
                    onChange={e => setTotalScore(Number(e.target.value))}
                    min="1"
                    max="1000"
                  />
                  <span>分</span>
                </div>
                
                <div className="dimensions-table">
                  <div className="dimensions-header">
                      <span>维度名称</span>
                      <span>权重(小数)</span>
                      <span>权重比例</span>
                      <span>最大分数</span>
                      <span>操作</span>
                    </div>
                  
                  {dimensions.map((dim, idx) => (
                     <div key={dim.id} className="dimension-row">
                       <input
                         type="text"
                         value={dim.name}
                         onChange={e => setDimensions(prev => prev.map((d, i) => i === idx ? { ...d, name: e.target.value } : d))}
                         placeholder="维度名称"
                       />
                       <div className="weight-control">
                         <input
                           type="number"
                           value={dim.weight}
                           onChange={e => setDimensions(prev => prev.map((d, i) => i === idx ? { ...d, weight: Number(e.target.value) } : d))}
                           min="0"
                           step="0.1"
                         />
                       </div>
                       <div className="weight-percentage">
                         {calculateWeightPercentage(dim.weight)}%
                       </div>
                       <input
                         type="number"
                         value={dim.max_score}
                         onChange={e => setDimensions(prev => prev.map((d, i) => i === idx ? { ...d, max_score: Number(e.target.value) } : d))}
                         min="0"
                         max={totalScore}
                       />
                       <div className="dimension-actions">
                         <button type="button" className="edit-btn">✏️</button>
                         <button 
                           type="button" 
                           className="remove-btn"
                           onClick={() => setDimensions(prev => prev.filter((_, i) => i !== idx))}
                         >
                           🗑️
                         </button>
                       </div>
                     </div>
                   ))}
                  
                  <button 
                     type="button" 
                     className="add-dimension-btn"
                     onClick={() => setDimensions(prev => [...prev, { 
                       id: Date.now(), 
                       assignment_id: 0, 
                       name: '新维度', 
                       key: `dimension_${Date.now()}`, 
                       weight: 1.0, 
                       max_score: 10, 
                       sort_order: prev.length 
                     }])}
                   >
                    + 添加维度
                  </button>
                  
                  <div className="weight-summary">
                    <span className="valid">
                      权重总和：{totalWeight.toFixed(1)} (自动计算比例)
                    </span>
                    <span className={scoreValid ? 'valid' : 'invalid'}>
                      分数总和：{totalMaxScore}/{totalScore} {!scoreValid && '(不匹配)'}
                    </span>
                  </div>
                </div>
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