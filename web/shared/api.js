// Shared helper for calling the CareConnect API from any page. Shared file: ask the project lead before changing.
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
  // Keep the clinician and patient sessions independent in separate tabs.
  const KEY = location.pathname.startsWith('/doctor/')
    ? 'careconnect.doctor.login'
    : 'careconnect.login';

  function getLogin() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || null;
    } catch {
      return null;
    }
  }
  function saveLogin(token, user) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ token, user }));
    } catch {
      /* ignore */
    }
  }
  function logout() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }

  async function api(method, path, body) {
    if (MOCK) return window.CC_MOCK.handle(method, path, body);
    const login = getLogin();
    const res = await fetch('/api' + path, {
      method,
      signal:
        typeof AbortSignal.timeout === 'function' &&
        (method === 'GET' || path === '/emergencies/sos')
          ? AbortSignal.timeout(10000)
          : undefined,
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

  window.CC = { api, getLogin, saveLogin, logout, MOCK };
})();
