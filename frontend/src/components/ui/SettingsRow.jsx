/**
 * Settings list row. `action` is any control (Toggle, text Button, select).
 * `children` renders below the row, e.g. an expanded password form.
 */
const SettingsRow = ({ title, description, action, danger = false, children }) => (
  <div className={`os-setting${danger ? ' os-setting--danger' : ''}`}>
    <div className="os-setting-main">
      <div className="os-setting-info">
        <h3 className="os-setting-title">{title}</h3>
        {description && <p className="os-setting-text">{description}</p>}
      </div>
      {action && <div className="os-setting-action">{action}</div>}
    </div>
    {children && <div className="os-setting-extra">{children}</div>}
  </div>
);

export default SettingsRow;
