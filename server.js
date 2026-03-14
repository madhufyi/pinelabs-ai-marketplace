/**
 * server.js — ₹500 Store Agent Platform
 * Pure Node.js http — zero npm dependencies required.
 * Run: node server.js
 */

require('./shared/loader');   // load .env file manually

const http = require('http');
const fs   = require('fs');
const path = require('path');

const pine         = require('./shared/pinelabs');
const betAgent     = require('./agents/betAgent');
const groceryAgent = require('./agents/groceryAgent');
const stockAgent   = require('./agents/stockAgent');

const PORT    = process.env.PORT || 3000;
const FRONTEND= path.join(__dirname, 'frontend');

/* ─── MIME TYPES ─── */
const MIME = {
  '.html': 'text/html',
  '.css':  'text/css',
  '.js':   'application/javascript',
  '.json': 'application/json',
  '.ico':  'image/x-icon',
  '.png':  'image/png',
};

/* ─── CRON JOBS ─── */
setInterval(() => betAgent.tickTimers(),  1_000);
setInterval(() => stockAgent.tickPrices(), 3_000);
setInterval(() => betAgent.refreshBets(), 5 * 60 * 1_000);
setInterval(() => {
  const alerts = stockAgent.checkAlerts();
  alerts.forEach(a => console.log(`[Alert] ${a.alertType}: ${a.symbol} @ ₹${a.price}`));
}, 10_000);

/* ─── SSE CLIENTS ─── */
const sseClients = new Set();

/* ─── HELPERS ─── */
function json(res, data, status = 200) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}

function err(res, message, status = 400) {
  json(res, { error: message }, status);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => data += chunk);
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function serveFile(res, filePath) {
  const ext  = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'text/plain';
  fs.readFile(filePath, (e, data) => {
    if (e) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime });
    res.end(data);
  });
}

