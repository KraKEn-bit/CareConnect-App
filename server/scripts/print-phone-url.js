// Print patient app URL for your phone (run from server/: npm run phone-url).
const { lanIPv4 } = require('../src/lan');

const port = Number(process.env.PORT) || 3000;
const lan = lanIPv4();

console.log('');
console.log('CareConnect — phone + laptop demo');
console.log('================================');
console.log(`Doctor (this laptop):  http://localhost:${port}/doctor/`);
console.log(`         sign in:       doctor@demo.com / demo123`);
console.log('');
if (!lan.length) {
  console.log('No Wi‑Fi IPv4 found. Connect to Wi‑Fi, then run again.');
} else {
  console.log('Patient (on your phone browser — same Wi‑Fi):');
  for (const { name, address } of lan) {
    console.log(`  [${name}]  http://${address}:${port}/patient/`);
  }
  console.log(`         sign in:       patient@demo.com / demo123`);
}
console.log('');
console.log(`Setup page: http://localhost:${port}/demo.html`);
console.log('');