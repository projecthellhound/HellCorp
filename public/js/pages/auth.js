/* Sign in / Register / Staff SSO / password reset */
function authPanel(tab, next) {
  return html`
  <div class="auth">
    <div class="auth-brand">
      <div class="bg">HC</div>
      <div class="eyebrow">SECURE ACCESS</div>
      <h1 class="big" style="font-size:clamp(64px,7vw,112px)"><span class="glitch" data-t="WELCOME">WELCOME</span><br><span class="r">BACK.</span></h1>
      <p class="lead mt24">Sign in to manage orders, messages, your wallet and vendor tools.</p>
      <div class="auth-points"><div>Escrow-backed orders</div><div>Verified vendors only</div><div>Staff and partner single sign-on</div></div>
    </div>
    <div class="auth-side"><div class="auth-card">
      <div class="tabs" role="tablist">
        <button class="tab${tab === 'login' ? ' on' : ''}" data-action="auth-tab" data-tab="login">Sign in</button>
        <button class="tab${tab === 'register' ? ' on' : ''}" data-action="auth-tab" data-tab="register">Register</button>
        <button class="tab${tab === 'sso' ? ' on' : ''}" data-action="auth-tab" data-tab="sso">Staff SSO</button>
      </div>

      <div data-panel="login" ${tab === 'login' ? '' : raw('hidden')}>
        <div class="alert" id="login-msg" style="display:none"></div>
        <form data-form="login" autocomplete="on">
          <input type="hidden" name="next" value="${next}">
          <div class="field"><label for="l-user">Username</label><input class="input" id="l-user" name="username" autocomplete="username" placeholder="your username" required></div>
          <div class="field"><label for="l-pass">Password</label><input class="input" id="l-pass" type="password" name="password" autocomplete="current-password" placeholder="••••••••" required></div>
          <button class="btn btn-red btn-block" type="submit">Sign in</button>
        </form>
        <div class="auth-links"><a href="#" data-action="forgot">Forgot password?</a><a href="#" data-action="auth-tab" data-tab="register">Create an account</a></div>
      </div>

      <div data-panel="register" ${tab === 'register' ? '' : raw('hidden')}>
        <div class="alert" id="reg-msg" style="display:none"></div>
        <form data-form="register">
          <div class="field"><label for="r-user">Username</label><input class="input" id="r-user" name="username" autocomplete="username" required></div>
          <div class="field"><label for="r-nick">Display name</label><input class="input" id="r-nick" name="nickname" placeholder="shown to other members"></div>
          <div class="field"><label for="r-mail">Email</label><input class="input" id="r-mail" type="email" name="email" autocomplete="email" required></div>
          <div class="field"><label for="r-pass">Password</label><input class="input" id="r-pass" type="password" name="password" autocomplete="new-password" required><div class="hint">Use at least 8 characters.</div></div>
          <button class="btn btn-red btn-block" type="submit">Create account</button>
        </form>
      </div>

      <div data-panel="sso" ${tab === 'sso' ? '' : raw('hidden')}>
        <div class="alert info">HellCorp employees and vendors’ staff sign in with their directory account.</div>
        <div class="alert" id="sso-msg" style="display:none"></div>
        <form data-form="sso">
          <div class="field"><label for="s-user">Directory username</label><input class="input" id="s-user" name="username" placeholder="e.g. jsmith" required></div>
          <div class="field"><label for="s-pass">Directory password</label><input class="input" id="s-pass" type="password" name="password" required></div>
          <button class="btn btn-red btn-block" type="submit">Continue with SSO</button>
        </form>
      </div>
    </div></div>
  </div>`;
}
page('/login', {}, async ({ query }) => {
  if (App.user) return nav('/dashboard');
  return { title: 'Sign in', html: authPanel(query.get('tab') || 'login', query.get('next') || '') };
});
page('/register', {}, async () => nav('/login?tab=register'));

act('auth-tab', (el) => {
  const tab = el.dataset.tab;
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
  $$('.auth-card .tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
});
form('login', async (f, v) => {
  const msg = $('#login-msg');
  const r = await api('/login', { method: 'POST', body: { username: v.username, password: v.password } });
  if (!r.success) return showAlert(msg, r);
  setSession(r.user, r.token); await refreshCart(); toast('Welcome back, ' + r.user.username, 'ok');
  nav(safeNext(v.next));
});
form('register', async (f, v) => {
  const msg = $('#reg-msg');
  const r = await api('/register', { method: 'POST', body: { username: v.username, email: v.email, password: v.password, nickname: v.nickname || v.username } });
  showAlert(msg, r, 'Account created. You can sign in now.');
  if (r.success) { $('#l-user').value = v.username; setTimeout(() => $('[data-action=auth-tab][data-tab=login]').click(), 900); }
});
form('sso', async (f, v) => {
  const msg = $('#sso-msg');
  const r = await api('/admin/ldap-login', { method: 'POST', body: { username: v.username, password: v.password } });
  if (!r.success) return showAlert(msg, r);
  setSession({ id: 0, username: r.user.uid || r.user.cn, role: 'admin', email: r.user.mail, sso: true });
  toast('Signed in via SSO as ' + (r.user.cn || r.user.uid), 'ok'); nav('/admin');
});
act('forgot', () => {
  openModal('Reset your password', html`
    <p class="muted mb24">Enter the email address on your account. If it exists, we send a link that is valid for one hour.</p>
    <div class="alert" id="fg-msg" style="display:none"></div>
    <form data-form="forgot"><div class="field"><label for="fg-mail">Email</label><input class="input" id="fg-mail" name="email" type="text" placeholder="you@example.com" required></div>
    <button class="btn btn-red btn-block" type="submit">Send reset link</button></form>`);
});
form('forgot', async (f, v) => {
  const r = await api('/reset-password', { method: 'POST', body: { email: v.email } });
  showAlert($('#fg-msg'), r, 'If an account exists with that email, a reset link has been sent.');
});
