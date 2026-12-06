// Local network IPv4 addresses (for phone / tablet on same Wi‑Fi).
const os = require('os');

function lanIPv4() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name] || []) {
      const v4 = iface.family === 'IPv4' || iface.family === 4;
      if (v4 && !iface.internal) out.push({ name, address: iface.address });
    }
  }
  return out;
}

module.exports = { lanIPv4 };