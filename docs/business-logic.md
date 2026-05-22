# LinkBazaar 业务逻辑

> 完整业务规则，覆盖所有状态流转、约束条件和边界情况。

---

## 一、核心流程总览

```
注册 → 充值 → 发布链接(设返利) → 使用者浏览 → 点击链接
  → 认领(pending) → 确认成交(confirmed) → 结算(settled)
```

每条链接的生命周期涉及 3 个角色：**发布者、使用者、平台**。

---

## 二、用户与钱包

### 2.1 注册

```
触发：用户提交 username + email + password
动作：
  1. 创建 users 记录，status=active
  2. 自动创建 wallets 记录，balance=0, locked_balance=0
约束：
  - username 唯一，3-20个字符，只允许字母/数字/下划线
  - email 唯一，可选
  - 初始 reputation_score = 0（新用户无交易历史）
效果：
  - 新用户不能立即发布带 extra_bonus 的链接（需要先充值）
  - 但可以立即浏览和点击链接（作为使用者）
```

### 2.2 充值

```
触发：用户提交充值金额 + 支付方式
前置条件：
  - 用户已注册
  - 充值金额 > 0
动作：
  1. 调用支付网关处理
  2. 成功后：wallet.balance += 金额
  3. 记录 wallet_transactions(type=deposit)
效果：
  - 充值后即可发布带 extra_bonus 的链接
```

### 2.3 提现

```
触发：用户提交提现金额 + 收款方式
前置条件：
  - wallet.balance >= 提现金额 + 手续费
  - 提现金额 >= 最小提现额（比如 $1）
  - 提现金额 <= 最大提现额（比如 $1000/次）
动作：
  1. 创建 withdrawals 记录，status=pending
  2. wallet.balance -= 提现金额（冻结）
  3. 管理员/系统处理提现 → status=completed
  4. 提现失败则退款：wallet.balance += 提现金额，status=failed
约束：
  - 提现手续费：固定比例（如 2%）+ 固定金额（如 $0.5）
  - 新用户可能有提现冷却期（注册后 N 天才能提现）
```

---

## 三、链接生命周期

### 3.1 创建链接

```
触发：发布者提交 title, url, category_id, extra_bonus, description 等
前置条件：
  - 用户已注册
  - 如果是新用户，硬性限制：
    - reputation_score > 0 或 已发布 N 条成功交易，才能设 extra_bonus > $0
    - （防止空手套白狼）
  - 如果 extra_bonus > 0：
    - wallet.balance >= extra_bonus（立即锁定）
动作：
  1. 创建 links 记录，status=active, publisher_id=当前用户
  2. 如果 extra_bonus > 0：
     a. wallet.balance -= extra_bonus
     b. wallet.locked_balance += extra_bonus
     c. 记录 wallet_transactions(type=bonus_lock)
约束：
  - 同一用户不能发布完全相同的 url（防止刷屏）
  - title 长度 5-200 字符
  - extra_bonus >= 0，最多 2 位小数
  - base_reward_desc 为必填（否则使用者不知道官方返利是什么）
  - 链接必须通过基础格式校验（http/https）
```

### 3.2 编辑链接

```
可编辑字段：title, description, base_reward_desc, extra_bonus_desc
可编辑但需校验：category_id
不可编辑：url, publisher_id（防止偷换链接）
```

### 3.3 修改 extra_bonus

```
增加 extra_bonus：
  前置条件：wallet.balance >= 增加额
  动作：
    1. wallet.balance -= 增加额
    2. wallet.locked_balance += 增加额
    3. 记录 wallet_transactions(type=bonus_lock)

减少 extra_bonus（仅限无待处理的 claim）：
  前置条件：该链接无 status IN ('pending', 'confirmed') 的 claim
  动作：
    1. wallet.locked_balance -= 减少额
    2. wallet.balance += 减少额
    3. 记录 wallet_transactions(type=bonus_refund)
```

### 3.4 暂停 / 恢复 / 删除链接

```
暂停（status=paused）：
  - 新用户无法点击
  - 已有的 pending claim 不受影响
  - extra_bonus 继续锁定

恢复（status=active）：
  - 恢复正常展示

删除（status=removed）：
  - 不再展示
  - 已有的 pending claim 自动取消 → locked_balance 全额退回
  - 已有的 confirmed claim 不受影响，继续结算
```

### 3.5 链接过期

```
过期条件：
  - expires_at 不为空 且 expires_at < NOW()
动作：
  - status 自动变为 expired
  - 已有的 pending claim → cancelled，解锁返还
  - 已有的 confirmed claim → 正常结算
```

### 3.6 链接验证（is_verified）

```
目的：告诉使用者这个链接是经过验证的有效链接
验证方式：
  - 平台管理员手动验证
  - 或：累计 N 条成功结算的 claim 后自动标记为 verified
效果：
  - verified 链接在列表中有"已验"标识
  - 搜索排序中 verified 链接权重更高
```

