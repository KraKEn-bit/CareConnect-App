// Starts the server. Shared file: ask the project lead before changing.
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const app = require('./app');

const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`CareConnect running on http://localhost:${port}`);
  console.log(`  Doctor dashboard: http://localhost:${port}/doctor/`);
  console.log(`  Patient app:      http://localhost:${port}/patient/`);
});
require('./push').start();
