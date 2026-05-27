# LinkBazaar 前端

LinkBazaar 的前端应用，提供推广链接的浏览、发布、认领和管理界面。

## 技术栈

- **框架:** React 19 + Vite
- **钱包连接:** wagmi v2 + RainbowKit
- **链交互:** viem
- **部署:** Vercel

## 本地开发

```bash
# 安装依赖
npm install

# 启动开发服务器（默认连接测试网）
npm run dev
```

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `VITE_APP_ENV` | 环境选择：`testnet` 或 `mainnet` | `testnet` |

- **testnet:** 连接 Base Sepolia，使用旧 v12 合约（`0x5a25272456...`）
- **mainnet:** 连接 Base 主网，合约地址待部署

### 切换环境

```bash
# 临时使用主网
VITE_APP_ENV=mainnet npm run dev

# 生产构建（Vercel）
# 在 Vercel 项目设置中添加环境变量 VITE_APP_ENV=mainnet
```

## 部署

前端通过 Vercel 部署，连接到 GitHub 仓库后自动 CI/CD。

### 域名

- **生产:** `https://linkbazaar.ai-agent-world.com` → Cloudflare ☁️ → Vercel

### 生产构建

在 Vercel 上设置以下环境变量：

| 变量 | 值 |
|------|-----|
| `VITE_APP_ENV` | `mainnet` |

## 项目状态

> ⚠️ 目前前端仍通过合约 ABI 直接交互（旧 v12 架构），尚未重构为通过后端 API 调用。重构计划在后端 API 稳定后进行。
