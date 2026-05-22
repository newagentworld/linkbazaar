const abi = [
  // ─── 读函数 ───
  {
    type: "function", name: "usdc", inputs: [], outputs: [{ type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "platformFee", inputs: [], outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "platformWallet", inputs: [], outputs: [{ type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "totalValueLocked", inputs: [], outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "nextClaimId", inputs: [], outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "MAX_TVL", inputs: [], outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "listings",
    inputs: [{ type: "string", name: "linkId" }],
    outputs: [
      { type: "address", name: "creator" },
      { type: "int256", name: "extraBonus" },
      { type: "uint256", name: "maxClaims" },
      { type: "uint256", name: "claimedCount" },
      { type: "uint256", name: "settledCount" },
      { type: "uint256", name: "cancelledCount" },
      { type: "bool", name: "completed" },
    ],
    stateMutability: "view",
  },
  {
    type: "function", name: "claims",
    inputs: [{ type: "uint256", name: "claimId" }],
    outputs: [
      { type: "string", name: "linkId" },
      { type: "address", name: "claimant" },
      { type: "uint8", name: "status" },  // 0=Pending 1=Confirmed 2=Settled 3=Cancelled
      { type: "uint256", name: "createdAt" },
      { type: "uint256", name: "confirmedAt" },
    ],
    stateMutability: "view",
  },
  {
    type: "function", name: "hasClaimed",
    inputs: [{ type: "string" }, { type: "address" }],
    outputs: [{ type: "bool" }],
    stateMutability: "view",
  },
  // ─── 写函数 ───
  {
    type: "function", name: "createListing",
    inputs: [
      { type: "string", name: "linkId" },
      { type: "int256", name: "extraBonus" },
      { type: "uint256", name: "maxClaims" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function", name: "claim",
    inputs: [{ type: "string", name: "linkId" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function", name: "confirm",
    inputs: [{ type: "uint256", name: "claimId" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function", name: "settle",
    inputs: [{ type: "uint256", name: "claimId" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function", name: "autoSettle",
    inputs: [{ type: "uint256", name: "claimId" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function", name: "cancel",
    inputs: [{ type: "uint256", name: "claimId" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function", name: "pause",
    inputs: [], outputs: [], stateMutability: "nonpayable",
  },
  {
    type: "function", name: "unpause",
    inputs: [], outputs: [], stateMutability: "nonpayable",
  },
  {
    type: "function", name: "setPlatformFee",
    inputs: [{ type: "uint256", name: "newFee" }],
    outputs: [], stateMutability: "nonpayable",
  },
  {
    type: "function", name: "setPlatformWallet",
    inputs: [{ type: "address", name: "newWallet" }],
    outputs: [], stateMutability: "nonpayable",
  },
  // ─── 事件 ───
  {
    type: "event", name: "ListingCreated",
    inputs: [
      { indexed: true, type: "string", name: "linkId" },
      { indexed: true, type: "address", name: "creator" },
      { indexed: false, type: "int256", name: "extraBonus" },
      { indexed: false, type: "uint256", name: "maxClaims" },
    ],
  },
  {
    type: "event", name: "Claimed",
    inputs: [
      { indexed: true, type: "uint256", name: "claimId" },
      { indexed: true, type: "string", name: "linkId" },
      { indexed: true, type: "address", name: "claimant" },
    ],
  },
  {
    type: "event", name: "Confirmed",
    inputs: [{ indexed: true, type: "uint256", name: "claimId" }],
  },
  {
    type: "event", name: "Settled",
    inputs: [
      { indexed: true, type: "uint256", name: "claimId" },
      { indexed: false, type: "uint256", name: "rewardAmount" },
      { indexed: false, type: "uint256", name: "feeAmount" },
    ],
  },
  {
    type: "event", name: "AutoSettled",
    inputs: [{ indexed: true, type: "uint256", name: "claimId" }],
  },
  {
    type: "event", name: "Cancelled",
    inputs: [{ indexed: true, type: "uint256", name: "claimId" }],
  },
  {
    type: "event", name: "ListingCompleted",
    inputs: [{ indexed: true, type: "string", name: "linkId" }],
  },
  {
    type: "event", name: "PlatformFeeUpdated",
    inputs: [
      { indexed: false, type: "uint256", name: "oldFee" },
      { indexed: false, type: "uint256", name: "newFee" },
    ],
  },
  {
    type: "event", name: "PlatformWalletUpdated",
    inputs: [
      { indexed: true, type: "address", name: "oldWallet" },
      { indexed: true, type: "address", name: "newWallet" },
    ],
  },
];

// Base Sepolia USDC (Circle testnet)
const USDC_ADDRESS = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

// 已部署到 Base Sepolia
const CONTRACT_ADDRESS = "0xac8e56cDF49f595dd19bb1b03c839BAd7170d361";

const USDC_ABI = [
  {
    type: "function", name: "approve",
    inputs: [
      { type: "address", name: "spender" },
      { type: "uint256", name: "value" },
    ],
    outputs: [{ type: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function", name: "allowance",
    inputs: [
      { type: "address", name: "owner" },
      { type: "address", name: "spender" },
    ],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "balanceOf",
    inputs: [{ type: "address", name: "account" }],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function", name: "decimals",
    inputs: [],
    outputs: [{ type: "uint8" }],
    stateMutability: "view",
  },
];

export {
  abi as CONTRACT_ABI,
  USDC_ABI,
  CONTRACT_ADDRESS,
  USDC_ADDRESS,
};
