// Builds the Express app. Shared file: ask the project lead before changing.
//
// Every file in src/routes/ is loaded AUTOMATICALLY. A route file exports:
//   module.exports = { path: '/readings', router };
// and is mounted at /api + path. So adding an endpoint never means editing this file.
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const routesDir = path.join(__dirname, 'routes');
for (const file of fs.readdirSync(routesDir).filter((f) => f.endsWith('.js')).sort()) {
  const mod = require(path.join(routesDir, file));
  if (!mod || !mod.path || !mod.router) {
    console.warn(`Skipping routes/${file}: it must export { path, router }`);
    continue;
  }
  app.use('/api' + mod.path, mod.router);
  console.log(`Loaded /api${mod.path} from routes/${file}`);
}

// Unknown API URL
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Web pages (doctor dashboard, patient app, shared helpers)
const webDir = path.join(__dirname, '..', '..', 'web');
app.use(express.static(webDir));
app.get('/', (req, res) => res.redirect('/patient/'));

// Any error thrown in a route ends up here
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.expose ? err.message : 'Server error' });
});

module.exports = app;
