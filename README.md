# ALA Backtesting Engine

**Autonomous Liquidity Agents - Strategy Evaluation Framework**

A probabilistic backtesting engine that evaluates dynamic liquidity provisioning strategies on Uniswap V4 hooks against a static benchmark.

## 📚 Mathematical Framework

Based on the formal evaluation framework documented in `frontend/public/ALA_hackathon (3).pdf`, this engine simulates:

- **Dynamic Fee Adjustments** (per block)
- **Delta Parameter** (spread capture/subsidization)
- **Rehypothecation** (capital allocation between Pool and Aave)
- **Probabilistic Routing** (based on price competitiveness)
- **Impermanent Loss** (full-range AMM model)
- **Gas Costs** (hook updates, rebalances)

## 🚀 Quick Start

### Prerequisites

Make sure the main data service is running:
```bash
# In parent directory
npm start
```

### Install & Run

```bash
# Install dependencies
npm install

# Start backtesting server
npm start

# In another terminal, run examples
npm test
```

## 📡 API Endpoints

### 1. POST `/backtest/simple`

Run backtest with constant strategy parameters.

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
    "totalGasCosts": 50.00
  },
  "results": {
    "breakdown": {
      "lPool": 50000,
      "lFarm": 50000,
      "cashAcc": 1234.56
    },
    "metrics": { ... },
    "history": [ ... ]
  }
}
```

### 2. POST `/backtest`

Run backtest with per-block control vectors.

**Request:**
```json
{
  "tokenAddress": "0x...",
  "controls": [
    { "f_dyn_t": 0.005, "delta_t": 0.99, "b_t": 0.5, "tau_t": 1000 },
    { "f_dyn_t": 0.006, "delta_t": 0.98, "b_t": 0.4, "tau_t": 1000 },
    ...
  ],
  "initialCapital": 100000,
  "days": 1
}
```

**Note:** Length of `controls` array must match number of blocks.

## 📊 Strategy Parameters

### `f_dyn_t` - Dynamic Fee
- **Type:** Float (0.0 - 1.0)
- **Description:** Absolute fee level for the block
- **Example:** 0.005 = 0.5% fee
- **Default:** 0.003 (0.3%)

### `delta_t` - Delta Parameter
- **Type:** Float (0.0 - ∞)
- **Description:** Fraction of tokens returned to trader
- **Example:** 
  - `0.99` = Return 99%, keep 1% spread
  - `1.0` = Standard execution (no spread)
  - `1.01` = Subsidize by 1%
- **Default:** 1.0

### `b_t` - Pool Buffer
- **Type:** Float (0.0 - 1.0)
- **Description:** Target fraction of capital in pool
- **Example:** 0.5 = 50% in pool, 50% in Aave
- **Default:** 1.0 (no farming)

### `tau_t` - Rebalance Threshold
- **Type:** Float (USD)
- **Description:** Minimum deviation to trigger rebalance
- **Example:** 1000 = Only rebalance if deviation > $1000
- **Default:** Infinity (never rebalance)

## 🧮 Mathematical Models

### Routing Probability

```
p_exec(t) = 
  1                            if d_t ≤ 0  (better price)
  exp(-λ * d_t / d_max)       if 0 < d_t < d_max
  0                            if d_t ≥ d_max  (too expensive)

where d_t = (P_eff - P_mkt) / P_mkt
```

### Swap Revenue (with Protocol Fee)

```
R_swap = [V_swap × f_t + V_swap × (1 - f_t) × (1 - δ_t)] - V_swap × φ
         ↑                ↑                                  ↑
    Dynamic fee      Delta spread                    Protocol fee (5 bps)
```

**Protocol Fee**: `φ = 0.0005` (5 basis points) is always deducted from gross revenue.  
This fee compensates:
- Protocol maintainers
- Strategy creators (data scientists)
- Infrastructure costs

**Profitability Condition**: For a trade to be net profitable, the combined fee and spread must exceed the 5 bps protocol friction.

### Impermanent Loss

```
Full-range AMM: x(t) * y(t) = k (constant)

x(t) = sqrt(k / P_rel(t))
y(t) = sqrt(k * P_rel(t))

IL = 1 - V_AMM / V_hold
```

### Farming Yield

```
R_farm = L_farm * (APY / blocks_per_year)
```

### Gas Costs

```
C_gas = 
  75,000 gas   (hook update)
  150,000 gas  (rebalance)
  300,000 gas  (emergency)
