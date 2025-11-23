/**
 * ALA Backtester Engine
 * Simulates ALA strategy vs static benchmark
 */

const models = require('./models');
const config = require('./config');

class Backtester {
  constructor(initialCapital = 100000) {
    this.initialCapital = initialCapital;
    this.reset();
  }

  reset() {
    // Strategy state - will be initialized with first control vector θ_0
    this.strategy = {
      lPool: null,  // Will be set from θ_0.b_t in runBacktest
      lFarm: null,  // Will be set from θ_0.b_t in runBacktest
      cashAcc: 0,
      lastTheta: null,
      k: null  // Will be set from initial price
    };

    // Benchmark state - NO rehypothecation (as per LaTeX document)
    this.benchmark = {
      lPool: this.initialCapital,  // 100% in pool always
      cashAcc: 0,
      k: null
    };

    // Metrics
    this.metrics = {
      totalSwapsAttempted: 0,
      totalSwapsExecuted: 0,
      totalSwapsRejected: 0,
      totalVolumeCaptured: 0,
      totalVolumeRejected: 0,
      totalSwapRevenue: 0,
      totalFarmingRevenue: 0,
      totalGasCosts: 0,
      rebalanceCount: 0,
      hookUpdateCount: 0,
      // Debug: track price deviations
      deviationStats: {
        count: 0,
        sum: 0,
        min: Infinity,
        max: -Infinity
      }
    };

    // History for debugging
    this.history = [];
  }

  /**
   * Initialize the AMM invariant k based on initial state
   * Following LaTeX document: Full-Range AMM with x*y = k
   * 
   * For a full-range position at initial price P_rel:
   *   x(0) = sqrt(k / P_rel(0))
   *   y(0) = sqrt(k * P_rel(0))
   * 
   * Given initial capital V and 50-50 value split:
   *   x(0) * P_rel(0) = V/2  (value in token0)
   *   y(0) = V/2             (value in token1)
   * 
   * From these: k = x(0) * y(0)
   */
  initializeInvariant(initialPrice) {
    if (initialPrice <= 0) {
      throw new Error('Initial price must be positive');
    }

    // Strategy initialization
    const stratValue = this.strategy.lPool;
    // For 50-50 value split: x * P_rel = V/2, y = V/2
    const y0_strat = stratValue / 2; // Value in token1 (numeraire)
    const x0_strat = (stratValue / 2) / initialPrice; // Value in token0
    this.strategy.k = x0_strat * y0_strat;

    // Benchmark initialization (same logic)
    const benchValue = this.benchmark.lPool;
    const y0_bench = benchValue / 2;
    const x0_bench = (benchValue / 2) / initialPrice;
    this.benchmark.k = x0_bench * y0_bench;

    console.log(`[Backtester] Initialized AMM invariants:`);
    console.log(`  Strategy: k=${this.strategy.k.toFixed(2)}, x0=${x0_strat.toFixed(4)}, y0=${y0_strat.toFixed(2)}`);
    console.log(`  Benchmark: k=${this.benchmark.k.toFixed(2)}, x0=${x0_bench.toFixed(4)}, y0=${y0_bench.toFixed(2)}`);
    console.log(`  Initial Price (P_rel): ${initialPrice.toFixed(6)}`);
  }

