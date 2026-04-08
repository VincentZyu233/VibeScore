import React, { useEffect, useCallback } from 'react'
import './Toast.css'

export interface ToastMessage {
  id: string
  type: 'success' | 'error' | 'info'
  title?: string
  message: string
  duration?: number
}

interface ToastProps {
  toasts: ToastMessage[]
  onRemove: (id: string) => void
}

const Toast: React.FC<ToastProps> = ({ toasts, onRemove }) => {
  const handleRemove = useCallback((id: string) => {
    onRemove(id)
  }, [onRemove])

  return (
    <div className="toast-container">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onClose={handleRemove} />
      ))}
    </div>
  )
}

const ToastItem: React.FC<{ toast: ToastMessage; onClose: (id: string) => void }> = ({ toast, onClose }) => {
  useEffect(() => {
    const duration = toast.duration ?? 4000
    if (duration <= 0) return
    const timer = setTimeout(() => onClose(toast.id), duration)
    return () => clearTimeout(timer)
  }, [toast.id, toast.duration, onClose])

  const iconMap = {
    success: '✅',
    error: '❌',
    info: 'ℹ️'
  }

  return (
    <div className={`toast toast-${toast.type}`}>
      <span className="toast-icon">{iconMap[toast.type]}</span>
      <div className="toast-content">
        {toast.title && <div className="toast-title">{toast.title}</div>}
        <div className="toast-message">{toast.message}</div>
      </div>
      <button className="toast-close" onClick={() => onClose(toast.id)}>×</button>
    </div>
  )
}

export default Toast