```

## 📈 Example Strategies

### Balanced Strategy
```json
{
  "f_dyn_t": 0.005,   // 0.5% fee
  "delta_t": 0.99,    // 1% spread
  "b_t": 0.5,         // 50/50 split
  "tau_t": 1000       // $1k threshold
}
```

### Aggressive Strategy
```json
{
  "f_dyn_t": 0.01,    // 1.0% fee
  "delta_t": 0.98,    // 2% spread
  "b_t": 0.2,         // 80% farming
  "tau_t": 500        // $500 threshold
}
```

### Conservative Strategy
```json
{
  "f_dyn_t": 0.0035,  // 0.35% fee
  "delta_t": 1.0,     // No spread
  "b_t": 0.8,         // 20% farming
  "tau_t": 5000       // $5k threshold
}
```

## 🧪 Running Tests

```bash
# Run all example strategies
npm test

# Output includes:
# - Alpha generation
# - NAV breakdown
# - Routing success rate
# - Revenue breakdown
# - Gas efficiency
```

## 📁 Data Sources

The backtester uses historical data from the main API:
- `swaps.csv` - Individual trades with volume and gas costs
- `pool_stats.csv` - Block-level price, liquidity, tick data
- `/api/aave-apy/history` - Historical lending APY

Data is automatically downloaded and cached in `./data/`.

## 🔬 Output Metrics

### Alpha Metrics

The **Alpha (α)** is calculated according to the evaluation metric defined in the framework:

$$
\alpha = \frac{\text{NAV}_{\text{strat}}(T) - \text{NAV}_{\text{bench}}(T)}{\text{NAV}_{\text{bench}}(T)}
$$

Where:
- **α (Alpha):** Decimal outperformance ratio (e.g., 0.05 = 5% outperformance)
- **Alpha Percent:** Alpha expressed as percentage (α × 100)
- **Alpha Absolute:** Dollar difference (NAV_strat - NAV_bench) for reference
- **Strategy NAV:** Final net asset value of the ALA strategy
- **Benchmark NAV:** Final net asset value of static Uniswap V3 LP (f=0.3%, no rehypothecation)

The benchmark represents a static Uniswap V3 position with default fees (0.3%) and no active management, as defined in the evaluation framework.

### Performance Metrics
- **Routing Success Rate:** % of swaps captured
- **Volume Captured:** Total USD volume traded
- **Total Revenue:** Swap fees + farming yield
- **Gas Efficiency:** Revenue / Gas Costs ratio

### Strategy Breakdown
- **Pool Value:** Capital in Uniswap pool
- **Farming Value:** Capital in Aave
- **Cash Accumulated:** Realized P&L

## 🎯 Use Cases

1. **Strategy Optimization:** Test different parameter combinations
2. **Risk Assessment:** Evaluate downside scenarios
3. **Gas Cost Analysis:** Find optimal rebalance thresholds
4. **Routing Analysis:** Understand price competitiveness
5. **ML Training:** Generate training data for RL agents

## 🧠 ML Integration

The backtester can be used to train RL agents:

```python
# Pseudocode for RL training
for episode in episodes:
    state = get_initial_state()
    
    for block in blocks:
        # Agent decides parameters
        action = agent.predict(state)
        theta = {
            'f_dyn_t': action[0],
            'delta_t': action[1],
            'b_t': action[2],
            'tau_t': action[3]
        }
        
        # Run backtest
        result = backtest(theta)
        reward = result.alpha
        
        # Update agent
        agent.learn(state, action, reward)
```

## 🔧 Configuration

Environment variables (optional):
```bash
PORT=3001                          # Server port
API_BASE_URL=http://localhost:3000 # Main data API
```

## 📝 Notes

- **Full-Range Model:** The benchmark uses a full-range AMM model for IL calculation (not concentrated liquidity)
- **Probabilistic Routing:** Trade execution is stochastic based on price competitiveness
- **Gas Costs:** Estimated based on typical Arbitrum gas consumption
- **AAVE APY:** Uses historical WETH lending rates from DefiLlama

## 🚧 Limitations

1. **No Concentrated Range:** Benchmark is full-range, not a specific tick range
2. **Simplified Gas:** Gas costs are estimates, not exact measurements
3. **Single Pool:** Currently evaluates one pool at a time
4. **No MEV:** Does not model sandwich attacks or JIT liquidity
5. **Historical Only:** Cannot predict future market conditions

## 📚 References

- See LaTeX document for full mathematical framework
- Uniswap V3/V4 documentation
- AAVE V3 protocol documentation

---

Built for ETHGlobal Hackathon 2025

