# 更新合约部署地址

LinkBazaarPayment 合约已在 Base 主网部署并验证：
https://basescan.org/address/0x75afac9b28a270da49a7cc5ae19dcea8f0b432d9

需要更新两个文件中的合约地址：

## 1. 前端 - /Users/xinfuwei/github/LinkBazaar/web/src/env.js

第41行：将 `LinkBazaar: '', // 待部署` 改为 `LinkBazaar: '0x75AfaC9B28A270DA49a7cC5Ae19dcEA8f0B432d9',`

注意保留注释或更新为：`// 已部署验证`

## 2. 后端 - /Users/xinfuwei/github/LinkBazaar/backend/app/config.py

第6行：将 `contract_address: str = ""` 改为 `contract_address: str = "0x75AfaC9B28A270DA49a7cC5Ae19dcEA8f0B432d9"`

## 要求

- 只修改上述两处，不碰其他任何文件
- 保持原代码格式和风格
- 不要改动 testnet 的地址（保持 `'0x5a2527245613407088BC8bb1AAe0C080426F7074'` 不变）
