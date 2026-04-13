import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { login, checkLoginStatus } from '../services/api'
import type { LoginResponse } from '../services/types'
import Toast, { type ToastMessage } from '../components/Toast'
import './Login.css'

export function Login() {
  const [studentId, setStudentId] = useState('')
  const [step, setStep] = useState<'input' | 'wait'>('input')
  const [loading, setLoading] = useState(false)
  const [loginData, setLoginData] = useState<LoginResponse | null>(null)
  const [rememberMe, setRememberMe] = useState(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const navigate = useNavigate()
  const pollInterval = useRef<number | null>(null)

  const handleLogin = async () => {
    if (!studentId.trim()) {
      addToast('error', '请输入学号', '验证失败')
      return
    }

    setLoading(true)

    try {
      const response = await login(studentId.trim())
      if (response.success) {
        setLoginData(response)
        setStep('wait')
        startPolling()
      } else {
        addToast('error', response.message, '登录失败')
      }
    } catch {
      addToast('error', '连接服务器失败，请稍后重试', '网络错误')
    } finally {
      setLoading(false)
    }
  }

  const startPolling = () => {
    if (pollInterval.current) {
      clearInterval(pollInterval.current)
    }

    pollInterval.current = window.setInterval(async () => {
      try {
        const response = await checkLoginStatus()

        if (response.success && response.payload) {
          if (pollInterval.current) {
            clearInterval(pollInterval.current)
            pollInterval.current = null
          }

          const { student_id, token, user_id } = response.payload
          if (rememberMe) {
            localStorage.setItem('vibescore_student_id', student_id)
            localStorage.setItem('vibescore_root_student_id', student_id) // For now, assume single-person team
            localStorage.setItem('vibescore_token', token)
            localStorage.setItem('vibescore_user_id', String(user_id))
            localStorage.setItem('vibescore_expiry', String(Date.now() + 24 * 60 * 60 * 1000))
          } else {
            sessionStorage.setItem('vibescore_student_id', student_id)
            sessionStorage.setItem('vibescore_root_student_id', student_id) // For now, assume single-person team
            sessionStorage.setItem('vibescore_token', token)
            sessionStorage.setItem('vibescore_user_id', String(user_id))
          }

          navigate('/home')
        }
      } catch {
        // ignore
      }
    }, 2000)
  }

  const handleBack = () => {
    if (pollInterval.current) {
      clearInterval(pollInterval.current)
      pollInterval.current = null
    }
    setStep('input')
    setLoginData(null)
  }

  // Toast notification helper
  const addToast = useCallback((type: ToastMessage['type'], message: string, title?: string, duration?: number) => {
    const id = Date.now().toString() + Math.random().toString(36).slice(2)
    setToasts(prev => [...prev, { id, type, message, title, duration }])
  }, [])

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  // Helper function to copy text to clipboard with fallback
  const copyToClipboard = async (text: string, label: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text)
        addToast('success', `${label}已复制到剪贴板`, undefined, 5000)
      } else {
        // Fallback for older browsers or non-HTTPS contexts
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.style.position = 'fixed'
        textarea.style.left = '-9999px'
        textarea.style.top = '-9999px'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        
        const successful = document.execCommand('copy')
        document.body.removeChild(textarea)
        
        if (successful) {
          addToast('success', `${label}已复制到剪贴板`, undefined, 5000)
        } else {
          addToast('error', '复制失败，请手动复制', undefined, 5000)
        }
      }
    } catch (err) {
      console.error('Failed to copy:', err)
      addToast('error', '复制失败，请手动复制', undefined, 5000)
    }
  }

  useEffect(() => {
    return () => {
      if (pollInterval.current) {
        clearInterval(pollInterval.current)
      }
    }
  }, [])

  return (
    <div className="login-page">
      <div className="login-container">
        <h1>VibeScore 登录</h1>

        {step === 'input' && (
          <div className="form">
            <div className="input-group">
              <label htmlFor="studentId">学号</label>
              <input
                id="studentId"
                type="text"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="请输入你的学号"
                disabled={loading}
                onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
              />
            </div>

            <div className="checkbox-group">
              <input
                id="rememberMe"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <label htmlFor="rememberMe">记住我 24 小时</label>
            </div>

            <button onClick={handleLogin} disabled={loading}>
              {loading ? '处理中...' : '获取验证码'}
            </button>

            <a href="/" className="back-link">返回首页</a>
          </div>
        )}

        {step === 'wait' && (
          <div className="form">
            {/* 验证码卡片 */}
            <div className="verification-card">
              <div className="card-header">
                <span className="icon">🔐</span>
                <h3>验证码</h3>
              </div>
              
              <div className="code-display">
                <span className="code-text">{loginData?.code}</span>
                <button 
                  className="copy-icon-btn"
                  onClick={() => copyToClipboard(loginData?.code || '', '验证码')}
                  title="复制验证码"
                >
                  📋
                </button>
              </div>
            </div>

            {/* 验证指令卡片 */}
            <div className="instruction-card">
              <div className="card-header">
                <span className="icon">🤖</span>
                <h3>验证方式</h3>
              </div>
              
              <p className="instruction-text">
                请向 Bot 发送以下命令完成验证：
              </p>
              
              <div className="command-box">
                <code>/验证登录 {loginData?.code}</code>
                <button 
                  className="copy-command-btn"
                  onClick={() => copyToClipboard(`/验证登录 ${loginData?.code}`, '验证指令')}
                  title="复制完整命令"
                >
                  📋 复制命令
                </button>
              </div>
            </div>

            {/* 状态提示 */}
            <div className="status-indicator">
              <div className="spinner"></div>
              <span>等待验证中...</span>
            </div>

            <button className="secondary" onClick={handleBack}>
              ← 重新输入学号
            </button>
          </div>
        )}

        {/* Toast Notifications */}
        <Toast toasts={toasts} onRemove={removeToast} />
      </div>
    </div>
  )
}
