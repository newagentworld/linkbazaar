// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/LinkBazaarPayment.sol";

/**
 * @notice Base 主网部署脚本 - LinkBazaarPayment
 *
 * 使用方式：
 *   1. 打开终端，cd 到项目目录
 *   2. export DEPLOYER_PK=你的私钥
 *   3. export ETHERSCAN_API_KEY=你的Basescan API Key (从 basescan.org 获取)
 *   4. forge script script/DeployPayment.s.sol \
 *        --rpc-url base \
 *        --private-key "$DEPLOYER_PK" \
 *        --broadcast --verify \
 *        --verifier-url https://api.basescan.org/api/ \
 *        --verifier etherscan \
 *        --legacy
 *   5. unset DEPLOYER_PK
 *   6. unset ETHERSCAN_API_KEY
 *
 * 如果 RPC 报错，也可以直接写 URL:
 *   --rpc-url https://mainnet.base.org
 */
contract DeployPayment is Script {
    function run() external {
        // ── Base 主网参数 ──────────────────────────────────────
        // 原生 USDC（Circle 在 Base 官方发行）
        address usdc = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

        // 平台钱包（收平台费）
        // 已设置为你的 Safe 多签地址
        address platformWallet = 0xB5A4955A5f5d2468cB33839C4D96e062dCDbc099;

        // 合约 owner
        // 已设置为你的 Safe 多签地址
        address owner = 0xB5A4955A5f5d2468cB33839C4D96e062dCDbc099;

        vm.startBroadcast();
        new LinkBazaarPayment(usdc, platformWallet, owner);
        vm.stopBroadcast();
    }
}
