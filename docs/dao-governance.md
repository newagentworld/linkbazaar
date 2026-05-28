# LinkBazaar DAO 治理与管理方案

LinkBazaar 作为一个 C2C 推广市场，通过 DAO（去中心化自治组织）进行管理可以提高透明度、安全性和社区参与度。以下是针对本项目的 DAO 创建与管理建议。

## 1. 为什么需要 DAO？

目前 [LinkBazaarPayment.sol](file:///Users/xinfuwei/github/LinkBazaar/src/LinkBazaarPayment.sol) 由单一的 `owner` 地址控制，存在以下风险：
- **单点故障**：如果私钥丢失或被盗，合约控制权将永久丧失。
- **中心化信任**：用户需要信任单一管理者不会恶意调高费率或提现资金。

通过 DAO 管理，可以将控制权交给多名核心成员或整个社区。

---

## 2. 治理路径建议

建议分两个阶段实施去中心化治理：

### 第一阶段：多签钱包管理 (Multi-sig) —— 快速落地
这是目前大多数 DeFi 项目早期采用的方案。

- **工具**：[Safe (原 Gnosis Safe)](https://safe.global/)。
- **创建步骤**：
  1. 在 Base 网络上创建一个 Safe 多签钱包。
  2. 设置 3-5 名核心团队成员作为持有人。
  3. 设置阈值（例如 3/5 签名生效）。
- **管理内容**：
  - 调用 `transferOwnership` 将 [LinkBazaarPayment](file:///Users/xinfuwei/github/LinkBazaar/src/LinkBazaarPayment.sol) 的 `owner` 设置为多签地址。
  - 通过多签共同审批 `updatePlatformFee` 或 `updatePlatformWallet`。

### 第二阶段：链上治理代币 (On-chain Governance) —— 社区驱动
当项目成熟并发行治理代币（如 $BAZAAR）后实施。

- **架构**：OpenZeppelin Governor + ERC20Votes。
- **流程**：
  1. **提案**：任何持有一定比例代币的用户可以发起提案（例如修改费率）。
  2. **投票**：代币持有者在链上投票。
  3. **执行**：投票通过后，通过 `TimelockController` 自动执行合约调用。
- **管理内容**：
  - 协议参数调整。
  - 金库（Treasury）资金分配。

---

## 3. DAO 管理的具体操作

### 修改合约参数
如果 DAO 决定将平台费从 5% 降至 3%：
1. 在多签钱包或治理平台上发起交易提案：`updatePlatformFee(300)`。
2. 满足签名阈值或投票通过。
3. 交易广播至链上，合约参数更新。

### 收益分配管理
[LinkBazaarPayment](file:///Users/xinfuwei/github/LinkBazaar/src/LinkBazaarPayment.sol) 合约中的 `accumulatedFees` 可以提取到 DAO 的金库地址：
1. 平台钱包（`platformWallet`）应设置为 DAO 的金库地址。
2. 提案执行 `withdrawFees()`。
3. 资金进入 DAO 金库，由社区决定用于回购、分红或项目开发。

---

## 4. 推荐工具链

- **多签钱包**：Safe (Base Chain)
- **投票决策**：[Snapshot](https://snapshot.org/) (链下投票，零 Gas 费，适合软治理)
- **治理门户**：[Tally](https://www.tally.xyz/) (展示提案和投票进度)
- **链上执行**：OpenZeppelin Governor
