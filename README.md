# 🧪 ALA Backtesting Engine

<div align="center">

**Probabilistic Evaluation Framework for Uniswap V4 Hooks**

[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.18-blue.svg)](https://expressjs.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

*Evaluate dynamic liquidity strategies against static benchmarks with mathematical precision*

</div>

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Features](#-features)
- [Quick Start](#-quick-start)
- [Mathematical Framework](#-mathematical-framework)
- [API Endpoints](#-api-endpoints)
- [Alpha Calculation](#-alpha-calculation)
- [Configuration](#-configuration)
- [Examples](#-examples)
- [Architecture](#-architecture)
- [Troubleshooting](#-troubleshooting)

---

## 🎯 Overview

The **ALA Backtesting Engine** is a probabilistic backtesting framework that evaluates dynamic liquidity provisioning strategies on Uniswap V4 hooks against a static benchmark. It implements the formal evaluation framework documented in the [ALA Hackathon PDF](../../frontend/public/ALA_hackathon%20(3).pdf).

### What It Does

- ✅ **Simulates** block-by-block strategy execution
- ✅ **Calculates** Alpha: `α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T)`
- ✅ **Models** probabilistic trade routing
- ✅ **Tracks** impermanent loss, gas costs, and rehypothecation
- ✅ **Compares** dynamic strategies vs. static Uniswap V3 LP

### Key Capabilities

- **Per-Block Control Vectors**: Test strategies with different parameters for each block
- **Probabilistic Routing**: Realistic trade routing based on price competitiveness
- **Full-Range AMM Model**: Deterministic benchmark for fair comparison
- **Gas Cost Modeling**: Accurate cost accounting for all operations
- **Rehypothecation**: Capital allocation between pool and external yield sources

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🎯 **Alpha Calculation** | Performance metric according to evaluation framework |
| 📊 **Probabilistic Routing** | Realistic trade execution based on price deviation |
| 💰 **Gas Cost Modeling** | Accurate accounting for hook updates and rebalances |
| 🔄 **Rehypothecation** | Capital allocation between pool and Aave |
| 📈 **Full History** | Block-by-block NAV and metrics tracking |
| 🧮 **Full-Range Benchmark** | Deterministic baseline for comparison |
| ⚡ **Real-time Evaluation** | Fast backtesting with comprehensive metrics |

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** 18+ ([Download](https://nodejs.org/))
- **ALA Data Service** running (see [data](../data) repository)

### Installation

```bash
# Clone the repository
git clone https://github.com/ALA-eth-global/testing.git
cd testing

# Install dependencies
npm install

# Start the server
npm start
```

The server will start at `http://localhost:3001` 🎉

### Quick Test

```bash
# Run example backtest
npm test
```

---

## 📚 Mathematical Framework

Based on the formal evaluation framework in `frontend/public/ALA_hackathon (3).pdf`, the engine simulates:

### Strategy Controls (θ_t)

At each block `t`, the strategy outputs a control vector:

```
θ_t = {f_dyn_t, δ_t, b_t, τ_t}
```

Where:
- **f_dyn_t**: Dynamic fee (absolute fee level)
- **δ_t (delta_t)**: Delta parameter (fraction returned to trader)
- **b_t**: Pool buffer (minimum on-chain fraction)
- **τ_t (tau_t)**: Rebalance threshold (USD deviation to trigger rebalance)

### NAV Decomposition

```
NAV_strat(t) = L_pool(t) + L_farm(t) + Cash_acc(t)
```

Where:
- **L_pool(t)**: Mark-to-market value in Uniswap pool
- **L_farm(t)**: Mark-to-market value in external yield (Aave)
- **Cash_acc(t)**: Cumulative realized profit (fees + yield - gas)

### Probabilistic Routing

Trade routing probability based on price deviation:

```
p_exec(t) = {
  1.0                    if d_t ≤ 0  (Better/Equal Price)
  exp(-λ * d_t / d_max)  if 0 < d_t < d_max
  0.0                    if d_t ≥ d_max  (Slippage Exceeded)
}
```

### Benchmark

Static Uniswap V3 position with:
- Fee: `f = 0.003` (0.3%)
- No rehypothecation
- Standard gas costs only for initialization

---

## 📡 API Endpoints

### 1. POST `/backtest/simple`

Run backtest with constant strategy parameters for all blocks.

**Request:**
```json
{
  "tokenAddress": "0xdd3B11eF34cd511a2DA159034a05fcb94D806686",
  "f_dyn_t": 0.005,      // Dynamic fee (0.5%)
  "delta_t": 0.99,       // Return 99% to user
  "b_t": 0.5,            // 50% in pool, 50% in farming
  "tau_t": 1000,         // Rebalance threshold ($1000)
  "initialCapital": 100000,
  "days": 1
}
```

**Example:**
```bash
curl -X POST http://localhost:3001/backtest/simple \
  -H "Content-Type: application/json" \
  -d '{
    "tokenAddress": "0xdd3B11eF34cd511a2DA159034a05fcb94D806686",
    "f_dyn_t": 0.005,
    "delta_t": 0.99,
    "b_t": 0.5,
    "tau_t": 1000,
    "initialCapital": 100000,
    "days": 1
  }'
```

**Response:**
```json
{
  "success": true,
  "summary": {
    "alpha": 0.0123,
    "alphaPercent": 1.23,
    "alphaAbsolute": 1234.56,
    "strategyNAV": 101234.56,
    "benchmarkNAV": 100000.00,
    "routingSuccessRate": 85.5,
    "totalRevenue": 2500.00,
    "totalGasCosts": 50.00,
    "rebalanceCount": 12
  },
  "results": {
    "breakdown": {
      "lPool": 50000,
      "lFarm": 50000,
      "cashAcc": 1234.56
    },
    "metrics": {
      "totalSwapsAttempted": 1500,
      "totalSwapsExecuted": 1282,
      "totalVolumeCaptured": 5000000,
      "totalSwapRevenue": 2000.00,
      "totalFarmingRevenue": 550.00,
      "totalGasCosts": 50.00,
      "routingSuccessRate": 85.5,
      "gasEfficiency": 51.0
    },
    "history": [...]
  }
}
```

---

### 2. POST `/backtest`

Run backtest with per-block control vectors (advanced).

**Request:**
```json
{
  "tokenAddress": "0xdd3B11eF34cd511a2DA159034a05fcb94D806686",
  "controls": [
    {
      "f_dyn_t": 0.005,
      "delta_t": 0.99,
      "b_t": 0.5,
      "tau_t": 1000
    },
    {
      "f_dyn_t": 0.006,
      "delta_t": 0.98,
      "b_t": 0.4,
      "tau_t": 1000
    },
    ...
  ],
  "initialCapital": 100000,
  "days": 1
}
```

**Example:**
```bash
curl -X POST http://localhost:3001/backtest \
  -H "Content-Type: application/json" \
  -d '{
    "tokenAddress": "0xdd3B11eF34cd511a2DA159034a05fcb94D806686",
    "controls": [
      {"f_dyn_t": 0.005, "delta_t": 0.99, "b_t": 0.5, "tau_t": 1000},
      {"f_dyn_t": 0.006, "delta_t": 0.98, "b_t": 0.4, "tau_t": 1000}
    ],
    "initialCapital": 100000,
    "days": 1
  }'
```

**Note:** The `controls` array must have the same length as the number of blocks in the data period.

---

### 3. GET `/health`

Health check endpoint.

**Example:**
```bash
curl http://localhost:3001/health
```

**Response:**
```json
{
  "status": "healthy"
}
```

---

## 🎯 Alpha Calculation

The **Alpha (α)** is calculated according to the evaluation metric defined in the framework:

```
α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T)
```

### Alpha Interpretation

- **α > 0**: Strategy outperforms benchmark (e.g., 0.05 = 5% outperformance)
- **α = 0**: Strategy matches benchmark
- **α < 0**: Strategy underperforms benchmark

### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `alpha` | decimal | Alpha as decimal (e.g., 0.05 = 5%) |
| `alphaPercent` | number | Alpha as percentage (e.g., 5.0) |
| `alphaAbsolute` | number | Dollar difference (NAV_strat - NAV_bench) |
| `strategyNAV` | number | Final NAV of the strategy |
| `benchmarkNAV` | number | Final NAV of the benchmark |

### Example

```json
{
  "alpha": 0.015,
  "alphaPercent": 1.5,
  "alphaAbsolute": 1500.00,
  "strategyNAV": 101500.00,
  "benchmarkNAV": 100000.00
}
```

This means the strategy outperformed the benchmark by **1.5%** (or **$1,500**).

---

## ⚙️ Configuration

Edit `config.js` to customize the backtesting engine:

```javascript
module.exports = {
  // The Graph Subgraph
  subgraphUrl: 'https://gateway.thegraph.com/api/subgraphs/id/...',
  theGraphApiKey: '',  // Optional: for higher rate limits
  
  // Routing Probability Parameters
  lambda: 0.01,        // Decay constant for routing probability
  dMax: 0.5,           // Maximum price deviation tolerance (50%)
  
  // Protocol Fee
  protocolFee: 0.0002, // 2 bps protocol fee (φ)
  
  // Query Settings
  queryTimeout: 30000, // 30 seconds
  maxDays: 30          // Maximum days for backtesting
};
```

### Environment Variables

Create a `.env` file (optional):

```bash
PORT=3001
SUBGRAPH_URL=https://gateway.thegraph.com/api/subgraphs/id/...
THE_GRAPH_API_KEY=your_api_key_here
LOG_LEVEL=INFO
```

---

## 💻 Examples

### Run Example Scripts

```bash
# Run example backtest
npm test
```

This will:
1. ✅ Test a simple strategy with constant parameters
2. ✅ Display Alpha, NAVs, and performance metrics
3. ✅ Show routing success rate and gas efficiency

### Example Output

```
🎯 ALPHA GENERATION:
   Alpha (α): 0.015000 (1.500%)
   Alpha (Absolute): $1500.00
   Strategy NAV: $101500.00
   Benchmark NAV: $100000.00

💰 STRATEGY BREAKDOWN:
   Pool Value: $50000.00
   Farming Value: $50000.00
   Cash Accumulated: $1500.00

📈 PERFORMANCE METRICS:
   Total Swaps Attempted: 1500
   Total Swaps Executed: 1282
   Routing Success Rate: 85.47%
   Volume Captured: $5,000,000.00

✅ STRATEGY WINS! Outperformed benchmark by 1.50% ($1500.00)
```

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                  ALA Backtesting Engine                      │
│                  (Express.js API Server)                     │
└─────────────────────────────────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        │                   │                   │
        ▼                   ▼                   ▼
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  Data        │    │  Backtester  │    │  Models      │
│  Manager     │    │  Engine      │    │  (Math)      │
└──────────────┘    └──────────────┘    └──────────────┘
        │                   │                   │
        │                   │                   │
        ▼                   ▼                   ▼
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  The Graph   │    │  Strategy    │    │  Routing     │
│  Subgraph    │    │  Simulation  │    │  Probability │
└──────────────┘    └──────────────┘    └──────────────┘
                            │
                            ▼
                   ┌──────────────┐
                   │  Alpha       │
                   │  Calculation │
                   └──────────────┘
```

### Components

1. **Data Manager**: Fetches historical data from The Graph
2. **Backtester Engine**: Simulates strategy execution block-by-block
3. **Models**: Mathematical models for routing, fees, IL, gas costs
4. **Alpha Calculator**: Computes final performance metric

---

## 📊 Performance Metrics

### Returned Metrics

| Metric | Description |
|--------|-------------|
| **Alpha** | Outperformance ratio (decimal) |
| **Alpha Percent** | Outperformance percentage |
| **Alpha Absolute** | Dollar difference |
| **Routing Success Rate** | % of swaps captured |
| **Total Revenue** | Swap fees + farming yield |
| **Total Gas Costs** | Hook updates + rebalances |
| **Gas Efficiency** | Revenue / Gas Costs ratio |
| **Rebalance Count** | Number of rebalances executed |
| **Volume Captured** | Total USD volume routed |

### History Data

Each block in the history includes:
- Block number and timestamp
- Strategy NAV and Benchmark NAV
- Alpha at that block
- Capital allocation (pool vs. farming)
- Swap activity
- Control parameters (θ_t)

---

## 🎓 Use Cases

### 1. Strategy Development

Test different parameter combinations:

```javascript
// Conservative strategy
{
  "f_dyn_t": 0.0035,
  "delta_t": 1.0,
  "b_t": 0.8,
  "tau_t": 5000
}

// Aggressive strategy
{
  "f_dyn_t": 0.01,
  "delta_t": 0.98,
  "b_t": 0.2,
  "tau_t": 500
}
```

### 2. Parameter Optimization

Find optimal parameters for different market conditions:

```bash
# Test multiple configurations
for fee in 0.003 0.005 0.01; do
  curl -X POST http://localhost:3001/backtest/simple \
    -H "Content-Type: application/json" \
    -d "{\"f_dyn_t\": $fee, ...}"
done
```

### 3. ML Training

Generate training data for reinforcement learning:

```javascript
// Get history for each backtest
const history = results.history;
// Use as training data for RL agents
```

---

## 🐛 Troubleshooting

### Data Service Not Available

**Error:** `Failed to fetch data`

**Solution:**
- Ensure ALA Data Service is running
- Check `config.js` has correct subgraph URL
- Verify The Graph API key if rate limited

### Controls Length Mismatch

**Error:** `Controls length must match blocks length`

**Solution:**
- Ensure control vectors array has same length as blocks
- Check data period matches control period
- Verify blocks are sequential

### No Data Found

**Error:** `No pool data found for this token`

**Solution:**
- Verify token address is correct
- Ensure token has at least one pool with liquidity
- Check The Graph subgraph is accessible

### Backtest Timeout

**Error:** `Request timeout`

**Solution:**
- Reduce `days` parameter (fewer blocks = faster)
- Increase `queryTimeout` in config
- Check network connectivity

---

## 📖 Resources

### Related Repositories

- **[ALA Data Service](../data)**: Historical data API
- **[ALA Model Creation](../model-creation-example)**: Strategy generation pipeline
- **[ALA Frontend](../frontend)**: Web interface

### Documentation

- [ALA Evaluation Framework](../../frontend/public/ALA_hackathon%20(3).pdf): Mathematical framework (Section 4)
- [Uniswap V3 Documentation](https://docs.uniswap.org/): Protocol details
- [The Graph Documentation](https://thegraph.com/docs/): Data queries

### API Reference

- **Alpha Formula**: `α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T)`
- **Benchmark**: Static Uniswap V3, f=0.3%, no rehypothecation
- **Routing**: Probabilistic based on price deviation

---

## 📝 Scripts

```bash
npm start            # Start backtesting server
npm test            # Run example backtest
```

---

## 🤝 Contributing

This is part of the **ALA (Autonomous Liquidity Agents)** project. For contributions, please see the main repository.

---

## 📄 License

MIT License - see LICENSE file for details

---

<div align="center">

**Built with ❤️ for the DeFi community**

[ALA Project](https://github.com/ALA-eth-global) • [Documentation](https://github.com/ALA-eth-global) • [Report Issue](https://github.com/ALA-eth-global/testing/issues)

</div>
