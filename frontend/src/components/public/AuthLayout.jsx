import authPoster from '../../assets/images/auth-poster.webp';

/**
 * Two-column sign-up layout: form on the left, framed OSCILL poster panel on
 * the right (hidden on phones). Used by sign up, sign in and password reset.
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
    <div className="auth-art" aria-hidden="true">
      <img src={authPoster} alt="" />
    </div>
  </main>
);

export default AuthLayout;
