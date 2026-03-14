/**
 * agents/groceryAgent.js — Grocery Pay Agent
 * Manages basket, Pine Labs UAT payments, delivery tracking, refunds.
 */

const pine = require('../shared/pinelabs');

const DEFAULT_BASKET = [
  { id: 'item1', name: 'Toor Dal 1kg',     price: 89,  status: 'DELIVERED',  partner: 'Blinkit' },
  { id: 'item2', name: 'Amul Milk 2L',     price: 62,  status: 'IN_TRANSIT', partner: 'Zepto'   },
  { id: 'item3', name: 'Onions 2kg',       price: 44,  status: 'PENDING',    partner: 'Zepto'   },
  { id: 'item4', name: 'Sunflower Oil 1L', price: 135, status: 'PENDING',    partner: 'Blinkit' },
];

let basket       = DEFAULT_BASKET.map(i => ({ ...i }));
let activeOrder  = null;
const orderHistory = [];

function getBasket()      { return basket; }
function getBasketTotal() { return basket.reduce((s, i) => s + i.price, 0); }
function getOrderHistory(){ return orderHistory; }

async function createPayment({ items, total }) {
  console.log(`\n[GroceryAgent] Creating payment — ₹${total} (${items.length} items)`);

  const merchantRef = `GROC-${Date.now()}`;
  const desc        = items.map(i => i.name).join(', ').substring(0, 50);

  // createOrder now returns redirect_url (hosted checkout) directly
  const order = await pine.createOrder({
    amount:             total * 100,
    merchant_order_ref: merchantRef,
    description:        `Grocery:${desc}`,
    customer: {
      first_name: 'Grocery', last_name: 'User',
      email_id:      process.env.CUSTOMER_EMAIL  || 'grocery@500store.in',
      mobile_number: process.env.CUSTOMER_MOBILE || '9999999999',
    },
  });

  console.log(`[GroceryAgent] ✓ Order: ${order.order_id} | Redirect: ${order.redirect_url}`);

  activeOrder = {
    orderId:       order.order_id,
    merchantRef,
    token:         order.token,
    redirectUrl:   order.redirect_url,
    total,
    items:         items.map(i => ({ ...i })),
    paymentStatus: 'PENDING',
    createdAt:     new Date().toISOString(),
  };
  orderHistory.push({ ...activeOrder });

  // Simulate delivery progression
  _progressDelivery();

  return {
    agent:        'grocery',
    items,
    total_inr:    total,
    order_id:     order.order_id,
    merchant_ref: merchantRef,
    delivery_eta: '2–4 hours',
    // ← Send user here to complete payment on Pine Labs hosted page
    redirect_url:  order.redirect_url,
    challenge_url: order.redirect_url,
    dashboard_url: 'https://dashboardv2.pluralonline.com/login',
    test_card:     '4111 1111 1111 1111 | 12/26 | 123',
  };
}

async function getOrderStatus(orderId) {
  const data  = await pine.getOrder(orderId);
  const order = data?.data ? data.data : data;
  if (activeOrder?.orderId === orderId && order?.status) activeOrder.paymentStatus = order.status;
  return { ...order, delivery_items: getAllDeliveryStatus() };
}

function updateDeliveryStatus(itemId, status) {
  const item = basket.find(i => i.id === itemId);
  if (!item) throw new Error(`Item ${itemId} not found`);
  item.status    = status;
  item.updatedAt = new Date().toISOString();
  console.log(`[GroceryAgent] ${item.name} → ${status}`);
  return item;
}

function getAllDeliveryStatus() {
  return basket.map(i => ({
    id: i.id, name: i.name, price: i.price,
    status: i.status, partner: i.partner, updatedAt: i.updatedAt || null,
  }));
}

async function refundItem(paymentId, itemId) {
  const item = basket.find(i => i.id === itemId);
  if (!item)                     throw new Error(`Item ${itemId} not found`);
  if (item.status === 'DELIVERED') throw new Error(`${item.name} already delivered`);
  const result = await pine.createRefund(paymentId, item.price * 100, `Not delivered: ${item.name}`);
  item.status    = 'REFUNDED';
  item.updatedAt = new Date().toISOString();
  return { ...result, item_name: item.name, amount_inr: item.price };
}

async function refundFullOrder(paymentId, reason) {
  return pine.createRefund(paymentId, getBasketTotal() * 100, reason || 'Full order refund');
}

function resetBasket() {
  basket      = DEFAULT_BASKET.map(i => ({ ...i }));
  activeOrder = null;
  console.log('[GroceryAgent] Basket reset');
}

function _progressDelivery() {
  // item3: PENDING → PROCESSING (15s) → IN_TRANSIT (35s) → DELIVERED (75s)
  setTimeout(() => updateDeliveryStatus('item3', 'PROCESSING'), 15_000);
  setTimeout(() => updateDeliveryStatus('item3', 'IN_TRANSIT'), 35_000);
  setTimeout(() => updateDeliveryStatus('item3', 'DELIVERED'),  75_000);
  // item4: PENDING → PROCESSING (25s) → IN_TRANSIT (55s)
  setTimeout(() => updateDeliveryStatus('item4', 'PROCESSING'), 25_000);
  setTimeout(() => updateDeliveryStatus('item4', 'IN_TRANSIT'), 55_000);
  // item2: IN_TRANSIT → OUT_FOR_DELIVERY (40s) → DELIVERED (80s)
  setTimeout(() => updateDeliveryStatus('item2', 'OUT_FOR_DELIVERY'), 40_000);
  setTimeout(() => updateDeliveryStatus('item2', 'DELIVERED'),        80_000);
}

module.exports = {
  getBasket, getBasketTotal, getOrderHistory,
  createPayment, getOrderStatus,
  updateDeliveryStatus, getAllDeliveryStatus,
  refundItem, refundFullOrder, resetBasket,
};