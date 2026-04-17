const KEYS = {
  token:         'vibescore_token',
  expiry:        'vibescore_expiry',
  userId:        'vibescore_user_id',
  studentId:     'vibescore_student_id',
  rootStudentId: 'vibescore_root_student_id',
} as const

/** 检查 localStorage 中的 token 是否已过期，过期则清除并返回 true */
function isLocalExpiredAndClear(): boolean {
  const token = localStorage.getItem(KEYS.token)
  if (!token) return true
  const expiry = localStorage.getItem(KEYS.expiry)
  if (expiry && Date.now() > Number(expiry)) {
    Object.values(KEYS).forEach(k => localStorage.removeItem(k))
    return true
  }
  return false
}

/** 从 localStorage（含过期检查）或 sessionStorage 读取 token */
export function getToken(): string | null {
  if (!isLocalExpiredAndClear()) {
    const v = localStorage.getItem(KEYS.token)
    if (v) return v
  }
  return sessionStorage.getItem(KEYS.token)
}

export function getUserId(): string | null {
  if (!isLocalExpiredAndClear()) {
    const v = localStorage.getItem(KEYS.userId)
    if (v) return v
  }
  return sessionStorage.getItem(KEYS.userId)
}

export function getStudentId(): string {
  if (!isLocalExpiredAndClear()) {
    const v = localStorage.getItem(KEYS.studentId)
    if (v) return v
  }
  return sessionStorage.getItem(KEYS.studentId) ?? ''
}

export function getRootStudentId(): string {
  if (!isLocalExpiredAndClear()) {
    const v = localStorage.getItem(KEYS.rootStudentId)
    if (v) return v
  }
  return sessionStorage.getItem(KEYS.rootStudentId) ?? ''
}
