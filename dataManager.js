/**
 * Data Manager
 * Handles fetching historical data directly from The Graph subgraph
 * Uses same strategy as main server
 */

const axios = require('axios');
const config = require('./config');

class DataManager {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Execute GraphQL query against The Graph
   * EXACTLY like main server
   */
  async executeGraphQLQuery(query, variables) {
    // Build headers EXACTLY like main server
    const headers = { 'Content-Type': 'application/json' };
    
    // Add API key if configured (REQUIRED for gateway)
    if (config.theGraphApiKey) {
      headers['Authorization'] = `Bearer ${config.theGraphApiKey}`;
    }

    try {
      const response = await axios.post(
        config.subgraphUrl,
        { query, variables },
        { 
          headers,
          timeout: config.queryTimeout 
        }
      );

      if (response.data.errors) {
        throw new Error(`GraphQL errors: ${JSON.stringify(response.data.errors)}`);
      }

      return response.data.data || {};
    } catch (error) {
      throw new Error(`Failed to query subgraph: ${error.message}`);
    }
  }

  /**
   * Get the most liquid pool for a given token address
   */
  async getPoolFromToken(tokenAddress) {
    const query = `
      query GetPoolForToken($tokenId: ID!) {
        token(id: $tokenId) {
          id
          symbol
          name
          whitelistPools(
            first: 1
            orderBy: totalValueLockedUSD
            orderDirection: desc
          ) {
            id
            feeTier
            totalValueLockedUSD
            token0 {
              id
              symbol
              name
              decimals
            }
            token1 {
              id
              symbol
              name
              decimals
            }
          }
        }
      }
    `;

    const tokenId = tokenAddress.toLowerCase();
    console.log(`[DataManager] Looking up most liquid pool for token ${tokenId}`);

    const data = await this.executeGraphQLQuery(query, { tokenId });
    
    if (!data.token || !data.token.whitelistPools || data.token.whitelistPools.length === 0) {
      throw new Error(`No pools found for token ${tokenAddress}`);
    }

    const pool = data.token.whitelistPools[0];
    console.log(`[DataManager] Found pool ${pool.id} with TVL $${parseFloat(pool.totalValueLockedUSD).toFixed(2)}`);

    return {
      poolAddress: pool.id,
      feeTier: pool.feeTier,
      tvlUsd: pool.totalValueLockedUSD,
      token0: pool.token0,
      token1: pool.token1,
      tokenSymbol: data.token.symbol
    };
  }

  /**
   * Get data for a token using GraphQL queries (like main server)
   * Now with BLOCK-LEVEL granularity
   */
  async getDataForToken(tokenAddress, days = 30) {
    const cacheKey = `${tokenAddress}_${days}d`;
    
    // Check cache
    if (this.cache.has(cacheKey)) {
      console.log(`[DataManager] Using cached data for ${tokenAddress}`);
      return this.cache.get(cacheKey);
    }

    console.log(`[DataManager] Fetching data for ${tokenAddress} (${days} days)...`);

    // Get pool address
    const poolInfo = await this.getPoolFromToken(tokenAddress);
    const poolAddress = poolInfo.poolAddress;

    // Calculate time range
    const currentTime = Math.floor(Date.now() / 1000);
    const startTime = currentTime - (days * 24 * 60 * 60);

    // Fetch swaps first (we'll derive block-level stats from these)
    console.log(`[DataManager] Fetching swaps...`);
    const swaps = await this.fetchSwaps(poolAddress, startTime);

    // Generate block-level pool stats from swaps
    console.log(`[DataManager] Generating block-level pool stats...`);
    const poolStats = this.generateBlockLevelStats(swaps);

    const data = {
      swaps,
      pool_stats: poolStats,
      poolInfo
    };

    // Cache
    this.cache.set(cacheKey, data);
    
    console.log(`[DataManager] Fetched ${swaps.length} swaps across ${poolStats.length} blocks`);
    
    return data;
  }

