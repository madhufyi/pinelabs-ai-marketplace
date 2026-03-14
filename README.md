# ₹500 Store — Personal AI Agent Platform
**Real Pine Labs UAT · Zero mocks**

3 AI agents split a ₹500 budget and make real transactions on Pine Labs UAT.
Every order appears live in your dashboard at https://dashboardv2.pluralonline.com/login

---

## File Structure

```
rupee500-platform/
├── frontend/
│   ├── index.html       UI — 3 agent cards + transaction history
│   ├── style.css        Full stylesheet
│   └── app.js           UI logic — calls backend, SSE prices, opens checkout
│
├── agents/
│   ├── betAgent.js      News Bet Agent — manages questions, timers, bet orders
│   ├── groceryAgent.js  Grocery Pay Agent — basket, Pine Labs orders, delivery tracking
│   └── stockAgent.js    Stock Invest Agent — watchlist, price ticks, investment orders
│
├── shared/
│   └── pinelabs.js      Pine Labs UAT REST client — auth token + API methods
│
├── server.js            Express server — all routes wired to agents + SSE + cron
├── package.json
├── .env.example         → copy to .env, fill credentials
└── README.md
```

---

## Quick Start

```bash
# 1. Install
npm install

# 2. Add credentials
cp .env.example .env
# Edit .env: paste PINE_CLIENT_ID + PINE_CLIENT_SECRET

# 3. Run
npm start

# 4. Open
open http://localhost:3000
```

---

## Credentials

1. Login at https://dashboardv2.pluralonline.com/login
2. Settings → Developer → API Keys
3. Copy `client_id` and `client_secret` into `.env`

---

## How It Works

### Authentication (`shared/pinelabs.js`)
```
POST https://pluraluat.v2.pinepg.in/api/auth/v1/token
{ client_id, client_secret, grant_type: "client_credentials" }
→ { access_token, expires_at }
```
Token is cached and auto-refreshed. Every API call uses `Authorization: Bearer <token>`.

### Creating an Order
```
POST https://pluraluat.v2.pinepg.in/api/pay/v1/orders
Authorization: Bearer <token>
{
  merchant_data:  { merchant_order_reference, merchant_transaction_type: "SALE" },
  payment_data:   { amount_in_paisa },
  customer_data:  { mobile_number, first_name, last_name, email_id },
  callback_url:   "http://localhost:3000/payment/callback"
}
→ { token, order_id, redirect_url, response_code, response_message }
```
UI opens `redirect_url` → Pine Labs hosted checkout → user pays with test card.

---

## The 3 Agents

### 🎲 `agents/betAgent.js` — News Bet Agent
- Pool of 12 binary yes/no news betting questions
- 3 active bets at a time with 5-minute countdown timers
- On stake: calls `createOrder` via Pine Labs UAT (₹10–₹100)
- `tickTimers()` called every 1s; `refreshBets()` every 5min (cron in server.js)
- Tracks placed bets with order IDs and payment status
- Budget cap: ₹100

### 🛒 `agents/groceryAgent.js` — Grocery Pay Agent
- Daily basket: Toor Dal ₹89, Milk ₹62, Onions ₹44, Oil ₹135 = ₹330 total
- `createPayment()` → Pine Labs order for ₹330
- Item delivery status: PENDING → PROCESSING → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED
- `_simulateDeliveryProgression()` advances statuses on a timer (replace with real webhooks)
- `refundItem(paymentId, itemId)` → calls Pine Labs refund API if item not delivered
- Frontend polls `/api/grocery/delivery` every 10s for status updates
- Budget: ₹330 fixed

### 📈 `agents/stockAgent.js` — Stock Invest Agent
- Watchlist: ZOMATO, DMART, NYKAA (delivery sector stocks)
- `tickPrices()` called every 3s — realistic random walk price simulation
- Prices streamed to frontend via SSE at `/api/stock/stream`
- `checkAlerts()` — fires when price hits `targetBuy` or `targetSell`
- `placeOrder()` → Pine Labs order for investment amount (₹50–₹200)
- `getPortfolio()` — returns investments with live P&L calculation
- Budget cap: ₹200

---

## API Routes

| Method | Path | Description |
|--------|------|-------------|
| GET  | `/health` | Server status + credential check |
| GET  | `/api/test-cards` | UAT test card list |
| GET  | `/api/bet/active` | Current 3 bets |
| GET  | `/api/bet/placed` | All placed bets with order IDs |
| POST | `/api/bet/place` | Place a bet → Pine Labs order |
| GET  | `/api/bet/order/:id` | Order status from Pine Labs |
| GET  | `/api/grocery/basket` | Basket items + total |
| GET  | `/api/grocery/delivery` | All item delivery statuses |
| POST | `/api/grocery/pay` | Pay basket → Pine Labs order |
| GET  | `/api/grocery/order/:id` | Order status from Pine Labs |
| POST | `/api/grocery/refund/item` | Refund one item |
| POST | `/api/grocery/refund/full` | Refund full order |
| PATCH| `/api/grocery/delivery/:itemId` | Update delivery status |
| POST | `/api/grocery/reset` | Reset basket to defaults |
| GET  | `/api/stock/watchlist` | Stocks + live prices + budget |
| GET  | `/api/stock/portfolio` | Investments + live P&L |
| GET  | `/api/stock/alerts` | Price target alerts |
| GET  | `/api/stock/stream` | SSE — prices every 3s |
| POST | `/api/stock/invest` | Invest → Pine Labs order |
| GET  | `/api/stock/order/:id` | Order status from Pine Labs |
| POST | `/api/stock/watchlist` | Add stock to watchlist |
| GET  | `/payment/callback` | Pine Labs return URL handler |

---

## UAT Test Cards

| Card | Number | Expiry | CVV | Result |
|------|--------|--------|-----|--------|
| Visa | 4111 1111 1111 1111 | 12/26 | 123 | SUCCESS |
| Mastercard | 5267 3181 8797 5449 | 12/26 | 123 | SUCCESS |
| Visa (fail) | 4000 0000 0000 0002 | 12/26 | 123 | DECLINE |
| UPI | success@upi | — | — | SUCCESS |

---

## Health Check

```bash
curl http://localhost:3000/health
```
Returns `credentials_set: true` when `.env` is correctly filled.

---

## View Transactions

After each payment flows through Pine Labs UAT checkout:
**https://dashboardv2.pluralonline.com/login** → Payments tab

Each shows: order_id, merchant_ref, amount, status, timestamp.
