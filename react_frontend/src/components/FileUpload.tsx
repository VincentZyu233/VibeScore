import React, { useState, useRef, useCallback } from 'react'
import { submitAssignment } from '../services/api'
import Toast, { type ToastMessage } from './Toast'
import './FileUpload.css'

interface FileSlotConfig {
  type: 'plan' | 'report' | 'video'
  label: string
  accept: string[]
  maxSize: number
  maxCount?: number
}

interface FileUploadProps {
  rootStudentId: string  // Changed from teamId: number
  assignmentId: number
  studentId: string  // Added - current user's student_id
  onUploadComplete: (submissionId: number) => void
  fileRequirements?: FileSlotConfig[]
  submissionMessage?: string
}

interface UploadedFile {
  id: string
  file: File
  type: 'plan' | 'report' | 'video'
  slotIndex: number
  progress: number
  status: 'pending' | 'uploading' | 'success' | 'error'
  error?: string
}

const DEFAULT_FILE_CONFIG: FileSlotConfig[] = [
  {
    type: 'plan',
    label: '📋 调查计划',
    accept: ['.txt', '.md'],
    maxSize: 10 * 1024 * 1024,
    maxCount: 1
  },
  {
    type: 'report',
    label: '📄 总结报告',
    accept: ['.txt', '.md'],
    maxSize: 10 * 1024 * 1024,
    maxCount: 1
  },
  {
    type: 'video',
    label: '🎥 调查视频',
    accept: ['.mp4', '.avi', '.mov', '.mkv'],
    maxSize: 1024 * 1024 * 1024,
    maxCount: 1
  }
]

