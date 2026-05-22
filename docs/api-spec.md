# LinkBazaar API 规范 (v0.1)

Base URL: `/api/v1`

---

## 认证

```
POST /api/v1/auth/register   — 注册
POST /api/v1/auth/login      — 登录
POST /api/v1/auth/logout     — 登出
```

---

## 链接

```
GET    /api/v1/links                    — 浏览链接列表（分页+筛选+排序）
GET    /api/v1/links/:id                — 链接详情
POST   /api/v1/links                    — 发布新链接
PUT    /api/v1/links/:id                — 编辑链接
DELETE /api/v1/links/:id                — 删除链接
PATCH  /api/v1/links/:id/status         — 切换状态（active/paused/removed）
```

**筛选参数：** `?category=cloud&platform=阿里云&sort=extra_bonus&order=desc&page=1&limit=20`

---

## 分类

```
GET    /api/v1/categories               — 分类列表（含每个分类的链接数）
```

---

## 认领/交易

```
POST   /api/v1/claims                   — 认领链接（点击链接时）
GET    /api/v1/claims                   — 我的认领记录
GET    /api/v1/claims/:id               — 认领详情
PATCH  /api/v1/claims/:id/confirm       — 使用者确认成交（上传凭证）
PATCH  /api/v1/claims/:id/settle        — 发布者确认结算
PATCH  /api/v1/claims/:id/dispute       — 发起争议
```

---

## 钱包

```
GET    /api/v1/wallet                   — 查看钱包余额
GET    /api/v1/wallet/transactions      — 钱包流水
POST   /api/v1/wallet/deposit           — 充值
POST   /api/v1/wallet/withdraw          — 提现
```

---

## 用户&信誉

```
GET    /api/v1/users/:id                — 用户主页（含链接列表+信誉分）
GET    /api/v1/users/:id/reviews        — 用户收到的评价
POST   /api/v1/reviews                  — 发布评价
```

---

## 数据模型关系速览

```
users
 ├── publishes → links (N)
 ├── claims → link_claims (N)
 ├── has → wallets (1)
 └── receives → reviews (N)

links
 ├── belongs_to → categories (1)
 └── has → link_claims (N)

link_claims
 ├── links_to → links (1)
 ├── used_by → users (1) as consumer
 └── has → reviews (1)
```
