/**
 * frontend/app.js
 * ₹500 Store — Agent Platform UI
 *
 * Calls backend agents which hit REAL Pine Labs UAT REST API.
 * After createOrder → opens Pine Labs redirect_url in new tab.
 * Transactions appear live at: https://dashboardv2.pluralonline.com/login
 *
 * UAT test cards:
 *   Visa:       4111 1111 1111 1111 | 12/26 | 123  → SUCCESS
 *   Mastercard: 5267 3181 8797 5449 | 12/26 | 123  → SUCCESS
 *   UPI:        success@upi                         → SUCCESS
 */

/* ══════════════════════════════════════════
   STATE
══════════════════════════════════════════ */
const state = {
  totalBudget:  500,
  betSpent:     0,
  groceryPaid:  false,
  stockSpent:   0,
  selectedBet:  null,
  selectedStock: null,
  orders:       [],          // Pine Labs UAT order records
  betTimers:    { b1: 300, b2: 300, b3: 300 },
};

/* ══════════════════════════════════════════
   INIT
══════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  updateBudgetUI();
  startBetCountdown();
  connectStockStream();   // SSE — real-time prices from backend
  checkPaymentReturn();   // handle redirect back from Pine Labs
});

/* ══════════════════════════════════════════
   PAYMENT CALLBACK — runs on page load if
   Pine Labs redirected back to /?payment=...
══════════════════════════════════════════ */
async function checkPaymentReturn() {
  const params   = new URLSearchParams(window.location.search);
  const payment  = params.get('payment');
  const orderId  = params.get('order');
  const ref      = params.get('ref');

  if (payment && orderId) {
    const ok = payment === 'received' || payment === 'success';
    showToast(
      `Payment ${payment.toUpperCase()} · Order: ${orderId.substring(0, 18)}...`,
      ok ? 'ok' : 'warn'
    );

    // Try to refresh the order record from backend (updates agent state)
    try {
      const res = await fetch(`/api/order/${orderId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.order) recordOrder({ ...data.order, agent: data.agent });
      }
    } catch (_) { /* ignore */ }

    // Clean URL
    window.history.replaceState({}, '', '/');
  }
}

/* ══════════════════════════════════════════
   BUDGET UI
══════════════════════════════════════════ */
function updateBudgetUI() {
  const grocAmt = state.groceryPaid ? 330 : 0;
  const spent   = state.betSpent + grocAmt + state.stockSpent;
  const remain  = state.totalBudget - spent;

  document.getElementById('remain').textContent         = remain;
  document.getElementById('wallet-display').textContent = '₹' + remain;
  document.getElementById('progress-fill').style.width  =
    Math.min(100, (spent / state.totalBudget) * 100) + '%';
  document.getElementById('sp-bet').textContent   = state.betSpent;
  document.getElementById('sp-groc').textContent  = grocAmt;
  document.getElementById('sp-inv').textContent   = state.stockSpent;
}

/* ══════════════════════════════════════════
   AGENT LOG
══════════════════════════════════════════ */
function log(logId, msg, type = '') {
  const container = document.getElementById(logId);
  if (!container) return;
  const span = document.createElement('span');
  span.className   = 'log-line' + (type ? ' log-' + type : '');
  span.textContent = msg;
  container.appendChild(span);
  container.scrollTop = container.scrollHeight;
}

/* ══════════════════════════════════════════
   TOAST
══════════════════════════════════════════ */
function showToast(msg, type = 'ok') {
  const colors = { ok: '#059669', warn: '#D97706', err: '#DC2626' };
  const t = document.createElement('div');
  t.style.cssText = `
    position:fixed; bottom:24px; left:50%; transform:translateX(-50%);
    background:${colors[type] || colors.ok};
    color:white; padding:10px 22px; border-radius:8px;
    font-family:'Space Mono',monospace; font-size:11px; font-weight:700;
    z-index:9999; box-shadow:0 4px 20px rgba(0,0,0,0.2);
    white-space:nowrap; max-width:90vw; text-align:center;
  `;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4500);
}

/* ══════════════════════════════════════════
   ORDER HISTORY
══════════════════════════════════════════ */
function recordOrder(order) {
  state.orders.unshift(order);
  renderOrderHistory();
}

function renderOrderHistory() {
  const panel = document.getElementById('order-history');
  if (!panel) return;
  if (state.orders.length === 0) {
    panel.innerHTML = '<div style="font-size:10px;color:var(--sub);font-family:var(--mono);padding:6px 0">No transactions yet.</div>';
    return;
  }
  panel.innerHTML = state.orders.map(o => `
    <div class="order-row">
      <div class="order-left">
        <span class="order-agent ${o.agent}">${o.agent.toUpperCase()}</span>
        <span class="order-id" title="${o.order_id}">${o.order_id}</span>
      </div>
      <div class="order-right">
        <span class="order-amt">₹${o.amount_inr || o.total_inr || '—'}</span>
        ${o.redirect_url
          ? `<a class="order-link" href="${o.redirect_url}" target="_blank">PAY →</a>`
          : '<span class="order-link" style="opacity:0.4">PAID</span>'
        }
        <a class="order-link dash" href="https://dashboardv2.pluralonline.com/login" target="_blank">DASHBOARD</a>
      </div>
    </div>
  `).join('');
}

/* ══════════════════════════════════════════
   API HELPER
══════════════════════════════════════════ */
async function apiPost(endpoint, payload) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/* ══════════════════════════════════════════
   OPEN PINE LABS CHECKOUT
══════════════════════════════════════════ */
function openCheckout(result) {
  if (result.redirect_url) {
    showToast('Opening Pine Labs UAT checkout...', 'ok');
    setTimeout(() => window.open(result.redirect_url, '_blank'), 400);
  }
}

/* ══════════════════════════════════════════
   AGENT 1 — BET
══════════════════════════════════════════ */
function selectBet(id) {
  document.querySelectorAll('.bet-item').forEach(el => el.classList.remove('selected'));
  const el = document.querySelector(`[data-id="${id}"]`);
  if (el) el.classList.add('selected');
  state.selectedBet = id;
}

async function placeBet() {
  const amt = parseInt(document.getElementById('bet-amount').value) || 20;

  if (!state.selectedBet)          { log('bet-log', '⚠ Select a bet first', 'warn'); return; }
  if (amt < 10 || amt > 100)       { log('bet-log', '⚠ Stake must be ₹10–₹100', 'warn'); return; }
  if (state.betSpent + amt > 100)  { log('bet-log', '⚠ Bet budget ₹100 exhausted', 'err'); return; }

  const betEl   = document.querySelector(`[data-id="${state.selectedBet}"] .bet-q`);
  const betLabel = betEl ? betEl.textContent : state.selectedBet;

  log('bet-log', `→ Creating Pine Labs order ₹${amt}...`);

  try {
    const result = await apiPost('/api/bet/place', {
      betId:    state.selectedBet,
      betLabel: betLabel,
      amount:   amt,
    });

    state.betSpent += amt;
    recordOrder({ ...result, amount_inr: amt });

    log('bet-log', `✓ Order: ${result.order_id}`, 'ok');
    log('bet-log', `→ Test card: 4111 1111 1111 1111`);

    document.getElementById('bet-status').textContent = '● LIVE';
    document.querySelector(`[data-id="${state.selectedBet}"]`).classList.remove('selected');
    state.selectedBet = null;

    openCheckout(result);
    updateBudgetUI();

  } catch (err) {
    log('bet-log', `✗ ${err.message}`, 'err');
    showToast(err.message, 'err');
  }
}

/* ── Bet timers (countdown) ── */
function startBetCountdown() {
  setInterval(() => {
    for (const id in state.betTimers) {
      if (state.betTimers[id] > 0) state.betTimers[id]--;

      if (state.betTimers[id] === 0) {
        state.betTimers[id] = 300; // reset
        rotateBetQuestion(id);
        log('bet-log', `↻ Bet ${id} refreshed with new headline`, 'warn');
      }

      const el = document.getElementById(`t-${id}`);
      if (el) {
        const m = Math.floor(state.betTimers[id] / 60);
        const s = state.betTimers[id] % 60;
        el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
    }
  }, 1_000);
}

const BET_POOL = [
  ['Will RBI cut interest rates this week?', '2.4x'],
  ['Nifty 50 closes above 22,500 today?', '1.8x'],
  ['Sensex drops more than 1% by close?', '3.1x'],
  ['Rupee crosses ₹84 against USD?', '2.1x'],
  ['Zomato stock hits ₹200 today?', '4.5x'],
  ['Infosys beats Q4 earnings estimate?', '2.7x'],
  ['Gold price rises more than 0.5%?', '2.0x'],
  ['Adani stock rises 2%+ today?', '2.8x'],
  ['Bitcoin above $65,000 by midnight?', '1.7x'],
];

function rotateBetQuestion(betId) {
  const qEl = document.querySelector(`[data-id="${betId}"] .bet-q`);
  const oEl = document.querySelector(`[data-id="${betId}"] .bet-odds`);
  if (!qEl || !oEl) return;
  const pick   = BET_POOL[Math.floor(Math.random() * BET_POOL.length)];
  qEl.textContent = pick[0];
  oEl.textContent = pick[1];
}

/* ══════════════════════════════════════════
   AGENT 2 — GROCERY
══════════════════════════════════════════ */
async function payGrocery() {
  if (state.groceryPaid) return;

  const remain = state.totalBudget - state.betSpent - state.stockSpent;
  if (remain < 330) {
    log('groc-log', '⚠ Insufficient balance (need ₹330)', 'err');
    showToast('Not enough balance for grocery payment', 'err');
    return;
  }

  const btn    = document.getElementById('pay-btn');
  btn.textContent = 'Calling Pine Labs...';
  btn.disabled    = true;

  log('groc-log', '→ POST /api/pay/v1/orders — ₹330...');

  try {
    const result = await apiPost('/api/grocery/pay', {
      items: [
        { name: 'Toor Dal 1kg',     price: 89  },
        { name: 'Amul Milk 2L',     price: 62  },
        { name: 'Onions 2kg',       price: 44  },
        { name: 'Sunflower Oil 1L', price: 135 },
      ],
      total: 330,
    });

    state.groceryPaid = true;
    btn.textContent   = '✓ Order Created';
    btn.className     = 'btn-pay paid';

    document.getElementById('groc-status').textContent = '● ORDER PLACED';
    document.getElementById('groc-status').className   = 'status-pill pill-running';

    recordOrder({ ...result, total_inr: 330 });

    log('groc-log', `✓ Order: ${result.order_id}`, 'ok');
    log('groc-log', `→ Token: ${result.token ? result.token.slice(0, 24) + '...' : 'n/a'}`);
    log('groc-log', '→ Delivery tracking started');

    // Start polling delivery status every 15s
    startDeliveryPolling();
    openCheckout(result);
    updateBudgetUI();

  } catch (err) {
    btn.textContent = 'Retry';
    btn.disabled    = false;
    log('groc-log', `✗ ${err.message}`, 'err');
    showToast(err.message, 'err');
  }
}

/* ── Delivery status polling ── */
function startDeliveryPolling() {
  // Poll /api/grocery/delivery every 10 seconds
  const poll = setInterval(async () => {
    try {
      const res  = await fetch('/api/grocery/delivery');
      const items = await res.json();

      items.forEach(item => {
        const badge = document.getElementById(`s-${item.id}`);
        if (!badge) return;

        const classMap = {
          DELIVERED:       'g-status g-delivered',
          IN_TRANSIT:      'g-status g-transit',
          OUT_FOR_DELIVERY:'g-status g-transit',
          PROCESSING:      'g-status g-transit',
          PENDING:         'g-status g-pending',
          REFUNDED:        'g-status g-pending',
        };

        const labelMap = {
          DELIVERED:       'DELIVERED',
          IN_TRANSIT:      'IN TRANSIT',
          OUT_FOR_DELIVERY:'OUT FOR DEL',
          PROCESSING:      'PROCESSING',
          PENDING:         'PENDING',
          REFUNDED:        'REFUNDED',
        };

        const newClass = classMap[item.status] || 'g-status g-pending';
        const newLabel = labelMap[item.status] || item.status;

        if (badge.textContent !== newLabel) {
          badge.className   = newClass;
          badge.textContent = newLabel;
          log('groc-log', `→ ${item.name}: ${item.status}`);
        }
      });

      // Stop polling if everything is delivered
      const allDone = items.every(i => i.status === 'DELIVERED' || i.status === 'REFUNDED');
      if (allDone) {
        clearInterval(poll);
        log('groc-log', '✓ All items delivered!', 'ok');
      }
    } catch (_) { /* ignore polling errors */ }
  }, 10_000);
}

/* ══════════════════════════════════════════
   AGENT 3 — STOCK
══════════════════════════════════════════ */
function selectStock(id) {
  document.querySelectorAll('.stock-ticker').forEach(el => el.classList.remove('selected'));
  const el = document.querySelector(`[data-id="${id}"]`);
  if (el) el.classList.add('selected');
  state.selectedStock = id;
}

async function placeInvestment() {
  const amt = parseInt(document.getElementById('invest-amount').value) || 100;

  if (!state.selectedStock)            { log('stock-log', '⚠ Select a stock first', 'warn'); return; }
  if (amt < 50)                        { log('stock-log', '⚠ Minimum ₹50', 'warn'); return; }
  if (amt > 200)                       { log('stock-log', '⚠ Maximum ₹200', 'warn'); return; }
  if (state.stockSpent + amt > 200)    { log('stock-log', '⚠ Invest budget ₹200 exhausted', 'err'); return; }

  const ticker   = document.querySelector(`[data-id="${state.selectedStock}"]`);
  const symbol   = ticker ? ticker.dataset.symbol : state.selectedStock;
  const priceEl  = document.getElementById(`p-${state.selectedStock}`);
  const price    = priceEl ? priceEl.textContent : '';

  log('stock-log', `→ Creating order: ${symbol} ₹${amt}...`);

  try {
    const result = await apiPost('/api/stock/invest', {
      stockId:      state.selectedStock,
      symbol:       symbol,
      amount:       amt,
      currentPrice: price,
    });

    state.stockSpent += amt;

    document.getElementById('stock-status').textContent = '● INVESTED';
    document.getElementById('stock-status').className   = 'status-pill pill-running';

    recordOrder({ ...result, amount_inr: amt });

    log('stock-log', `✓ Order: ${result.order_id}`, 'ok');
    log('stock-log', `→ ~${result.approx_qty} units @ ${price}`);
    log('stock-log', `→ Target sell: ₹${result.target_sell}`);

    document.querySelector(`[data-id="${state.selectedStock}"]`).classList.remove('selected');
    state.selectedStock = null;

    openCheckout(result);
    updateBudgetUI();

  } catch (err) {
    log('stock-log', `✗ ${err.message}`, 'err');
    showToast(err.message, 'err');
  }
}

/* ── SSE — real-time stock prices from server ── */
function connectStockStream() {
  const source = new EventSource('/api/stock/stream');

  source.onmessage = (event) => {
    try {
      const stocks = JSON.parse(event.data);
      stocks.forEach(s => {
        const pEl = document.getElementById(`p-${s.id}`);
        const cEl = document.getElementById(`c-${s.id}`);
        if (!pEl || !cEl) return;

        pEl.textContent = '₹' + s.price.toFixed(2);

        const pct  = s.changePct;
        const sign = pct >= 0 ? '+' : '';
        cEl.textContent = `${sign}${pct}%`;
        cEl.className   = `s-change ${pct >= 0 ? 'up' : 'down'}`;
      });
    } catch (_) { /* ignore parse errors */ }
  };

  source.onerror = () => {
    // SSE disconnected — fallback to local simulation
    source.close();
    startLocalStockFlicker();
  };
}

/* Fallback stock flicker if SSE not available */
const _localPrices = { s1: { base: 188.5 }, s2: { base: 3645 }, s3: { base: 421.2 } };
function startLocalStockFlicker() {
  setInterval(() => {
    for (const id in _localPrices) {
      const s     = _localPrices[id];
      const delta = (Math.random() - 0.49) * s.base * 0.004;
      s.base     += delta;
      const pct   = ((delta / (s.base - delta)) * 100).toFixed(1);
      const pEl   = document.getElementById(`p-${id}`);
      const cEl   = document.getElementById(`c-${id}`);
      if (!pEl || !cEl) continue;
      pEl.textContent = '₹' + s.base.toFixed(2);
      if (delta >= 0) { cEl.textContent = `+${pct}%`; cEl.className = 's-change up'; }
      else             { cEl.textContent = `${pct}%`;  cEl.className = 's-change down'; }
    }
  }, 3_000);
}

/* ══════════════════════════════════════════
   ADD AGENT MODAL
══════════════════════════════════════════ */
function openAgentMenu()  { document.getElementById('agent-menu').classList.add('open'); }
function closeAgentMenu() { document.getElementById('agent-menu').classList.remove('open'); }

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('agent-menu')
    .addEventListener('click', e => { if (e.target.id === 'agent-menu') closeAgentMenu(); });
});

function addAgent(id, icon, name, desc) {
  closeAgentMenu();

  const card = document.createElement('div');
  card.className = 'agent-card';
  card.style.animation = 'fadeIn 0.3s ease';
  card.id = `card-${id}`;

  card.innerHTML = `
    <div class="card-header">
      <div class="card-header-left">
        <div class="agent-icon icon-default">${icon}</div>
        <div>
          <div class="agent-name">${name}</div>
          <div class="agent-desc">${desc}</div>
        </div>
      </div>
      <div class="status-pill pill-idle" id="status-${id}">IDLE</div>
    </div>
    <div class="card-body">
      <div class="agent-log" id="log-${id}">
        <span class="log-line">→ Agent loaded — ready to activate</span>
        <span class="log-line">→ Will use Pine Labs UAT when triggered</span>
      </div>
      <div style="margin-top:10px">
        <button class="btn-primary" style="width:100%;font-size:12px"
          onclick="activateAgent('${id}', this)">
          Activate Agent →
        </button>
      </div>
    </div>
  `;

  const addCard = document.querySelector('.add-card');
  addCard.parentNode.insertBefore(card, addCard);
}

function activateAgent(id, btn) {
  btn.textContent = '● Running...';
  btn.style.background = 'var(--green)';
  btn.disabled = true;

  const pill = btn.closest('.agent-card').querySelector('.status-pill');
  if (pill) { pill.textContent = '● ACTIVE'; pill.className = 'status-pill pill-running'; }

  log(`log-${id}`, '✓ Agent activated!', 'ok');
  log(`log-${id}`, '→ Polling for trigger conditions...');
  log(`log-${id}`, '→ Will call Pine Labs UAT on trigger');
}