  /**
   * Generate block-level pool statistics from swaps
   * Each block with swaps becomes one sample point
   */
  generateBlockLevelStats(swaps) {
    if (swaps.length === 0) {
      return [];
    }

    // Group swaps by block
    const blockMap = new Map();
    
    for (const swap of swaps) {
      const blockNum = swap.block_number;
      if (!blockMap.has(blockNum)) {
        blockMap.set(blockNum, []);
      }
      blockMap.get(blockNum).push(swap);
    }

    // For each block, create a pool state snapshot
    // Use the LAST swap in the block (final state after all swaps)
    const poolStats = [];
    const sortedBlocks = Array.from(blockMap.keys()).sort((a, b) => a - b);

    for (const blockNum of sortedBlocks) {
      const blockSwaps = blockMap.get(blockNum);
      const lastSwap = blockSwaps[blockSwaps.length - 1]; // Last swap = final state
      
      // Calculate aggregate block metrics
      const totalVolumeUsd = blockSwaps.reduce((sum, s) => sum + (s.amount_usd || 0), 0);
      const avgGasPrice = blockSwaps.reduce((sum, s) => sum + (s.gas_price || 0), 0) / blockSwaps.length;
      
      // Derive price from sqrt_price_x96
      // P = (sqrtPriceX96 / 2^96)^2
      let token0Price = 0;
      if (lastSwap.sqrt_price_x96) {
        const sqrtPrice = BigInt(lastSwap.sqrt_price_x96);
        const Q96 = BigInt(2) ** BigInt(96);
        const priceRatio = Number(sqrtPrice) / Number(Q96);
        token0Price = priceRatio * priceRatio;
      }

      poolStats.push({
        block_number: blockNum,
        timestamp: lastSwap.timestamp,
        timestamp_readable: lastSwap.timestamp_readable,
        liquidity: 0, // Not available from swap data
        sqrt_price: lastSwap.sqrt_price_x96,
        tick: lastSwap.tick,
        token0_price: token0Price,
        token1_price: token0Price > 0 ? 1 / token0Price : 0,
        tvl_usd: 0, // Not available from swap data
        volume_usd: totalVolumeUsd,
        fees_usd: totalVolumeUsd * 0.003, // Estimate: 0.3% default fee
        tx_count: blockSwaps.length,
        gas_price: avgGasPrice
      });
    }

    return poolStats;
  }

  /**
   * Fetch swaps with pagination
   */
  async fetchSwaps(poolAddress, startTime) {
    const allSwaps = [];
    let skip = 0;
    const first = 1000;
    let hasMore = true;

    console.log(`[DataManager] Fetching swaps (this may take a moment)...`);

    while (hasMore) {
      const query = `
        query GetSwaps($poolId: ID!, $startTime: Int!, $skip: Int!, $first: Int!) {
          swaps(
            where: { pool: $poolId, timestamp_gte: $startTime }
            first: $first
            skip: $skip
            orderBy: timestamp
            orderDirection: asc
          ) {
            id
            timestamp
            transaction {
              id
              blockNumber
              gasUsed
              gasPrice
            }
            sender
            recipient
            origin
            amount0
            amount1
            amountUSD
            sqrtPriceX96
            tick
            logIndex
          }
        }
      `;

      const data = await this.executeGraphQLQuery(query, {
        poolId: poolAddress.toLowerCase(),
        startTime,
        skip,
        first
      });

      const swaps = data.swaps || [];
      
      if (swaps.length === 0) {
        hasMore = false;
      } else {
        // Process swaps
        const processed = swaps.map(s => ({
          swap_id: s.id,
          block_number: parseInt(s.transaction.blockNumber),
          timestamp: parseInt(s.timestamp),
          timestamp_readable: new Date(parseInt(s.timestamp) * 1000).toISOString(),
          tx_hash: s.transaction.id,
          log_index: s.logIndex || 0,
          sender: s.sender,
          recipient: s.recipient,
          origin: s.origin,
          amount0: parseFloat(s.amount0),
          amount1: parseFloat(s.amount1),
          amount_usd: parseFloat(s.amountUSD) || 0,
          sqrt_price_x96: s.sqrtPriceX96,
          tick: parseInt(s.tick),
          gas_used: parseInt(s.transaction.gasUsed) || 0,
          gas_price: parseFloat(s.transaction.gasPrice) || 0,
          gas_cost_eth: (parseInt(s.transaction.gasUsed) || 0) * (parseFloat(s.transaction.gasPrice) || 0) / 1e18
        }));

        allSwaps.push(...processed);
        skip += first;

        // Log progress
        if (allSwaps.length % 1000 === 0) {
          console.log(`[DataManager] Fetched ${allSwaps.length} swaps so far...`);
        }

        if (swaps.length < first) {
          hasMore = false;
        }
      }
    }

    return allSwaps;
  }

  /**
   * Get AAVE APY history
   * Fetches directly from DefiLlama (same as main server)
   */
  async getAAVEHistory() {
    const cacheKey = 'aave_history';
    
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    console.log('[DataManager] Fetching AAVE APY history directly from DefiLlama...');
    
    try {
      const AAVE_WETH_POOL_ID = 'e880e828-ca59-4ec6-8d4f-27182a4dc23d';
      
      const response = await axios.get(
        `https://yields.llama.fi/chart/${AAVE_WETH_POOL_ID}`,
        { timeout: 30000 }
      );

      const data = response.data.data || [];
      
      if (data.length === 0) {
        console.warn('[DataManager] No AAVE APY data found, using default');
        return [{ timestamp: new Date().toISOString(), apy: 1.5 }];
      }
      
      this.cache.set(cacheKey, data);
      
      console.log(`[DataManager] Fetched ${data.length} AAVE APY data points from DefiLlama`);
      
      return data;
    } catch (error) {
      console.error(`[DataManager] Error fetching AAVE history: ${error.message}`);
      // Return default if unavailable
      return [{ timestamp: new Date().toISOString(), apy: 1.5 }];
    }
  }
}

module.exports = DataManager;

