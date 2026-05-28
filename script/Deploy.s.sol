// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/LinkBazaar.sol";

contract DeployScript is Script {
    function run() external {
        // 使用钱包私钥签名（在命令行通过 --private-key 传参）
        // 构造函数参数: USDC, platformWallet, owner
        address usdc = 0x02C4FC853B5DB68a13da2eFD951060F261aceA4E;
        address platformWallet = 0xE938fC5ce47f0F8fFC753D69FA3C4b6806a68d73;
        address owner = 0xE938fC5ce47f0F8fFC753D69FA3C4b6806a68d73;

        vm.startBroadcast();
        new LinkBazaar(usdc, platformWallet, owner);
        vm.stopBroadcast();
    }
}
