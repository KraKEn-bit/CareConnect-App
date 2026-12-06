// Shared helper for calling the CareConnect API from any page. Shared file: ask the project lead before changing.
//
// Doctor and patient apps keep separate sessions so two tabs (doctor + patient) do not overwrite each other.
//
// Usage:
//   <script src="/shared/mock-data.js"></script>
//   <script src="/shared/api.js"></script>
//   const { token, user } = await CC.api('POST', '/auth/login', { email, password });
//   CC.saveLogin(token, user);
//   const patients = await CC.api('GET', '/doctor/patients');
//
// Add ?mock=1 to the page URL to use fake data (no server needed).
(function () {
  const MOCK = new URLSearchParams(location.search).has('mock');
  const APP = location.pathname.includes('/doctor/') ? 'doctor' : 'patient';
  const KEY = `careconnect.${APP}.login`;
  const LEGACY_KEY = 'careconnect.login';

  function getLogin() {
    try {
      let raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
      const leg = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
      if (leg && leg.user) {
        const role = leg.user.role;
        if ((APP === 'doctor' && role === 'doctor') || (APP === 'patient' && role === 'patient')) {
          saveLogin(leg.token, leg.user);
          return leg;
        }
      }
      return null;
    } catch { return null; }
  }
  function saveLogin(token, user) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ token, user }));
      localStorage.removeItem(LEGACY_KEY);
    } catch { /* ignore */ }
  }
  function logout() {
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(LEGACY_KEY);
    } catch { /* ignore */ }
  }

  async function api(method, path, body) {
    if (MOCK) return window.CC_MOCK.handle(method, path, body);
    const login = getLogin();
    const res = await fetch('/api' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(login ? { Authorization: 'Bearer ' + login.token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Request failed (' + res.status + ')');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  window.CC = { api, getLogin, saveLogin, logout, MOCK, APP };
})();