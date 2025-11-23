/**
 * Example script for ALA Backtester
 */

const axios = require('axios');

const API_URL = 'http://localhost:3001';
const TOKEN_ADDRESS = '0xdd3B11eF34cd511a2DA159034a05fcb94D806686'; // REKT token

async function runSimpleBacktest() {
  console.log('\n' + '='.repeat(70));
  console.log('ALA BACKTESTING ENGINE - EXAMPLE 1: SIMPLE STRATEGY');
  console.log('='.repeat(70));

  try {
    console.log(`\n📊 Running backtest for token: ${TOKEN_ADDRESS}`);
    console.log('\n Strategy Parameters:');
    console.log('   - Dynamic Fee: 0.5% (vs 0.3% default)');
    console.log('   - Delta: 0.99 (return 99% to user, keep 1% spread)');
    console.log('   - Pool Buffer: 50% (maintain 50% in pool, 50% in Aave)');
    console.log('   - Rebalance Threshold: $1000');

    const response = await axios.post(`${API_URL}/backtest/simple`, {
      tokenAddress: TOKEN_ADDRESS,
      f_dyn_t: 0.005,     // 0.5% dynamic fee
      delta_t: 0.99,      // 99% to user
      b_t: 0.5,           // 50% buffer
      tau_t: 1000,        // $1k threshold
      initialCapital: 100000,  // $100k
      days: 1
    }, {
      timeout: 120000  // 2 minutes
    });

    const { results, summary } = response.data;

    console.log('\n✅ BACKTEST COMPLETE!\n');

    // Alpha
    console.log('🎯 ALPHA GENERATION:');
    console.log(`   Alpha (α): ${summary.alpha.toFixed(6)} (${summary.alphaPercent.toFixed(3)}%)`);
    console.log(`   Alpha (Absolute): $${summary.alphaAbsolute.toFixed(2)}`);
    console.log(`   Strategy NAV: $${summary.strategyNAV.toFixed(2)}`);
    console.log(`   Benchmark NAV: $${summary.benchmarkNAV.toFixed(2)}`);

    // Breakdown
    console.log('\n💰 STRATEGY BREAKDOWN:');
    console.log(`   Pool Value: $${results.breakdown.lPool.toFixed(2)}`);
    console.log(`   Farming Value: $${results.breakdown.lFarm.toFixed(2)}`);
    console.log(`   Cash Accumulated: $${results.breakdown.cashAcc.toFixed(2)}`);

    // Metrics
    console.log('\n📈 PERFORMANCE METRICS:');
    console.log(`   Total Swaps Attempted: ${results.metrics.totalSwapsAttempted}`);
    console.log(`   Total Swaps Executed: ${results.metrics.totalSwapsExecuted}`);
    console.log(`   Routing Success Rate: ${summary.routingSuccessRate.toFixed(2)}%`);
    console.log(`   Volume Captured: $${results.metrics.totalVolumeCaptured.toFixed(2)}`);
    console.log(`   Volume Rejected: $${results.metrics.totalVolumeRejected.toFixed(2)}`);

    // Revenue
    console.log('\n💵 REVENUE BREAKDOWN:');
    console.log(`   Swap Revenue: $${results.metrics.totalSwapRevenue.toFixed(2)}`);
    console.log(`   Farming Revenue: $${results.metrics.totalFarmingRevenue.toFixed(2)}`);
    console.log(`   Total Revenue: $${summary.totalRevenue.toFixed(2)}`);

    // Costs
    console.log('\n💸 COST ANALYSIS:');
    console.log(`   Total Gas Costs: $${summary.totalGasCosts.toFixed(2)}`);
    console.log(`   Rebalance Count: ${summary.rebalanceCount}`);
    console.log(`   Hook Updates: ${results.metrics.hookUpdateCount}`);
    console.log(`   Gas Efficiency: ${results.metrics.gasEfficiency.toFixed(2)}x`);

    // Verdict
    console.log('\n' + '='.repeat(70));
    if (summary.alpha > 0) {
      console.log(`✅ STRATEGY WINS! Outperformed benchmark by ${(summary.alpha * 100).toFixed(2)}% ($${summary.alphaAbsolute.toFixed(2)})`);
    } else {
      console.log(`❌ BENCHMARK WINS. Strategy underperformed by ${(Math.abs(summary.alpha) * 100).toFixed(2)}% ($${Math.abs(summary.alphaAbsolute).toFixed(2)})`);
    }
    console.log('='.repeat(70) + '\n');

  } catch (error) {
    console.error('\n❌ Error running backtest:');
    console.error(`   ${error.message}`);
    if (error.response) {
      console.error(`   Status: ${error.response.status}`);
      console.error(`   Details: ${JSON.stringify(error.response.data, null, 2)}`);
    }
  }
}

