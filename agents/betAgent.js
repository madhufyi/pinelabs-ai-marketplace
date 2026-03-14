/**
 * agents/betAgent.js — News Bet Agent
 * Manages betting questions, timers, and Pine Labs UAT orders.
 */

const pine = require('../shared/pinelabs');

const QUESTION_POOL = [
  { question: 'Will RBI cut interest rates this week?',      odds: 2.4, category: 'macro'     },
  { question: 'Nifty 50 closes above 22,500 today?',         odds: 1.8, category: 'market'    },
  { question: 'Sensex drops more than 1% by market close?',  odds: 3.1, category: 'market'    },
  { question: 'Rupee crosses ₹84 against USD today?',        odds: 2.1, category: 'forex'     },
  { question: 'Zomato stock hits ₹200 before close?',        odds: 4.5, category: 'stock'     },
  { question: 'Infosys beats Q4 earnings estimate?',         odds: 2.7, category: 'stock'     },
  { question: 'Gold price rises more than 0.5% today?',      odds: 2.0, category: 'commodity' },
  { question: 'Brent crude oil stays below $85/barrel?',     odds: 1.9, category: 'commodity' },
  { question: 'Adani Group stock rises 2%+ today?',          odds: 2.8, category: 'stock'     },
  { question: 'Bitcoin stays above $65,000 by midnight?',    odds: 1.7, category: 'crypto'    },
  { question: 'India PMI data beats consensus forecast?',    odds: 2.3, category: 'macro'     },
  { question: 'TCS announces share buyback this month?',     odds: 3.8, category: 'stock'     },
];

let activeBets = [
  { id: 'b1', ...QUESTION_POOL[0], expiresIn: 300, createdAt: new Date().toISOString() },
  { id: 'b2', ...QUESTION_POOL[1], expiresIn: 300, createdAt: new Date().toISOString() },
  { id: 'b3', ...QUESTION_POOL[2], expiresIn: 300, createdAt: new Date().toISOString() },
];

const placedBets = [];
const budget = { total: 100, spent: 0 };

async function placeBet({ betId, betLabel, amount }) {
  console.log(`\n[BetAgent] Placing bet: "${betLabel}" — ₹${amount}`);
  amount = Number(amount);

  if (amount < 10)  throw new Error('Minimum stake is ₹10');
  if (amount > 100) throw new Error('Maximum stake is ₹100');
  if (budget.spent + amount > budget.total)
    throw new Error(`Bet budget exhausted. Remaining: ₹${budget.total - budget.spent}`);

  const bet = activeBets.find(b => b.id === betId);
  if (!bet) throw new Error(`Bet "${betId}" not found`);

  const merchantRef = `BET-${betId}-${Date.now()}`;

  // createOrder now returns redirect_url (hosted checkout) directly
  const order = await pine.createOrder({
    amount:             amount * 100,
    merchant_order_ref: merchantRef,
    description:        `NewsBet:${betLabel.substring(0, 35)}`,
    customer: {
      first_name:    'Bet', last_name: 'User',
      email_id:      process.env.CUSTOMER_EMAIL  || 'bet@500store.in',
      mobile_number: process.env.CUSTOMER_MOBILE || '9999999999',
    },
  });

  console.log(`[BetAgent] ✓ Order: ${order.order_id} | Redirect: ${order.redirect_url}`);

  budget.spent += amount;

  placedBets.push({
    betId, betLabel, amount,
    odds:         bet.odds,
    potentialWin: +(amount * bet.odds).toFixed(2),
    orderId:      order.order_id,
    merchantRef,
    redirectUrl:  order.redirect_url,
    status:       'PAYMENT_PENDING',
    placedAt:     new Date().toISOString(),
  });

  return {
    agent:            'bet',
    bet_id:           betId,
    bet_label:        betLabel,
    amount_inr:       amount,
    odds:             bet.odds,
    potential_win:    +(amount * bet.odds).toFixed(2),
    order_id:         order.order_id,
    merchant_ref:     merchantRef,
    budget_remaining: budget.total - budget.spent,
    // ← Send user here to complete payment on Pine Labs hosted page
    redirect_url:     order.redirect_url,
    challenge_url:    order.redirect_url,
    dashboard_url:    'https://dashboardv2.pluralonline.com/login',
    test_card:        '4111 1111 1111 1111 | 12/26 | 123',
  };
}

function getActiveBets() { return activeBets; }
function getPlacedBets()  { return placedBets; }
function getBudget()      { return { ...budget, remaining: budget.total - budget.spent }; }

async function getOrderStatus(orderId) {
  const data   = await pine.getOrder(orderId);
  const order  = data?.data ? data.data : data;
  const record = placedBets.find(b => b.orderId === orderId);
  if (record && order?.status) {
    record.status    = order.status;
    record.updatedAt = new Date().toISOString();
  }
  return order;
}

function refreshBets() {
  console.log('[BetAgent] ↻ Refreshing bets...');
  const shuffled = [...QUESTION_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
  activeBets = shuffled.map((q, i) => ({
    id: `b${i + 1}`, ...q,
    expiresIn: 300, createdAt: new Date().toISOString(),
  }));
}

function tickTimers() {
  activeBets.forEach(b => { if (b.expiresIn > 0) b.expiresIn--; });
}

module.exports = { placeBet, getActiveBets, getPlacedBets, getBudget, getOrderStatus, refreshBets, tickTimers };