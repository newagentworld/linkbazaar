# LinkBazaar 数据模型

## 核心业务流程

```
发布者 → 发布链接 → 设置额外返利 → 使用者浏览选择 → 使用链接 → 交易确认 → 返利结算
```

消费者使用链接后的返利有两部分：
- **基础返利**（base_reward）：产品方给的，发布者获得
- **额外返利**（extra_bonus）：发布者从自己收益里让利给使用者

---

## 1. users — 用户

```sql
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username      VARCHAR(50) UNIQUE NOT NULL,
  email         VARCHAR(255) UNIQUE,
  password_hash VARCHAR(255),
  avatar_url    TEXT,
  bio           TEXT,                          -- 个人简介/信任背书
  role          VARCHAR(20) DEFAULT 'user',    -- user | admin
  status        VARCHAR(20) DEFAULT 'active',  -- active | suspended | banned
  
  -- 信誉体系
  reputation_score DECIMAL(5,2) DEFAULT 0.00,  -- 综合信誉分 0-5
  total_transactions INT DEFAULT 0,            -- 总成交次数
  success_rate     DECIMAL(5,2) DEFAULT 0.00,  -- 成交成功率 %
  
  created_at    TIMESTAMP DEFAULT NOW(),
  updated_at    TIMESTAMP DEFAULT NOW()
);
```

**说明：** 一个用户同时是发布者和使用者。信誉分是平台信任的核心——分越高，别人越敢用你的链接。

---

## 2. categories — 链接分类

```sql
CREATE TABLE categories (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(50) UNIQUE NOT NULL,    -- 如：电商、SaaS、云服务、AI Token、生活服务
  slug          VARCHAR(50) UNIQUE NOT NULL,    -- e-commerce, saas, cloud, ai-token
  description   TEXT,
  icon          VARCHAR(100),                   -- 分类图标
  sort_order    INT DEFAULT 0,                  -- 排序
  is_active     BOOLEAN DEFAULT true,
  created_at    TIMESTAMP DEFAULT NOW()
);
```

**种子数据建议：**
| name | slug |
|------|------|
| 电商购物 | e-commerce |
| SaaS/软件 | saas |
| 云服务器 | cloud |
| AI Token | ai-token |
| 金融服务 | finance |
| 生活服务 | lifestyle |
| 虚拟充值 | digital-goods |
| 其他 | other |

---

## 3. links — 推广链接

```sql
CREATE TABLE links (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id    UUID NOT NULL REFERENCES users(id),
  category_id     UUID REFERENCES categories(id),
  
  -- 链接信息
  title           VARCHAR(200) NOT NULL,         -- 链接标题，如"阿里云新用户优惠"
  description     TEXT,                          -- 详细说明
  url             TEXT NOT NULL,                  -- 原始推广链接
  platform_name   VARCHAR(100),                  -- 平台名称，如"阿里云"、"Shopify"
  
  -- 返利规则
  base_reward_desc    VARCHAR(500),               -- 官方返利说明（文字），如"好友订阅获$5"
  extra_bonus         DECIMAL(10,2) DEFAULT 0.00, -- 发布者额外让利（金额）
  extra_bonus_currency VARCHAR(10) DEFAULT 'USD', -- 币种
  extra_bonus_desc    VARCHAR(200),                -- 额外让利说明，如"再返你$1"
  
  -- 链接状态
  status          VARCHAR(20) DEFAULT 'active',   -- active | paused | expired | removed
  is_verified     BOOLEAN DEFAULT false,          -- 是否经过验证
  
  -- 统计数据
  click_count     INT DEFAULT 0,                  -- 点击数
  conversion_count INT DEFAULT 0,                 -- 成交数
  success_rate    DECIMAL(5,2) DEFAULT 0.00,      -- 成交率 %
  
  -- 时间
  expires_at      TIMESTAMP,                      -- 链接有效期（可选）
  created_at      TIMESTAMP DEFAULT NOW(),
  updated_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_links_publisher ON links(publisher_id);
CREATE INDEX idx_links_category ON links(category_id);
CREATE INDEX idx_links_status ON links(status);
CREATE INDEX idx_links_created ON links(created_at DESC);
```

**关键设计说明：**
- `extra_bonus` 是核心字段——发布者自己出钱，让链接有差异化竞争力
- `base_reward_desc` 只做文字说明，因为平台无法直接追踪外部产品的返利
- `is_verified` 表示平台/社区验证过这个链接是否有效

---

## 4. link_claims — 链接认领（使用者点击记录）

```sql
CREATE TABLE link_claims (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id         UUID NOT NULL REFERENCES links(id),
  consumer_id     UUID NOT NULL REFERENCES users(id),
  
  -- 认领状态
  status          VARCHAR(20) DEFAULT 'pending',
  -- pending    → 用户点了链接，还未确认是否成交
  -- confirmed  → 用户确认已通过此链接完成购买/注册
  -- settled    → 返利已结算
  -- disputed   → 有争议
  -- cancelled   → 取消
  
  proof_url       TEXT,                          -- 成交凭证（截图等）
  consumer_note   TEXT,                          -- 使用者备注
  
  -- 返利结算
  extra_bonus_paid DECIMAL(10,2) DEFAULT 0.00,   -- 实际支付的额外返利
  platform_fee    DECIMAL(10,2) DEFAULT 0.00,    -- 平台手续费
  
  created_at      TIMESTAMP DEFAULT NOW(),
  confirmed_at    TIMESTAMP,                     -- 确认成交时间
  settled_at      TIMESTAMP                      -- 结算时间
);

CREATE INDEX idx_claims_link ON link_claims(link_id);
CREATE INDEX idx_claims_consumer ON link_claims(consumer_id);
CREATE INDEX idx_claims_status ON link_claims(status);
```

