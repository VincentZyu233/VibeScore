import { useRef, useState } from 'react'
import { getFileUrl } from '../services/api'
import './VideoPlayer.css'

interface VideoPlayerProps {
  filePath: string
  fileName: string
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export default function VideoPlayer({ filePath, fileName }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playbackRate, setPlaybackRate] = useState(1)
  const videoUrl = getFileUrl(filePath)

  const handleSpeedChange = (speed: number) => {
    setPlaybackRate(speed)
    if (videoRef.current) {
      videoRef.current.playbackRate = speed
    }
  }

  return (
    <div className="video-player">
      <video
        ref={videoRef}
        src={videoUrl}
        controls
        className="video-player-video"
        preload="metadata"
      >
        你的浏览器不支持视频播放
      </video>
      <div className="video-player-controls">
        <div className="speed-control">
          <span className="speed-label">倍速：</span>
          {SPEED_OPTIONS.map(speed => (
            <button
              key={speed}
              className={`speed-btn ${playbackRate === speed ? 'active' : ''}`}
              onClick={() => handleSpeedChange(speed)}
            >
              {speed}x
            </button>
          ))}
        </div>
        <div className="video-filename">{fileName}</div>
      </div>
    </div>
  )
}