  /**
   * Run backtest for a sequence of pool stats with swaps and controls
   * @param {Array} poolStats - Array of BLOCK-LEVEL pool state snapshots (from swaps)
   * @param {Array} swaps - Array of swap data (from subgraph)
   * @param {Array} controls - Array of control vectors θ_t (ONE PER BLOCK)
   * @param {Object} aaveAPY - AAVE APY history
   */
  async runBacktest(poolStats, swaps, controls, aaveAPY) {
    console.log(`\n[Backtester] Starting backtest:`);
    console.log(`  Pool Stats Samples (Blocks): ${poolStats.length}`);
    console.log(`  Total Swaps: ${swaps.length}`);
    console.log(`  Control Vectors: ${controls.length}`);
    console.log(`\n[Backtester] Routing Probability Parameters:`);
    console.log(`  Lambda (λ): ${config.lambda} (lower = more permissive)`);
    console.log(`  dMax: ${config.dMax} (${(config.dMax * 100).toFixed(2)}% max deviation)`);
    
    if (poolStats.length === 0) {
      throw new Error('No pool stats provided');
    }

    if (controls.length !== poolStats.length) {
      throw new Error(`Controls length (${controls.length}) must match pool stats length (${poolStats.length})`);
    }

    // Initialize strategy allocation using FIRST control vector θ_0
    const theta_0 = controls[0];
    const b_0 = theta_0.b_t;
    
    this.strategy.lPool = this.initialCapital * b_0;        // According to θ_0
    this.strategy.lFarm = this.initialCapital * (1 - b_0);  // According to θ_0
    
    console.log(`\n[Backtester] Initialized strategy with θ_0:`);
    console.log(`  b_0 (Pool Buffer): ${b_0}`);
    console.log(`  L_pool(0): $${this.strategy.lPool.toFixed(2)} (${(b_0 * 100).toFixed(1)}%)`);
    console.log(`  L_farm(0): $${this.strategy.lFarm.toFixed(2)} (${((1 - b_0) * 100).toFixed(1)}%)`);

    // Initialize AMM invariant k with first pool state price
    const initialPrice = poolStats[0].token0_price || 1.0;
    if (initialPrice <= 0) {
      throw new Error(`Invalid initial price: ${initialPrice}`);
    }
    
    this.initializeInvariant(initialPrice);

    // Process each pool state sample (one per block)
    for (let i = 0; i < poolStats.length; i++) {
      const poolState = poolStats[i];
      const theta = controls[i]; // ONE control vector per block
      
      await this.processPoolState(poolState, swaps, theta, aaveAPY);
      
      // Log progress
      if (i % 50 === 0 || i === poolStats.length - 1) {
        console.log(`[Backtester] Processed ${i + 1}/${poolStats.length} blocks...`);
      }
    }

    // Calculate final results
    return this.getFinalResults();
  }

  /**
   * Process a single pool state sample (one block)
   */
  async processPoolState(poolState, allSwaps, theta, aaveAPY) {
    const blockNumber = poolState.block_number;
    const timestamp = poolState.timestamp;
    const price = poolState.token0_price || 1.0;
    const priceUSD = 1.0; // Token1 is numeraire

    // Get swaps for THIS SPECIFIC BLOCK
    const swapsInBlock = allSwaps.filter(s => s.block_number === blockNumber);

    // Get AAVE APY
    const apy = this.getAPYForTimestamp(poolState.timestamp_readable, aaveAPY);

    // === STRATEGY ===
    
    // 1. Update inventory values based on price (IL effect)
    this.updateInventoryValues(price, priceUSD);

    // 2. Process swaps
    const swapResults = this.processSwaps(swapsInBlock, theta, price);
    
    // 3. Accrue farming yield (per block)
    const farmingYield = models.calculateFarmingYield(
      this.strategy.lFarm,
      apy,
      2628000 // Arbitrum: ~2.6M blocks/year
    );
    this.strategy.cashAcc += farmingYield;
    this.metrics.totalFarmingRevenue += farmingYield;

    // 4. Check if rebalance needed
    const rebalanceResult = models.calculateRebalanceFlow(
      this.strategy.lPool,
      this.strategy.lFarm,
      theta.b_t,
      theta.tau_t
    );

    if (rebalanceResult.shouldRebalance) {
      this.executeRebalance(rebalanceResult);
      const gasCost = models.calculateGasCosts(poolState.gas_price || 0.000000001, {
        rebalance: true
      });
      this.strategy.cashAcc -= gasCost;
      this.metrics.totalGasCosts += gasCost;
      this.metrics.rebalanceCount++;
    }

    // 5. Check if hook parameters changed
    if (this.strategy.lastTheta && this.thetaChanged(theta, this.strategy.lastTheta)) {
      const gasCost = models.calculateGasCosts(poolState.gas_price || 0.000000001, {
        hookUpdate: true
      });
      this.strategy.cashAcc -= gasCost;
      this.metrics.totalGasCosts += gasCost;
      this.metrics.hookUpdateCount++;
    }
    this.strategy.lastTheta = { ...theta };

    // === BENCHMARK ===
    
    // Benchmark collects default fees (0.3%)
    const benchmarkRevenue = swapsInBlock.reduce((sum, swap) => {
      return sum + (swap.amount_usd || 0) * 0.003;
    }, 0);
    this.benchmark.cashAcc += benchmarkRevenue;

    // Store history
    const strategyNAV = this.getStrategyNAV();
    const benchmarkNAV = this.getBenchmarkNAV();
    // Alpha formula: α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T)
    // Reference: frontend/public/ALA_hackathon (3).pdf, Section 4
    const alpha = benchmarkNAV > 0 ? (strategyNAV - benchmarkNAV) / benchmarkNAV : 0;
    
    this.history.push({
      blockNumber,
      timestamp,
      timestampReadable: poolState.timestamp_readable,
      price,
      
      // NAVs and Alpha
      strategyNAV,
      benchmarkNAV,
      alpha,
      alphaPercent: alpha * 100, // Convert to percentage for display
      
      // Strategy breakdown
      strategy: {
        lPool: this.strategy.lPool,
        lFarm: this.strategy.lFarm,
        cashAcc: this.strategy.cashAcc
      },
      
      // Benchmark breakdown
      benchmark: {
        lPool: this.benchmark.lPool,
        cashAcc: this.benchmark.cashAcc
      },
      
      // Trading activity
      swapCount: swapsInBlock.length,
      swapVolume: swapResults.totalVolume,
      swapRevenue: swapResults.totalRevenue,
      swapsExecuted: swapResults.executed,
      swapsRejected: swapResults.rejected,
      
      // Yield
      farmingYield,
      
      // Control parameters
      theta: { ...theta },
      
      // Rebalance
      rebalanced: rebalanceResult.shouldRebalance,
      rebalanceAmount: rebalanceResult.amount || 0
    });
  }

