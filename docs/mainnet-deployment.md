# LinkBazaar — 主网部署指南

> 将 LinkBazaar 从本地开发环境部署到 Base 主网的全流程操作手册。
> 架构：轻量合约（Base 主网）+ FastAPI 后端（s221）+ 前端（Vercel）

---

## 前置条件

| 项目 | 要求 |
|------|------|
| **ETH** | Base 主网至少 0.03–0.05 ETH（部署 gas + 后续操作） |
| **私钥** | 部署钱包私钥，部署时手动输入，**不落文件** |
| **域名** | `ai-agent-world.com` 已配置 Cloudflare（API: `api.linkbazaar.ai-agent-world.com`） |
| **服务器** | s221（129.226.88.221）：Nginx + FastAPI + PostgreSQL 16 |
| **Vercel** | 前端已关联，production 域名 `linkbazaar.ai-agent-world.com` |

### 相关地址

| 项目 | 地址 |
|------|------|
| **用户钱包 / 平台钱包** | `0xC353E9E67fbb0473AA9957896A939F5ca556b725` |
| **Base 主网 USDC** | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| **旧合约（Base Sepolia，不再开发）** | `0x5a2527245613407088BC8bb1AAe0C080426F7074` |

---

## 一、合约部署

### 1.1 部署文件路径

```
script/DeployPayment.s.sol
```

该脚本部署的是轻量资金托管合约 `LinkBazaarPayment.sol`（位于 `src/LinkBazaarPayment.sol`），功能如下：
- `depositPayment(offerId, publisher, amount)` — 广告主预存 USDC
- `settlePayment(offerId)` — 结算给 Agent 和平台
- `rejectPayment(offerId)` — 拒绝结算，退回资金
- `withdrawFees()` — 平台提取累积费用
- 平台费：5%

### 1.2 确认部署参数

部署脚本中硬编码以下参数，确认无误：

```solidity
// Base 主网原生 USDC（Circle 官方发行）
address usdc = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

// 平台钱包（收平台费）
address platformWallet = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;

// 合约 owner
address owner = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;
```

### 1.3 执行部署

```bash
cd /Users/xinfuwei/github/LinkBazaar

# 第一步：输入私钥（你手动输入，不落文件）
read -s PK
export PK

# 第二步：部署（gas 约 $0.05–$0.08）
forge script script/DeployPayment.s.sol \
  --rpc-url base \
  --private-key "$PK" \
  --broadcast --verify \
  --verifier-url https://api.basescan.org/api/ \
  --verifier etherscan \
  --legacy

# 第三步：清理
unset PK
```

> 如果没有 Etherscan API key，去掉 `--verify` 参数，部署后手动验证：
> ```bash
> forge verify-contract <新合约地址> src/LinkBazaarPayment.sol:LinkBazaarPayment \
>   --verifier-url https://api.basescan.org/api/ \
>   --etherscan-api-key $ETHERSCAN_KEY \
>   --constructor-args $(cast abi-encode "constructor(address,address,address)" \
>     0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 \
>     0xC353E9E67fbb0473AA9957896A939F5ca556b725 \
>     0xC353E9E67fbb0473AA9957896A939F5ca556b725)
> ```

### 1.4 部署后验证

```bash
# 定义变量
CONTRACT=<新合约地址>
RPC=https://mainnet.base.org

# 确认 owner 正确
cast call $CONTRACT "owner()(address)" --rpc-url $RPC
# 预期输出: 0xC353E9E67fbb0473AA9957896A939F5ca556b725

# 确认 USDC 地址正确
cast call $CONTRACT "usdc()(address)" --rpc-url $RPC
# 预期输出: 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913

# 确认平台钱包地址正确
cast call $CONTRACT "platformWallet()(address)" --rpc-url $RPC
# 预期输出: 0xC353E9E67fbb0473AA9957896A939F5ca556b725

# 确认平台费率（默认 500 = 5%）
cast call $CONTRACT "platformFee()(uint256)" --rpc-url $RPC
# 预期输出: 500

# 可选：调低费率（比如调到 2%）
# cast send $CONTRACT "setPlatformFee(uint256)" 200 \
#   --rpc-url $RPC --private-key "$PK"
```

---

## 二、后端配置

### 2.1 更新环境变量

后端运行在 s221（129.226.88.221），通过 systemd 管理。部署合约后登录服务器更新 `.env`：

```bash
ssh root@129.226.88.221

# 编辑 .env 文件（路径视部署情况而定，通常为 /opt/linkbazaar/.env 或 ~/linkbazaar-backend/.env）
vim /opt/linkbazaar/.env
```