---

## 四、认领流程（Claim 状态机）

这是最核心的流程。以下是完整状态转换图：

```
                    ┌─────────────────────────────────────┐
                    │             发布者                    │
                    │  取消 → cancelled                    │
                    │  确认结算 → settled                   │
                    │  发起争议 → disputed                  │
                    └──────────────┬──────────────────────┘
                                   │
   使用者点击链接                  │
         │                        │
         ▼                        │
    ┌─────────┐   使用者确认成交   │
    │ pending ├─────────────────► │
    └────┬────┘                   │
         │                        │
         │ 超时 N 天未确认          │
         ▼                        │
    ┌───────────┐                 │
    │ cancelled │                 │
    └───────────┘                 │
                                  │
                                  ▼
                            ┌───────────┐     发布者确认     ┌─────────┐
                            │ confirmed │ ────────────────► │ settled │
                            └─────┬─────┘                   └─────────┘
                                  │                              ▲
                                  │ 发布者超时未操作              │
                                  │ (N天后自动结算)               │
                                  └──────────────────────────────┘
                                  │
                                  │ 双方之一发起争议
                                  ▼
                            ┌───────────┐
                            │ disputed  │
                            └───────────┘
```

### 4.1 创建认领（pending）

```
触发：使用者点击某个链接的"使用"按钮
前置条件：
  - 链接 status = active
  - 使用者不能是发布者本人（不能自己认领自己的链接）
  - 同一使用者不能对同一链接有 status IN ('pending', 'confirmed') 的 claim
动作：
  1. 创建 link_claims，status=pending
  2. 发布者收到通知
约束：
  - 创建 claim 时不锁钱（钱已经在发布者创建链接时锁了）
```

### 4.2 使用者确认成交（pending → confirmed）

```
触发：使用者提交确认 + 可选上传凭证（截图等）
前置条件：
  - claim.status = pending
  - 使用者 = claim.consumer_id
动作：
  1. claim.status = confirmed
  2. claim.confirmed_at = NOW()
  3. 发布者收到通知："用户已确认使用你的链接，请核实并结算"
约束：
  - 确认有冷却期：从创建 claim 到确认至少 N 分钟（防误操作）
```

### 4.3 认领取消（pending → cancelled）

```
触发条件之一：
  a) 使用者主动取消
  b) 超过 N 天使用者未确认成交（超时）
  c) 发布者删除了链接
动作：
  1. claim.status = cancelled
  2. 发布者的 locked_balance 不变（锁定资金在创建链接时就锁了，不是锁在 claim 级别）
  3. 通知相关人员
```

**关于资金锁定的层级说明：**

```
发布者创建链接时：balance → locked_balance（锁定在整个链接层级）
而不是在每个 claim 创建时锁。
所以 cancelled claim 不触发资金变动，资金在链接级锁定。
只有当链接移除/过期时，才批量释放锁定资金。
```

### 4.4 结算（confirmed → settled）

```
触发：发布者确认结算
  或：自动结算（发布者超时未操作 N 天后）

前置条件：
  - claim.status = confirmed
动作：
  1. 计算各金额：
     extra_bonus_paid = link.extra_bonus（按创建时的值）
     platform_fee = extra_bonus_paid × platform_fee_rate（如 5%）
     consumer_receives = extra_bonus_paid - platform_fee
     publisher_locked_release = extra_bonus_paid（从 locked_balance 扣除）

  2. 发布者钱包：
     locked_balance -= extra_bonus_paid
     （注意：发布者的 balance 在创建链接时已经扣过了，所以这里只调整 locked_balance）

  3. 使用者钱包：
     balance += consumer_receives
     记录 wallet_transactions(type=bonus_release)

  4. 平台手续费：
     记录 wallet_transactions(type=platform_fee, amount=platform_fee)
     （平台的钱记在平台自己的钱包里）

  5. 更新 claim：
     status = settled
     extra_bonus_paid = 实际支付金额
     platform_fee = 手续费
     settled_at = NOW()

  6. 更新链接统计：
     links.conversion_count += 1
     links.success_rate = conversion_count / click_count × 100

  7. 更新发布者统计：
     users.total_transactions += 1（作为发布者）
     users.success_rate = 成功交易 / 总交易 × 100

约束：
  - 手续费率可配置（初始 5%）
  - 结算后不可逆转（资金已实际转移）
```

### 4.5 争议（confirmed → disputed）

```
触发：发布者或使用者发起争议
  发布者理由：用户未实际购买/注册，虚假确认
  使用者理由：发布者不确认结算，恶意拖延

前置条件：
  - claim.status = confirmed
  - 争议发起者必须是 claim 的发布者或使用者

动作：
  1. claim.status = disputed
  2. 平台管理员介入仲裁
  3. 仲裁结果：
     a) 支持使用者 → 强制结算（同 settled 流程）
     b) 支持发布者 → 取消结算：
        - locked_balance 释放回发布者 balance
        - 使用者无收益
        - 记录争议方信誉扣分
     c) 部分支持 → 按比例结算
```

