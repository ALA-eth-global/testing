/**
 * ALA Backtesting Models
 * Mathematical models for strategy evaluation
 */

/**
 * Calculate routing probability based on price deviation
 * p_exec = exp(-λ * d_t / d_max) for 0 < d_t < d_max
 */
function calculateRoutingProbability(priceDeviation, dMax = 0.5, lambda = 0.01) {
  if (priceDeviation <= 0) {
    // Better or equal price - always route
    return 1.0;
  }
  
  if (priceDeviation >= dMax) {
    // Slippage exceeded - never route
    return 0.0;
  }
  
  // Exponential decay
  return Math.exp(-lambda * (priceDeviation / dMax));
}

/**
 * Calculate effective price and deviation
 * P_eff = P_mkt * (1 + f_t) / delta_t
 * d_t = (P_eff - P_mkt) / P_mkt
 */
function calculatePriceDeviation(priceMkt, dynamicFee, delta) {
  const pEff = priceMkt * (1 + dynamicFee) / delta;
  const deviation = (pEff - priceMkt) / priceMkt;
  return { pEff, deviation };
}

/**
 * Calculate swap revenue with protocol fee deduction
 * 
 * Revenue formula from the paper:
 * R_swap = [V_swap * f_t + V_swap * (1 - f_t) * (1 - delta_t)] - V_swap * φ
 * 
 * Where:
 * - First term: Dynamic fee revenue
 * - Second term: Spread captured via delta
 * - Third term: Protocol fee (5 bps = 0.0005)
 * 
 * The protocol enforces a fixed hook fee φ on the notional volume as compensation
 * for the protocol and strategy creators (data scientists).
 * 
 * @param {number} volumeUsd - Swap volume in USD
 * @param {number} dynamicFee - Dynamic fee f_t (absolute, e.g., 0.003 for 0.3%)
 * @param {number} delta - Delta parameter (typically ~0.99)
 * @param {number} protocolFee - Protocol fee φ (default 0.0002 = 2 bps)
 * @returns {number} Net swap revenue after protocol fee
 */
function calculateSwapRevenue(volumeUsd, dynamicFee, delta, protocolFee = 0.0002) {
  // Gross revenue from dynamic fee
  const directFeeRevenue = volumeUsd * dynamicFee;
  
  // Gross revenue from spread (delta capture)
  const deltaSpreadRevenue = volumeUsd * (1 - dynamicFee) * (1 - delta);
  
  // Protocol fee deduction (always applied)
  const protocolFeeDeduction = volumeUsd * protocolFee;
  
  // Net revenue: For the strategy to be profitable on a trade,
  // the sum of fee + spread must exceed the protocol friction
  const netRevenue = directFeeRevenue + deltaSpreadRevenue - protocolFeeDeduction;
  
  return netRevenue;
}

/**
 * Calculate full-range AMM inventory reconstruction
 * Based on constant product: x * y = k
 * x(t) = sqrt(k / P_rel(t))
 * y(t) = sqrt(k * P_rel(t))
 */
function reconstructInventory(k, priceRel) {
  const x = Math.sqrt(k / priceRel);
  const y = Math.sqrt(k * priceRel);
  return { x, y };
}

/**
 * Calculate Impermanent Loss
 * IL = 1 - V_AMM / V_hold
 */
function calculateImpermanentLoss(price0, priceCurrent, k) {
  // Initial inventory
  const { x: x0, y: y0 } = reconstructInventory(k, price0);
  
  // Current inventory (AMM automatically rebalances)
  const { x: xCurrent, y: yCurrent } = reconstructInventory(k, priceCurrent);
  
  // Hold value (if we never traded)
  const vHold = x0 * priceCurrent + y0;
  
  // AMM value (with rebalancing)
  const vAMM = xCurrent * priceCurrent + yCurrent;
  
  // IL as percentage
  const il = 1 - (vAMM / vHold);
  
  return {
    il,
    vAMM,
    vHold,
    xCurrent,
    yCurrent,
    x0,
    y0
  };
}

/**
 * Calculate mark-to-market value
 * V_AMM(t) = x(t) * P_rel(t) * P_USD(t) + y(t) * P_USD(t)
 */
function calculateMTMValue(x, y, priceRel, priceUSD) {
  return x * priceRel * priceUSD + y * priceUSD;
}

/**
 * Calculate farming yield for a block
 * R_farm = L_farm * (APY / blocks_per_year)
 */
function calculateFarmingYield(farmingCapital, apyAnnual, blocksPerYear = 2628000) {
  // Arbitrum: ~0.25s per block = 4 blocks/s = 126M blocks/year
  // Conservative: 2.628M blocks/year (12s blocks)
  return farmingCapital * (apyAnnual / 100) / blocksPerYear;
}

/**
 * Calculate gas costs in USD
 * @param {number} gasPriceWei - Gas price in wei (from subgraph)
 * @param {object} actions - Actions taken (hookUpdate, rebalance, emergency)
 * @param {number} ethPriceUSD - ETH price in USD (default: $2500)
 * @returns {number} Total gas cost in USD
 */
function calculateGasCosts(gasPriceWei, actions, ethPriceUSD = 2500) {
  const GAS_COSTS = {
    hookUpdate: 75000,      // Update hook parameters
    rebalance: 150000,      // Deposit/withdraw from Aave
    emergency: 300000       // Emergency withdraw + swap
  };
  
  let totalGasUnits = 0;
  
  if (actions.hookUpdate) {
    totalGasUnits += GAS_COSTS.hookUpdate;
  }
  
  if (actions.rebalance) {
    totalGasUnits += GAS_COSTS.rebalance;
  }
  
  if (actions.emergency) {
    totalGasUnits += GAS_COSTS.emergency;
  }
  
  // Convert wei to ETH, then to USD
  // Formula: (gasUnits * gasPriceWei / 1e18) * ethPriceUSD
  const totalGasEth = (totalGasUnits * gasPriceWei) / 1e18;
  const totalGasUSD = totalGasEth * ethPriceUSD;
  
  return totalGasUSD;
}

/**
 * Calculate rebalance flow
 * Returns amount to move (positive = pool -> farm, negative = farm -> pool)
 */
function calculateRebalanceFlow(lPool, lFarm, bufferTarget, threshold) {
  const wTotal = lPool + lFarm;
  const targetPool = bufferTarget * wTotal;
  const targetFarm = (1 - bufferTarget) * wTotal;
  
  const deltaFlow = targetFarm - lFarm;
  
  // Only rebalance if deviation exceeds threshold
  if (Math.abs(deltaFlow) > threshold) {
    return {
      shouldRebalance: true,
      flow: deltaFlow,
      targetPool,
      targetFarm
    };
  }
  
  return {
    shouldRebalance: false,
    flow: 0,
    targetPool: lPool,
    targetFarm: lFarm
  };
}

module.exports = {
  calculateRoutingProbability,
  calculatePriceDeviation,
  calculateSwapRevenue,
  reconstructInventory,
  calculateImpermanentLoss,
  calculateMTMValue,
  calculateFarmingYield,
  calculateGasCosts,
  calculateRebalanceFlow
};

