import axios from 'axios'
import { getApiBaseUrl, getWebhookUrl, getUploadsBaseUrl } from '../utils/config'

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
  is_captain?: boolean
  parent_id?: string
  team_display_name?: string | null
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

export const getCurrentUser = async (studentId: string): Promise<UserInfo | null> => {
  try {
    // 直接从用户列表中查找当前用户
    const usersList = await getUsers()
    const currentUser = usersList.find(u => u.student_id === studentId)
    return currentUser || null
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

export interface Assignment {
  id: number
  title: string
  description: string | null
  deadline: string | null
  status: string
  file_requirements?: string | null
}

export interface FileInfo {
  file_type: string
  file_path: string
  file_name: string
  uuid_filename?: string
}

export const getFileUrl = (filePath: string): string => {
  const uploadsBase = getUploadsBaseUrl()
  // file_path may already include "uploads/" prefix, strip it to avoid duplication
  const cleanPath = filePath.replace(/^uploads\//, '')
  return `${uploadsBase}/${cleanPath}`
}

export const fetchFileContent = async (filePath: string): Promise<string> => {
  const url = getFileUrl(filePath)
  const response = await axios.get(url)
  return response.data
}

export interface Submission {
  id: number
  assignment_id: number
  submitted_at: string
  status: string
  submission_message: string
  files: FileInfo[]
}

export interface TeamAssignment {
  assignment_id: number
  title: string
  description: string | null
  deadline: string | null
  status: string
  submitted: boolean
  submission: Submission | null
  file_requirements?: string | null
}

export interface TeamAssignmentsResponse {
  success: boolean
  assignments: TeamAssignment[]
}

export interface SubmitResponse {
  success: boolean
  message: string
  submission_id?: number
}

export const getAssignments = async (): Promise<Assignment[]> => {
  try {
    const response = await axios.get<{ success: boolean; assignments: Assignment[] }>(`${baseUrl}/api/v1/assignments/`, {
      headers: { 'X-API-Key': apikey }
    })
    return response.data.assignments || []
  } catch {
    return []
  }
}

export const getTeamAssignments = async (studentId: string): Promise<TeamAssignment[]> => {
  try {
    const response = await axios.get<TeamAssignmentsResponse>(`${baseUrl}/api/v1/teams/${studentId}/assignments`, {
      headers: { 'X-API-Key': apikey }
    })
    return response.data.assignments || []
  } catch {
    return []
  }
}

export const submitAssignment = async (
  rootStudentId: string,  // Changed from teamId: number
  assignmentId: number,
  studentId: string,  // Changed from userId: number
  files: { plan?: File; report?: File; video?: File },
  submissionMessage?: string,
  onOverallProgress?: (progress: number, stage: string) => void
): Promise<SubmitResponse> => {
  try {
    const formData = new FormData()
    formData.append('root_student_id', rootStudentId)  // Changed from 'team_id'
    formData.append('assignment_id', assignmentId.toString())
    formData.append('student_id', studentId)  // Changed from 'user_id'
    if (submissionMessage) formData.append('submission_message', submissionMessage)
    if (files.plan) formData.append('plan', files.plan)
    if (files.report) formData.append('report', files.report)
    if (files.video) formData.append('video', files.video)

    // Calculate total size for overall progress
    const totalSize = (files.plan?.size || 0) + (files.report?.size || 0) + (files.video?.size || 0)
    let uploadedSize = 0

    const response = await axios.post<SubmitResponse>(`${baseUrl}/api/v1/assignments/submit`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        'X-API-Key': apikey,
      },
      onUploadProgress: (progressEvent) => {
        if (!totalSize || !onOverallProgress) return

        const currentLoaded = uploadedSize + progressEvent.loaded
        const overallPercent = Math.round((currentLoaded * 100) / totalSize)

        // Determine stage based on which file is likely uploading
        let stage = '正在上传...'
        if (files.video && (files.plan || files.report)) {
          const planReportSize = (files.plan?.size || 0) + (files.report?.size || 0)
          if (currentLoaded < planReportSize) {
            stage = '正在上传文档...'
          } else {
            stage = '正在上传视频...'
          }
        }

        onOverallProgress(Math.min(overallPercent, 99), stage)
      },
    })

    if (onOverallProgress) {
      onOverallProgress(100, '上传完成！')
    }
    return response.data
  } catch {
    return { success: false, message: '提交失败' }
  }
}

export interface RenameTeamResponse {
  success: boolean
  message: string
  team_name?: string
}

export const renameTeam = async (studentId: string, newName: string): Promise<RenameTeamResponse> => {
  try {
    const response = await apiClient.post<RenameTeamResponse>('/api/v1/teams/rename', {
      student_id: studentId,
      new_team_name: newName,
    })
    return response.data
  } catch {
    return { success: false, message: '修改组名失败' }
  }
}

export interface CreateAssignmentRequest {
  title: string
  description?: string
  deadline?: string
  clear_deadline?: boolean
  status: string
  file_requirements?: string
}

export const createAssignment = async (
  studentId: string,
  data: CreateAssignmentRequest
): Promise<{ success: boolean; message: string; assignment_id?: number }> => {
  try {
    const response = await axios.post<{ success: boolean; message: string; assignment_id?: number }>(
      `${baseUrl}/api/v1/assignments/admin/create?student_id=${studentId}`,
      data,
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    return { success: false, message: e.response?.data?.detail || '创建失败' }
  }
}

export const updateAssignment = async (
  studentId: string,
  assignmentId: number,
  data: Partial<CreateAssignmentRequest>
): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await axios.post<{ success: boolean; message: string }>(
      `${baseUrl}/api/v1/assignments/admin/update/${assignmentId}?student_id=${studentId}`,
      data,
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    return { success: false, message: e.response?.data?.detail || '更新失败' }
  }
}

export const deleteAssignment = async (
  studentId: string,
  assignmentId: number
): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await axios.post<{ success: boolean; message: string }>(
      `${baseUrl}/api/v1/assignments/admin/delete/${assignmentId}?student_id=${studentId}`,
      {},
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    return { success: false, message: e.response?.data?.detail || '删除失败' }
  }
}

