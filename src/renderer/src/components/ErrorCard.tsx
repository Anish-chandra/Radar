import type { SerializedError } from '@shared/types'

export default function ErrorCard({
  error,
  onRetry
}: {
  error: SerializedError
  onRetry?: () => void
}): React.JSX.Element {
  return (
    <div className="error-card">
      <div className="ec-body">
        <div className="ec-title">
          {error.code.replace(/_/g, ' ')}
          {error.provider ? ` · ${error.provider}` : ''}
          {error.status ? ` · HTTP ${error.status}` : ''}
        </div>
        <div>{error.message}</div>
        {error.hint && <div className="ec-hint">{error.hint}</div>}
      </div>
      {onRetry && error.retryable && (
        <button className="primary" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  )
}
