import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useEffect, useState } from 'react'
import { getFileUrl, fetchFileContent } from '../services/api'
import './ContentViewer.css'

interface ContentViewerProps {
  filePath: string
  fileName: string
  fileType: string
}

export default function ContentViewer({ filePath, fileName, fileType }: ContentViewerProps) {
  const [content, setContent] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const isText = ['plan', 'report'].includes(fileType)
    if (!isText) return

    setLoading(true)
    setError(null)
    fetchFileContent(filePath)
      .then(setContent)
      .catch(() => setError('无法加载文件内容'))
      .finally(() => setLoading(false))
  }, [filePath, fileType])

  const isMarkdown = fileName.endsWith('.md') || fileName.endsWith('.markdown')
  const isText = ['plan', 'report'].includes(fileType)

  if (!isText) return null

  if (loading) return <div className="content-viewer-loading">加载中...</div>
  if (error) return <div className="content-viewer-error">{error}</div>

  return (
    <div className="content-viewer">
      {isMarkdown ? (
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
      ) : (
        <pre className="content-viewer-plain">{content}</pre>
      )}
    </div>
  )
}
