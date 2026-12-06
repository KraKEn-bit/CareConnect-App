// Starts the server. Shared file: ask the project lead before changing.
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const app = require('./app');
const { lanIPv4 } = require('./lan');

const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => {
  const lan = lanIPv4();
  console.log('');
  console.log('CareConnect running');
  console.log('===================');
  console.log(`  Doctor (laptop):  http://localhost:${port}/doctor/`);
  console.log(`  Setup helper:     http://localhost:${port}/demo.html`);
  console.log('');
  if (lan.length) {
    console.log('  Patient (phone — same Wi-Fi, open in mobile browser):');
    for (const { name, address } of lan) {
      console.log(`    [${name}]  http://${address}:${port}/patient/`);
    }
  } else {
    console.log('  Patient (phone): connect this PC to Wi-Fi, restart dev, or run: npm run phone-url');
  }
  console.log('');
  console.log('  Demo logins: doctor@demo.com / patient@demo.com  password: demo123');
  console.log('  If the phone cannot reach the server, see scripts/allow-careconnect-firewall.ps1');
  console.log('');
});