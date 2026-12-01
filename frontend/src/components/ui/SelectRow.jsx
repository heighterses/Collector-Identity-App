/**
 * A selectable list row (persona, intent). Wrap single-choice rows in an
 * element with role="radiogroup"; set `multiple` for checkbox behaviour.
 */
const SelectRow = ({
  title,
  description,
  selected = false,
  multiple = false,
  selectedText = 'Selected',
  idleText = multiple ? 'Select' : 'Choose',
  onSelect,
  disabled = false,
}) => (
  <button
    type="button"
    role={multiple ? 'checkbox' : 'radio'}
    aria-checked={selected}
    disabled={disabled}
    className={`os-select-row${selected ? ' os-select-row--selected' : ''}`}
    onClick={onSelect}
  >
    <span className="os-select-row-dot" aria-hidden="true" />
    <span className="os-select-row-title">{title}</span>
    {description && <span className="os-select-row-text">{description}</span>}
    <span className="os-select-row-state" aria-hidden="true">{selected ? selectedText : idleText}</span>
  </button>
);

export default SelectRow;
