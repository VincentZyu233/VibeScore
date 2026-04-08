import React, { useState } from 'react'
import FileUpload from '../components/FileUpload'
import './AssignmentSubmit.css'

const AssignmentSubmit: React.FC = () => {
  const [currentTeamId] = useState(1) // 临时团队ID，实际应从用户信息获取
  const [currentAssignmentId] = useState(1) // 临时作业ID，实际应从路由参数获取

  const handleUploadComplete = (submissionId: number) => {
    console.log('作业提交成功，提交ID:', submissionId)
    // 可以在这里添加跳转到提交记录页面或其他操作
  }

  return (
    <div className="assignment-submit">
      <div className="page-header">
        <h1>📝 作业提交</h1>
        <p>请按照课堂派要求提交完整的作业文件</p>
      </div>

      <div className="assignment-info">
        <h2>📋 作业要求</h2>
        <div className="requirements">
          <div className="requirement-item">
            <span className="requirement-icon">👥</span>
            <div>
              <strong>小组规模</strong>
              <p>4-6人一组</p>
            </div>
          </div>
          <div className="requirement-item">
            <span className="requirement-icon">📋</span>
            <div>
              <strong>调查计划</strong>
              <p>针对校园或社会热点问题制定采访稿</p>
            </div>
          </div>
          <div className="requirement-item">
            <span className="requirement-icon">🎥</span>
            <div>
              <strong>视频制作</strong>
              <p>拍摄视频，剪辑，后面汇报（不超过3分钟）</p>
            </div>
          </div>
          <div className="requirement-item">
            <span className="requirement-icon">📄</span>
            <div>
              <strong>总结报告</strong>
              <p>调查后总结分析报告</p>
            </div>
          </div>
        </div>
      </div>

      <div className="file-requirements">
        <h3>📊 文件提交要求</h3>
        <div className="requirements-grid">
          <div className="file-requirement">
            <div className="file-icon">📋</div>
            <div className="file-details">
              <h4>调查计划</h4>
              <ul>
                <li>格式：.txt, .md, .markdown</li>
                <li>大小：不超过10MB</li>
                <li>内容：采访稿、调查计划</li>
              </ul>
            </div>
          </div>
          <div className="file-requirement">
            <div className="file-icon">📄</div>
            <div className="file-details">
              <h4>总结报告</h4>
              <ul>
                <li>格式：.txt, .md, .markdown</li>
                <li>大小：不超过10MB</li>
                <li>内容：调查后分析总结</li>
              </ul>
            </div>
          </div>
          <div className="file-requirement">
            <div className="file-icon">🎥</div>
            <div className="file-details">
              <h4>调查视频</h4>
              <ul>
                <li>格式：.mp4, .avi, .mov, .mkv</li>
                <li>大小：不超过500MB</li>
                <li>时长：2-10分钟</li>
                <li>内容：剪辑后的采访视频</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <FileUpload 
        teamId={currentTeamId}
        assignmentId={currentAssignmentId}
        onUploadComplete={handleUploadComplete}
      />

      <div className="submission-tips">
        <h3>💡 提交提示</h3>
        <ul>
          <li>请确保所有文件都符合格式和大小要求</li>
          <li>视频文件会自动验证时长，不符合要求的视频将无法提交</li>
          <li>提交后可以在"我的作业"页面查看提交记录</li>
          <li>如需修改，可以在截止时间前重新提交</li>
        </ul>
      </div>
    </div>
  )
}

export default AssignmentSubmit