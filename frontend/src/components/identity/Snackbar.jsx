import { useEffect, useState } from 'react';
import { useTimeAgo } from '../../utils/time.js';
import { Button } from '../ui/index.js';

function Snackbar({ message, timestamp, onClose, onAction, actionLabel }) {
  const [visible, setVisible] = useState(false);
  const timeAgo = useTimeAgo(timestamp);

  useEffect(() => {
    const showTimer = setTimeout(() => setVisible(true), 10);
    const hideTimer = setTimeout(() => {
      setVisible(false);
      setTimeout(onClose, 260);
    }, 3200);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [onClose]);

  const handleClose = () => {
    setVisible(false);
    setTimeout(onClose, 260);
  };

  return (
    <div
      className={`os-snackbar${visible ? ' os-snackbar--visible' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="os-snackbar-dot" aria-hidden="true" />
      <div className="os-snackbar-body">
        <span className="os-snackbar-msg">{message}</span>
        {timestamp && <span className="os-snackbar-time">{timeAgo}</span>}
      </div>
      {onAction && actionLabel && (
        <Button variant="text" size="sm" onClick={onAction}>{actionLabel}</Button>
      )}
      <button
        type="button"
        className="os-snackbar-close"
        onClick={handleClose}
        aria-label="Dismiss notification"
      >
        ×
      </button>
    </div>
  );
}

export default Snackbar;
