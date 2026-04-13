import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { getTeamAssignments, deleteSubmission, deleteSubmissionFile, replaceSubmissionFile, type TeamAssignment } from '../services/api'
import FileUpload from '../components/FileUpload'
import ContentViewer from '../components/ContentViewer'
import VideoPlayer from '../components/VideoPlayer'
import LoadingSpinner from '../components/LoadingSpinner'
import { ConfirmDialog } from '../components/ConfirmDialog'
import './Assignments.css'

interface FileSlotConfig {
  type: 'plan' | 'report' | 'video'
  label: string
  accept: string[]
  maxSize: number
  maxCount?: number
}

const MAX_SIZES: Record<string, number> = {
  plan: 10 * 1024 * 1024,
  report: 10 * 1024 * 1024,
  video: 1024 * 1024 * 1024,
}

const LABELS: Record<string, string> = {
  plan: '📋 调查计划',
  report: '📄 总结报告',
  video: '🎥 调查视频',
}

function parseFileRequirements(raw?: string | null): FileSlotConfig[] | undefined {
  if (!raw) return undefined
  try {
    const slots = JSON.parse(raw)
    if (!Array.isArray(slots)) return undefined
    return slots.map((s: any) => ({
      type: s.type as 'plan' | 'report' | 'video',
      label: s.label || LABELS[s.type] || '📁 文件',
      accept: s.acceptedFormats || s.accept || ['.txt', '.md'],
      maxSize: s.maxSize || MAX_SIZES[s.type] || 10 * 1024 * 1024,
      maxCount: s.count || 1,
    }))
  } catch {
    return undefined
  }
}

const ACCEPT_FOR_TYPE: Record<string, string> = {
  plan: '.pdf,.doc,.docx,.txt,.md,.markdown',
  report: '.pdf,.doc,.docx,.txt,.md,.markdown',
  video: '.mp4,.avi,.mov,.mkv',
}

interface SubmittedFileItemProps {
  file: { file_type: string; file_name: string; file_path: string; uuid_filename?: string }
  isExpanded: boolean
  onToggle: () => void
  children?: React.ReactNode
  label?: string
  canEdit: boolean
  submissionId: number
  studentId: string
  onRefresh: () => void
}

