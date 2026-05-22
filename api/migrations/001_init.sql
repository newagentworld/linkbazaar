-- LinkBazaar 数据库建表脚本
-- 数据库：PostgreSQL 16+

-- 启用 UUID 扩展
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. users — 用户
-- ============================================================
CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username          VARCHAR(50) UNIQUE NOT NULL,
  email             VARCHAR(255) UNIQUE,
  password_hash     VARCHAR(255),
  avatar_url        TEXT,
  bio               TEXT,
  role              VARCHAR(20) DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status            VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'banned')),

  reputation_score  DECIMAL(5,2) DEFAULT 0.00,
  total_transactions INT DEFAULT 0,
  success_rate      DECIMAL(5,2) DEFAULT 0.00,

  created_at        TIMESTAMP DEFAULT NOW(),
  updated_at        TIMESTAMP DEFAULT NOW()
);

-- ============================================================
-- 2. categories — 链接分类
-- ============================================================
CREATE TABLE categories (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(50) UNIQUE NOT NULL,
  slug          VARCHAR(50) UNIQUE NOT NULL,
  description   TEXT,
  icon          VARCHAR(100),
  sort_order    INT DEFAULT 0,
  is_active     BOOLEAN DEFAULT true,
  created_at    TIMESTAMP DEFAULT NOW()
);

-- 种子分类
INSERT INTO categories (name, slug, description, sort_order) VALUES
  ('电商购物',     'e-commerce',    '淘宝、京东、拼多多等电商平台优惠', 1),
  ('SaaS/软件',    'saas',          '各类SaaS工具、软件订阅', 2),
  ('云服务器',     'cloud',         '阿里云、腾讯云、华为云等', 3),
  ('AI Token',     'ai-token',      '大模型API套餐、Token包', 4),
  ('金融服务',     'finance',       '信用卡、证券、保险等', 5),
  ('生活服务',     'lifestyle',     '外卖、出行、本地生活', 6),
  ('虚拟充值',     'digital-goods', '话费、游戏、会员充值', 7),
  ('其他',         'other',         '其他品类', 99);

-- ============================================================
-- 3. links — 推广链接
-- ============================================================
CREATE TABLE links (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id      UUID NOT NULL REFERENCES users(id),
  category_id       UUID REFERENCES categories(id),

  title             VARCHAR(200) NOT NULL,
  description       TEXT,
  url               TEXT NOT NULL,
  platform_name     VARCHAR(100),

  base_reward_desc      VARCHAR(500),
  extra_bonus           DECIMAL(10,2) DEFAULT 0.00,
  extra_bonus_currency  VARCHAR(10) DEFAULT 'USD',
  extra_bonus_desc      VARCHAR(200),

  status            VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'paused', 'expired', 'removed')),
  is_verified       BOOLEAN DEFAULT false,

  click_count       INT DEFAULT 0,
  conversion_count  INT DEFAULT 0,
  success_rate      DECIMAL(5,2) DEFAULT 0.00,

  expires_at        TIMESTAMP,
  created_at        TIMESTAMP DEFAULT NOW(),
  updated_at        TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_links_publisher ON links(publisher_id);
CREATE INDEX idx_links_category ON links(category_id);
CREATE INDEX idx_links_status ON links(status);
CREATE INDEX idx_links_created ON links(created_at DESC);

-- ============================================================
-- 4. link_claims — 链接认领
-- ============================================================
CREATE TABLE link_claims (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id           UUID NOT NULL REFERENCES links(id),
  consumer_id       UUID NOT NULL REFERENCES users(id),

  status            VARCHAR(20) DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'settled', 'disputed', 'cancelled')),

  proof_url         TEXT,
  consumer_note     TEXT,

  extra_bonus_paid  DECIMAL(10,2) DEFAULT 0.00,
  platform_fee      DECIMAL(10,2) DEFAULT 0.00,

  created_at        TIMESTAMP DEFAULT NOW(),
  confirmed_at      TIMESTAMP,
  settled_at        TIMESTAMP
);

CREATE INDEX idx_claims_link ON link_claims(link_id);
CREATE INDEX idx_claims_consumer ON link_claims(consumer_id);
CREATE INDEX idx_claims_status ON link_claims(status);

-- ============================================================
-- 5. wallets — 钱包
-- ============================================================
CREATE TABLE wallets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID UNIQUE NOT NULL REFERENCES users(id),

  balance         DECIMAL(12,2) DEFAULT 0.00,
  locked_balance  DECIMAL(12,2) DEFAULT 0.00,
  currency        VARCHAR(10) DEFAULT 'USD',

  updated_at      TIMESTAMP DEFAULT NOW()
);

-- 注册时自动创建钱包
CREATE OR REPLACE FUNCTION create_wallet_on_user_insert()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO wallets (user_id) VALUES (NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_create_wallet
  AFTER INSERT ON users
  FOR EACH ROW
  EXECUTE FUNCTION create_wallet_on_user_insert();

-- ============================================================
-- 6. wallet_transactions — 钱包流水
-- ============================================================
CREATE TABLE wallet_transactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id       UUID NOT NULL REFERENCES wallets(id),

  type            VARCHAR(30) NOT NULL CHECK (type IN (
                    'deposit', 'withdrawal',
                    'bonus_lock', 'bonus_release', 'bonus_refund',
                    'platform_fee', 'referral_earning'
                  )),

  amount          DECIMAL(12,2) NOT NULL,
  balance_before  DECIMAL(12,2) NOT NULL,
  balance_after   DECIMAL(12,2) NOT NULL,

  reference_type  VARCHAR(30),
  reference_id    UUID,

  description     TEXT,
  created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_wallet_tx_wallet ON wallet_transactions(wallet_id);
CREATE INDEX idx_wallet_tx_created ON wallet_transactions(created_at DESC);

-- ============================================================
-- 7. reviews — 评价
-- ============================================================
CREATE TABLE reviews (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user_id    UUID NOT NULL REFERENCES users(id),
  to_user_id      UUID NOT NULL REFERENCES users(id),
  claim_id        UUID REFERENCES link_claims(id),

  rating          INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
  content         TEXT,

  role            VARCHAR(10) NOT NULL CHECK (role IN ('publisher', 'consumer')),

  created_at      TIMESTAMP DEFAULT NOW(),

  UNIQUE(from_user_id, claim_id)
);

CREATE INDEX idx_reviews_to ON reviews(to_user_id);
CREATE INDEX idx_reviews_rating ON reviews(rating);

-- ============================================================
-- 8. withdrawals — 提现
-- ============================================================
CREATE TABLE withdrawals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id),

  amount          DECIMAL(12,2) NOT NULL,
  fee             DECIMAL(10,2) DEFAULT 0.00,
  net_amount      DECIMAL(12,2) NOT NULL,

  method          VARCHAR(30) NOT NULL CHECK (method IN ('alipay', 'wechat', 'paypal', 'bank')),
  account_info    TEXT,

  status          VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),

  created_at      TIMESTAMP DEFAULT NOW(),
  processed_at    TIMESTAMP
);

-- ============================================================
-- 全部建完
-- ============================================================
