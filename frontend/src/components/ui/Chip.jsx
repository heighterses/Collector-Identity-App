export const Chip = ({ selected = false, children, ...props }) => (
  <button
    type="button"
    className={`os-chip${selected ? ' os-chip--selected' : ''}`}
    aria-pressed={selected}
    {...props}
  >
    {children}
  </button>
);

/** Single-choice chip row. options: [{ value, label }] */
export const ChipGroup = ({ options, value, onChange, ariaLabel, stretch = false }) => (
  <div className={`os-chip-group${stretch ? ' os-chip-group--stretch' : ''}`} role="group" aria-label={ariaLabel}>
    {options.map((o) => (
      <Chip key={o.value} selected={o.value === value} onClick={() => onChange(o.value)}>
        {o.label}
      </Chip>
    ))}
  </div>
);