/* ─── ROUTER ─── */
async function router(req, res) {
  const url    = req.url.split('?')[0];
  const method = req.method.toUpperCase();

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  // ── Health ──────────────────────────────────────────────────────
  if (url === '/health' && method === 'GET') {
    return json(res, {
      status: 'ok',
      platform: '₹500 Store',
      pine_env: process.env.PINE_ENV || 'UAT',
      credentials_set: !!(process.env.PINE_CLIENT_ID && process.env.PINE_CLIENT_SECRET),
      agents: ['betAgent', 'groceryAgent', 'stockAgent'],
      dashboard: 'https://dashboardv2.pluralonline.com/login',
      timestamp: new Date().toISOString(),
    });
  }

  // ── Test cards ──────────────────────────────────────────────────
  if (url === '/api/test-cards' && method === 'GET') {
    return json(res, {
      note: 'Use on Pine Labs UAT checkout page',
      cards: [
        { type: 'Visa Success',  number: '4111 1111 1111 1111', expiry: '12/26', cvv: '123' },
        { type: 'MC Success',    number: '5267 3181 8797 5449', expiry: '12/26', cvv: '123' },
        { type: 'Visa Decline',  number: '4000 0000 0000 0002', expiry: '12/26', cvv: '123' },
      ],
      upi: 'success@upi',
      dashboard: 'https://dashboardv2.pluralonline.com/login',
    });
  }

  // ════════════════════════════════
  //  AGENT 1 — BET
  // ════════════════════════════════

  if (url === '/api/bet/active' && method === 'GET')
    return json(res, { bets: betAgent.getActiveBets(), budget: betAgent.getBudget() });

  if (url === '/api/bet/placed' && method === 'GET')
    return json(res, betAgent.getPlacedBets());

  if (url === '/api/bet/place' && method === 'POST') {
    try {
      const body   = await readBody(req);
      const result = await betAgent.placeBet(body);
      return json(res, result);
    } catch (e) { return err(res, e.message); }
  }

  if (url.startsWith('/api/bet/order/') && method === 'GET') {
    try {
      const orderId = url.split('/')[4];
      return json(res, await betAgent.getOrderStatus(orderId));
    } catch (e) { return err(res, e.message, 500); }
  }

  if (url.startsWith('/api/order/') && method === 'GET') {
    try {
      const orderId = url.split('/')[3];
      const order   = await pine.getOrder(orderId);
      const ref     = (order?.merchant_order_reference || order?.merchantRef || '').toString().toUpperCase();
      let agent      = 'unknown';

      if (ref.startsWith('BET-')) {
        agent = 'bet';
        await betAgent.getOrderStatus(orderId);
      } else if (ref.startsWith('GROC-')) {
        agent = 'grocery';
        await groceryAgent.getOrderStatus(orderId);
      } else if (ref.startsWith('STK-')) {
        agent = 'stock';
        await stockAgent.getOrderStatus(orderId);
      }

      return json(res, { agent, order });
    } catch (e) { return err(res, e.message, 500); }
  }

  // ════════════════════════════════
  //  AGENT 2 — GROCERY
  // ════════════════════════════════

  if (url === '/api/grocery/basket' && method === 'GET')
    return json(res, { items: groceryAgent.getBasket(), total: groceryAgent.getBasketTotal(), history: groceryAgent.getOrderHistory() });

  if (url === '/api/grocery/delivery' && method === 'GET')
    return json(res, groceryAgent.getAllDeliveryStatus());

  if (url === '/api/grocery/pay' && method === 'POST') {
    try {
      const body   = await readBody(req);
      const result = await groceryAgent.createPayment(body);
      return json(res, result);
    } catch (e) { return err(res, e.message); }
  }

  if (url.startsWith('/api/grocery/order/') && method === 'GET') {
    try {
      const orderId = url.split('/')[4];
      return json(res, await groceryAgent.getOrderStatus(orderId));
    } catch (e) { return err(res, e.message, 500); }
  }

  if (url === '/api/grocery/refund/item' && method === 'POST') {
    try {
      const { payment_id, item_id } = await readBody(req);
      return json(res, await groceryAgent.refundItem(payment_id, item_id));
    } catch (e) { return err(res, e.message); }
  }

  if (url === '/api/grocery/refund/full' && method === 'POST') {
    try {
      const { payment_id, reason } = await readBody(req);
      return json(res, await groceryAgent.refundFullOrder(payment_id, reason));
    } catch (e) { return err(res, e.message); }
  }

  if (url.startsWith('/api/grocery/delivery/') && method === 'PATCH') {
    try {
      const itemId = url.split('/')[4];
      const { status } = await readBody(req);
      return json(res, groceryAgent.updateDeliveryStatus(itemId, status));
    } catch (e) { return err(res, e.message); }
  }

  if (url === '/api/grocery/reset' && method === 'POST') {
    groceryAgent.resetBasket();
    return json(res, { reset: true });
  }

  // ════════════════════════════════
  //  AGENT 3 — STOCK
  // ════════════════════════════════

  if (url === '/api/stock/watchlist' && method === 'GET')
    return json(res, { stocks: stockAgent.getWatchlist(), budget: stockAgent.getBudget() });

  if (url === '/api/stock/portfolio' && method === 'GET')
    return json(res, { portfolio: stockAgent.getPortfolio(), budget: stockAgent.getBudget() });

  if (url === '/api/stock/alerts' && method === 'GET')
    return json(res, stockAgent.checkAlerts());

  if (url === '/api/stock/invest' && method === 'POST') {
    try {
      const body   = await readBody(req);
      const result = await stockAgent.placeOrder(body);
      return json(res, result);
    } catch (e) { return err(res, e.message); }
  }

  if (url.startsWith('/api/stock/order/') && method === 'GET') {
    try {
      const orderId = url.split('/')[4];
      return json(res, await stockAgent.getOrderStatus(orderId));
    } catch (e) { return err(res, e.message, 500); }
  }

  if (url === '/api/stock/watchlist' && method === 'POST') {
    try {
      return json(res, stockAgent.addToWatchlist(await readBody(req)));
    } catch (e) { return err(res, e.message); }
  }

  // ════════════════════════════════
  //  SSE — live stock prices
  // ════════════════════════════════
  if (url === '/api/stock/stream' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type':  'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection':    'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const send = () => res.write(`data: ${JSON.stringify(stockAgent.getWatchlist())}\n\n`);
    send();
    const iv = setInterval(send, 3_000);
    sseClients.add(iv);
    req.on('close', () => { clearInterval(iv); sseClients.delete(iv); });
    return;
  }

  // ════════════════════════════════
  //  PAYMENT CALLBACK
  // ════════════════════════════════
  if (url === '/payment/callback' && method === 'GET') {
    const qs      = new URL(req.url, `http://localhost:${PORT}`).searchParams;
    const orderId = qs.get('order_id') || qs.get('order') || '';
    const status  = qs.get('status')   || 'received';
    const ref     = qs.get('merchant_order_reference') || qs.get('ref') || '';
    console.log(`[Callback] order=${orderId} status=${status} ref=${ref}`);
    res.writeHead(302, { Location: `/?payment=${status}&order=${orderId}&ref=${ref}` });
    res.end();
    return;
  }

  // ════════════════════════════════
  //  STATIC FILES
  // ════════════════════════════════
  if (method === 'GET') {
    // Exact frontend file match
    const cleanUrl  = url === '/' ? '/index.html' : url;
    const filePath  = path.join(FRONTEND, cleanUrl);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return serveFile(res, filePath);
    }
    // SPA fallback
    return serveFile(res, path.join(FRONTEND, 'index.html'));
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
}

/* ─── START SERVER ─── */
const server = http.createServer(async (req, res) => {
  try {
    await router(req, res);
  } catch (e) {
    console.error('[Server Error]', e.message);
    if (!res.headersSent) err(res, e.message, 500);
  }
});

server.listen(PORT, () => {
  const creds = (process.env.PINE_CLIENT_ID && process.env.PINE_CLIENT_SECRET)
    ? '✓ Credentials loaded from .env'
    : '✗ No credentials — copy .env.example → .env';

  console.log('\n  ╔══════════════════════════════════════════════╗');
  console.log(`  ║   ₹500 Store — Personal AI Agent Platform   ║`);
  console.log('  ╠══════════════════════════════════════════════╣');
  console.log(`  ║  App:       http://localhost:${PORT}              ║`);
  console.log(`  ║  Health:    http://localhost:${PORT}/health        ║`);
  console.log(`  ║  Pine Env:  ${(process.env.PINE_ENV || 'UAT').padEnd(34)}║`);
  console.log(`  ║  Creds:     ${creds.padEnd(33)}║`);
  console.log('  ║  Dashboard: https://dashboardv2.pluralonline.com ║');
  console.log('  ╠══════════════════════════════════════════════╣');
  console.log('  ║  Test card: 4111 1111 1111 1111 | 12/26 | 123║');
  console.log('  ╚══════════════════════════════════════════════╝\n');
});