/**
 * ALA Backtesting Server
 * Evaluates dynamic liquidity strategies vs static benchmark
 */

const express = require('express');
const cors = require('cors');
const Backtester = require('./backtester');
const DataManager = require('./dataManager');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));  // Increased limit for large strategies (30 days = ~8k control vectors)

// Initialize data manager
const dataManager = new DataManager();

// Logging
const log = (msg) => console.log(`[Server] ${msg}`);
const error = (msg) => console.error(`[Server] ${msg}`);

// ============================================================================
// HEALTH CHECK
// ============================================================================
app.get('/', (req, res) => {
  res.json({
    service: 'ALA Backtesting Engine',
    status: 'online',
    version: '1.0.0',
    endpoints: [
      'POST /backtest - Run backtest with strategy controls',
      'POST /backtest/simple - Run backtest with constant controls',
      'GET /health - Health check'
    ]
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'healthy' });
});

// ============================================================================
// ENDPOINT: POST /backtest
// Run backtest with per-block controls
// ============================================================================
app.post('/backtest', async (req, res) => {
  try {
    const {
      tokenAddress,
      controls,
      initialCapital = 100000,
      days = 1
    } = req.body;

    // Validation
    if (!tokenAddress) {
      return res.status(400).json({
        error: 'Missing required parameter: tokenAddress'
      });
    }

    if (!controls || !Array.isArray(controls)) {
      return res.status(400).json({
        error: 'Missing or invalid controls array'
      });
    }

    log(`Starting backtest for token ${tokenAddress}`);
    log(`Controls provided: ${controls.length} blocks`);

    // Get data
    const data = await dataManager.getDataForToken(tokenAddress, days);
    const aaveAPY = await dataManager.getAAVEHistory();

    // Validate data
    if (!data.pool_stats || data.pool_stats.length === 0) {
      return res.status(404).json({
        error: 'No pool data found for this token'
      });
    }

    log(`Loaded ${data.pool_stats.length} blocks, ${data.swaps.length} swaps`);

    // Check controls length matches blocks
    if (controls.length !== data.pool_stats.length) {
      return res.status(400).json({
        error: `Controls length (${controls.length}) must match blocks length (${data.pool_stats.length})`
      });
    }

    // Run backtest
    const backtester = new Backtester(initialCapital);
    const results = await backtester.runBacktest(
      data.pool_stats,
      data.swaps,
      controls,
      aaveAPY
    );

    log(`Backtest complete: Alpha = ${(results.alpha * 100).toFixed(2)}% (${results.alphaAbsolute.toFixed(2)} absolute)`);

    // Return results
    res.json({
      success: true,
      tokenAddress,
      days,
      initialCapital,
      results,
      summary: {
        alpha: results.alpha, // α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T) as decimal
        alphaPercent: results.alphaPercent,
        alphaAbsolute: results.alphaAbsolute,
        strategyNAV: results.strategyNAV,
        benchmarkNAV: results.benchmarkNAV,
        totalSwapsExecuted: results.metrics.totalSwapsExecuted,
        routingSuccessRate: results.metrics.routingSuccessRate,
        totalRevenue: results.metrics.totalSwapRevenue + results.metrics.totalFarmingRevenue,
        totalGasCosts: results.metrics.totalGasCosts,
        rebalanceCount: results.metrics.rebalanceCount
      }
    });

  } catch (err) {
    error(`Error in /backtest: ${err.message}`);
    res.status(500).json({
      error: 'Backtest failed',
      details: err.message
    });
  }
});

// ============================================================================
// ENDPOINT: POST /backtest/simple
// Run backtest with constant controls for all blocks
// ============================================================================
app.post('/backtest/simple', async (req, res) => {
  try {
    const {
      tokenAddress,
      f_dyn_t = 0.005,      // 0.5% fee
      delta_t = 0.99,       // Return 99% to user
      b_t = 0.5,            // 50% in pool
      tau_t = 1000,         // $1000 threshold
      initialCapital = 100000,
      days = 1
    } = req.body;

    // Validation
    if (!tokenAddress) {
      return res.status(400).json({
        error: 'Missing required parameter: tokenAddress'
      });
    }

    log(`Starting simple backtest for token ${tokenAddress}`);
    log(`Controls: fee=${f_dyn_t}, delta=${delta_t}, buffer=${b_t}, threshold=${tau_t}`);

    // Get data
    const data = await dataManager.getDataForToken(tokenAddress, days);
    const aaveAPY = await dataManager.getAAVEHistory();

    // Validate data
    if (!data.pool_stats || data.pool_stats.length === 0) {
      return res.status(404).json({
        error: 'No pool data found for this token'
      });
    }

    log(`Loaded ${data.pool_stats.length} blocks, ${data.swaps.length} swaps`);

    // Create constant controls for all blocks
    const controls = Array(data.pool_stats.length).fill({
      f_dyn_t: parseFloat(f_dyn_t),
      delta_t: parseFloat(delta_t),
      b_t: parseFloat(b_t),
      tau_t: parseFloat(tau_t)
    });

    // Run backtest
    const backtester = new Backtester(initialCapital);
    const results = await backtester.runBacktest(
      data.pool_stats,
      data.swaps,
      controls,
      aaveAPY
    );

    log(`Backtest complete: Alpha = ${(results.alpha * 100).toFixed(2)}% (${results.alphaAbsolute.toFixed(2)} absolute)`);

    // Return results
    res.json({
      success: true,
      tokenAddress,
      days,
      initialCapital,
      controls: {
        f_dyn_t,
        delta_t,
        b_t,
        tau_t
      },
      results,
      summary: {
        alpha: results.alpha, // α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T) as decimal
        alphaPercent: results.alphaPercent,
        alphaAbsolute: results.alphaAbsolute,
        strategyNAV: results.strategyNAV,
        benchmarkNAV: results.benchmarkNAV,
        totalSwapsExecuted: results.metrics.totalSwapsExecuted,
        routingSuccessRate: results.metrics.routingSuccessRate,
        totalRevenue: results.metrics.totalSwapRevenue + results.metrics.totalFarmingRevenue,
        totalGasCosts: results.metrics.totalGasCosts,
        rebalanceCount: results.metrics.rebalanceCount
      }
    });

  } catch (err) {
    error(`Error in /backtest/simple: ${err.message}`);
    res.status(500).json({
      error: 'Backtest failed',
      details: err.message
    });
  }
});

// ============================================================================
// Start Server
// ============================================================================
app.listen(PORT, '0.0.0.0', () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║  ALA: Autonomous Liquidity Agents                         ║
║  Backtesting Engine v1.0.0                                ║
║                                                           ║
║  Server: http://localhost:${PORT}                           ║
║  Status: READY                                            ║
╚═══════════════════════════════════════════════════════════╝

Available Endpoints:
  POST /backtest        - Run backtest with per-block controls
  POST /backtest/simple - Run backtest with constant controls
  GET  /health          - Health check

Example Request (simple):
  curl -X POST http://localhost:${PORT}/backtest/simple \\
    -H "Content-Type: application/json" \\
    -d '{
      "tokenAddress": "0xdd3B11eF34cd511a2DA159034a05fcb94D806686",
      "f_dyn_t": 0.005,
      "delta_t": 0.99,
      "b_t": 0.5,
      "tau_t": 1000
    }'
`);
});

module.exports = app;