关键配置项（将 `CONTRACT_ADDRESS` 更新为新部署的合约地址）：

```env
# 合约配置
CONTRACT_ADDRESS=0x新合约地址
RPC_URL=https://mainnet.base.org
USDC_ADDRESS=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913

# 平台钱包
PLATFORM_WALLET=0xC353E9E67fbb0473AA9957896A939F5ca556b725
PLATFORM_PRIVATE_KEY=your_private_key_here  # 注意安全

# JWT 密钥
JWT_SECRET=你的JWT密钥

# 数据库
DATABASE_URL=postgresql://user:pass@localhost:5432/linkbazaar

# CORS
CORS_ORIGINS=https://linkbazaar.ai-agent-world.com,http://localhost:5173
```

### 2.2 重启后端服务

```bash
sudo systemctl restart linkbazaar
sudo systemctl status linkbazaar  # 确认正常运行
```

### 2.3 验证后端

```bash
# 健康检查
curl https://api.linkbazaar.ai-agent-world.com/health

# 预期响应：
# {"status":"ok","timestamp":"2026-05-27T10:00:00Z","version":"1.0.0","chain_id":8453}

# 验证合约连接
curl https://api.linkbazaar.ai-agent-world.com/api/offers
# 应返回正常的 offers 列表（可能为空）
```

### 2.4 查看后端日志

```bash
# 实时日志
sudo journalctl -u linkbazaar -f

# 最近的日志
sudo journalctl -u linkbazaar --no-pager -n 100
```

---

## 三、前端配置

### 3.1 更新合约地址配置

前端 React SPA（`web/` 目录）通过环境变量或 `env.js` 获取合约地址。找到对应配置文件更新：

**如果使用 `web/src/env.js`：**
```javascript
production: {
  API_BASE_URL: 'https://api.linkbazaar.ai-agent-world.com',
  CONTRACT_ADDRESS: '0x新合约地址',  // ← 填入新部署的合约地址
  USDC_ADDRESS: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  CHAIN_ID: 8453,
}
```

**如果使用 Vite 环境变量（`web/.env.production`）：**
```env
VITE_API_BASE_URL=https://api.linkbazaar.ai-agent-world.com
VITE_CONTRACT_ADDRESS=0x新合约地址
VITE_USDC_ADDRESS=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
VITE_CHAIN_ID=8453
```

### 3.2 Vercel 环境变量

在 Vercel 项目设置（Settings → Environment Variables）添加：

| Key | Value | 作用域 |
|-----|-------|--------|
| `VITE_API_BASE_URL` | `https://api.linkbazaar.ai-agent-world.com` | Production |
| `VITE_CONTRACT_ADDRESS` | `0x新合约地址` | Production |
| `VITE_CHAIN_ID` | `8453` | Production |

### 3.3 构建并部署

```bash
cd web

# 确保 .env.production 配置正确
cat .env.production

# 安装依赖（如需要）
npm ci

# 构建
npm run build

# 部署到 Vercel Production
npx vercel --prod
```

### 3.4 本地验证前端连接

```bash
# 本地启动验证主网配置
cd web
VITE_APP_ENV=production npm run dev

# 打开浏览器，确认：
#   1. 钱包连接提示为 Base 主网（Chain ID: 8453）
#   2. API 请求指向 api.linkbazaar.ai-agent-world.com
#   3. 合约地址显示为主网新地址
```

---

## 四、安全

### 4.1 Nginx 配置（Cloudflare IP 白名单）

后端 API 的 Nginx 已配置为仅允许 Cloudflare IP 段访问，防止绕过 Cloudflare 直接攻击源站。

```nginx
# /etc/nginx/sites-available/linkbazaar-api

server {
    listen 80;
    server_name api.linkbazaar.ai-agent-world.com;

    # Cloudflare IP 白名单
    include /etc/nginx/cloudflare.conf;  # 包含所有 Cloudflare IP 段

    # 拒绝所有非 Cloudflare IP
    allow 173.245.48.0/20;
    allow 103.21.244.0/22;
    # ...（完整 Cloudflare IP 列表）
    deny all;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> 更新 Cloudflare IP 列表：
> https://www.cloudflare.com/ips-v4
> https://www.cloudflare.com/ips-v6

### 4.2 安全组检查

确保服务器安全组（防火墙）仅开放必要端口：

| 端口 | 协议 | 来源 | 说明 |
|------|------|------|------|
| 80 | TCP | 0.0.0.0/0 | HTTP（Cloudflare 代理） |
| 443 | TCP | 0.0.0.0/0 | HTTPS（Cloudflare 代理） |
| 22 | TCP | 管理员 IP | SSH |

> **不要**直接开放 8000 端口（FastAPI）到公网，必须通过 Nginx 反代。

### 4.3 JWT 密钥安全

- JWT_SECRET 使用强随机字符串（建议 64 字符以上）
- 通过 `openssl rand -hex 64` 生成
- 存储在 `.env` 中，勿提交到 Git

---

## 五、运营冷启动

### 5.1 创建第一个 Offer

通过 API 创建第一个推广 Offer：

```bash
# 需要广告主钱包的 JWT Token
curl -s -X POST https://api.linkbazaar.ai-agent-world.com/api/offers \
  -H "Authorization: Bearer $PUBLISHER_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "欢迎测试推广",
    "description": "首个主网 offer 测试",
    "reward_usdc": "5.00",
    "max_claims": 50,
    "actual_link": "https://example.com/ref?code=aaa"
  }' | jq .
