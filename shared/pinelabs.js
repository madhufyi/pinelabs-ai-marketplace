/**
 * shared/pinelabs.js
 * Pine Labs UAT REST client — Node built-in https only, zero npm deps.
 *
 * UAT base:  https://pluraluat.v2.pinepg.in
 * Auth:      POST /api/auth/v1/token
 * Orders:    POST /api/pay/v1/orders
 * Get Order: GET  /api/pay/v1/orders/:id
 * Refund:    POST /api/pay/v1/payments/:id/refund
 */

const https = require('https');

const UAT_BASE  = 'pluraluat.v2.pinepg.in';
const PROD_BASE = 'api.pluralpay.in';

function getHost() {
  return (process.env.PINE_ENV || 'UAT') === 'PRODUCTION' ? PROD_BASE : UAT_BASE;
}

const BASE_URL = `https://${getHost()}`;

/* ─── TOKEN CACHE ─── */
let _token    = null;
let _tokenExp = 0;

function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

/* low-level HTTPS request — returns parsed JSON */
function httpsRequest(host, method, path, headers, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: host,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    };

    const req = https.request(opts, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (res.statusCode >= 400) {
            reject(new Error(parsed.message || parsed.error_message || `HTTP ${res.statusCode}`));
          } else {
            resolve(parsed);
          }
        } catch {
          reject(new Error(`Invalid JSON from Pine Labs (${res.statusCode}): ${data.slice(0, 200)}`));
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/* ─── GET ACCESS TOKEN ─── */
async function getAccessToken() {
  const clientId     = process.env.PINE_CLIENT_ID;
  const clientSecret = process.env.PINE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      'Missing PINE_CLIENT_ID / PINE_CLIENT_SECRET\n' +
      'Copy .env.example → .env and fill in your credentials from:\n' +
      'https://dashboardv2.pluralonline.com/login → Settings → API Keys'
    );
  }

  // Return cached token if still valid (60s buffer)
  if (_token && Date.now() < _tokenExp - 60_000) {
    return _token;
  }

  console.log('[PineLabs] Fetching access token...');

  const data = await httpsRequest(
    getHost(), 'POST', '/api/auth/v1/token',
    {
      'Request-Timestamp': new Date().toISOString(),
      'Request-ID': uuid(),
    },
    { client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }
  );

  _token    = data.access_token;
  _tokenExp = new Date(data.expires_at).getTime();
  console.log(`[PineLabs] ✓ Token obtained, expires: ${data.expires_at}`);
  return _token;
}

/* ─── AUTHENTICATED REQUEST ─── */
async function request(method, path, body = null) {
  const token = await getAccessToken();
  console.log(`[PineLabs] ${method} https://${getHost()}${path}`);
  return httpsRequest(
    getHost(), method, path,
    {
      'Authorization':     `Bearer ${token}`,
      'Request-Timestamp': new Date().toISOString(),
      'Request-ID':        uuid(),
    },
    body
  );
}

/* ─── API METHODS ─── */
async function createOrder({ amount, merchant_order_ref, customer, callback_url, description }) {
  return request('POST', '/api/pay/v1/orders', {
    merchant_data: {
      merchant_order_reference:  merchant_order_ref || `ORD-${Date.now()}`,
      merchant_transaction_type: 'SALE',
    },
    payment_data:   { amount_in_paisa: amount },
    product_details: [{
      product_code:   (description || 'AGENT_PAY').substring(0, 50),
      product_amount: amount,
    }],
    customer_data: {
      country_code:  '91',
      mobile_number: customer?.mobile_number || '9999999999',
      first_name:    customer?.first_name    || 'Test',
      last_name:     customer?.last_name     || 'User',
      email_id:      customer?.email_id      || 'test@500store.in',
    },
    callback_url: callback_url || process.env.CALLBACK_URL || 'http://localhost:3000/payment/callback',
  });
}

async function getOrder(orderId) {
  return request('GET', `/api/pay/v1/orders/${orderId}`);
}

async function cancelOrder(orderId) {
  return request('PUT', `/api/pay/v1/orders/${orderId}/cancel`);
}

async function createRefund(paymentId, amountInPaisa, reason) {
  return request('POST', `/api/pay/v1/payments/${paymentId}/refund`, {
    merchant_data:  { merchant_refund_reference: `REFUND-${Date.now()}` },
    payment_data:   { amount_in_paisa: amountInPaisa },
    refund_reason:  reason || 'Customer request',
  });
}

module.exports = { createOrder, getOrder, cancelOrder, createRefund, BASE_URL };