/**
 * agents/stockAgent.js — Stock Invest Agent (Delivery/CNC mode)
 * Watches NSE delivery stocks, ticks prices, places Pine Labs investment orders.
 */

const pine = require('../shared/pinelabs');

const watchlist = [
  { id: 's1', symbol: 'ZOMATO', name: 'Zomato Ltd',        sector: 'Food Delivery',  price: 188.50, prevClose: 184.20, targetBuy: 185.0, targetSell: 210.0, weekHigh: 220.0, weekLow: 155.0 },
  { id: 's2', symbol: 'DMART',  name: 'Avenue Supermarts', sector: 'Grocery Retail', price: 3645.0, prevClose: 3674.5, targetBuy: 3600,  targetSell: 3900,  weekHigh: 4100,  weekLow: 3200  },
  { id: 's3', symbol: 'NYKAA',  name: 'FSN E-Commerce',    sector: 'Q-Commerce',     price: 421.20, prevClose: 404.80, targetBuy: 410.0, targetSell: 460.0, weekHigh: 480.0, weekLow: 340.0 },
];

const portfolio = [];
const budget = { total: 200, spent: 0 };

function getWatchlist() {
  return watchlist.map(s => ({
    id: s.id, symbol: s.symbol, name: s.name, sector: s.sector,
    price:       +s.price.toFixed(2),
    prevClose:   s.prevClose,
    change:      +(s.price - s.prevClose).toFixed(2),
    changePct:   +(((s.price - s.prevClose) / s.prevClose) * 100).toFixed(2),
    targetBuy:   s.targetBuy, targetSell: s.targetSell,
    weekHigh:    s.weekHigh,  weekLow:    s.weekLow,
    atBuyTarget: s.price <= s.targetBuy,
  }));
}

function getPortfolio() {
  return portfolio.map(inv => {
    const stock     = watchlist.find(s => s.symbol === inv.symbol);
    const livePrice = stock ? stock.price : inv.buyPrice;
    const curVal    = inv.approxQty * livePrice;
    const pnl       = +(curVal - inv.amount).toFixed(2);
    const pnlPct    = +(((curVal - inv.amount) / inv.amount) * 100).toFixed(2);
    return { ...inv, currentPrice: +livePrice.toFixed(2), currentValue: +curVal.toFixed(2), pnl, pnlPct };
  });
}

function getBudget() { return { ...budget, remaining: budget.total - budget.spent }; }

function tickPrices() {
  watchlist.forEach(s => {
    const delta = (Math.random() - 0.49) * s.price * 0.004;
    s.price = Math.max(1, +(s.price + delta).toFixed(2));
  });
}

function checkAlerts() {
  return watchlist
    .filter(s => s.price <= s.targetBuy || s.price >= s.targetSell)
    .map(s => ({
      symbol:    s.symbol,
      price:     s.price,
      alertType: s.price <= s.targetBuy ? 'BUY' : 'SELL',
      target:    s.price <= s.targetBuy ? s.targetBuy : s.targetSell,
    }));
}

async function placeOrder({ stockId, symbol, amount, currentPrice }) {
  console.log(`\n[StockAgent] Investment: ${symbol} — ₹${amount}`);
  amount = Number(amount);

  if (amount < 50)  throw new Error('Minimum investment ₹50');
  if (amount > 200) throw new Error('Maximum investment ₹200');
  if (budget.spent + amount > budget.total)
    throw new Error(`Invest budget exhausted. Remaining: ₹${budget.total - budget.spent}`);

  const stock = watchlist.find(s => s.id === stockId || s.symbol === symbol);
  if (!stock) throw new Error(`${symbol} not in watchlist`);

  const livePrice   = stock.price;
  const approxQty   = +(amount / livePrice).toFixed(4);
  const merchantRef = `STK-${symbol}-${Date.now()}`;

  // createOrder now returns redirect_url (hosted checkout) directly
  const order = await pine.createOrder({
    amount:             amount * 100,
    merchant_order_ref: merchantRef,
    description:        `Invest:${symbol}~${approxQty}u@${livePrice.toFixed(2)}`,
    customer: {
      first_name: 'Invest', last_name: 'User',
      email_id:      process.env.CUSTOMER_EMAIL  || 'invest@500store.in',
      mobile_number: process.env.CUSTOMER_MOBILE || '9999999999',
    },
  });

  console.log(`[StockAgent] ✓ Order: ${order.order_id} (~${approxQty} units of ${symbol}) | Redirect: ${order.redirect_url}`);
  budget.spent += amount;

  portfolio.push({
    symbol, name: stock.name, amount, approxQty,
    buyPrice:      livePrice,
    targetSell:    stock.targetSell,
    orderId:       order.order_id,
    merchantRef,
    redirectUrl:   order.redirect_url,
    paymentStatus: 'PENDING',
    orderType:     'DELIVERY (CNC)',
    exchange:      'NSE',
    placedAt:      new Date().toISOString(),
  });

  return {
    agent:            'stock',
    symbol,
    name:             stock.name,
    amount_inr:       amount,
    approx_qty:       approxQty,
    buy_price:        livePrice,
    target_sell:      stock.targetSell,
    order_type:       'DELIVERY (CNC)',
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

async function getOrderStatus(orderId) {
  const data  = await pine.getOrder(orderId);
  const order = data?.data ? data.data : data;
  const inv   = portfolio.find(i => i.orderId === orderId);
  if (inv && order?.status) { inv.paymentStatus = order.status; inv.updatedAt = new Date().toISOString(); }
  return order;
}

function addToWatchlist({ symbol, name, sector, price, targetBuy, targetSell }) {
  if (watchlist.find(s => s.symbol === symbol)) throw new Error(`${symbol} already in watchlist`);
  const s = {
    id:         `s${watchlist.length + 1}`,
    symbol, name,
    sector:     sector || 'General',
    price:      price  || 0,
    prevClose:  price  || 0,
    targetBuy:  targetBuy  || price * 0.97,
    targetSell: targetSell || price * 1.10,
    weekHigh:   price * 1.15,
    weekLow:    price * 0.85,
  };
  watchlist.push(s);
  return s;
}

module.exports = { getWatchlist, getPortfolio, getBudget, tickPrices, checkAlerts, placeOrder, getOrderStatus, addToWatchlist };