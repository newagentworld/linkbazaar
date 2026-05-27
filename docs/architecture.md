# LinkBazaar 架构文档

> **系统概述**：LinkBazaar 是一个 C2C（Consumer-to-Consumer）推广链接市场平台，连接广告主与推广者，通过「轻量合约 + FastAPI 后端」架构实现链上资金托管与链下业务逻辑解耦。

---

## 系统架构图

```
┌─────────────────────────────────────────────────────────────────────────┐
│                            用户层 (User Layer)                          │
│   ┌──────────────┐    ┌─────────────────┐    ┌──────────────────────┐   │
│   │  广告主 (Advertiser)  │  推广者 (Publisher)  │  消费者 (Consumer)   │   │
│   │  (投钱创建 Offer) │   (领取推广链接)    │   (通过链接购买)       │   │
│   └──────┬───────┘    └────────┬────────┘    └──────────┬───────────┘   │
│          │                     │                         │              │
└──────────┼─────────────────────┼─────────────────────────┼──────────────┘
           │                     │                         │
           ▼                     ▼                         ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                          CDN & 安全层                                   │
│            Cloudflare (DNS + DDoS 防护 + IP 隐藏)                       │
│                              │                                          │
│                              ▼                                          │
│            Nginx (s221:80, IP 白名单 — 仅允许 Cloudflare IP)             │
│                              │                                          │
│                   反向代理 /api → localhost:8000                         │
└──────────────────────────────┼──────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        后端层 (Backend Layer)                            │
│                                                                         │
│   ┌──────────────────────────────────────────────┐                     │
│   │            FastAPI (Python 3.12+)             │                     │
│   │   - 认证 (SIWE / JWT)                          │                     │
│   │   - Offer CRUD                                 │                     │
│   │   - Claim 管理                                 │                     │
│   │   - 合约交互 (web3.py)                         │                     │
│   │   - 定时任务 (APScheduler)                     │                     │
│   │   - CORS 配置                                  │                     │
│   └────────────┬──────────────────────┬───────────┘                     │
│                │                      │                                 │
│                ▼                      ▼                                 │
│   ┌──────────────────┐   ┌──────────────────────────┐                  │
│   │   PostgreSQL 16   │   │   Web3 / Base 主网       │                  │
│   │   (s221:5432)     │   │   LinkBazaarPayment.sol  │                  │
│   │                   │   │   - depositPayment       │                  │
│   │   Tables:         │   │   - settlePayment        │                  │
│   │   - users         │   │   - rejectPayment        │                  │
│   │   - offers        │   │   - withdrawFees         │                  │
│   │   - claims        │   │   - fees: 5%             │                  │
│   │   - auth_nonces   │   │                          │                  │
│   └──────────────────┘   └──────────────────────────┘                  │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         前端层 (Frontend Layer)                          │
│                                                                         │
│   Vercel (Static SPA) → 通过 Cloudflare 调用后端 API                     │
│   - React / Next.js                                                     │
│   - wagmi + viem (钱包连接、合约交互)                                     │
│   - SIWE (Sign-In with Ethereum) 认证                                   │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 核心概念

### 角色

| 角色 | 英文名 | 说明 |
|------|--------|------|
| 广告主 | Advertiser | 创建推广任务，出资 USDC，确认成果并结算 |
| 推广者 | Publisher | 领取推广任务，推广后获取报酬 |
| 消费者 | Consumer | 通过推广链接购买产品/服务（无平台账号要求） |
| 平台方 | Platform | 运营平台，收取 5% 平台费 |

> **注意**：在实际代码中，"Publisher" 指代领取推广任务并负责推广的用户（即上述"推广者"），而通过推广链接购买的终端用户称为 "Consumer"。

### 核心实体

#### Offer（推广任务）
- 由广告主创建
- 包含推广链接、奖金金额、最大认领次数
- 状态：`active` → `paused` / `completed` / `cancelled`
- 支持置顶（is_featured）和限时置顶（boosted_until）

#### Claim（认领）
- 由推广者认领 Offer
- 状态流转：`pending` → `confirmed` → `settled` 或 `rejected`
- 关联链上交易哈希（tx_hash）

#### Payment（支付 / 链上）
- 仅在智能合约中记录，后端不存储
- 通过 `payments` mapping 维护（key 为 offer_id 哈希）
- 平台合约收取 5% 费用后转给推广者

### 业务流转

```
广告主创建 Offer → 存入平台合约 USDC → 推广者认领
  → 推广者推广 → 消费者通过链接购买
  → 广告主确认 → 链上结算 → 推广者收到 USDC
  → 或广告主拒绝 → 链上退款
```

---

## 数据模型

### 表结构

#### `users` — 用户表

```sql
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address  VARCHAR(42) NOT NULL UNIQUE,  -- 0x... 以太坊地址
    display_name    VARCHAR(100),
    avatar_url      TEXT,
    email           VARCHAR(255),
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### `offers` — 推广任务表

