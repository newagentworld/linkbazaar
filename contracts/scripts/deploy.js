const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deployer:", deployer.address);

  // Base Sepolia USDC
  const USDC_ADDRESS = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

  // Platform wallet - deployer for now
  const PLATFORM_WALLET = deployer.address;

  const LinkBazaar = await hre.ethers.getContractFactory("LinkBazaar");
  const contract = await LinkBazaar.deploy(USDC_ADDRESS, PLATFORM_WALLET, deployer.address);
  await contract.waitForDeployment();

  const addr = await contract.getAddress();
  console.log("LinkBazaar deployed to:", addr);
  console.log("USDC:", USDC_ADDRESS);
  console.log("Platform wallet:", PLATFORM_WALLET);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
