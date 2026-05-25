# LinkBazaar 测试账户

## 钱包1 — 部署者 & 发布者
| 项目 | 值 |
|------|-----|
| 地址 | `0xC353E9E67fbb0473AA9957896A939F5ca556b725` |
| 网络 | Base Sepolia |
| ETH 余额 | ~0.094 ETH |
| 角色 | 合约部署者、链接发布者 |

## 钱包2 — 用户测试钱包
| 项目 | 值 |
|------|-----|
| 地址 | `0xFF091F1cC00A4f76FD5D2Ab429F86e8733fE185E` |
| 网络 | Base Sepolia |
| ETH 余额 | 0 ETH（需转入） |
| USDC 余额 | 0 Mock USDC（需 mint） |
| 角色 | 链接领取者 |

---

## 常用命令

### 查询余额
```bash
# ETH
cast balance 0xC353E9E67fbb0473AA9957896A939F5ca556b725 \
  --rpc-url https://sepolia.base.org

# Mock USDC
cast call 0x02C4FC853B5DB68a13da2eFD951060F261aceA4E \
  "balanceOf(address)(uint256)" \
  0xC353E9E67fbb0473AA9957896A939F5ca556b725 \
  --rpc-url https://sepolia.base.org
```

### Mint Mock USDC
```bash
cast send 0x02C4FC853B5DB68a13da2eFD951060F261aceA4E \
  "mint(address,uint256)" \
  <收款地址> <金额_含6位小数> \
  --rpc-url https://sepolia.base.org \
  --private-key $PRIVATE_KEY
```

### 转账 ETH
```bash
cast send <收款地址> \
  --value <wei金额> \
  --rpc-url https://sepolia.base.org \
  --private-key $PRIVATE_KEY
```

---

## 便捷脚注
- 将钱包1私钥设为环境变量可简化操作：
  ```bash
  export PRIVATE_KEY=362e31cd4361198bbedf64ca904f8464c58cf0ba9875dd1a663bab8046c1cf01
  ```
