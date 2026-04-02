import axios from 'axios'
import { getApiBaseUrl, getWebhookUrl } from '../utils/config'

const { baseUrl, apikey } = getApiBaseUrl()
const webhookUrl = getWebhookUrl()

const apiClient = axios.create({
  baseURL: baseUrl,
  headers: {
    'X-API-Key': apikey,
    'Content-Type': 'application/json',
  },
})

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

export interface UserInfo {
  id: number
  student_id: string | null
  user_id: string
  platform: string
  name: string | null
  nickname: string | null
  is_captain: boolean
}

export interface UsersResponse {
  success: boolean
  users: UserInfo[]
}

export interface TeamListResponse {
  success: boolean
  teams: UserInfo[][] 
}

export const login = async (studentId: string): Promise<LoginResponse> => {
  try {
    const response = await apiClient.post<LoginResponse>('/api/v1/auth/login', {
      student_id: studentId,
    })
    return response.data
  } catch {
    return {
      success: false,
      message: '连接服务器失败，请稍后重试',
    }
  }
}

export const verifyLogin = async (code: string): Promise<VerifyResponse> => {
  try {
    const response = await apiClient.post<VerifyResponse>('/api/v1/auth/verify', {
      code,
    })
    return response.data
  } catch {
    return {
      success: false,
      message: '验证失败',
    }
  }
}

export const checkLoginStatus = async (): Promise<WebhookStatusResponse> => {
  try {
    const response = await axios.get<WebhookStatusResponse>(`${webhookUrl}/status`)
    return response.data
  } catch {
    return {
      success: false,
    }
  }
}

export const getUsers = async (): Promise<UserInfo[]> => {
  try {
    const response = await axios.get<UsersResponse>(`${baseUrl}/api/v1/users`)
    return response.data.users
  } catch {
    return []
  }
}

export const getCurrentUser = async (userId: number): Promise<UserInfo | null> => {
  try {
    const response = await axios.get<{ members: UserInfo[] }>(`${baseUrl}/api/v1/teams/${userId}`)
    if (response.data && response.data.members && response.data.members.length > 0) {
      return response.data.members[0]
    }
    return null
  } catch {
    return null
  }
}

export const getAllTeams = async (): Promise<UserInfo[][]> => {
  try {
    const response = await axios.get<TeamListResponse>(`${baseUrl}/api/v1/teams`)
    return response.data.teams || []
  } catch {
    return []
  }
}
