/**
 * test-bet.js
 *
 * Simple script to exercise the Bet Agent's order + payment flow against Pine Labs UAT.
 *
 * Usage:
 *   node test-bet.js
 *
 * Make sure you have a valid `.env` with PINE_CLIENT_ID and PINE_CLIENT_SECRET.
 */

require('./shared/loader');
const betAgent = require('./agents/betAgent');

async function run() {
  try {
    console.log('== Bet Agent Order + Payment Test ==');
    console.log('Active bets:');
    console.table(betAgent.getActiveBets().map(b => ({ id: b.id, question: b.question, odds: b.odds })));

    const betId = 'b1';
    const amount = 10; // INR

    console.log(`\nPlacing bet ${betId} for ₹${amount}...`);
    const result = await betAgent.placeBet({ betId, betLabel: 'Test Bet', amount });

    console.log('\n✅ Payment flow completed. Result:');
    console.log(JSON.stringify(result, null, 2));

    console.log('\nFetching order status from Pine Labs...');
    const status = await betAgent.getOrderStatus(result.order_id);
    console.log(JSON.stringify(status, null, 2));
  } catch (err) {
    console.error('❌ Test failed:', err.message || err);
    process.exit(1);
  }
}

run();
