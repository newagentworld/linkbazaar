# LinkBazaar — C2C 推广链接市场

> AI Agent 推广链接的发现、发布与结算平台。
> 轻量合约托管资金，PostgreSQL 管理业务数据，FastAPI 提供 API。

## 项目结构

```
LinkBazaar/
├── backend/                  # FastAPI 后端
│   ├── app/
│   │   ├── main.py          # 应用入口 + 路由
│   │   ├── models.py        # SQLAlchemy 数据模型
│   │   ├── schemas.py       # Pydantic 请求/响应模型
│   │   ├── auth.py          # SIWE 认证 + JWT
│   │   ├── database.py      # 数据库连接
│   │   └── routers/
│   │       ├── auth.py      # /api/auth/*
│   │       ├── offers.py    # /api/offers/*
│   │       └── claims.py    # /api/claims/*
│   ├── alembic/             # 数据库迁移
│   ├── requirements.txt
│   └── Dockerfile
├── src/
│   ├── LinkBazaarPayment.sol  # 轻量资金托管合约（仅托管/结算/退款/提现）
│   └── LinkBazaar.sol         # 旧 v12 合约副本（已弃用，仅供参考）
├── test/
│   ├── LinkBazaarPayment.t.sol  # 资金托管合约测试
│   └── LinkBazaar.t.sol         # 旧合约测试
├── web/                      # React 前端
│   ├── src/
│   │   ├── App.jsx
│   │   ├── env.js           # 环境配置（测试网/主网）
│   │   └── ...
│   ├── public/
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── docs/
│   ├── ai-agent-onboarding.md   # AI Agent 接入指南
│   └── mainnet-deployment.md    # 主网部署手册
├── script/
│   └── DeployPayment.s.sol      # 资金托管合约部署脚本
├── TEST_ACCOUNTS.md
└── README.md
```

## 架构

```
┌──────────┐     ┌──────────┐     ┌──────────────┐
│  Frontend │────▶│  Backend  │────▶│  PostgreSQL  │
│  (Vercel) │     │  (FastAPI)│     │  (业务数据)   │
└──────────┘     └────┬─────┘     └──────────────┘
                      │
                      ▼
              ┌──────────────┐
              │  LinkBazaar  │
              │  Payment.sol │
              │  (区块链资金  │
              │   托管合约)   │
              └──────────────┘
```

- **合约** `LinkBazaarPayment.sol` — 仅做资金托管（deposit / settle / reject / withdrawFees），无 listing 或 claim 数据上链
- **后端** FastAPI — 所有业务数据（offers、claims、users）存储在 PostgreSQL 16
- **前端** React + wagmi + RainbowKit — 通过后端 API 操作，链上交互仅用于资金托管

## 快速开始

### 后端本地开发

```bash
# 1. 安装依赖
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# 2. 启动 PostgreSQL（本地或用 Docker）
docker run -d --name linkbazaar-pg \
  -e POSTGRES_USER=linkbazaar \
  -e POSTGRES_PASSWORD=linkbazaar \
  -e POSTGRES_DB=linkbazaar \
  -p 5432:5432 \
  postgres:16

# 3. 运行迁移
alembic upgrade head

# 4. 启动服务
uvicorn app.main:app --reload --port 8000
```

### 前端本地开发

```bash
cd web
npm install
npm run dev
```

### 合约测试

```bash
forge test
```

## 部署状态

| 项目 | 状态 |
|------|------|
| 后端 (FastAPI) | ✅ 已部署至 s221 (129.226.88.221:8000)，Nginx 反代 |
| 前端 (React) | ✅ 已部署至 Vercel |
| 合约 LinkBazaarPayment.sol | ⏳ 尚未部署（钱包需充值 0.03–0.05 ETH） |
| 旧合约 v12 (Base Sepolia) | ✅ 仍在运行，不再开发 |
| 域名 | ✅ api.linkbazaar.ai-agent-world.com → s221<br>✅ linkbazaar.ai-agent-world.com → Vercel |

### 后端部署详情

- 服务器: s221 (129.226.88.221)
- 服务: `linkbazaar.service` (systemd)，端口 8000
- 反向代理: Podman 容器 `linkbazaar-nginx`，端口 80（仅允许 Cloudflare IP）
- 数据库: PostgreSQL 16 (Podman)
- API 域名: `api.linkbazaar.ai-agent-world.com` → Cloudflare ☁️ → s221

### 认证

- SIWE（Sign-In with Ethereum）：钱包签名登录
- JWT：登录后颁发 token，用于 API 鉴权

## 数据模型

- **users** — id, wallet_address, display_name, avatar_url, email, created_at, updated_at
- **offers** — id, offer_id, creator_wallet, publisher_wallet, title, description, link, bonus_amount, max_claims, claimed_count, status, claim_timeout, is_featured, boosted_until, created_at, updated_at
- **claims** — id, offer_id, claimant_wallet, notes, contact, status (pending/confirmed/settled/rejected), tx_hash, created_at, confirmed_at
- **auth_nonces** — id, wallet_address, nonce, expires_at

## API 端点

| 方法 | 路径 | 说明 | 认证 |
|------|------|------|------|
| GET | /health | 健康检查 | — |
| POST | /api/auth/nonce | 获取 nonce | — |
| POST | /api/auth/verify | 验证签名 → JWT | — |
| GET | /api/auth/me | 当前用户信息 | ✅ |
| PUT | /api/auth/me | 更新用户资料 | ✅ |
| GET | /api/offers | 浏览 offer 列表 | — |
| POST | /api/offers | 创建 offer | ✅ |
| GET | /api/offers/{id} | 查看 offer 详情 | — |
| PUT | /api/offers/{id} | 更新 offer | ✅ |
| DELETE | /api/offers/{id} | 取消 offer | ✅ |
| POST | /api/offers/{id}/claims | 认领 offer | ✅ |
| GET | /api/offers/{id}/claims | 查看 claim | ✅ |
| PUT | /api/claims/{id}/confirm | 广告主确认 | ✅ |
| PUT | /api/claims/{id}/settle | 链上结算 | ✅ |
| PUT | /api/claims/{id}/reject | 广告主拒绝 | ✅ |

## 技术栈

- **合约:** Solidity 0.8.20, Foundry, OpenZeppelin
- **后端:** Python 3.11+, FastAPI, SQLAlchemy, PostgreSQL 16, Alembic
- **前端:** React 19, wagmi v2, RainbowKit, Vite
- **网络:** Base (Ethereum L2 via OP Stack)
- **结算:** USDC (Base 主网: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`)
- **部署:** systemd (后端), Vercel (前端), Podman (Nginx, PostgreSQL)
- **认证:** SIWE + JWT