export const deleteSubmission = async (
  studentId: string,
  submissionId: number
): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await axios.delete<{ success: boolean; message: string }>(
      `${baseUrl}/api/v1/assignments/submissions/${submissionId}`,
      { params: { student_id: studentId }, headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    return { success: false, message: e.response?.data?.detail || '删除提交失败' }
  }
}

export const deleteSubmissionFile = async (
  studentId: string,
  submissionId: number,
  fileType: string
): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await axios.delete<{ success: boolean; message: string }>(
      `${baseUrl}/api/v1/assignments/submissions/${submissionId}/files/${fileType}`,
      { params: { student_id: studentId }, headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    return { success: false, message: e.response?.data?.detail || '删除文件失败' }
  }
}

export const replaceSubmissionFile = async (
  studentId: string,
  submissionId: number,
  fileType: string,
  file: File
): Promise<{ success: boolean; message: string; file_name?: string }> => {
  try {
    const form = new FormData()
    form.append('student_id', studentId)
    form.append('file', file)
    const response = await axios.post<{ success: boolean; message: string; file_name?: string }>(
      `${baseUrl}/api/v1/assignments/submissions/${submissionId}/files/${fileType}`,
      form,
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    return { success: false, message: e.response?.data?.detail || '替换文件失败' }
  }
}

// ========== 评分维度管理接口 ==========

export interface RatingDimension {
  id: number
  assignment_id: number
  name: string
  key: string
  weight: number
  max_score: number
  sort_order: number
}

export interface RatingDimensionsResponse {
  success: boolean
  dimensions: RatingDimension[]
}

export interface CreateDimensionRequest {
  assignment_id: number
  name: string
  key: string
  weight: number
  max_score: number
  sort_order: number
}

export const getRatingDimensions = async (assignmentId: number): Promise<RatingDimension[]> => {
  try {
    const response = await axios.get<RatingDimensionsResponse>(
      `${baseUrl}/api/v1/ratings/dimensions/${assignmentId}`,
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data.dimensions
  } catch {
    return []
  }
}

export const createRatingDimension = async (data: CreateDimensionRequest): Promise<RatingDimension> => {
  try {
    const response = await axios.post<RatingDimension>(
      `${baseUrl}/api/v1/ratings/dimensions`,
      data,
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    throw new Error(e.response?.data?.detail || '创建维度失败')
  }
}

export const updateRatingDimension = async (dimensionId: number, data: Partial<CreateDimensionRequest>): Promise<RatingDimension> => {
  try {
    const response = await axios.put<RatingDimension>(
      `${baseUrl}/api/v1/ratings/dimensions/${dimensionId}`,
      data,
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    throw new Error(e.response?.data?.detail || '更新维度失败')
  }
}

export const deleteRatingDimension = async (dimensionId: number): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await axios.delete<{ success: boolean; message: string }>(
      `${baseUrl}/api/v1/ratings/dimensions/${dimensionId}`,
      { headers: { 'X-API-Key': apikey } }
    )
    return response.data
  } catch (e: any) {
    return { success: false, message: e.response?.data?.detail || '删除维度失败' }
  }
}