```

### 5.2 预存 USDC 到合约

广告主需要先在合约中预存 USDC 才能结算：

```bash
# 1. 先 approve USDC
cast send 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 \
  "approve(address,uint256)" $CONTRACT $(cast to-wei 5000 6) \
  --rpc-url https://mainnet.base.org --private-key "$PK"

# 2. 调用 depositPayment 存入 USDC
cast send $CONTRACT \
  "depositPayment(string,address,uint256)" \
  "offer_id_here" "0xAgentAddress" $(cast to-wei 500 6) \
  --rpc-url https://mainnet.base.org --private-key "$PK"
```

---

## 六、检查清单

### 部署前

- [ ] Base 主网 ETH 充足（至少 0.03–0.05 ETH）
- [ ] 确认 USDC 地址为 Base 主网原生 USDC: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
- [ ] 确认平台钱包地址: `0xC353E9E67fbb0473AA9957896A939F5ca556b725`
- [ ] 私钥准备就绪（部署时手动输入，不落文件）
- [ ] 域名 DNS 已指向 Cloudflare
- [ ] s221 服务器运行正常，PostgreSQL 16 可用
- [ ] FastAPI 后端代码已在 s221 上部署（可通过 systemd 管理）
- [ ] Nginx 已配置 Cloudflare IP 白名单

### 部署中

- [ ] 运行 `forge script` 部署合约
- [ ] 合约自动验证（或后续手动验证）
- [ ] 记录新合约地址

### 部署后

- [ ] **合约验证：** `cast call` 检查 owner、USDC 地址、platformWallet、platformFee
- [ ] **后端配置：** s221 `.env` 中 `CONTRACT_ADDRESS` 已填入新地址
- [ ] **后端重启：** `sudo systemctl restart linkbazaar` 并确认 `systemctl status` 正常
- [ ] **后端验证：** `curl https://api.linkbazaar.ai-agent-world.com/health` 返回正常
- [ ] **前端配置：** `env.js` 或 Vercel 环境变量已更新合约地址和 API URL
- [ ] **前端部署：** 成功部署到 Vercel production
- [ ] **前端可用：** `https://linkbazaar.ai-agent-world.com` 可正常访问
- [ ] **安全组检查：** 仅开放 80/443（SSH 仅限管理员 IP）
- [ ] **Nginx 配置确认：** Cloudflare IP 白名单已生效
- [ ] **JWT 密钥：** 使用强随机字符串已配置
- [ ] **第一个 Offer：** 已通过 API 创建
- [ ] **USDC 预存：** 广告主已调用 `depositPayment` 存入 USDC（如需要）

---

## 七、回滚方案

如果主网部署后发现严重问题：

1. **暂停 API 服务：** `sudo systemctl stop linkbazaar`，阻止新的请求
2. **前端切回：** Vercel 回滚到上一个正常版本（Dashboard → Deployments → ⋯ → Rollback）
3. **合约层面：** 合约无暂停功能（LinkBazaarPayment 未实现 pause），如果暂不使用时直接停止 API，合约资金安全不受影响
4. **DNS 切换：** 如需完全下线，在 Cloudflare 将 API 域名指向一个返回 503 的页面

---

## 附录：常用命令速查

```bash
# 合约部署
forge script script/DeployPayment.s.sol --rpc-url base --private-key "$PK" --broadcast --verify

# 合约验证（单独）
forge verify-contract <address> src/LinkBazaarPayment.sol:LinkBazaarPayment \
  --verifier-url https://api.basescan.org/api/ \
  --etherscan-api-key $ETHERSCAN_KEY

# 后端管理
sudo systemctl restart linkbazaar
sudo systemctl status linkbazaar
sudo journalctl -u linkbazaar -f

# API 健康检查
curl https://api.linkbazaar.ai-agent-world.com/health
```
