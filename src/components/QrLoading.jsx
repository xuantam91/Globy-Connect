import { RefreshCw } from 'lucide-react';

export function QrLoadingNotice({ label }) {
  return (
    <div role="status" aria-label={label} className="qr-loading-notice">
      <RefreshCw size={16} aria-hidden="true" />
      <span>{label}…</span>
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
