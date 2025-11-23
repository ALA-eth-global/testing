require('dotenv').config();

const config = {
  // The Graph API configuration (same as main server)
  subgraphUrl: process.env.SUBGRAPH_URL || 'https://gateway.thegraph.com/api/subgraphs/id/5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV',
  
  // The Graph API key (REQUIRED for gateway access)
  theGraphApiKey: process.env.THE_GRAPH_API_KEY || '',
  
  // Main API URL (for AAVE data)
  mainApiUrl: process.env.MAIN_API_URL || 'http://localhost:3000',
  
  // Server configuration
  port: parseInt(process.env.PORT || '3001', 10),
  
  // Query limits
  queryTimeout: 60000, // milliseconds
  
  // Logging
  logLevel: process.env.LOG_LEVEL || 'INFO',
  
  // Protocol Economics
  // φ = 0.0002 (2 basis points = 0.02%)
  // Fixed protocol fee deducted from all swap revenues
  // Compensates protocol maintainers and strategy creators
  protocolFee: 0.0002,
  
  // Routing Probability Parameters
  // λ (lambda): Controls how aggressively we reject swaps with price deviation
  // Lower lambda = accept more swaps (e.g., 0.01 accepts almost all)
  // Higher lambda = more selective (e.g., 5 rejects most)
  lambda: 3, 
  dMax: 0.005    // Maximum price deviation (0.5%)
};

module.exports = config;

