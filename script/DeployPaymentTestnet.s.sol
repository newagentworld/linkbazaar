// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/LinkBazaarPayment.sol";
import "../src/MockUSDC.sol";

/**
 * @notice Base Sepolia 测试网部署脚本 - LinkBazaarPayment
 *
 * 部署流程：
 *   1. 部署 MockUSDC
 *   2. 部署 LinkBazaarPayment（使用 MockUSDC 地址）
 *
 * 使用方式：
 *   export DEPLOYER_PK=你的私钥
 *   forge script script/DeployPaymentTestnet.s.sol \
 *     --rpc-url base_sepolia \
 *     --private-key "$DEPLOYER_PK" \
 *     --broadcast --verify \
 *     --verifier-url https://api-sepolia.basescan.org/api/ \
 *     --verifier etherscan \
 *     --legacy
 *   unset DEPLOYER_PK
 */
contract DeployPaymentTestnet is Script {
    function run() external {
        // Deployer
        address deployer = vm.addr(vm.envUint("DEPLOYER_PK"));
        console.log("Deployer:", deployer);

        // Platform wallet
        address platformWallet = 0xE938fC5ce47f0F8fFC753D69FA3C4b6806a68d73;

        vm.startBroadcast();

        // 1. Deploy MockUSDC
        MockUSDC usdc = new MockUSDC();
        console.log("MockUSDC deployed at:", address(usdc));

        // 2. Deploy LinkBazaarPayment
        LinkBazaarPayment payment = new LinkBazaarPayment(
            address(usdc),
            platformWallet,
            deployer
        );
        console.log("LinkBazaarPayment deployed at:", address(payment));

        // 3. Mint some MockUSDC for testing
        usdc.mint(deployer, 10000 * 10**6);
        console.log("Minted 10,000 MockUSDC to deployer");

        vm.stopBroadcast();

        console.log("--- Deployment Complete ---");
        console.log("MockUSDC:", address(usdc));
        console.log("LinkBazaarPayment:", address(payment));
    }
}
