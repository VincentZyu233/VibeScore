export interface UserInfo {
  id: number
  student_id: string | null
  user_id: string
  platform: string
  name: string | null
  nickname: string | null
  is_captain?: boolean
  parent_id?: string
}

export interface LoginResponse {
  success: boolean
  message: string
  code?: string
  expires_at?: string
}

export interface VerifyResponse {
  success: boolean
  message: string
  token?: string
  user_id?: number
}

export interface WebhookStatusResponse {
  success: boolean
  payload?: {
    student_id: string
    token: string
    user_id: number
  }
}

export interface UsersResponse {
  success: boolean
  users: UserInfo[]
}