async function runAggressiveStrategy() {
  console.log('\n' + '='.repeat(70));
  console.log('ALA BACKTESTING ENGINE - EXAMPLE 2: AGGRESSIVE STRATEGY');
  console.log('='.repeat(70));

  try {
    console.log(`\n📊 Running backtest for token: ${TOKEN_ADDRESS}`);
    console.log('\n Strategy Parameters:');
    console.log('   - Dynamic Fee: 1.0% (aggressive)');
    console.log('   - Delta: 0.98 (keep 2% spread)');
    console.log('   - Pool Buffer: 20% (maximize farming)');
    console.log('   - Rebalance Threshold: $500 (more active)');

    const response = await axios.post(`${API_URL}/backtest/simple`, {
      tokenAddress: TOKEN_ADDRESS,
      f_dyn_t: 0.01,      // 1.0% fee
      delta_t: 0.98,      // Keep 2%
      b_t: 0.2,           // Only 20% in pool
      tau_t: 500,         // $500 threshold
      initialCapital: 100000,
      days: 1
    }, {
      timeout: 120000
    });

    const { results, summary } = response.data;

    console.log('\n✅ BACKTEST COMPLETE!\n');
    console.log('🎯 ALPHA GENERATION:');
    console.log(`   Alpha (α): ${summary.alpha.toFixed(6)} (${summary.alphaPercent.toFixed(3)}%)`);
    console.log(`   Alpha (Absolute): $${summary.alphaAbsolute.toFixed(2)}`);
    console.log(`   Routing Success: ${summary.routingSuccessRate.toFixed(2)}%`);
    console.log(`   Total Revenue: $${summary.totalRevenue.toFixed(2)}`);
    console.log(`   Gas Costs: $${summary.totalGasCosts.toFixed(2)}`);

    console.log('\n' + '='.repeat(70) + '\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
  }
}

async function runConservativeStrategy() {
  console.log('\n' + '='.repeat(70));
  console.log('ALA BACKTESTING ENGINE - EXAMPLE 3: CONSERVATIVE STRATEGY');
  console.log('='.repeat(70));

  try {
    console.log(`\n📊 Running backtest for token: ${TOKEN_ADDRESS}`);
    console.log('\n Strategy Parameters:');
    console.log('   - Dynamic Fee: 0.35% (slightly above default)');
    console.log('   - Delta: 1.0 (no spread capture)');
    console.log('   - Pool Buffer: 80% (conservative farming)');
    console.log('   - Rebalance Threshold: $5000 (minimize gas)');

    const response = await axios.post(`${API_URL}/backtest/simple`, {
      tokenAddress: TOKEN_ADDRESS,
      f_dyn_t: 0.0035,    // 0.35% fee
      delta_t: 1.0,       // No spread
      b_t: 0.8,           // 80% in pool
      tau_t: 5000,        // High threshold
      initialCapital: 100000,
      days: 1
    }, {
      timeout: 120000
    });

    const { results, summary } = response.data;

    console.log('\n✅ BACKTEST COMPLETE!\n');
    console.log('🎯 ALPHA GENERATION:');
    console.log(`   Alpha (α): ${summary.alpha.toFixed(6)} (${summary.alphaPercent.toFixed(3)}%)`);
    console.log(`   Alpha (Absolute): $${summary.alphaAbsolute.toFixed(2)}`);
    console.log(`   Routing Success: ${summary.routingSuccessRate.toFixed(2)}%`);
    console.log(`   Rebalances: ${summary.rebalanceCount} (gas optimized)`);

    console.log('\n' + '='.repeat(70) + '\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
  }
}

async function checkServerHealth() {
  try {
    const response = await axios.get(`${API_URL}/health`, { timeout: 5000 });
    return response.data.status === 'healthy';
  } catch {
    return false;
  }
}

async function main() {
  console.log('\n╔═══════════════════════════════════════════════════════════╗');
  console.log('║  ALA: Autonomous Liquidity Agents                         ║');
  console.log('║  Backtesting Engine - Example Scripts                    ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');

  // Check server
  console.log('\n🔍 Checking server status...');
  const isHealthy = await checkServerHealth();
  
  if (!isHealthy) {
    console.error('\n❌ Backtesting server is not running!');
    console.error('   Please start it first: cd tester && npm start\n');
    process.exit(1);
  }

  console.log('✅ Server is ready!\n');

  // Run examples
  await runSimpleBacktest();
  await new Promise(resolve => setTimeout(resolve, 2000));

  await runAggressiveStrategy();
  await new Promise(resolve => setTimeout(resolve, 2000));

  await runConservativeStrategy();

  console.log('\n✅ All examples completed!\n');
}

// Run
if (require.main === module) {
  main().catch(error => {
    console.error('Fatal error:', error.message);
    process.exit(1);
  });
}

module.exports = { runSimpleBacktest, runAggressiveStrategy, runConservativeStrategy };

