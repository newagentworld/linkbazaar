当前目录是 /Users/xinfuwei/github/LinkBazaar/web/
已有 React 项目，已安装 @rainbow-me/rainbowkit wagmi viem @tanstack/react-query。

请完成以下任务：

## 任务：将 centralized 前端改写为 Web3 前端

### 1. 创建 /Users/xinfuwei/github/LinkBazaar/web/src/contract.js
导出合约 AB I和配置。合约地址用占位符 "0x0000000000000000000000000000000000000000"，链用 Base 主网（chainId: 8453）。

合约 ABI（按以下接口生成完整的 ABI json）：
```solidity
function createListing(string linkId, int256 extraBonus, uint256 maxClaims) external
function claim(string linkId) external
function confirm(uint256 claimId) external
function settle(uint256 claimId) external
function autoSettle(uint256 claimId) external
function cancel(uint256 claimId) external
function pause() external
function unpause() external
function setPlatformFee(uint256 newFee) external
function setPlatformWallet(address newWallet) external
function usdc() external view returns (address)
function platformFee() external view returns (uint256)
function platformWallet() external view returns (address)
function totalValueLocked() external view returns (uint256)
function nextClaimId() external view returns (uint256)
function MAX_TVL() external view returns (uint256)
function listings(string) external view returns (address creator, int256 extraBonus, uint256 maxClaims, uint256 claimedCount, uint256 settledCount, uint256 cancelledCount, bool completed)
function claims(uint256) external view returns (string linkId, address claimant, uint8 status, uint256 createdAt, uint256 confirmedAt)
function hasClaimed(string, address) external view returns (bool)

event ListingCreated(string indexed linkId, address indexed creator, int256 extraBonus, uint256 maxClaims)
event Claimed(uint256 indexed claimId, string indexed linkId, address indexed claimant)
event Confirmed(uint256 indexed claimId)
event Settled(uint256 indexed claimId, uint256 rewardAmount, uint256 feeAmount)
event AutoSettled(uint256 indexed claimId)
event Cancelled(uint256 indexed claimId)
event ListingCompleted(string indexed linkId)
event PlatformFeeUpdated(uint256 oldFee, uint256 newFee)
event PlatformWalletUpdated(address indexed oldWallet, address indexed newWallet)
```

### 2. 重写 /Users/xinfuwei/github/LinkBazaar/web/src/main.jsx
- 用 RainbowKitProvider + WagmiProvider + QueryClientProvider 包装 App
- 配置 Base 主网和 Base Sepolia 测试网
- 用 light theme

### 3. 重写 /Users/xinfuwei/github/LinkBazaar/web/src/App.jsx
- 路由：/ 首页，/create 创建链接，/dashboard 我的
- 用 BrowserRouter + Routes
- 引入 Navbar

### 4. 重写 /Users/xinfuwei/github/LinkBazaar/web/src/components/Navbar.jsx
- 左侧显示 LinkBazaar 品牌
- 右侧导航链接：首页、创建链接、我的
- 用 RainbowKit 的 ConnectButton 显示钱包连接
- 导航链接用 react-router-dom 的 Link

### 5. 重写 /Users/xinfuwei/github/LinkBazaar/web/src/pages/Home.jsx
- 显示所有 active 的推广链接列表
- 每个卡片显示：linkId, 发布者地址(截断), extraBonus, 领取进度 claimedCount/maxClaims
- 如果是连接了钱包的用户，显示"立即领取"按钮（调用 claim）
- 有搜索输入框可以输入 linkId 筛选
- 从合约事件中读取 ListingCreated 事件来获取链接列表（因为没有 getter 枚举，用 useContractEvent 或直接读事件日志）
- 用 viem 的 getLogs 获取事件

### 6. 重写 /Users/xinfuwei/github/LinkBazaar/web/src/pages/CreateLink.jsx
- 表单：linkId（输入框）、extraBonus（可正可负）、maxClaims（数字）
- 提交按钮调用 createListing
- 需要先 approve USDC（如果 extraBonus > 0）
- 显示交易 hash 和确认状态

### 7. 重写 /Users/xinfuwei/github/LinkBazaar/web/src/pages/Dashboard.jsx
- 两tab："我的发布" 和 "我的领取"
- 我的发布：从 ListingCreated 事件中过滤出当前用户创建的链接，显示状态和操作按钮
  - 查看待结算的 claim，显示 settle 按钮
- 我的领取：从 claim 事件中过滤出当前用户的 claim，显示状态
  - 如果 pending，显示 confirm 按钮
  - 如果 pending，显示 cancel 按钮
  - 如果 confirmed 且已过 3 天，显示 autoSettle 按钮
- 用 viem 的 getLogs 获取事件列表

### 设计要求
- 使用 Tailwind 或简单的 CSS。保持简洁，移动端适配。如果安装了 tailwind 就用 tailwind，否则用内联 style 或现有 CSS。
- 所有合约交互用 viem 的 useWriteContract、useSimulateContract、useWaitForTransactionReceipt
- 读取用 useReadContract
- 事件查询用 viem 的 getLogs + useQuery
- toWei/fromWei 处理 USDC 的 6 位小数精度
- 处理好加载状态、错误提示、交易等待

### 重要
- 不要删除已有的 package.json 或 vite.config.js
- 可以直接覆盖 src/ 下的所有文件
- 确保 build 能通过