function SubmittedFileItem({ file, isExpanded, onToggle, children, label, canEdit, submissionId, studentId, onRefresh }: SubmittedFileItemProps) {
  const [copied, setCopied] = useState(false)
  const [isReplacing, setIsReplacing] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const replaceInputRef = useRef<HTMLInputElement>(null)

  const handleCopy = async () => {
    if (!file.uuid_filename) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(file.uuid_filename)
      } else {
        // Fallback for non-HTTPS contexts
        const textarea = document.createElement('textarea')
        textarea.value = file.uuid_filename
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (err) {
      console.error('Failed to copy UUID:', err)
    }
  }

  const handleDeleteFile = async () => {
    const result = await deleteSubmissionFile(studentId, submissionId, file.file_type)
    if (result.success) {
      onRefresh()
    }
  }

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (!selected) return
    setIsReplacing(true)
    try {
      const result = await replaceSubmissionFile(studentId, submissionId, file.file_type, selected)
      if (result.success) {
        onRefresh()
      }
    } finally {
      setIsReplacing(false)
      if (replaceInputRef.current) replaceInputRef.current.value = ''
    }
  }

  const typeLabel = label || (file.file_type === 'plan' ? '📋 计划文档' : file.file_type === 'report' ? '📄 报告文档' : '🎥 视频')
  const isText = ['plan', 'report'].includes(file.file_type)

  return (
    <div className={`submitted-file-item ${isExpanded ? 'expanded' : ''}`}>
      {showDeleteConfirm && (
        <ConfirmDialog
          message={`确认删除该文件「${file.file_name}」？此操作不可撤销。`}
          onConfirm={() => { setShowDeleteConfirm(false); handleDeleteFile() }}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
      <div
        className="file-header"
        onClick={onToggle}
        style={{ cursor: isText || file.file_type === 'video' ? 'pointer' : 'default' }}
      >
        <span className="file-type-label">{typeLabel}</span>
        <span className="file-name" title={file.file_name}>{file.file_name}</span>
        {file.uuid_filename && (
          <button
            className={`copy-uuid-btn ${copied ? 'copied' : ''}`}
            onClick={(e) => { e.stopPropagation(); handleCopy() }}
            title="复制UUID文件名"
          >
            {copied ? '✅ 已复制' : '📋 复制UUID'}
          </button>
        )}
        {canEdit && (
          <>
            <input
              ref={replaceInputRef}
              type="file"
              accept={ACCEPT_FOR_TYPE[file.file_type] || ''}
              style={{ display: 'none' }}
              onChange={handleReplaceFile}
            />
            <button
              className="replace-file-btn"
              disabled={isReplacing}
              onClick={e => { e.stopPropagation(); replaceInputRef.current?.click() }}
              title="替换文件"
            >
              {isReplacing ? '上传中...' : '🔄 替换'}
            </button>
            <button
              className="delete-file-btn"
              onClick={e => { e.stopPropagation(); setShowDeleteConfirm(true) }}
              title="删除文件"
            >
              🗑 删除
            </button>
          </>
        )}
        {(isText || file.file_type === 'video') && (
          <span className="expand-icon">{isExpanded ? '▼' : '▶'}</span>
        )}
      </div>
      {children && <div className="file-content-preview">{children}</div>}
    </div>
  )
}

export function MyAssignments() {
  const [assignments, setAssignments] = useState<TeamAssignment[]>([])
  const [loading, setLoading] = useState(true)
  const [contentReady, setContentReady] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<number | null>(null)
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set())
  const [showDeleteSubmissionConfirm, setShowDeleteSubmissionConfirm] = useState(false)
  const navigate = useNavigate()

  // Get root_student_id from localStorage or sessionStorage (support both for compatibility)
  const rootStudentId = localStorage.getItem('vibescore_root_student_id') || 
                        sessionStorage.getItem('vibescore_root_student_id') || ''
  
  // Get current user's student ID from localStorage or sessionStorage
  const studentId = localStorage.getItem('vibescore_student_id') || 
                    sessionStorage.getItem('vibescore_student_id') || ''

  useEffect(() => {
    const loadData = async () => {
      if (!rootStudentId) {
        setLoading(false)
        return
      }
      const data = await getTeamAssignments(rootStudentId)
      setAssignments(data)
      
      if (data.length > 0) {
        setSelectedAssignmentId(data[0].assignment_id)
      }
      
      setLoading(false)
      requestAnimationFrame(() => setContentReady(true))
    }
    loadData()
  }, [rootStudentId])

  const handleRefresh = async () => {
    if (!rootStudentId) return
    const updated = await getTeamAssignments(rootStudentId)
    setAssignments(updated)
  }

  const handleUploadComplete = async (_submissionId: number) => {
    if (!rootStudentId) {
      setMessage({ type: 'error', text: '请先登录' })
      return
    }
    setMessage({ type: 'success', text: '作业提交成功！' })
    await handleRefresh()
  }

  const handleDeleteSubmission = async () => {
    const sub = selectedAssignment?.submission
    if (!sub) return
    const result = await deleteSubmission(studentId, sub.id)
    if (result.success) {
      await handleRefresh()
    }
  }

  const toggleFileExpand = (key: string) => {
    setExpandedFiles(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const selectedAssignment = assignments.find(a => a.assignment_id === selectedAssignmentId)
  const openAssignments = assignments.filter(a => a.status === 'open')
  const closedAssignments = assignments.filter(a => a.status === 'closed')

  if (loading) {
    return <LoadingSpinner text="正在加载作业..." />
  }

  if (!rootStudentId) {
    return (
      <div className="assignments-page">
        <div className="no-team">
          <p>你还未加入小组，无法查看作业</p>
          <button onClick={() => navigate('/home')}>返回首页</button>
        </div>
      </div>
    )
  }

  return (
    <div className={`assignments-page ${contentReady ? 'content-visible' : ''}`}>
      <h2 className="page-title">我的作业</h2>

      {message && (
        <div className={`message ${message.type}`}>{message.text}</div>
      )}

      <div className="assignments-layout">
        {/* 顶部横向作业列表 */}
        <div className="assignments-scroll">
          {openAssignments.length > 0 && (
            <div className="assignment-scroll-group">
              <h3 className="group-title">开放中</h3>
              <div className="scroll-container">
                {openAssignments.map(a => (
                  <div 
                    key={a.assignment_id} 
                    className={`assignment-scroll-item ${selectedAssignmentId === a.assignment_id ? 'active' : ''}`}
                    onClick={() => setSelectedAssignmentId(a.assignment_id)}
                  >
                    <span className="item-title">{a.title}</span>
                    <span className={`status-badge ${a.submitted ? 'submitted' : 'pending'}`}>
                      {a.submitted ? '已提交' : '未提交'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {closedAssignments.length > 0 && (
            <div className="assignment-scroll-group">
              <h3 className="group-title">已结束</h3>
              <div className="scroll-container">
                {closedAssignments.map(a => (
                  <div 
                    key={a.assignment_id} 
                    className={`assignment-scroll-item ${selectedAssignmentId === a.assignment_id ? 'active' : ''}`}
                    onClick={() => setSelectedAssignmentId(a.assignment_id)}
                  >
                    <span className="item-title">{a.title}</span>
                    <span className={`status-badge ${a.submitted ? 'submitted' : 'missed'}`}>
                      {a.submitted ? '已提交' : '未提交'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 作业详情 */}
        <div className="assignment-detail">
          {selectedAssignment ? (
            <div className="current-assignment">
              <div className="assignment-header">
                <h3>{selectedAssignment.title}</h3>
                <span className={`status-badge ${selectedAssignment.submitted ? 'submitted' : 'pending'}`}>
                  {selectedAssignment.status === 'open' ? '开放中' : '已结束'} | {selectedAssignment.submitted ? '已提交' : '未提交'}
                </span>
              </div>

              {selectedAssignment.description && (
                <p className="assignment-desc">{selectedAssignment.description}</p>
              )}

              {selectedAssignment.deadline && (
                <p className="assignment-deadline">截止时间：{new Date(selectedAssignment.deadline).toLocaleString()}</p>
              )}

              {/* 已提交内容展示 */}
              {selectedAssignment.submission && (
                <div className="submitted-content">
                  <div className="submitted-content-header">
                    <h4>已提交内容</h4>
                    {selectedAssignment.status === 'open' && (
                      <button
                        className="delete-submission-btn"
                        onClick={() => setShowDeleteSubmissionConfirm(true)}
                      >
                        🗑 删除提交
                      </button>
                    )}
                  </div>
                  {showDeleteSubmissionConfirm && (
                    <ConfirmDialog
                      message="确认删除整次提交？此操作不可撤销。"
                      onConfirm={() => { setShowDeleteSubmissionConfirm(false); handleDeleteSubmission() }}
                      onCancel={() => setShowDeleteSubmissionConfirm(false)}
                    />
                  )}

                  {/* 附言展示 */}
                  {selectedAssignment.submission.submission_message && (
                    <div className="submission-message-display">
                      <h5>附言</h5>
                      <p>{selectedAssignment.submission.submission_message}</p>
                    </div>
                  )}

                  {/* 文件列表 */}
                  <div className="submitted-files">
                    {(() => {
                      const reqs = parseFileRequirements(selectedAssignment.file_requirements)
                      const labelMap = reqs ? Object.fromEntries(reqs.map(r => [r.type, r.label])) : {}
                      return selectedAssignment.submission.files.map((f, i) => {
                        const isText = ['plan', 'report'].includes(f.file_type)
                        const isVideo = f.file_type === 'video'
                        const expandKey = `${selectedAssignment.assignment_id}_${i}`
                        const isExpanded = expandedFiles.has(expandKey)
                        const fileLabel = labelMap[f.file_type]

                        return (
                          <SubmittedFileItem
                            key={i}
                            file={f}
                            isExpanded={isExpanded}
                            onToggle={() => (isText || isVideo) && toggleFileExpand(expandKey)}
                            label={fileLabel}
                            canEdit={selectedAssignment.status === 'open'}
                            submissionId={selectedAssignment.submission!.id}
                            studentId={studentId}
                            onRefresh={handleRefresh}
                          >
                            {isExpanded && isText && (
                              <ContentViewer
                                filePath={f.file_path}
                                fileName={f.file_name}
                                fileType={f.file_type}
                              />
                            )}
                            {isExpanded && isVideo && (
                              <VideoPlayer
                                filePath={f.file_path}
                                fileName={f.file_name}
                              />
                            )}
                          </SubmittedFileItem>
                        )
                      })
                    })()}
                  </div>
                </div>
              )}

              {/* 上传区域 */}
              {selectedAssignment.status === 'open' && (
                <div className="upload-section">
                  <h4>{selectedAssignment.submitted ? '重新提交' : '上传作业'}</h4>
                  <FileUpload 
                    rootStudentId={rootStudentId}
                    assignmentId={selectedAssignment.assignment_id}
                    studentId={studentId}
                    onUploadComplete={handleUploadComplete}
                    fileRequirements={parseFileRequirements(selectedAssignment.file_requirements)}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="no-assignment">
              <p>请选择作业查看详情</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}