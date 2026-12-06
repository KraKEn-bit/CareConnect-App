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
      const spo2 = Math.max(85, Math.min(100, Math.round(base + Math.sin(i) * 2)));
      const level = flagFor(spo2).level;
      out.push({
        id: 1000 + i, type: 'spo2', spo2, pulse: 70 + (i % 7) * 3, measured_at: hoursAgo(i * 12),
        source: i % 3 ? 'manual' : 'photo', flag: flagFor(spo2),
        reviewed_at: level === 'green' ? hoursAgo(i * 12 - 2) : null,
        reviewed_by: level === 'green' ? 'Dr. Hasan' : null,
      });
    }
    return out;
  }
  const patients = [
    { id: 1, name: 'Rahim Uddin', age: 62, readings: history(90, 20) },
    { id: 2, name: 'Farida Begum', age: 58, readings: history(93.5, 20) },
    { id: 3, name: 'Karim Ahmed', age: 70, readings: history(97, 20) },
    { id: 4, name: 'Nusrat Jahan', age: 48, readings: history(98, 20) },
  ];
  const myReadings = history(97, 14);
  const order = { red: 0, yellow: 1, green: 2 };
  const notesByPatient = new Map();

  function findPatient(id) {
    const n = Number(id);
    return patients.find((x) => x.id === n) || null;
  }

  function mockAttention(p) {
    const latest = p.readings[0];
    const spo2 = latest.spo2;
    const flag = latest.flag;
    const reasons = [];
    let level = flag.level;
    if (flag.level !== 'green') reasons.push(`Latest SpO₂ ${spo2}% (${flag.level === 'red' ? 'below 92%' : 'slightly low'})`);
    const unreviewed = p.readings.filter((r) => !r.reviewed_at && r.flag.level !== 'green').length;
    return {
      level,
      reasons: reasons.length ? reasons : (level === 'green' ? [] : ['Recent readings need review']),
      needs_action: level !== 'green' && unreviewed > 0,
      unreviewed,
      trend: { direction: spo2 < 95 ? 'falling' : 'stable', change: spo2 < 95 ? -4 : 0, readings: 6, message: spo2 < 95 ? 'Falling over recent readings' : 'Steady' },
      baseline: { usual: Math.max(...p.readings.slice(0, 6).map((r) => r.spo2)), difference: -3, below_usual: spo2 < 95 },
    };
  }

  async function handle(method, path, body) {
    await new Promise((r) => setTimeout(r, 120));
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
        flag: p.readings[0].flag,
        attention: mockAttention(p) })).sort((a, b) => order[a.flag.level] - order[b.flag.level]);
    }
    if (method === 'GET' && url === '/doctor/alerts') {
      const order = { red: 0, yellow: 1, green: 2 };
      const alerts = [];
      patients.forEach((p) => {
        p.readings.forEach((r) => {
          if (!r.reviewed_at && r.flag.level !== 'green') {
            alerts.push({
              id: r.id, patient: { id: p.id, name: p.name }, spo2: r.spo2, pulse: r.pulse,
              measured_at: r.measured_at, received_at: r.measured_at, source: r.source, flag: r.flag,
            });
          }
        });
      });
      alerts.sort((a, b) => {
        const la = order[a.flag.level] ?? 1;
        const lb = order[b.flag.level] ?? 1;
        if (la !== lb) return la - lb;
        if (a.spo2 !== b.spo2) return a.spo2 - b.spo2;
        return new Date(b.received_at).getTime() - new Date(a.received_at).getTime() || b.id - a.id;
      });
      return alerts;
    }
    const readingsMatch = url.match(/^\/doctor\/patients\/(\d+)\/readings$/);
    if (method === 'GET' && readingsMatch) {
      const p = findPatient(readingsMatch[1]);
      if (!p) throw Object.assign(new Error('Patient not found'), { status: 404 });
      return {
        patient: { id: p.id, name: p.name, age: p.age },
        profile: { sex: 'male', phone: '01000000000', emergency_contact: '01000000100' },
        attention: mockAttention(p),
        readings: p.readings,
      };
    }
    const notesMatch = url.match(/^\/doctor\/patients\/(\d+)\/notes$/);
    if (method === 'GET' && notesMatch) {
      return notesByPatient.get(Number(notesMatch[1])) || [];
    }
    if (method === 'POST' && notesMatch) {
      const pid = Number(notesMatch[1]);
      const list = notesByPatient.get(pid) || [];
      const n = { message: body.message, doctor: 'Dr. Hasan', created_at: new Date().toISOString(), read_at: null };
      list.unshift(n);
      notesByPatient.set(pid, list);
      const p = findPatient(pid);
      if (p) p.readings.forEach((r) => { if (!r.reviewed_at) { r.reviewed_at = new Date().toISOString(); r.reviewed_by = 'Dr. Hasan'; } });
      return n;
    }
    const reviewPatient = url.match(/^\/doctor\/patients\/(\d+)\/review$/);
    if (method === 'POST' && reviewPatient) {
      const p = findPatient(reviewPatient[1]);
      let reviewed = 0;
      if (p) {
        p.readings.forEach((r) => {
          if (!r.reviewed_at) { r.reviewed_at = new Date().toISOString(); r.reviewed_by = 'Dr. Hasan'; reviewed++; }
        });
      }
      return { reviewed };
    }
    const reviewOne = url.match(/^\/doctor\/readings\/(\d+)\/review$/);
    if (method === 'POST' && reviewOne) {
      const id = Number(reviewOne[1]);
      for (const p of patients) {
        const r = p.readings.find((x) => x.id === id);
        if (r) {
          r.reviewed_at = new Date().toISOString();
          r.reviewed_by = 'Dr. Hasan';
          return r;
        }
      }
      throw Object.assign(new Error('Reading not found'), { status: 404 });
    }
    if (method === 'GET' && url === '/readings/mine') return myReadings;
    if (method === 'GET' && url === '/patient/summary') {
      return { doctor: { name: 'Dr. Hasan', specialty: 'Internal Medicine' }, attention: { trend: { direction: 'stable' } } };
    }
    if (method === 'GET' && url === '/patient/notes') return [];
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