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

/** `trailing` renders a control inside the box, e.g. a show-password button. */
export const Field = ({ id, title, optional, hint, error, trailing, type = 'text', ...props }) => {
  const control = useControl(id, hint, error);
  const input = <input className="os-input" type={type} {...control.aria} {...props} />;
  return (
    <FieldShell {...{ title, optional, hint, error }} id={control.id}>
      {trailing ? (
        <div className="os-input-wrap">{input}<span className="os-input-trailing">{trailing}</span></div>
      ) : input}
    </FieldShell>
  );
};

export const TextareaField = ({ id, title, optional, hint, error, rows = 4, ...props }) => {
  const control = useControl(id, hint, error);
  return (
    <FieldShell {...{ title, optional, hint, error }} id={control.id}>
      <textarea className="os-input os-input--area" data-lenis-prevent rows={rows} {...control.aria} {...props} />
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
