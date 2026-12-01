/**
 * Two-column sign-up layout: form on the left, artwork panel on the right
 * (hidden on phones). Used by sign up, sign in and password reset.
 * The frame's poster has text baked into it, so the panel is a CSS gradient.
 */
const AuthLayout = ({ kicker, title, lead, children }) => (
  <main className="auth">
    <section className="auth-panel">
      <div className="auth-content">
        {kicker && <p className="auth-kicker">{kicker}</p>}
        <h1 className="auth-title">{title}</h1>
        {lead && <p className="auth-lead">{lead}</p>}
        {children}
      </div>
    </section>
    <div className="auth-art" aria-hidden="true" />
  </main>
);

export default AuthLayout;