const FileUpload: React.FC<FileUploadProps> = ({ rootStudentId, assignmentId, studentId, onUploadComplete, fileRequirements, submissionMessage: initialSubmissionMessage }) => {
  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
  }

  const getStatusIcon = (status: UploadedFile['status']): React.ReactNode => {
    switch (status) {
      case 'success': return '✅'
      case 'error': return '❌'
      case 'uploading': return '⏳'
      default: return '⏸️'
    }
  }

  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [overallProgress, setOverallProgress] = useState<{ percent: number; stage: string }>({ percent: 0, stage: '' })
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [submissionMessage, setSubmissionMessage] = useState(initialSubmissionMessage || '')
  const fileInputRefs = useRef<Map<string, HTMLInputElement>>(new Map())

  const config = fileRequirements || DEFAULT_FILE_CONFIG

  const addToast = useCallback((type: ToastMessage['type'], message: string, title?: string, duration?: number) => {
    const id = Date.now().toString() + Math.random().toString(36).slice(2)
    setToasts(prev => [...prev, { id, type, message, title, duration }])
  }, [])

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const getInputRef = (slotKey: string) => {
    if (!fileInputRefs.current.has(slotKey)) {
      fileInputRefs.current.set(slotKey, React.createRef<HTMLInputElement>().current as HTMLInputElement)
    }
    return fileInputRefs.current.get(slotKey)!
  }

  const validateFile = (file: File, slotConfig: FileSlotConfig): string | null => {
    if (file.size > slotConfig.maxSize) {
      return `文件大小不能超过 ${slotConfig.maxSize / 1024 / 1024}MB`
    }
    
    const fileExtension = '.' + file.name.split('.').pop()?.toLowerCase()
    if (!slotConfig.accept.includes(fileExtension)) {
      return `不支持的文件格式，请上传 ${slotConfig.accept.join(', ')} 格式的文件`
    }
    
    return null
  }

  const handleFileSelect = (files: FileList, slotConfig: FileSlotConfig, slotIndex: number) => {
    const file = files[0]
    if (!file) return

    const error = validateFile(file, slotConfig)
    if (error) {
      addToast('error', error, '文件验证失败')
      return
    }

    const slotKey = `${slotConfig.type}_${slotIndex}`
    const existingFileIndex = uploadedFiles.findIndex(f => f.slotIndex === slotIndex && f.type === slotConfig.type)
    if (existingFileIndex >= 0) {
      setUploadedFiles(prev => {
        const newFiles = [...prev]
        newFiles[existingFileIndex] = {
          id: Date.now().toString(),
          file,
          type: slotConfig.type,
          slotIndex,
          progress: 0,
          status: 'pending'
        }
        return newFiles
      })
    } else {
      setUploadedFiles(prev => [...prev, {
        id: Date.now().toString(),
        file,
        type: slotConfig.type,
        slotIndex,
        progress: 0,
        status: 'pending'
      }])
    }
  }

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent, slotConfig: FileSlotConfig, slotIndex: number) => {
    e.preventDefault()
    setIsDragging(false)
    handleFileSelect(e.dataTransfer.files, slotConfig, slotIndex)
  }, [])

  const handleSubmit = async () => {
    const missingSlots = config.filter(slot => {
      const count = uploadedFiles.filter(f => f.type === slot.type && f.slotIndex % (slot.maxCount || 1) === 0).length
      return count < (slot.maxCount || 1)
    })

    if (missingSlots.length > 0) {
      addToast('error', `请上传以下文件：${missingSlots.map(s => s.label).join(', ')}`, '缺少文件')
      return
    }

    // Validate that we have the required props
    if (!rootStudentId || !studentId) {
      addToast('error', '请先登录后再提交作业', '未登录')
      return
    }

    setIsSubmitting(true)
    setOverallProgress({ percent: 0, stage: '准备上传...' })

    try {
      const files: Record<string, File> = {}
      uploadedFiles.forEach(file => {
        if (!files[file.type]) {
          files[file.type] = file.file
        }
      })

      setUploadedFiles(prev => prev.map(f => ({ ...f, status: 'uploading' as const })))

      const response = await submitAssignment(
        rootStudentId,  // Changed from teamId
        assignmentId,
        studentId,  // Changed from parseInt(userId)
        files as { plan?: File; report?: File; video?: File },
        submissionMessage,
        (percent, stage) => {
          setOverallProgress({ percent, stage })
          setUploadedFiles(prev => prev.map(f => ({
            ...f,
            progress: Math.min(percent, 100)
          })))
        }
      )

      if (response.success) {
        setUploadedFiles(prev => prev.map(f => ({ ...f, status: 'success' as const, progress: 100 })))
        setOverallProgress({ percent: 100, stage: '提交完成！' })
        
        addToast('success', '您的作业已成功提交', '作业提交成功', 5000)
        onUploadComplete(response.submission_id || 1)
        
        setTimeout(() => {
          setUploadedFiles([])
          setOverallProgress({ percent: 0, stage: '' })
        }, 3000)
      } else {
        addToast('error', response.message, '提交失败')
        setUploadedFiles(prev => prev.map(f => ({ ...f, status: 'error' as const, error: response.message })))
      }
    } catch (error) {
      console.error('作业提交失败:', error)
      addToast('error', '网络错误或服务器异常，请稍后重试', '提交失败')
      setUploadedFiles(prev => prev.map(f => ({ ...f, status: 'error' as const, error: '提交失败' })))
    } finally {
      setIsSubmitting(false)
    }
  }

  const removeFile = (fileId: string) => {
    setUploadedFiles(prev => prev.filter(f => f.id !== fileId))
  }

  return (
    <div className="file-upload">
      <Toast toasts={toasts} onRemove={removeToast} />
      
      {/* Submission Message */}
      <div className="submission-message-section">
        <label htmlFor="submission-message">附言（选填，最多300字）</label>
        <textarea
          id="submission-message"
          className="submission-message-input"
          value={submissionMessage}
          onChange={e => setSubmissionMessage(e.target.value.slice(0, 300))}
          placeholder="可以写一些备注或说明..."
          rows={3}
          maxLength={300}
        />
        <span className="char-count">{submissionMessage.length}/300</span>
      </div>
      
      {/* Overall progress bar */}
      {isSubmitting && (
        <div className="overall-progress">
          <div className="overall-progress-header">
            <span className="overall-progress-stage">{overallProgress.stage}</span>
            <span className="overall-progress-percent">{overallProgress.percent}%</span>
          </div>
          <div className="overall-progress-bar">
            <div 
              className="overall-progress-fill" 
              style={{ width: `${overallProgress.percent}%` }}
            />
          </div>
        </div>
      )}
      
      <div className="upload-sections">
        {config.map((slotConfig, slotIndex) => {
          const slotKey = `${slotConfig.type}_${slotIndex}`
          const currentFile = uploadedFiles.find(f => f.slotIndex === slotIndex && f.type === slotConfig.type)
          
          return (
            <div key={slotKey} className="upload-section">
              <h3>{slotConfig.label}</h3>
              <p className="file-description">支持 {slotConfig.accept.join(', ')} 格式</p>
              
              <div 
                className={`drop-zone ${isDragging ? 'dragging' : ''} ${isSubmitting ? 'disabled' : ''}`}
                onDragOver={isSubmitting ? undefined : handleDragOver}
                onDragLeave={isSubmitting ? undefined : handleDragLeave}
                onDrop={isSubmitting ? undefined : ((e) => handleDrop(e, slotConfig, slotIndex))}
                onClick={isSubmitting ? undefined : (() => getInputRef(slotKey)?.click())}
              >
                <input
                  ref={el => { if (el) fileInputRefs.current.set(slotKey, el) }}
                  type="file"
                  accept={slotConfig.accept.join(',')}
                  onChange={(e) => e.target.files && handleFileSelect(e.target.files, slotConfig, slotIndex)}
                  style={{ display: 'none' }}
                  disabled={isSubmitting}
                />
                
                {currentFile ? (
                  <div className="file-info">
                    <div className="file-status">
                      {currentFile.status === 'success' ? '✅' : currentFile.status === 'error' ? '❌' : currentFile.status === 'uploading' ? '⏳' : '📄'} {currentFile.file.name}
                      <span className="file-size">({formatFileSize(currentFile.file.size)})</span>
                    </div>
                    {(currentFile.status === 'uploading') && (
                      <div className="file-detail-progress">
                        <div className="progress-bar">
                          <div 
                            className="progress-fill" 
                            style={{ width: `${currentFile.progress}%` }}
                          />
                        </div>
                        <span className="progress-text">{currentFile.progress}%</span>
                      </div>
                    )}
                    {currentFile.status === 'error' && (
                      <div className="error-message">{currentFile.error}</div>
                    )}
                    {!isSubmitting && (
                      <button 
                        type="button" 
                        className="remove-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          removeFile(currentFile.id)
                        }}
                      >
                        移除
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="drop-zone-content">
                    <div className="upload-icon">📁</div>
                    <p>点击选择文件或拖拽文件到这里</p>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="upload-actions">
        <button 
          type="button" 
          className="submit-btn"
          onClick={handleSubmit}
          disabled={uploadedFiles.length === 0 || isSubmitting}
        >
          {isSubmitting ? (
            <>
              <span className="spinner"></span>
              提交中... {overallProgress.percent}%
            </>
          ) : (
            '提交作业'
          )}
        </button>
      </div>

      {uploadedFiles.some(f => f.status === 'success') && (
        <div className="upload-summary">
          <h4>📊 上传摘要</h4>
          <ul>
            {uploadedFiles.map(file => (
              <li key={file.id}>
                {getStatusIcon(file.status)} {config.find(c => c.type === file.type)?.label ?? file.type}: {file.file.name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export default FileUpload