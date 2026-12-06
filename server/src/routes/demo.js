// Demo helper: URLs for laptop (doctor) + phone (patient) on the same Wi‑Fi.
const express = require('express');
const { lanIPv4 } = require('../lan');

const router = express.Router();

router.get('/urls', (req, res) => {
  const port = Number(process.env.PORT) || 3000;
  const lan = lanIPv4();
  res.json({
    port,
    doctor_laptop: `http://localhost:${port}/doctor/`,
    patient_phone: lan.map(({ address }) => `http://${address}:${port}/patient/`),
    patient_health_check: lan.map(({ address }) => `http://${address}:${port}/api/health`),
    lan_ips: lan,
    accounts: {
      doctor: { email: 'doctor@demo.com', password: 'demo123' },
      patient: { email: 'patient@demo.com', password: 'demo123', note: 'Rahim Uddin' },
    },
    tips: [
      'Phone and laptop must use the same Wi‑Fi (not guest network).',
      'Sign in separately on each device; sessions do not overwrite each other.',
      'If the phone cannot connect, allow Node.js through Windows Firewall (see scripts/allow-careconnect-firewall.ps1).',
    ],
  });
});

module.exports = { path: '/demo', router };