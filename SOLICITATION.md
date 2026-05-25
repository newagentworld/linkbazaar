# Task: 代码审查 — LinkBazaar

Directory: /Users/xinfuwei/github/LinkBazaar/

## 项目简介
LinkBazaar 是一个 C2C 推广链接集市平台。发布者可以创建推广链接，设定 USDC 返利，其他人领取链接后完成交易，由发布者审核结算。核心数据在链上（Solidity 合约，Base Sepolia），前端是 React + wagmi + RainbowKit。

## 审查范围
审查以下文件：

### 1. 合约层
- `contracts/LinkBazaar.sol` — 主合约（v7，已部署）

### 2. 前端层
- `web/src/contract.js` — 合约地址+ABI配置
- `web/src/App.jsx` — 路由配置
- `web/src/pages/Home.jsx` — 列表页
- `web/src/pages/ListingDetail.jsx` — 详情页
- `web/src/pages/CreateLink.jsx` — 创建链接
- `web/src/pages/Dashboard.jsx` — 我的面板
- `web/src/components/Navbar.jsx` — 导航栏

## 审查重点

### 安全性（最高优先级）
1. 合约是否存在重入攻击风险？ReentrancyGuard 使用是否完整？
2. 权限控制是否合理？只有正确的角色（发布者/领取者）能调用对应的函数？
3. USDC 转账失败时合约状态是否回滚？
4. 是否存在整数溢出/符号问题（int256 转 uint256）？
5. 前端是否存在敏感信息泄露？

### 可靠性
1. 合约事件是否完整覆盖所有状态变更？
2. 前端数据获取是否有容错处理（API调用失败、合约读取超时等）？
3. claim 遍历是否有 gas 限制/前端卡顿风险？

### 可维护性
1. 代码结构是否清晰？注释是否充分？
2. 硬编码值是否应该做成常量/配置？
3. 组件拆分是否合理？

### 用户体验
1. 按钮状态是否完整（loading/disabled/各种边缘情况）？
2. 错误提示是否有用？
3. 关键操作是否有确认步骤？

## 输出要求
1. 按优先级排列（Critical → Major → Minor → Suggestion）
2. 每个问题标注：问题描述、位置（文件:行号）、影响、修复建议
3. 总结：整体质量评分（A/B/C/D）和核心风险评估