**业务流程：**
```
用户B点击链接 → claim 创建（pending）
     ↓
用户B完成购买 → 标记 confirmed（可上传截图作证）
     ↓
发布者确认 → 或 系统自动确认（超时机制）
     ↓
结算：发布者 wallet 扣款 → 使用者 wallet 收款 → settled
```

---

## 5. wallets — 钱包

```sql
CREATE TABLE wallets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID UNIQUE NOT NULL REFERENCES users(id),
  
  balance         DECIMAL(12,2) DEFAULT 0.00,     -- 可用余额
  locked_balance  DECIMAL(12,2) DEFAULT 0.00,     -- 锁定余额（已承诺但未结算的额外返利）
  currency        VARCHAR(10) DEFAULT 'USD',
  
  updated_at      TIMESTAMP DEFAULT NOW()
);
```

**说明：** 发布者设置 extra_bonus 时，对应金额从 balance 转入 locked_balance，确保发布者有足够资金。
当交易确认完成，locked_balance 转入使用者的 wallet；如果链接过期/取消，locked_balance 退回。

---

## 6. wallet_transactions — 钱包流水

```sql
CREATE TABLE wallet_transactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id       UUID NOT NULL REFERENCES wallets(id),
  
  type            VARCHAR(30) NOT NULL,
  -- deposit         充值
  -- withdrawal      提现
  -- bonus_lock      额外返利锁定
  -- bonus_release   额外返利释放（给使用者）
  -- bonus_refund   额外返利退回
  -- platform_fee    平台手续费
  -- referral_earning 推广收益（发布者获得的基础返利）
  
  amount          DECIMAL(12,2) NOT NULL,
  balance_before  DECIMAL(12,2) NOT NULL,
  balance_after   DECIMAL(12,2) NOT NULL,
  
  reference_type  VARCHAR(30),                   -- link_claims / withdrawals
  reference_id    UUID,
  
  description     TEXT,
  created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_wallet_tx_wallet ON wallet_transactions(wallet_id);
CREATE INDEX idx_wallet_tx_created ON wallet_transactions(created_at DESC);
```

---

## 7. reviews — 评价/信誉

```sql
CREATE TABLE reviews (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- 谁评价谁
  from_user_id    UUID NOT NULL REFERENCES users(id),
  to_user_id      UUID NOT NULL REFERENCES users(id),
  
  -- 关联的交易
  claim_id        UUID REFERENCES link_claims(id),
  
  -- 评价内容
  rating          INT NOT NULL CHECK (rating >= 1 AND rating <= 5),  -- 1-5星
  content         TEXT,
  
  -- 角色标签
  role            VARCHAR(10) NOT NULL CHECK (role IN ('publisher', 'consumer')),
  -- 作为发布者评价使用者？还是作为使用者评价发布者？
  
  created_at      TIMESTAMP DEFAULT NOW(),
  
  UNIQUE(from_user_id, claim_id)  -- 每个交易每条只能评一次
);

CREATE INDEX idx_reviews_to ON reviews(to_user_id);
CREATE INDEX idx_reviews_rating ON reviews(rating);
```

---

## 8. withdrawals — 提现记录

```sql
CREATE TABLE withdrawals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id),
  
  amount          DECIMAL(12,2) NOT NULL,
  fee             DECIMAL(10,2) DEFAULT 0.00,
  net_amount      DECIMAL(12,2) NOT NULL,
  
  method          VARCHAR(30) NOT NULL,   -- alipay | wechat | paypal | bank
  account_info    TEXT,                    -- 加密存储的收款信息
  
  status          VARCHAR(20) DEFAULT 'pending',
  -- pending → processing → completed | failed
  
  created_at      TIMESTAMP DEFAULT NOW(),
  processed_at    TIMESTAMP
);
```

---

## 核心表关系图

```
users (1) ──────< links (N)           -- 发布者
users (1) ──────< link_claims (N)     -- 使用者
links (1) ──────< link_claims (N)     -- 链接被点击
categories (1) ──< links (N)          -- 分类
users (1) ──────< reviews (N) as to_user    -- 被评价
users (1) ──────< reviews (N) as from_user  -- 评价别人
users (1) ────── wallets (1)          -- 钱包
wallets (1) ────< wallet_transactions (N)   -- 流水
users (1) ──────< withdrawals (N)     -- 提现
```

---

## 核心业务流程（文字版）

```
1. 发布者注册 → 创建 wallet
2. 发布者充值 → wallet balance 增加
3. 发布者创建 link，设置 extra_bonus = $1
   → wallet 锁定 $1 → locked_balance +$1, balance -$1
4. 使用者浏览 link 列表，比较 extra_bonus
5. 使用者点击 link → 创建 link_claim（pending）
6. 使用者完成购买/注册 → 在平台标记 confirmed
   （可选：上传截图作为凭证）
7. 发布者确认 / 或 系统超时自动确认
8. 结算：
   → 发布者 locked_balance -$1
   → 使用者 wallet +$0.95（扣平台手续费5%）
   → 平台 wallet +$0.05
9. 双方互评 → 影响 reputation_score
```
