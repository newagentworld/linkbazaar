/**
 * LinkBazaar — 环境配置
 *
 * 环境切换方式：
 *   - 本地开发（npm run dev）: 默认测试网
 *   - 生产构建（npm run build）: Vercel 上设 VITE_APP_ENV=mainnet
 *   - 临时测试: VITE_APP_ENV=mainnet npm run dev
 *
 * 当前环境变量：
 *   VITE_APP_ENV      = 'testnet' | 'mainnet'  默认 testnet
 */

// ── 判断当前环境 ─────────────────────────────────────────
const env = (import.meta.env.VITE_APP_ENV || 'testnet').toLowerCase()
export const IS_MAINNET = env === 'mainnet'
export const IS_TESTNET = env === 'testnet'

// ── 链配置 ───────────────────────────────────────────────
export const CHAIN_CONFIG = {
  testnet: {
    name: 'Base Sepolia',
    chainId: 84532,
    explorer: 'https://base-sepolia.blockscout.com',
    wagmiChain: 'baseSepolia',
  },
  mainnet: {
    name: 'Base',
    chainId: 8453,
    explorer: 'https://basescan.org',
    wagmiChain: 'base',
  }
}

// ── 合约地址 ─────────────────────────────────────────────
export const CONTRACTS = {
  testnet: {
    LinkBazaar: '0x5a2527245613407088BC8bb1AAe0C080426F7074',
    USDC: '0x02C4FC853B5DB68a13da2eFD951060F261aceA4E',
  },
  mainnet: {
    LinkBazaar: '0x75AfaC9B28A270DA49a7cC5Ae19dcEA8f0B432d9', // 已部署验证
    USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  }
}

// ── 导出当前环境配置 ─────────────────────────────────────
const current = IS_MAINNET ? 'mainnet' : 'testnet'

export const CURRENT_CHAIN = CHAIN_CONFIG[current]
export const CONTRACT_ADDRESS = CONTRACTS[current].LinkBazaar
export const USDC_ADDRESS = CONTRACTS[current].USDC
export const EXPLORER_URL = CHAIN_CONFIG[current].explorer

console.log(`[LinkBazaar] env: ${current} | contract: ${CONTRACT_ADDRESS || 'undeployed'} | USDC: ${USDC_ADDRESS}`)

// ── API URL ────────────────────────────────────────────────────────────────
// Dev: Vite proxy routes /api → localhost:24400
// Prod: Cloudflare → s221
export const API_BASE = import.meta.env.VITE_API_BASE || '/api'
