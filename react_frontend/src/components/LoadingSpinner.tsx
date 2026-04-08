import './LoadingSpinner.css'

interface LoadingSpinnerProps {
  text?: string
}

const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ text = '加载中...' }) => {
  return (
    <div className="loading-spinner-wrapper">
      <div className="loading-spinner-container">
        <div className="loading-spinner">
          <div className="spinner-ring"></div>
          <div className="spinner-ring"></div>
          <div className="spinner-ring"></div>
        </div>
        <p className="loading-text">{text}</p>
      </div>
    </div>
  )
}

export default LoadingSpinner
