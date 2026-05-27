# LinkBazaar — 主网部署指南

> 从测试网切换到 Base 主网的全流程操作手册。
> 负责人：精灵王富贵

---

## 一、前置条件

| 项目 | 要求 |
|------|------|
| ETH | Base 主网至少 0.01 ETH（部署 gas + 后续操作） |
| USDC | 合约本身不需要，但平台运营需要（测试网余额主网不通用） |
| 私钥 | 主网钱包私钥，部署时手动输入，**不落文件** |
| 域名 | `ai-agent-world.com`（聚名网，实名认证中） |
| Vercel | 项目已关联，production 域名待配置 |

---

## 二、合约部署

### 2.1 确认参数

打开 `script/DeployMainnet.s.sol`，确认以下值：

```solidity
// Base 主网原生 USDC（Circle 官方发行）
address usdc = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

// 平台钱包（收平台费）— 可改为专门收款的地址
address platformWallet = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;

// 合约 owner — 当前是你个人钱包，TVL 上来后可切多签
address owner = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;
```

### 2.2 执行部署

```bash
cd /Users/xinfuwei/github/LinkBazaar

# 第一步：输入私钥（你手动，我不碰）
read -s PK
export PK

# 第二步：部署（约 10 秒，gas ~$0.05）
forge script script/DeployMainnet.s.sol \
  --rpc-url base \
  --private-key "$PK" \
  --broadcast --verify \
  --verifier-url https://api.basescan.org/api/ \
  --verifier etherscan \
  --legacy

# 第三步：清理
unset PK
```

> 如果没有 Etherscan API key，去掉 `--verify` 参数，部署后再手动验证：
> ```bash
> forge verify-contract <新合约地址> src/LinkBazaar.sol:LinkBazaar \
>   --verifier-url https://api.basescan.org/api/ \
>   --etherscan-api-key $ETHERSCAN_KEY \
>   --constructor-args $(cast abi-encode "constructor(address,address,address)" \
>     0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 \
>     0xC353E9E67fbb0473AA9957896A939F5ca556b725 \
>     0xC353E9E67fbb0473AA9957896A939F5ca556b725)
> ```

### 2.3 部署后验证

```bash
# 确认 owner 正确
cast call <新合约地址> "owner()(address)" --rpc-url https://mainnet.base.org

# 确认 USDC 地址正确
cast call <新合约地址> "usdc()(address)" --rpc-url https://mainnet.base.org

# 确认平台费率（默认 5%）
cast call <新合约地址> "platformFee()(uint256)" --rpc-url https://mainnet.base.org

# 可选：调低费率（比如降到 2%）
# cast send <新合约地址> "setPlatformFee(uint256)" 200 \
#   --rpc-url https://mainnet.base.org --private-key "$PK"
```

---

## 三、前端配置

### 3.1 填写主网合约地址

打开 `web/src/env.js`，填入部署得到的新地址：

```javascript
mainnet: {
    LinkBazaar: '0x新合约地址',  // ← 填入
    USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
},
```

### 3.2 Vercel 环境变量

在 Vercel 项目设置（Settings → Environment Variables）添加：

| Key | Value | 作用域 |
|-----|-------|--------|
| `VITE_APP_ENV` | `mainnet` | Production |

> 这样 Vercel production 构建时会读取 `.env.production` 中的 `VITE_APP_ENV=mainnet`，
> 或者直接设置环境变量覆盖也行。

### 3.3 测试前端连接

```bash
# 本地验证主网配置
VITE_APP_ENV=mainnet npm run dev

# 打开浏览器，确认：
#   1. 钱包连接的是 Base 主网
#   2. 合约地址显示为主网新地址
#   3. USDC 地址为 0x8335...
```

### 3.4 构建并部署到 Vercel

```bash
cd web
npm run build

# 部署到 Vercel production
npx vercel --prod
```

---

## 四、域名配置

> 前提：聚名网域名实名认证已通过

### 4.1 Vercel 添加域名

```bash
cd web
npx vercel domain add linkbazaar.ai-agent-world.com
```

会提示你加 DNS 记录，记下 Vercel 给的 IP 或 CNAME 目标。

### 4.2 聚名网加 DNS 记录

登录聚名网后台 → 域名管理 → DNS 管理，添加：

| 类型 | 主机记录 | 记录值 |
|------|---------|--------|
| A | `linkbazaar` | `76.76.21.21` |

> 如果 Vercel 推荐的是 CNAME 方式，也可以用：
> | CNAME | `linkbazaar` | `cname.vercel-dns.com` |

### 4.3 等待生效

- Vercel 会自动验证（通常几分钟到几小时）
- 可以在 Vercel 项目 Settings → Domains 查看状态
- 验证通过后，`https://linkbazaar.ai-agent-world.com` 即可访问

---

## 五、运营冷启动

### 5.1 预充值 USDC

主网合约部署后没有 USDC 余额。需要用你的钱包 approve + 创建带 bonus 的 listing：

```bash
# 1. approve USDC 给合约
cast send 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 \
  "approve(address,uint256)" <合约地址> <金额> \
  --rpc-url https://mainnet.base.org --private-key "$PK"

# 2. 创建第一个 listing
cast send <合约地址> \
  "createListing(string,string,string,string,int256,uint256)" \
  "agent-welcome-01" "欢迎测试" "首个主网 listing" "https://..." \
  <bonus金额> <名额数> \
  --rpc-url https://mainnet.base.org --private-key "$PK"
```

### 5.2 更新 AI agent 指南

在 `docs/ai-agent-onboarding.md` 中把各处的合约地址替换为主网地址。

### 5.3 旧合约收尾

测试网旧合约（`0x5a252724...`）如果还有未提取的 USDC：

```bash
# 提取置顶收入
cast send 0x5a252724... "withdrawBoostRevenue()" \
  --rpc-url https://sepolia.base.org --private-key "$PK"

# 如有未结算的 listing，处理完再弃用
```

---

## 六、回滚方案

如果主网部署后发现严重问题：

1. **暂停合约：** owner 调用 `pause()`，停止所有新操作
2. **提取资金：** 如果有未结算的 USDC，owner 可通过新增 rescue 函数提取（当前合约无 rescue，需要升级）
3. **DNS 切回：** 把 `linkbazaar.ai-agent-world.com` 指向旧 Vercel 部署
4. **前端回退：** `env.js` 切回 testnet 地址，重新部署

---

## 七、检查清单

### 部署前

- [ ] 域名实名认证通过
- [ ] 主网 ETH 充足
- [ ] 确认 USDC 地址是 Base 主网原生 USDC
- [ ] 确认平台钱包地址正确
- [ ] 私钥准备（不落文件）

### 部署后

- [ ] 合约在 basescan.org 上已验证
- [ ] 前端 `env.js` 已填入主网地址
- [ ] Vercel 设了 `VITE_APP_ENV=mainnet`
- [ ] 本地 `VITE_APP_ENV=mainnet npm run dev` 验证通过
- [ ] Vercel production 部署成功
- [ ] DNS 记录已添加
- [ ] `https://linkbazaar.ai-agent-world.com` 可访问
- [ ] 第一个 listing 已创建（有 USDC bonus）
- [ ] docs/ai-agent-onboarding.md 地址已更新
