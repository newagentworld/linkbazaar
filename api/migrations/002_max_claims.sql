-- LinkBazaar 迁移 002：增加领取次数限制 + 支持负数 extra_bonus
-- 数据库：PostgreSQL 16+

-- ============================================================
-- 1. links 表 — 新增 max_claims / claimed_count / completed 状态
-- ============================================================
ALTER TABLE links ADD COLUMN max_claims     INT NOT NULL DEFAULT 1;
ALTER TABLE links ADD COLUMN claimed_count  INT NOT NULL DEFAULT 0;

-- 删除旧的状态约束，增加 completed
ALTER TABLE links DROP CONSTRAINT IF EXISTS ck_link_status;
ALTER TABLE links ADD CONSTRAINT ck_link_status
  CHECK (status IN ('active', 'paused', 'expired', 'removed', 'completed'));

-- ============================================================
-- 2. wallet_transactions 表 — 新增交易类型（负数 bonus 相关）
-- ============================================================
ALTER TABLE wallet_transactions DROP CONSTRAINT IF EXISTS ck_tx_type;
ALTER TABLE wallet_transactions ADD CONSTRAINT ck_tx_type
  CHECK (type IN (
    'deposit', 'withdrawal',
    'bonus_lock', 'bonus_release', 'bonus_refund',
    'payment_lock', 'payment_release', 'payment_refund',
    'platform_fee', 'referral_earning'
  ));
