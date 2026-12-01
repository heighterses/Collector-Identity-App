/** On/off switch. `ariaLabel` is required because the control has no text. */
const Toggle = ({ checked, onChange, ariaLabel, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    className="os-toggle"
    onClick={() => onChange(!checked)}
  >
    <span className="os-toggle-knob" />
  </button>
);

export default Toggle;
