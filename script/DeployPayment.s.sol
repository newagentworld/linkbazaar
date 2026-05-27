// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/LinkBazaarPayment.sol";

/**
 * @notice Base 主网部署脚本 - LinkBazaarPayment
 *
 * 使用方式：
 *   1. 打开终端，cd 到项目目录
 *   2. export DEPLOYER_PK=你的私钥（不落文件，用完 unset）
 *   3. forge script script/DeployPayment.s.sol \
 *        --rpc-url base \
 *        --private-key "$DEPLOYER_PK" \
 *        --broadcast --verify \
 *        --verifier-url https://api.basescan.org/api/ \
 *        --verifier etherscan \
 *        --legacy
 *   4. unset DEPLOYER_PK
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
        address platformWallet = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;

        // 合约 owner
        address owner = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;

        vm.startBroadcast();
        new LinkBazaarPayment(usdc, platformWallet, owner);
        vm.stopBroadcast();
    }
}