  /**
   * Update inventory values based on current price (IL effect)
   */
  updateInventoryValues(price, priceUSD) {
    // Strategy
    const stratInv = models.reconstructInventory(this.strategy.k, price);
    this.strategy.lPool = models.calculateMTMValue(
      stratInv.x,
      stratInv.y,
      price,
      priceUSD
    );

    // Farming capital moves with the numeraire (token1)
    // In practice, this depends on what's farmed, but we assume it tracks USD value
    // No action needed - lFarm already in USD

    // Benchmark
    const benchInv = models.reconstructInventory(this.benchmark.k, price);
    this.benchmark.lPool = models.calculateMTMValue(
      benchInv.x,
      benchInv.y,
      price,
      priceUSD
    );
  }

  /**
   * Process swaps for current block
   */
  processSwaps(swaps, theta, priceMkt) {
    let totalRevenue = 0;
    let totalVolume = 0;
    let executed = 0;
    let rejected = 0;

    for (const swap of swaps) {
      this.metrics.totalSwapsAttempted++;

      const volume = swap.amount_usd || 0;
      if (volume === 0) continue;

      // Determine absolute dynamic fee level (fallback to default 0.3%)
      const fDefault = 0.003;
      const dynamicFee = (
        theta.f_dyn_t ??
        theta.f_t ??
        fDefault
      );
      const appliedFee = Math.max(dynamicFee, 0); // guard against negatives

      // Calculate price deviation
      const { deviation } = models.calculatePriceDeviation(
        priceMkt,
        appliedFee,
        theta.delta_t
      );

      // Track deviation statistics for debugging
      this.metrics.deviationStats.count++;
      this.metrics.deviationStats.sum += deviation;
      this.metrics.deviationStats.min = Math.min(this.metrics.deviationStats.min, deviation);
      this.metrics.deviationStats.max = Math.max(this.metrics.deviationStats.max, deviation);

      // Calculate routing probability (using lambda and dMax from config)
      const pExec = models.calculateRoutingProbability(
        deviation,
        config.dMax,
        config.lambda
      );

      // Simulate routing (Bernoulli trial)
      const executed_flag = Math.random() < pExec;

      if (executed_flag) {
        // Calculate revenue
        const revenue = models.calculateSwapRevenue(
          volume,
          appliedFee,
          theta.delta_t,
          config.protocolFee
        );

        totalRevenue += revenue;
        totalVolume += volume;
        executed++;

        this.strategy.cashAcc += revenue;
        this.metrics.totalSwapsExecuted++;
        this.metrics.totalVolumeCaptured += volume;
        this.metrics.totalSwapRevenue += revenue;
      } else {
        rejected++;
        this.metrics.totalSwapsRejected++;
        this.metrics.totalVolumeRejected += volume;
      }
    }

    return { totalRevenue, totalVolume, executed, rejected };
  }

  /**
   * Execute rebalance
   */
  executeRebalance(rebalanceResult) {
    this.strategy.lPool = rebalanceResult.targetPool;
    this.strategy.lFarm = rebalanceResult.targetFarm;
  }

