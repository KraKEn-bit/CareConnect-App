// Fake API answers that follow docs/API.md, so the web pages work before the backend is ready.
// Shared file. Used only when the page URL has ?mock=1. All data is synthetic.
(function () {
  const now = Date.now();
  const hoursAgo = (h) => new Date(now - h * 3600e3).toISOString();
  function flagFor(spo2) {
    if (spo2 < 92) return { level: 'red', reason: 'SpO2 below 92%' };
    if (spo2 < 95) return { level: 'yellow', reason: 'SpO2 slightly low' };
    return { level: 'green', reason: 'SpO2 in normal range' };
  }
  function history(base, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const spo2 = Math.max(85, Math.min(100, Math.round(base + Math.sin(i) * 2 - (i < 3 ? 0 : 0))));
      out.push({ id: 1000 + i, type: 'spo2', spo2, pulse: 70 + (i % 7) * 3, measured_at: hoursAgo(i * 12),
        source: i % 3 ? 'manual' : 'photo', flag: flagFor(spo2) });
    }
    return out;
  }
  const patients = [
    { id: 3, name: 'Rahim Uddin', age: 62, readings: history(90, 20) },
    { id: 4, name: 'Fatema Begum', age: 55, readings: history(93.5, 20) },
    { id: 5, name: 'Karim Ali', age: 70, readings: history(97, 20) },
    { id: 6, name: 'Nasrin Akter', age: 48, readings: history(98, 20) },
  ];
  const myReadings = history(97, 14);
  const order = { red: 0, yellow: 1, green: 2 };

  async function handle(method, path, body) {
    await new Promise((r) => setTimeout(r, 200));
    const [url, qs] = path.split('?');
    if (method === 'POST' && url === '/auth/login') {
      const isDoctor = (body.email || '').startsWith('doctor');
      return { token: 'mock-token', user: isDoctor
        ? { id: 1, name: 'Dr. Hasan', role: 'doctor' }
        : { id: 2, name: 'Demo Patient', role: 'patient' } };
    }
    if (method === 'GET' && url === '/auth/me') return { id: 1, name: 'Dr. Hasan', role: 'doctor' };
    if (method === 'GET' && url === '/doctor/patients') {
      return patients.map((p) => ({ id: p.id, name: p.name, age: p.age,
        latest: { spo2: p.readings[0].spo2, pulse: p.readings[0].pulse, measured_at: p.readings[0].measured_at, source: p.readings[0].source },
        flag: p.readings[0].flag })).sort((a, b) => order[a.flag.level] - order[b.flag.level]);
    }
    const m = url.match(/^\/doctor\/patients\/(\d+)\/readings$/);
    if (method === 'GET' && m) {
      const p = patients.find((x) => x.id === Number(m[1]));
      if (!p) throw Object.assign(new Error('Not found'), { status: 404 });
      return { patient: { id: p.id, name: p.name, age: p.age }, readings: p.readings };
    }
    if (method === 'GET' && url === '/readings/mine') return myReadings;
    if (method === 'POST' && url === '/readings') {
      const r = { id: Date.now(), type: 'spo2', spo2: body.spo2, pulse: body.pulse,
        measured_at: body.measured_at || new Date().toISOString(), source: body.source || 'manual', flag: flagFor(body.spo2) };
      myReadings.unshift(r);
      return r;
    }
    throw Object.assign(new Error('Mock: no answer for ' + method + ' ' + path + (qs ? '?' + qs : '')), { status: 404 });
  }
  window.CC_MOCK = { handle };
})();
