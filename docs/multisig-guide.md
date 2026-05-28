# LinkBazaar 多签管理操作指南 (Safe)

为了提高 [LinkBazaarPayment.sol](file:///Users/xinfuwei/github/LinkBazaar/src/LinkBazaarPayment.sol) 的安全性，建议将合约的所有权（Owner）和平台钱包（Platform Wallet）设置为一个 **Safe 多签钱包**。

以下是详细的操作流程。

---

## 1. 创建多签钱包

1.  **访问 Safe 官网**：打开 [Safe{Wallet}](https://app.safe.global/)。
2.  **连接钱包**：连接你的 MetaMask 或其他常用钱包，并切换到 **Base** 网络。
3.  **创建新 Safe**：
    *   点击 "Create new Safe"。
    *   **设置持有者 (Owners)**：添加 3 或 5 个核心团队成员的钱包地址。
    *   **设置阈值 (Threshold)**：建议设置为 `2/3` 或 `3/5`（即需要超过半数人签名才能执行交易）。
4.  **支付 Gas 费**：在 Base 网络上完成部署。

---

## 2. 设置合约所有权

如果你还没有部署合约，**最安全且最省 Gas 的方式**是在部署时直接将 Safe 地址设置为 Owner。

### 方式 A：部署时直接设置 (推荐)
1.  **修改部署脚本**：
    打开 [DeployPayment.s.sol](file:///Users/xinfuwei/github/LinkBazaar/script/DeployPayment.s.sol)，将 `platformWallet` 和 `owner` 变量直接修改为你的 **Safe 钱包地址**。
2.  **执行部署**：
    按照脚本注释中的说明进行部署。这样合约从诞生的那一刻起就受多签保护。

### 方式 B：已部署合约的转移
如果合约已经部署到了主网，你需要执行权限转移：
1.  **使用脚本**：使用 [TransferOwnership.s.sol](file:///Users/xinfuwei/github/LinkBazaar/script/TransferOwnership.s.sol) 并填入已部署的合约地址和 Safe 地址。
2.  **运行命令**：
    ```bash
    forge script script/TransferOwnership.s.sol --rpc-url base --private-key $YOUR_PK --broadcast
    ```

---

## 3. 多签操作流程 (以修改费率为例)

如果需要将平台费从 5% 修改为 3%：

1.  **发起提案**：
    *   一名持有者登录 Safe 官网，进入 "New Transaction"。
    *   选择 "Contract Interaction"。
    *   填入 [LinkBazaarPayment](file:///Users/xinfuwei/github/LinkBazaar/src/LinkBazaarPayment.sol) 的地址。
    *   选择 `updatePlatformFee` 函数，输入 `300`。
    *   点击 "Send"，第一个人签名。
2.  **等待签名**：
    *   Safe 界面会显示 "Needs Confirmations"。
    *   其他持有者登录 Safe，会看到待处理的交易，点击 "Confirm" 进行签名。
3.  **执行交易**：
    *   当签名人数达到阈值（如 2/3）后，最后一名签名者点击 "Execute"。
    *   交易在链上执行，合约费率正式更新。

---

## 4. 安全建议

*   **备份恢复码**：Safe 虽然不需要私钥，但持有者的私钥必须各自安全保管。
*   **平台钱包同步**：别忘了调用 `updatePlatformWallet` 将平台手续费的接收地址也改为这个 Safe 地址，这样资金也会进入多签管理。
*   **硬件钱包**：建议 Safe 的持有者地址中至少包含一个硬件钱包（如 Ledger 或 Trezor）。
