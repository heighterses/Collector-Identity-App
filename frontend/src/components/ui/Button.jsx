/**
 * variant: 'primary' (solid white) | 'outline' | 'accent' (gold) | 'text' | 'danger'
 * size:    'md' | 'sm'
 * block:   full width
 * arrow:   trailing arrow, pushed to the right edge on block buttons
 */
const Button = ({
  variant = 'primary',
  size = 'md',
  block = false,
  arrow = false,
  type = 'button',
  className = '',
  children,
  ...props
}) => (
  <button
    type={type}
    className={[
      'os-btn',
      `os-btn--${variant}`,
      size === 'sm' && 'os-btn--sm',
      block && 'os-btn--block',
      className,
    ].filter(Boolean).join(' ')}
    {...props}
  >
    <span>{children}</span>
    {arrow && <span className="os-btn-arrow" aria-hidden="true">→</span>}
  </button>
);

export default Button;
