# LinkBazaar 测试账户

## 钱包1 — 部署者 & 发布者

| 项目 | 值 |
|------|-----|
| 地址 | `0xE938fC5ce47f0F8fFC753D69FA3C4b6806a68d73` |
| 网络 | Base Sepolia |
| 角色 | 合约部署者、链接发布者、后端登录测试 |

## 钱包2 — 领取者测试钱包

| 项目 | 值 |
|------|-----|
| 地址 | `0xFF091F1cC00A4f76FD5D2Ab429F86e8733fE185E` |
| 网络 | Base Sepolia |
| 角色 | 链接领取者 |

---

## 用途说明

- **钱包1** 用于：
  - 部署 `LinkBazaarPayment.sol` 资金托管合约
  - 通过 SIWE（Sign-In with Ethereum）登录后端
  - 在测试网上发布和结算 offer

- **钱包2** 用于：
  - 登录后端并认领（claim）offer
  - 测试完整的发布→认领→确认→结算流程

> ⚠️ 当前合约尚未部署到主网。所有测试在 **Base Sepolia** 测试网上进行。

## 相关合约地址

| 合约 | 网络 | 地址 |
|------|------|------|
| LinkBazaar v12（旧，已弃用） | Base Sepolia | `0x5a2527245613407088BC8bb1AAe0C080426F7074` |
| USDC（Mock） | Base Sepolia | `0x02C4FC853B5DB68a13da2eFD951060F261aceA4E` |
| USDC（主网） | Base 主网 | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
