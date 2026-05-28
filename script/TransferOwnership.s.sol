// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/LinkBazaarPayment.sol";

/**
 * @notice 将合约所有权转移给多签钱包的脚本
 */
contract TransferOwnership is Script {
    function run() external {
        // ── 配置参数 ──────────────────────────────────────────
        // 已部署的合约地址
        address paymentContract = 0x0000000000000000000000000000000000000000; // 请替换为实际地址
        
        // 你的 Safe 多签钱包地址
        address safeMultisig = 0x0000000000000000000000000000000000000000; // 请替换为实际地址

        require(paymentContract != address(0), "Invalid contract address");
        require(safeMultisig != address(0), "Invalid safe address");

        vm.startBroadcast();
        
        LinkBazaarPayment contractInstance = LinkBazaarPayment(paymentContract);
        
        // 1. 转移 Owner 权限
        contractInstance.transferOwnership(safeMultisig);
        
        // 2. 同时更新平台收益钱包（可选，但推荐）
        contractInstance.updatePlatformWallet(safeMultisig);
        
        vm.stopBroadcast();
        
        console.log("Ownership and PlatformWallet transferred to:", safeMultisig);
    }
}
