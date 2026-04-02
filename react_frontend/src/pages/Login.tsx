import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { login, checkLoginStatus } from '../services/api'
import type { LoginResponse } from '../services/types'
import './Login.css'

export function Login() {
  const [studentId, setStudentId] = useState('')
  const [step, setStep] = useState<'input' | 'wait'>('input')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [loginData, setLoginData] = useState<LoginResponse | null>(null)
  const [rememberMe, setRememberMe] = useState(false)
  const navigate = useNavigate()
  const pollInterval = useRef<number | null>(null)

  const handleLogin = async () => {
    if (!studentId.trim()) {
      setMessage('请输入学号')
      return
    }

    setLoading(true)
    setMessage('')

    try {
      const response = await login(studentId.trim())
      if (response.success) {
        setLoginData(response)
        setStep('wait')
        startPolling()
      } else {
        setMessage(response.message)
      }
    } catch {
      setMessage('连接服务器失败，请稍后重试')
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

          const { token, user_id } = response.payload
          if (rememberMe) {
            localStorage.setItem('vibescore_token', token)
            localStorage.setItem('vibescore_user_id', String(user_id))
            localStorage.setItem('vibescore_expiry', String(Date.now() + 24 * 60 * 60 * 1000))
          } else {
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
    setMessage('')
    setLoginData(null)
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
            <p className="info">
              验证码：<strong>{loginData?.code}</strong>
            </p>
            <p className="hint">
              请向 Bot 发送 <code>/验证登录 {loginData?.code}</code>
            </p>
            <p className="waiting">
              等待验证中...
            </p>

            <button className="secondary" onClick={handleBack}>
              重新输入学号
            </button>
          </div>
        )}

        {message && <p className="message">{message}</p>}
      </div>
    </div>
  )
}
