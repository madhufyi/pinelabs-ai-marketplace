/**
 * shared/loadenv.js
 * Minimal .env loader — no dotenv package needed.
 * Parses KEY=value lines and sets process.env.
 */

const fs   = require('fs');
const path = require('path');

const envFile = path.join(__dirname, '..', '.env');

if (fs.existsSync(envFile)) {
  const lines = fs.readFileSync(envFile, 'utf8').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let   val = line.slice(idx + 1).trim();
    // Strip optional surrounding quotes
    if ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
  console.log('[Env] Loaded .env');
} else {
  console.warn('[Env] No .env file found — copy .env.example to .env and add credentials');
}