---

## 五、信誉系统

### 5.1 信誉分计算

```
reputation_score = 加权平均分

影响因素（权重可配置）：
  - 作为发布者收到的评价：权重 60%
  - 作为使用者收到的评价：权重 20%
  - 交易成功率：权重 10%
  - 账号年龄：权重 5%
  - 是否完成身份认证：权重 5%

初始值：0（没有交易历史）
```

### 5.2 评价规则

```
- 仅限有 settled claim 的双方才能互评
- 评价维度：
  rating: 1-5 星
  content: 可选文字
  role: 以什么角色评价（publisher/consumer）
- 评价后 7 天内可修改一次
- 争议仲裁后，可追加仲裁评价
```

### 5.3 信誉分影响

```
高信誉分（>4.0）权益：
  - 链接在列表中排序靠前
  - 可设置更高的 extra_bonus 上限
  - 提现更快（自动处理 vs 人工审核）
  - 链接被标记为"推荐"

低信誉分（<2.0）限制：
  - 新链接需要审核后才能上架
  - extra_bonus 上限降低
  - 提现有额外冷却期
  - 多个 disputed claim → 账号暂停
```

---

## 六、费用模型

| 项目 | 费率 | 说明 |
|------|------|------|
| 平台手续费 | 5% | 从 extra_bonus 中扣除 |
| 提现手续费 | 2% + $0.5 | 固定比例 + 固定费用 |
| 发布链接 | 免费 | 但 extra_bonus 需提前锁定 |
| 浏览/点击 | 免费 | 使用者不付费 |

---

## 七、列表与搜索

### 7.1 列表排序规则（默认）

```
1. verified 链接优先（is_verified = true）
2. extra_bonus 从高到低（你的差异化核心）
3. reputation_score 从高到低
4. 发布时间从新到旧
```

### 7.2 筛选条件

```
- 分类（category_id）
- 平台名称（platform_name）
- 最低 extra_bonus 金额
- 发布者最低信誉分
- 是否已验证（is_verified）
- 发布时间范围
```

---

## 八、边界情况与异常处理

### 8.1 发布者余额不足

```
创建链接时：wallet.balance < extra_bonus → 拒绝创建
修改增加 extra_bonus 时：余额不足 → 拒绝修改
```

### 8.2 发布者余额耗尽（已有多个 claim）

```
场景：发布者创建链接时锁了 $10，只有 $10。但链接被 100 人点击。
问题：如果所有人同时确认，locked_balance 只有 $10，不够付 100 人每人 $1。

解决方案：资金在整个链接级锁定，而非按 claim 锁定。
这意味着：
- 发布者创建链接时，总锁定额 = extra_bonus × 1（不是 × 预期人数）
- 当链接的 locked_balance 不足以支付新 claim 时，该链接暂停展示
- 发布者需补充充值，或减少 extra_bonus

更合理的做法：
- 链接设置一个 max_claims 或使用动态锁
- 简化版：先按固定总额锁，用完即止
```

### 8.3 使用者作弊

```
场景：使用者虚假确认成交，试图骗取额外返利。
防范：
  - 要求上传凭证（截图等）
  - 发布者可发起争议
  - 虚假确认累计 N 次 → 账号限制
```

### 8.4 发布者作弊

```
场景：发布者创建链接后自己点击（自己认领自己的）。
防范：
  - 系统强制校验：consumer_id != link.publisher_id
  - 同一 IP / 设备指纹检测（可选）
```

### 8.5 链接失效

```
场景：外部产品的推广链接失效或政策变更。
处理：
  - 使用者可标记"链接失效"
  - 累计 N 次标记 → 链接自动暂停
  - 发布者需更新链接
```

---

## 九、超时配置（可调）

| 超时项 | 默认值 | 说明 |
|--------|--------|------|
| 认领→确认超时 | 7 天 | 使用者确认成交的期限 |
| 确认→结算超时 | 3 天 | 发布者确认结算的期限 |
| 争议仲裁期限 | 7 天 | 平台处理争议的期限 |
| 评价修改期限 | 7 天 | 评价后可修改的时间窗口 |
| 提现冷却期 | 3 天 | 新用户注册后可提现的等待时间 |

---

## 十、关键业务规则清单（总结）

```
1. 一人一钱包，注册自动创建
2. 发布链接时即锁定 extra_bonus 资金
3. 发布者不能使用自己的链接
4. 同一人对同一链接只能有一条活跃 claim
5. 结算后不可逆转
6. 争议由平台仲裁
7. 信誉分影响所有核心功能的使用权限
8. 平台从 extra_bonus 中收取 5% 手续费
9. 超时自动结算/取消
10. 降低信誉分的处罚可逆（通过后续交易恢复）
```
