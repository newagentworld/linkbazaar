你是一个 Solidity 智能合约工程师。请在当前目录下为 LinkBazaar 项目编写一个 Solidity 智能合约。

## 项目简介
LinkBazaar 是一个 C2C 推广链接集市。用户可以发布推广链接，设定自己的额外返利（extra_bonus），其他人领取链接后完成交易，合约自动结算资金。

## 功能需求

### 1. 创建推广
- 发布者调用 createListing(linkId, usdcAmount, maxClaims) 
- linkId 是链外的链接 ID（字符串），usdcAmount > 0 时发布者存入 USDC
- usdcAmount 可以是正数（发布者出钱）或负数（领取者需要付费）
- 如果是正数：存入 usdcAmount × maxClaims 到合约
- 如果是负数：不需要存入
- maxClaims 表示这个链接最多可以被领取多少次

### 2. 领取
- 使用者调用 claim(linkId)
- 如果 extra_bonus < 0（负返利），领取者需要支付 |extra_bonus| USDC 到合约
- 已领次数 < maxClaims 才能领
- 不能领自己的链接
- 同一人不能重复领同一个链接

### 3. 确认成交（领取者）
- 调用 confirm(claimId) 
- 状态 pending → confirmed
- 只有领取者本人能调

### 4. 结算（发布者）
- 调用 settle(claimId)
- 状态 confirmed → settled
- 自动分账：
  - extra_bonus > 0：合约中锁定的 USDC 释放给领取者（扣 5% 平台费给平台地址）
  - extra_bonus < 0：领取者锁定的 USDC 释放给发布者（扣 5% 平台费给平台地址）
  - extra_bonus = 0：无资金转移
- 只有发布者本人能调

### 5. 超时自动结算
- 发布者可调用 autoSettle(claimId)
- confirmed 超过 3 天后，任何人都可调用
- 结算逻辑同上面的 settle

### 6. 取消
- 领取者可调用 cancel(claimId)
- 只有 pending 状态能取消
- 取消后退款：
  - extra_bonus > 0：返还发布者这笔的锁定（无需操作合约，发布者总锁定会减少）
  - extra_bonus < 0：返还领取者的付款

### 7. 链接完成
- 当一个链接的 settled + cancelled 数 == maxClaims 时，自动标记为 completed
- completed 后不能再有新的领取

### 8. 安全特性
- pause()/unpause()：紧急暂停，只能平台管理员调用
- MAX_TVL 限制：托管总金额不得超过上限（设 10000 USDC）
- 只有 owner 能设置平台费率（默认 5%）
- 只有 owner 能修改平台收款地址

## 技术要求
- Solidity ^0.8.20
- 使用 OpenZeppelin Ownable + Pausable + ReentrancyGuard
- 使用 IERC20 接口与 USDC 交互（USDC 合约地址作为构造函数参数）
- 所有金额单位以 USDC 最小单位（1 USDC = 1e6）
- 使用结构化的事件（event）记录所有操作
- 不需要审计，但代码要清晰，注释完善

## 合约文件名
LinkBazaar.sol

## 输出
只在 contracts/ 下创建一个 LinkBazaar.sol 文件，输出完整的合约代码。
