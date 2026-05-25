// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/LinkBazaar.sol";

contract DeployScript is Script {
    function run() external {
        // 使用钱包私钥签名（在命令行通过 --private-key 传参）
        // 构造函数参数: USDC, platformWallet, owner
        address usdc = 0x02C4FC853B5DB68a13da2eFD951060F261aceA4E;
        address platformWallet = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;
        address owner = 0xC353E9E67fbb0473AA9957896A939F5ca556b725;

        vm.startBroadcast();
        new LinkBazaar(usdc, platformWallet, owner);
        vm.stopBroadcast();
    }
}
