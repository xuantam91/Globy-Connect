export function QrSkeleton({ cards = 1, label, compact = false }) {
  if (compact) return <div role="status" aria-label={label} className="qr-skeleton-line" style={{ width: 160, maxWidth: '100%', height: 18, margin: '4px 0' }}><span className="sr-only">{label}</span></div>;
  return (
    <div role="status" aria-label={label} className="qr-loading-region">
      <span className="sr-only">{label}</span>
      {Array.from({ length: cards }, (_, index) => (
        <div key={index} className="qr-skeleton-card" aria-hidden="true">
          <div className="qr-skeleton-line" style={{ width: '55%' }} />
          <div className="qr-skeleton-line" style={{ width: '85%' }} />
          <div className="qr-skeleton-line" style={{ width: '35%' }} />
        </div>
      ))}
    </div>
  );
}

export function QrLoadError({ message, onRetry }) {
  return (
    <div role="alert" className="qr-load-error">
      <span>{message}</span>
      <button type="button" onClick={onRetry}>Thử lại</button>
    </div>
  );
}
