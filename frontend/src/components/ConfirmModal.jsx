import { useEffect, useRef } from 'react';
import { Button } from './ui/index.js';

/**
 * ConfirmModal — OSCILL confirmation dialog (square-cornered, hairline border,
 * white/danger primary + outline secondary buttons, ESC + focus trap).
 */
const ConfirmModal = ({
  isOpen,
  title = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  danger = true,
}) => {
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);

  // Focus Cancel by default so destructive actions cannot be triggered accidentally.
  useEffect(() => {
    if (isOpen && cancelBtnRef.current) {
      cancelBtnRef.current.focus();
    }
  }, [isOpen]);

  // ESC closes the modal; Tab traps focus between Cancel and Confirm.
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Tab') {
        const els = [cancelBtnRef.current, confirmBtnRef.current].filter(Boolean);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first) { e.preventDefault(); last.focus(); }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="os-modal-backdrop"
      data-lenis-prevent
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-message"
    >
      <div
        className={`os-modal${danger ? ' os-modal--danger' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="os-modal-head">
          <p className="os-modal-kicker">{danger ? 'Permanent action' : 'Confirmation'}</p>
          <h3 className="os-modal-title" id="confirm-modal-title">{title}</h3>
        </div>

        <div className="os-modal-body">
          <p className="os-modal-message" id="confirm-modal-message">{message}</p>
        </div>

        <div className="os-modal-foot">
          <Button ref={cancelBtnRef} variant="outline" size="sm" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button ref={confirmBtnRef} variant={danger ? 'danger' : 'primary'} size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmModal;