  /**
   * Check if theta changed
   */
  thetaChanged(theta1, theta2) {
    const fee1 = theta1.f_dyn_t || theta1.f_t;
    const fee2 = theta2.f_dyn_t || theta2.f_t;
    return (
      fee1 !== fee2 ||
      theta1.delta_t !== theta2.delta_t ||
      theta1.b_t !== theta2.b_t ||
      theta1.tau_t !== theta2.tau_t
    );
  }

  /**
   * Get AAVE APY for timestamp
   */
  getAPYForTimestamp(timestamp, aaveAPY) {
    if (!aaveAPY || !aaveAPY.length) {
      return 1.5; // Default 1.5% if no data
    }

    // Find closest APY data point
    const targetTime = new Date(timestamp).getTime();
    let closest = aaveAPY[0];
    let minDiff = Math.abs(new Date(closest.timestamp).getTime() - targetTime);

    for (const point of aaveAPY) {
      const diff = Math.abs(new Date(point.timestamp).getTime() - targetTime);
      if (diff < minDiff) {
        minDiff = diff;
        closest = point;
      }
    }

    return closest.apy || 1.5;
  }

  /**
   * Get default controls (benchmark)
   */
  getDefaultControls() {
    return {
      f_t: 0.003,      // 0.3% fee (use f_t for consistency)
      f_dyn_t: 0.003,  // 0.3% fee (backward compatibility)
      delta_t: 1.0,    // No spread
      b_t: 1.0,        // 100% in pool
      tau_t: Infinity  // Never rebalance
    };
  }

  /**
   * Calculate current NAVs
   */
  getStrategyNAV() {
    return this.strategy.lPool + this.strategy.lFarm + this.strategy.cashAcc;
  }

  getBenchmarkNAV() {
    return this.benchmark.lPool + this.benchmark.cashAcc;
  }

  /**
   * Get final results
   * 
   * Alpha formula as defined in the evaluation framework:
   * α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T)
   * 
   * Reference: frontend/public/ALA_hackathon (3).pdf, Section 4 "Evaluation Metric"
   * 
   * The benchmark is a static Uniswap V3 position with f=0.003 (0.3%),
   * no rehypothecation, and standard gas costs only for initialization.
   */
  getFinalResults() {
    const strategyNAV = this.getStrategyNAV();
    const benchmarkNAV = this.getBenchmarkNAV();
    // Alpha formula: α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T)
    // Returns decimal (e.g., 0.05 = 5% outperformance)
    const alpha = benchmarkNAV > 0 ? (strategyNAV - benchmarkNAV) / benchmarkNAV : 0;
    const alphaPercent = alpha * 100; // Convert to percentage for display

    // Calculate additional metrics
    const routingSuccessRate = this.metrics.totalSwapsAttempted > 0
      ? (this.metrics.totalSwapsExecuted / this.metrics.totalSwapsAttempted) * 100
      : 0;

    const gasEfficiency = this.metrics.totalGasCosts > 0
      ? (this.metrics.totalSwapRevenue + this.metrics.totalFarmingRevenue) / this.metrics.totalGasCosts
      : 0;

    // Calculate deviation statistics
    const avgDeviation = this.metrics.deviationStats.count > 0
      ? this.metrics.deviationStats.sum / this.metrics.deviationStats.count
      : 0;

    return {
      alpha, // α = (NAV_strat(T) - NAV_bench(T)) / NAV_bench(T) as decimal
      alphaPercent, // Alpha as percentage (alpha * 100)
      alphaAbsolute: strategyNAV - benchmarkNAV, // Absolute dollar difference for reference
      strategyNAV,
      benchmarkNAV,
      initialCapital: this.initialCapital,
      
      breakdown: {
        lPool: this.strategy.lPool,
        lFarm: this.strategy.lFarm,
        cashAcc: this.strategy.cashAcc
      },

      metrics: {
        ...this.metrics,
        routingSuccessRate,
        gasEfficiency,
        avgRevenuePerSwap: this.metrics.totalSwapsExecuted > 0
          ? this.metrics.totalSwapRevenue / this.metrics.totalSwapsExecuted
          : 0,
        avgDeviation,
        minDeviation: this.metrics.deviationStats.min === Infinity ? 0 : this.metrics.deviationStats.min,
        maxDeviation: this.metrics.deviationStats.max === -Infinity ? 0 : this.metrics.deviationStats.max
      },

      history: this.history
    };
  }
}

module.exports = Backtester;

