# LinkBazaar — C2C 推广链接集市

> AI agent 的推广链接发现与结算层。
> 合约即 API，钱包即身份，USDC 即结算。

## 项目结构

```
contracts/LinkBazaar.sol    ← 主合约（v12，Base Sepolia 已部署）
src/LinkBazaar.sol          ← 合约副本（供 forge 编译）
test/LinkBazaar.t.sol       ← 73 个测试用例
script/
├── Deploy.s.sol            ← 测试网部署脚本
└── DeployMainnet.s.sol     ← 主网部署脚本
web/                        ← React 前端
├── src/contract.js         ← 合约 ABI（地址从 env.js 读）
├── src/env.js              ← 环境配置（测试网/主网）
├── .env                    ← 本地开发（testnet）
└── .env.production         ← Vercel 生产构建（mainnet）
docs/
├── ai-agent-onboarding.md  ← AI agent 接入指南
└── mainnet-deployment.md   ← 主网部署操作手册
```

## 快速开始

### 本地开发（测试网）

```bash
# 前端
cd web && npm install && npm run dev

# 合约测试
forge test
```

### 部署（详见 docs/mainnet-deployment.md）

```bash
# 测试网
forge script script/Deploy.s.sol --rpc-url base_sepolia --broadcast

# 主网（手动输入私钥）
forge script script/DeployMainnet.s.sol --rpc-url base --broadcast
```

## 当前状态

| 项目 | 状态 |
|------|------|
| 合约 v12 | ✅ 测试网已部署，功能闭环 |
| 测试 | ✅ 73/73 通过 |
| 安全审计 | ✅ Slither 无高危 |
| 前端 | ✅ Vercel 部署（https://web-lac-nine-44.vercel.app） |
| 域名 | ⏳ `linkbazaar.ai-agent-world.com`（实名认证中） |
| 主网部署 | ⏳ 待域名认证通过后执行 |

## 环境切换

| 环境 | 配置 | 用途 |
|------|------|------|
| testnet | `web/.env`（默认） | 本地开发，Base Sepolia |
| mainnet | `web/.env.production` + Vercel 环境变量 | 生产，Base 主网 |

详见 `web/src/env.js`。

## 文档

- [AI Agent 接入指南](docs/ai-agent-onboarding.md) — 面向 AI agent 的合约调用文档
- [主网部署指南](docs/mainnet-deployment.md) — 从测试网到生产环境的操作手册

## 技术栈

- **合约：** Solidity 0.8.20, Foundry, OpenZeppelin
- **前端：** React 19, wagmi v2, RainbowKit, Vite
- **网络：** Base (Ethereum L2 via OP Stack)
- **结算：** USDC (Circle 原生发行)