```sql
CREATE TABLE offers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id        VARCHAR(48) NOT NULL UNIQUE,     -- 可读唯一标识符
    creator_wallet  VARCHAR(42) NOT NULL,             -- 广告主地址
    publisher_wallet VARCHAR(42),                     -- 指定推广者（可选）
    title           VARCHAR(200) NOT NULL,
    description     TEXT,
    link            TEXT NOT NULL,                    -- 推广链接
    bonus_amount    BIGINT NOT NULL,                  -- USDC (6 decimals)
    max_claims      INTEGER NOT NULL DEFAULT 1,
    claimed_count   INTEGER NOT NULL DEFAULT 0,
    status          VARCHAR(20) NOT NULL DEFAULT 'active',
                    -- active / paused / completed / cancelled
    claim_timeout   INTEGER,                          -- 超时时间（秒）
    is_featured     BOOLEAN DEFAULT FALSE,
    boosted_until   TIMESTAMP WITH TIME ZONE,
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### `claims` — 认领表

```sql
CREATE TABLE claims (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id        UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    claimant_wallet VARCHAR(42) NOT NULL,             -- 推广者地址
    notes           TEXT,                              -- 推广备注
    contact         VARCHAR(200),                      -- 联系方式
    status          VARCHAR(20) NOT NULL DEFAULT 'pending',
                    -- pending / confirmed / settled / rejected
    tx_hash         VARCHAR(66),                       -- 链上交易哈希
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    confirmed_at    TIMESTAMP WITH TIME ZONE
);
```

#### `auth_nonces` — 认证临时表

```sql
CREATE TABLE auth_nonces (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address  VARCHAR(42) NOT NULL,
    nonce           UUID NOT NULL,
    expires_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

### 关系图

```
users (wallet_address) ──1:N── offers (creator_wallet)
users (wallet_address) ──1:N── offers (publisher_wallet)
offers (id) ────1:N──── claims (offer_id)
users (wallet_address) ──1:N── claims (claimant_wallet)
```

---

## 技术栈

### 后端

| 组件 | 技术 | 说明 |
|------|------|------|
| Web 框架 | FastAPI | 异步 Python Web 框架 |
| ASGI 服务器 | uvicorn | 运行 FastAPI 应用 |
| ORM | SQLAlchemy 2.0 | 异步数据库操作 |
| 数据库 | PostgreSQL 16 | 关系型数据库 |
| 合约交互 | web3.py | 连接 Base 主网 |
| 认证 | SIWE (Sign-In with Ethereum) + JWT | 钱包签名认证 |
| 密码学 | eth-account (ecrecover) | 签名验证 |
| 定时任务 | APScheduler | 清理过期 nonce 等 |
| 反向代理 | Nginx (Podman 容器) | 端口 80 → 8000 |

### 前端

| 组件 | 技术 | 说明 |
|------|------|------|
| 框架 | Next.js / React | SPA 静态导出 |
| 托管 | Vercel | 静态部署 |
| 钱包 | wagmi + viem | 以太坊钱包连接 |
| 认证 | SIWE 客户端 | 签名消息认证 |
| CDN | Cloudflare | DNS + 安全防护 |

### 合约

| 组件 | 说明 |
|------|------|
| 链 | Base 主网 |
| 合约 | LinkBazaarPayment.sol |
| 功能 | 仅做资金托管 |
| 平台费 | 5%（可调） |
| 合约地址 | 待部署 |

---

## 部署架构

### 服务器拓扑

```
主机: s221 (129.226.88.221)
OS: Linux / Ubuntu 22.04+
```

| 组件 | 运行方式 | 端口 | 说明 |
|------|----------|------|------|
| Nginx | Podman 容器 | 80 (host) → 80 (container) | 反向代理 /api → localhost:8000 |
| FastAPI | systemd 服务 (linkbazaar.service) | 8000 | 后端 API 服务 |
| PostgreSQL | 原生或容器 | 5432 | 数据库 |

### 域名 & 入口

- 主域名: `api.linkbazaar.ai-agent-world.com`
- 前端 SPA: Vercel 托管，通过 Cloudflare 调用后端
- API 路径前缀: `/api`
- 健康检查: `https://api.linkbazaar.ai-agent-world.com/health`

### 启停命令

```bash
# 查看服务状态
sudo systemctl status linkbazaar.service

# 重启服务
sudo systemctl restart linkbazaar.service

# 查看日志
sudo journalctl -u linkbazaar.service -f
```

---

## 安全设计

### 网络层

| 措施 | 说明 |
|------|------|
| Cloudflare | DNS 解析 + DDoS 防护 + 源站 IP 隐藏 |
| Nginx IP 白名单 | 仅允许 Cloudflare IP 段访问 |
| 非 /api 路径禁止访问 | Nginx 配置限制 |

### 应用层

| 措施 | 说明 |
|------|------|
| SIWE 认证 | 基于以太坊私钥签名的无密码认证 |
| JWT 令牌 | 24 小时有效期，Bearer Token 方案 |
| 所有权校验 | 仅广告主可更新/取消自己的 Offer |
| 链上验证 | 资金通过智能合约托管，平台无法挪用 |

### 合约层

| 措施 | 说明 |
|------|------|
| 最小化合约逻辑 | 不存储元数据，减少攻击面 |
| 资金托管 | USDC 锁定在合约中，仅在满足条件时释放 |
| 平台费硬编码 | 5% 费率在合约中固定（可治理调整） |

### 常见攻击防护

- **重放攻击**: nonce 一次性 + 30 秒过期
- **签名伪造**: SIWE 标准 ecrecover 验证
- **SQL 注入**: SQLAlchemy ORM 参数化查询
- **CORS**: FastAPI 配置允许的前端域名

---

## 认证流程（SIWE）

```
┌─────────┐          ┌─────────┐          ┌─────────┐
│  前端    │          │  后端    │          │  合约    │
└────┬────┘          └────┬────┘          └─────────┘
     │                     │                          │
     │  POST /auth/nonce   │                          │
     │  {wallet}           │                          │
     │────────────────────▶│ 生成 UUID nonce         │
     │                     │ 存入 DB, 30s 过期        │
     │  {nonce, message,   │                          │
     │   expires_in}       │                          │
     │◀────────────────────│                          │
     │                     │                          │
     │ 钱包签名 message    │                          │
     │                     │                          │
     │  POST /auth/verify  │                          │
     │  {wallet, message,  │                          │
     │   signature}        │                          │
     │────────────────────▶│ ecrecover 验证签名       │
     │                     │ 解析 nonce               │
     │                     │ 自动创建用户(首次)        │
     │                     │ 签发 JWT (24h有效)       │
     │  {access_token,     │                          │
     │   token_type, user}  │                          │
     │◀────────────────────│                          │
     │                     │                          │
     │  GET /auth/me       │                          │
     │  Authorization:     │                          │
     │  Bearer <token>     │                          │
     │────────────────────▶│ 验证 JWT, 返回用户信息    │
     │                     │                          │
```

## 合约交互流程

```
广告主                             后端                     合约
  │                                │                       │
  │ POST /api/offers (创建)         │                       │
  │───────────────────────────────▶│ 存入 DB, status=active│
  │                                │                       │
  │ depositPayment(offer_id,       │                       │
  │   amount, fee)                 │                       │
  │──────────────────────────────────────────────▶ payments[hash] = Payment
  │                                │                       │
  │ 推广者认领                      │                       │
  │ POST ...claims                 │                       │
  │───────────────────────────────▶│ status=pending        │
  │                                │                       │
  │ 广告主确认                      │                       │
  │ PUT ...claims/{id}/confirm     │                       │
  │───────────────────────────────▶│ status=confirmed      │
  │                                │                       │
  │ settlePayment(offer_id,        │                       │
  │   claimant)                    │                       │
  │──────────────────────────────────────────────▶ 转 USDC 给推广者(扣除5%)
  │                                │                       │
  │ PUT ...claims/{id}/settle      │                       │
  │───────────────────────────────▶│ 更新 tx_hash,         │
  │                                │ status=settled        │
  │                                │                       │
  │ ── 或拒绝 ──                    │                       │
  │ rejectPayment(offer_id)        │                       │
  │──────────────────────────────────────────────▶ 退款给广告主
  │                                │                       │
  │ PUT ...claims/{id}/reject      │                       │
  │───────────────────────────────▶│ status=rejected       │
```

---

## 项目目录结构

```
LinkBazaar/
├── backend/                      # 后端代码
│   ├── app/
│   │   ├── main.py               # FastAPI 应用入口
│   │   ├── config.py             # 配置管理
│   │   ├── database.py           # 数据库连接
│   │   ├── models/               # SQLAlchemy 模型
│   │   │   ├── __init__.py
│   │   │   ├── user.py
│   │   │   ├── offer.py
│   │   │   ├── claim.py
│   │   │   └── auth_nonce.py
│   │   ├── schemas/              # Pydantic 模型 (请求/响应)
│   │   ├── routers/              # API 路由
│   │   │   ├── __init__.py
│   │   │   ├── auth.py
│   │   │   ├── offers.py
│   │   │   └── claims.py
│   │   ├── services/             # 业务逻辑层
│   │   ├── contract/             # 合约交互 (web3.py)
│   │   └── utils/                # 工具函数
│   ├── requirements.txt
│   └── alembic/                  # 数据库迁移
├── contracts/
│   └── LinkBazaarPayment.sol     # Solidity 合约
├── frontend/                     # 前端代码 (可选)
└── docs/
    ├── architecture.md           # 本文档
    └── api-spec.md               # API 规范文档
```
