# LinkBazaar API 规范文档

> **Base URL**: `https://api.linkbazaar.ai-agent-world.com/api`
> **协议**: HTTPS 强制
> **数据格式**: JSON (Content-Type: application/json)

---

## 目录

1. [认证方式](#1-认证方式)
2. [公共端点](#2-公共端点)
3. [认证端点](#3-认证-endpoints)
4. [Offer 端点](#4-offer-endpoints)
5. [Claim 端点](#5-claim-endpoints)
6. [数据模型速览](#6-数据模型速览)
7. [错误响应格式](#7-错误响应格式)
8. [认证流程详细说明](#8-认证流程详细说明)
9. [合约交互说明](#9-合约交互说明)

---

## 1. 认证方式

所有需要认证的请求均在 HTTP Header 中携带：

```
Authorization: Bearer <access_token>
```

- Token 类型: JWT (JSON Web Token)
- 有效期: 24 小时
- 获取方式: 通过 SIWE 认证流程获取（见 [第 8 节](#8-认证流程详细说明)）

### 认证状态

| 状态 | 说明 | HTTP 状态码 |
|------|------|-------------|
| 已认证 | 提供有效 Bearer Token | 200 |
| 未认证 | 未提供 Token 或 Token 无效 | 401 |
| Token 过期 | Token 超过 24h 有效期 | 401 |
| 无权操作 | Token 有效但不是资源所有者 | 403 |

---

## 2. 公共端点

### 2.1 健康检查

```
GET /health
```

无需认证。用于监控服务可用性。

**请求示例**:

```bash
curl https://api.linkbazaar.ai-agent-world.com/health
```

**响应示例** (200):

```json
{
  "status": "ok"
}
```

---

## 3. 认证 Endpoints

### 3.1 请求 Nonce

```
POST /api/auth/nonce
```

无需认证。获取用于签名的 nonce 和标准 SIWE 消息。

**请求体**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| wallet | string | 是 | 以太坊地址 (0x...) |

**请求示例**:

```bash
curl -X POST https://api.linkbazaar.ai-agent-world.com/api/auth/nonce \
  -H "Content-Type: application/json" \
  -d '{"wallet": "0x1234567890abcdef1234567890abcdef12345678"}'
```

**响应示例** (200):

```json
{
  "nonce": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "message": "linkbazaar.ai-agent-world.com wants you to sign in with your Ethereum account:\n0x1234567890abcdef1234567890abcdef12345678\n\nSign in to LinkBazaar\n\nURI: https://linkbazaar.ai-agent-world.com\nVersion: 1\nChain ID: 8453\nNonce: a1b2c3d4-e5f6-7890-abcd-ef1234567890\nIssued At: 2024-01-01T00:00:00.000Z\nExpiration Time: 2024-01-01T00:00:30.000Z",
  "expires_in": 30
}
```

| 响应字段 | 类型 | 说明 |
|---------|------|------|
| nonce | string | 一次性 UUID nonce |
| message | string | 标准 SIWE 消息，需用钱包签名 |
| expires_in | number | 过期时间（秒），默认 30 秒 |

### 3.2 验证签名

```
POST /api/auth/verify
```

无需认证。验证 SIWE 签名，成功后返回 JWT。

**请求体**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| wallet | string | 是 | 以太坊地址 |
| message | string | 是 | 上一步返回的完整 message |
| signature | string | 是 | 钱包签名（hex string） |

**请求示例**:

```bash
curl -X POST https://api.linkbazaar.ai-agent-world.com/api/auth/verify \
  -H "Content-Type: application/json" \
  -d '{
    "wallet": "0x1234567890abcdef1234567890abcdef12345678",
    "message": "linkbazaar.ai-agent-world.com wants you to sign in with your Ethereum account:\n0x1234567890abcdef...",
    "signature": "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef12345678901b"
  }'
```

**响应示例** (200):

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer",
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "wallet_address": "0x1234567890abcdef1234567890abcdef12345678",
    "display_name": null,
    "avatar_url": null,
    "email": null,
    "created_at": "2024-01-01T00:00:00Z",
    "updated_at": "2024-01-01T00:00:00Z"
  }
}
```

| 响应字段 | 类型 | 说明 |
|---------|------|------|
| access_token | string | JWT 令牌（24h 有效） |
| token_type | string | 固定为 `bearer` |
| user | object | 用户信息（首次登录时自动创建） |

**错误响应**:

```json
{
  "detail": "Invalid signature or nonce expired"
}
```

### 3.3 获取当前用户信息

```
GET /api/auth/me
```

需要认证。返回当前登录用户信息。

**请求示例**:

```bash
curl https://api.linkbazaar.ai-agent-world.com/api/auth/me \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**响应示例** (200):

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "wallet_address": "0x1234567890abcdef1234567890abcdef12345678",
  "display_name": "Alice",
  "avatar_url": "https://example.com/avatar.png",
  "email": "alice@example.com",
  "created_at": "2024-01-01T00:00:00Z",
  "updated_at": "2024-01-01T12:00:00Z"
}
```

**错误响应** (401):

```json
{
  "detail": "Not authenticated"
}
```

### 3.4 更新用户资料

```
PUT /api/auth/me
```

需要认证。更新当前用户资料。

**请求体**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| display_name | string | 否 | 显示名称 |
| avatar_url | string | 否 | 头像 URL |
| email | string | 否 | 邮箱地址 |

**请求示例**:

```bash
curl -X PUT https://api.linkbazaar.ai-agent-world.com/api/auth/me \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." \
  -H "Content-Type: application/json" \
  -d '{
    "display_name": "Alice",
    "email": "alice@example.com"
  }'
```

**响应示例** (200):

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "wallet_address": "0x1234567890abcdef1234567890abcdef12345678",
  "display_name": "Alice",
  "avatar_url": null,
  "email": "alice@example.com",
  "created_at": "2024-01-01T00:00:00Z",
  "updated_at": "2024-01-01T12:00:00Z"
}
```

---

## 4. Offer Endpoints

### 4.1 获取 Offer 列表

```
GET /api/offers
```

无需认证。分页返回 Offer 列表，支持搜索、筛选和排序。

**查询参数**:

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| search | string | 否 | — | 搜索关键词（匹配 title, description） |
| status | string | 否 | — | 筛选状态: active / paused / completed / cancelled |
| sort_by | string | 否 | created_at | 排序字段: created_at / bonus_amount / title |
| sort_order | string | 否 | desc | 排序方向: asc / desc |
| page | integer | 否 | 1 | 页码（从 1 开始） |
| page_size | integer | 否 | 20 | 每页数量（最大 100） |

**请求示例**:

```bash
curl "https://api.linkbazaar.ai-agent-world.com/api/offers?status=active&page=1&page_size=10&sort_by=created_at&sort_order=desc"
```

**响应示例** (200):

```json
{
  "total": 42,
  "page": 1,
  "page_size": 10,
  "total_pages": 5,
  "items": [
    {
      "id": "offer-123",
      "title": "推广 LinkBazaar 平台",
      "description": "分享链接即可获得 USDC 奖励",
      "link": "https://linkbazaar.ai-agent-world.com?ref=abc",
      "bonus_amount": 1000000,
      "max_claims": 50,
      "claimed_count": 12,
      "status": "active",
      "is_featured": true,
      "boosted_until": "2024-02-01T00:00:00Z",
      "creator_wallet": "0x1234567890abcdef1234567890abcdef12345678",
      "publisher_wallet": null,
      "claim_timeout": 604800,
      "created_at": "2024-01-01T00:00:00Z",
      "updated_at": "2024-01-15T00:00:00Z"
    }
  ]
}
```

> **注意**: `bonus_amount` 以 USDC 最小单位（6 decimals）表示。例如 `1000000` = 1 USDC。

### 4.2 创建 Offer

```
POST /api/offers
```

需要认证。创建新的推广任务。

**请求体**:

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| offer_id | string | 否 | 自动生成 | 自定义唯一标识符（字母、数字、连字符） |
| title | string | 是 | — | 推广任务标题（最大 200 字符） |
| description | string | 否 | — | 详细说明 |
| link | string | 是 | — | 推广链接 URL |
| bonus_amount | integer | 是 | — | 每个 claim 的 USDC 金额（6 decimals） |
| max_claims | integer | 否 | 1 | 最大认领次数 |
| publisher_wallet | string | 否 | — | 限制仅该地址可认领 |
| claim_timeout | integer | 否 | — | 推广者超时时间（秒） |

**请求示例**:

```bash
curl -X POST https://api.linkbazaar.ai-agent-world.com/api/offers \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." \
  -H "Content-Type: application/json" \
  -d '{
    "offer_id": "my-campaign-001",
    "title": "推广 LinkBazaar 平台",
    "description": "分享链接即可获得 USDC 奖励",
    "link": "https://linkbazaar.ai-agent-world.com?ref=abc",
    "bonus_amount": 1000000,
    "max_claims": 50,
    "claim_timeout": 604800
  }'
```

**响应示例** (201):

```json
{
  "id": "my-campaign-001",
  "title": "推广 LinkBazaar 平台",
  "description": "分享链接即可获得 USDC 奖励",
  "link": "https://linkbazaar.ai-agent-world.com?ref=abc",
  "bonus_amount": 1000000,
  "max_claims": 50,
  "claimed_count": 0,
  "status": "active",
  "is_featured": false,
  "boosted_until": null,
  "creator_wallet": "0x1234567890abcdef1234567890abcdef12345678",
  "publisher_wallet": null,
  "claim_timeout": 604800,
  "created_at": "2024-01-01T00:00:00Z",
  "updated_at": "2024-01-01T00:00:00Z"
}
```

**注意**: Offer 创建后，广告主需要调用合约的 `depositPayment` 方法存入 USDC，否则推广者无法获得付款。

### 4.3 获取 Offer 详情

```
GET /api/offers/{offer_id}
```

无需认证。返回单个 Offer 的详细信息。

**路径参数**:

| 参数 | 类型 | 说明 |
|------|------|------|
| offer_id | string | Offer 的唯一标识符 |

**请求示例**:

```bash
curl https://api.linkbazaar.ai-agent-world.com/api/offers/my-campaign-001
```

**响应示例** (200):

```json
{
  "id": "my-campaign-001",
  "title": "推广 LinkBazaar 平台",
  "description": "分享链接即可获得 USDC 奖励",
  "link": "https://linkbazaar.ai-agent-world.com?ref=abc",
  "bonus_amount": 1000000,
  "max_claims": 50,
  "claimed_count": 12,
  "status": "active",
  "is_featured": true,
  "boosted_until": "2024-02-01T00:00:00Z",
  "creator_wallet": "0x1234567890abcdef1234567890abcdef12345678",
  "publisher_wallet": null,
  "claim_timeout": 604800,
  "created_at": "2024-01-01T00:00:00Z",
  "updated_at": "2024-01-15T00:00:00Z"
}
```

**错误响应** (404):

```json
{
  "detail": "Offer not found"
}
```

### 4.4 更新 Offer

```
PUT /api/offers/{offer_id}
```

需要认证。仅创建者可更新。

**请求体**（仅传递需更新的字段）:

| 参数 | 类型 | 说明 |
|------|------|------|
| title | string | 标题 |
| description | string | 描述 |
| link | string | 链接 |
| status | string | 状态: active / paused / completed / cancelled |

**请求示例**:

```bash
curl -X PUT https://api.linkbazaar.ai-agent-world.com/api/offers/my-campaign-001 \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." \
  -H "Content-Type: application/json" \
  -d '{
    "status": "paused",
    "description": "更新后的描述"
  }'
```

**响应示例** (200):

```json
{
  "id": "my-campaign-001",
  "title": "推广 LinkBazaar 平台",
  "description": "更新后的描述",
  "link": "https://linkbazaar.ai-agent-world.com?ref=abc",
  "bonus_amount": 1000000,
  "max_claims": 50,
  "claimed_count": 12,
  "status": "paused",
  "is_featured": true,
  "boosted_until": "2024-02-01T00:00:00Z",
  "creator_wallet": "0x1234567890abcdef1234567890abcdef12345678",
  "publisher_wallet": null,
  "claim_timeout": 604800,
  "created_at": "2024-01-01T00:00:00Z",
  "updated_at": "2024-01-15T00:00:00Z"
}
```

**错误响应** (403):

```json
{
  "detail": "Only the creator can update this offer"
}
```

### 4.5 删除 / 取消 Offer

```
DELETE /api/offers/{offer_id}
```

需要认证。仅创建者可取消。实质上是将状态设置为 `cancelled`。

**请求示例**:

```bash
curl -X DELETE https://api.linkbazaar.ai-agent-world.com/api/offers/my-campaign-001 \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**响应示例** (200):

```json
{
  "message": "Offer cancelled successfully"
}
```

**错误响应** (403):

```json
{
  "detail": "Only the creator can cancel this offer"
}
```

---

## 5. Claim Endpoints

### 5.1 认领 Offer

```
POST /api/offers/{offer_id}/claims
```

需要认证。认领一个 Offer 成为推广者。

**路径参数**:

| 参数 | 类型 | 说明 |
|------|------|------|
| offer_id | string | Offer 的唯一标识符 |

**请求体**:

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| notes | string | 否 | 推广备注 |
| contact | string | 否 | 联系方式（Telegram / Email / 微信等） |

**请求示例**:

```bash
curl -X POST https://api.linkbazaar.ai-agent-world.com/api/offers/my-campaign-001/claims \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." \
  -H "Content-Type: application/json" \
  -d '{
    "notes": "我将通过 Twitter 推广",
    "contact": "@twitter_handle"
  }'
```

**响应示例** (201):

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "offer_id": "my-campaign-001",
  "claimant_wallet": "0xabcdef1234567890abcdef1234567890abcdef12",
  "notes": "我将通过 Twitter 推广",
  "contact": "@twitter_handle",
  "status": "pending",
  "tx_hash": null,
  "created_at": "2024-01-01T00:00:00Z",
  "confirmed_at": null
}
```

**错误响应** (400):

```json
{
  "detail": "Offer is not active"
}
```

```json
{
  "detail": "Maximum claims reached"
}
```

### 5.2 查看 Claim 列表

```
GET /api/offers/{offer_id}/claims
```

需要认证。查看指定 Offer 下的所有 Claim。
- 广告主（创建者）：查看全部
- 其他用户：仅查看自己的 Claim

**请求示例**:

```bash
curl https://api.linkbazaar.ai-agent-world.com/api/offers/my-campaign-001/claims \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**响应示例** (200):

```json
[
  {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "offer_id": "my-campaign-001",
    "claimant_wallet": "0xabcdef1234567890abcdef1234567890abcdef12",
    "notes": "我将通过 Twitter 推广",
    "contact": "@twitter_handle",
    "status": "confirmed",
    "tx_hash": null,
    "created_at": "2024-01-01T00:00:00Z",
    "confirmed_at": "2024-01-10T00:00:00Z"
  }
]
```

### 5.3 确认 Claim

```
PUT /api/claims/{claim_id}/confirm
```

需要认证。仅广告主（Offer 创建者）可确认推广成果。

**路径参数**:

| 参数 | 类型 | 说明 |
|------|------|------|
| claim_id | UUID | Claim 的唯一 ID |

**请求示例**:

```bash
curl -X PUT https://api.linkbazaar.ai-agent-world.com/api/claims/550e8400-e29b-41d4-a716-446655440001/confirm \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**响应示例** (200):

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "offer_id": "my-campaign-001",
  "claimant_wallet": "0xabcdef1234567890abcdef1234567890abcdef12",
  "status": "confirmed",
  "confirmed_at": "2024-01-10T00:00:00Z",
  ...
}
```

### 5.4 链上结算 Claim

```
PUT /api/claims/{claim_id}/settle
```

需要认证。仅广告主可调用。触发链上 `settlePayment` 交易，将 USDC（扣除 5% 平台费）转给推广者。

**路径参数**:

| 参数 | 类型 | 说明 |
|------|------|------|
| claim_id | UUID | Claim 的唯一 ID |

> **前提**: Claim 必须先被确认（status = confirmed）

**请求示例**:

```bash
curl -X PUT https://api.linkbazaar.ai-agent-world.com/api/claims/550e8400-e29b-41d4-a716-446655440001/settle \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**响应示例** (200):

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "offer_id": "my-campaign-001",
  "claimant_wallet": "0xabcdef1234567890abcdef1234567890abcdef12",
  "status": "settled",
  "tx_hash": "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
  ...
}
```

### 5.5 拒绝 Claim

```
PUT /api/claims/{claim_id}/reject
```

需要认证。仅广告主可调用。触发链上 `rejectPayment` 交易，退款给广告主。

**请求示例**:

```bash
curl -X PUT https://api.linkbazaar.ai-agent-world.com/api/claims/550e8400-e29b-41d4-a716-446655440001/reject \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**响应示例** (200):

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "offer_id": "my-campaign-001",
  "claimant_wallet": "0xabcdef1234567890abcdef1234567890abcdef12",
  "status": "rejected",
  "tx_hash": "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
  ...
}
```

---

## 6. 数据模型速览

### User（用户）

```json
{
  "id": "UUID",
  "wallet_address": "0x... (42 chars)",
  "display_name": "string | null",
  "avatar_url": "string | null",
  "email": "string | null",
  "created_at": "datetime (ISO 8601)",
  "updated_at": "datetime (ISO 8601)"
}
```

### Offer（推广任务）

```json
{
  "id": "string (unique slug)",
  "title": "string (max 200 chars)",
  "description": "string | null",
  "link": "string (URL)",
  "bonus_amount": "integer (USDC 6 decimals)",
  "max_claims": "integer",
  "claimed_count": "integer",
  "status": "active | paused | completed | cancelled",
  "is_featured": "boolean",
  "boosted_until": "datetime | null",
  "creator_wallet": "0x...",
  "publisher_wallet": "0x... | null",
  "claim_timeout": "integer (seconds) | null",
  "created_at": "datetime",
  "updated_at": "datetime"
}
```

### Claim（认领）

```json
{
  "id": "UUID",
  "offer_id": "string (Offer slug)",
  "claimant_wallet": "0x...",
  "notes": "string | null",
  "contact": "string | null",
  "status": "pending | confirmed | settled | rejected",
  "tx_hash": "0x... | null",
  "created_at": "datetime",
  "confirmed_at": "datetime | null"
}
```

---

## 7. 错误响应格式

所有错误响应遵循以下格式：

### 4xx 客户端错误

```json
{
  "detail": "人类可读的错误描述"
}
```

### 5xx 服务端错误

```json
{
  "detail": "Internal server error"
}
```

### HTTP 状态码速览

| 状态码 | 含义 | 常见场景 |
|--------|------|----------|
| 200 | 成功 | GET, PUT, DELETE |
| 201 | 创建成功 | POST 创建 Offer / Claim |
| 400 | 请求错误 | 参数验证失败、状态冲突 |
| 401 | 未认证 | 缺少/无效 Token |
| 403 | 无权限 | 非资源所有者操作 |
| 404 | 未找到 | Offer / Claim 不存在 |
| 409 | 冲突 | 重复认领、offer_id 已存在 |
| 422 | 参数校验失败 | 请求体缺少必填字段、格式错误 |
| 500 | 服务器错误 | 内部异常 |

---

## 8. 认证流程详细说明

LinkBazaar 使用 **SIWE (Sign-In with Ethereum)** 标准实现无密码认证。

### 完整流程

```
Step 1: 前端获取 nonce
         POST /api/auth/nonce {wallet: "0x..."}
         ← {nonce, message, expires_in: 30}

Step 2: 前端用钱包签名
         用户连接钱包（如 MetaMask）
         对返回的 message 进行 personal_sign
         ← signature: "0x..."

Step 3: 前端验证签名
         POST /api/auth/verify {
           wallet: "0x...",
           message: "<完整 message>",
           signature: "0x..."
         }
         ← {access_token, token_type: "bearer", user}

Step 4: 后续请求
         GET /api/auth/me
         Authorization: Bearer <access_token>
```

### SIWE Message 格式

```
${domain} wants you to sign in with your Ethereum account:
${wallet_address}

${statement}

URI: ${uri}
Version: 1
Chain ID: ${chain_id}
Nonce: ${nonce}
Issued At: ${issued_at}
Expiration Time: ${expiration_time}
```

### 安全要点

| 要点 | 说明 |
|------|------|
| Nonce 一次性 | 验证后立即失效，防止重放 |
| Nonce 过期 | 30 秒后自动过期（DB 级别） |
| 链上验证 | ecrecover 从签名中恢复地址，与 wallet 对比 |
| JWT 有效期 | 24 小时，到期需重新认证 |
| 自动注册 | 首次登录自动创建用户，无需额外注册步骤 |

### 前端集成示例

```typescript
// 使用 wagmi + siwe
import { SiweMessage } from 'siwe';
import { useSignMessage, useAccount } from 'wagmi';

// Step 1: 获取 nonce
const res = await fetch('/api/auth/nonce', {
  method: 'POST',
  body: JSON.stringify({ wallet: address }),
});
const { nonce, message } = await res.json();

// Step 2: 签名
const { signMessageAsync } = useSignMessage();
const signature = await signMessageAsync({ message });

// Step 3: 验证
const verifyRes = await fetch('/api/auth/verify', {
  method: 'POST',
  body: JSON.stringify({ wallet: address, message, signature }),
});
const { access_token } = await verifyRes.json();

// Step 4: 使用 token
localStorage.setItem('token', access_token);
```

---

## 9. 合约交互说明

LinkBazaar 使用 `LinkBazaarPayment.sol` 智能合约进行资金托管，合约仅处理资金逻辑，不存储任何业务元数据。

### 合约地址

| 网络 | 合约地址 | 状态 |
|------|----------|------|
| Base 主网 | 待部署 | 未部署 |

### 合约方法

| 方法 | 权限 | 说明 |
|------|------|------|
| `depositPayment(offerId, amount)` | 任何人 | 存入 USDC 锁定至合约 |
| `settlePayment(offerId, claimant)` | 广告主 | 结算：转 USDC 给推广者（扣除 5% 平台费） |
| `rejectPayment(offerId)` | 广告主 | 拒绝：退款给广告主 |
| `withdrawFees()` | 平台管理员 | 提取累计平台费 |
| `setPlatformFee(newFee)` | 平台管理员 | 调整平台费率 |

### 与后端 API 的配合

```
创建 Offer (API)     ←→  用户通过钱包直接调用合约
    POST /api/offers           depositPayment()
    (DB 记录)                  (链上存管)

确认 Claim (API)     ←→  结算 Claim (API) → 合约调用
    PUT .../confirm            PUT .../settle
    (DB 状态更新)               settlePayment() on chain
                               ↓
                           tx_hash 写回 DB
```

### USDC 金额说明

- `bonus_amount` 以 USDC 的**最小单位**（6 位小数）表示
- 例如: `1000000` = 1.0 USDC
- 平台费 5% 在结算时由合约自动扣除

### 业务流程示例

```
1. 广告主创建 Offer
   POST /api/offers → offer_id = "campaign-001"

2. 广告主存入资金（链上）
   depositPayment("campaign-001", 50000000)  // 存入 50 USDC
   → 合约中 payments["campaign-001"] = {amount: 50000000, ...}

3. 推广者认领
   POST /api/offers/campaign-001/claims

4. 推广者完成任务，广告主确认
   PUT /api/claims/{id}/confirm

5. 广告主链上结算
   settlePayment("campaign-001", "0x推广者地址")
   → 推广者收到 47500000 (扣 5% = 2500000)
   → 平台累计费用增加 2500000
   
6. 后端记录 tx_hash
   PUT /api/claims/{id}/settle → status = settled, tx_hash 记录
```

---

## 附录

### 有用的命令

```bash
# 健康检查
curl https://api.linkbazaar.ai-agent-world.com/health

# 获取 nonce
curl -X POST https://api.linkbazaar.ai-agent-world.com/api/auth/nonce \
  -H "Content-Type: application/json" \
  -d '{"wallet": "0xYourWalletAddress"}'

# 列出活跃 Offer
curl "https://api.linkbazaar.ai-agent-world.com/api/offers?status=active&page=1&page_size=20"
```

### 关于 offer_id

- 自定义 `offer_id` 仅限字母、数字和连字符
- 如果不提供，系统自动生成
- 用于链上引用（合约中的 payment key）
- 创建后不可修改

### 关于状态流转

```
Offer 状态:  active ←→ paused → completed
                    ↘ cancelled

Claim 状态: pending → confirmed → settled
                    ↘ rejected
```
