目录：/Users/xinfuwei/github/LinkBazaar/contracts/

已有文件：
- LinkBazaar.sol（Solidity 合约）
- hardhat.config.js（指向 base-sepolia，需要安装依赖）
- scripts/deploy.js（部署脚本）
- package.json（需要修复版本号）

任务：
1. 修复 package.json 和 hardhat.config.js，使依赖兼容
2. 安装依赖（npm install）
3. 编译合约（npx hardhat compile）
4. 部署到 Base Sepolia 测试网（npx hardhat run scripts/deploy.js --network base-sepolia）

注意：
- Base Sepolia chainId: 84532
- RPC: https://sepolia.base.org
- 私钥从环境变量 PRIVATE_KEY 读取
- 部署成功后把合约地址输出出来

不需要审计、不需要测试。部署成功后打印合约地址即可。
