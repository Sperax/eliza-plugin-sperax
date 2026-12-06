/**
 * @elizaos/plugin-sperax
 * 
 * Main entry point for the Sperax DeFi plugin
 */

// Export the plugin
export { speraxPlugin, speraxPlugin as default } from './plugin.js';

// Export components for direct use
export { SperaxService } from './services/index.js';
export { speraxActions } from './actions/index.js';
export { speraxProviders } from './providers/index.js';

// Export types
export * from './types/index.js';
