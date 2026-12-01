import { useId } from 'react';

const FieldShell = ({ id, title, optional, hint, error, children }) => (
  <div className={`os-field${error ? ' os-field--error' : ''}`}>
    {title && (
      <label className="os-field-title" htmlFor={id}>
        {title}{optional && ' · Optional'}
      </label>
    )}
    {children}
    {hint && !error && <span className="os-field-hint" id={`${id}-note`}>{hint}</span>}
    {error && <span className="os-field-hint" id={`${id}-note`} role="alert">{error}</span>}
  </div>
);

const useControl = (idProp, hint, error) => {
  const generated = useId();
  const id = idProp || generated;
  return {
    id,
    aria: {
      id,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': hint || error ? `${id}-note` : undefined,
    },
  };
};

export const Field = ({ id, title, optional, hint, error, type = 'text', ...props }) => {
  const control = useControl(id, hint, error);
  return (
    <FieldShell {...{ title, optional, hint, error }} id={control.id}>
      <input className="os-input" type={type} {...control.aria} {...props} />
    </FieldShell>
  );
};

export const TextareaField = ({ id, title, optional, hint, error, rows = 4, ...props }) => {
  const control = useControl(id, hint, error);
  return (
    <FieldShell {...{ title, optional, hint, error }} id={control.id}>
      <textarea className="os-input os-input--area" rows={rows} {...control.aria} {...props} />
    </FieldShell>
  );
};

export const SelectField = ({ id, title, optional, hint, error, options = [], ...props }) => {
  const control = useControl(id, hint, error);
  return (
    <FieldShell {...{ title, optional, hint, error }} id={control.id}>
      <select className="os-input os-input--select" {...control.aria} {...props}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </FieldShell>
  );
};
