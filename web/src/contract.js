// LinkBazaar v12 — rejectClaim 支持 Pending 状态
export const CONTRACT_ADDRESS = '0x5a2527245613407088BC8bb1AAe0C080426F7074'
export const USDC_ADDRESS = '0x02C4FC853B5DB68a13da2eFD951060F261aceA4E'
export const DEPLOY_BLOCK = 0n

const _ABI = [
  {"type":"function","name":"boostListing","inputs":[{"name":"linkId","type":"string","internalType":"string"},{"name":"days_","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"boostPricePerDay","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},
  {"type":"function","name":"boostRevenue","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},
  {"type":"function","name":"cancel","inputs":[{"name":"claimId","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"claim","inputs":[{"name":"linkId","type":"string","internalType":"string"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"claims","inputs":[{"name":"","type":"uint256","internalType":"uint256"}],"outputs":[{"name":"linkId","type":"string","internalType":"string"},{"name":"claimant","type":"address","internalType":"address"},{"name":"status","type":"uint8","internalType":"enum LinkBazaar.ClaimStatus"},{"name":"createdAt","type":"uint256","internalType":"uint256"},{"name":"confirmedAt","type":"uint256","internalType":"uint256"},{"name":"notes","type":"string","internalType":"string"},{"name":"contact","type":"string","internalType":"string"}],"stateMutability":"view"},
  {"type":"function","name":"confirm","inputs":[{"name":"claimId","type":"uint256","internalType":"uint256"},{"name":"notes","type":"string","internalType":"string"},{"name":"contact","type":"string","internalType":"string"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"createListing","inputs":[{"name":"linkId","type":"string","internalType":"string"},{"name":"title","type":"string","internalType":"string"},{"name":"description","type":"string","internalType":"string"},{"name":"actualLink","type":"string","internalType":"string"},{"name":"extraBonus","type":"int256","internalType":"int256"},{"name":"maxClaims","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"deactivateListing","inputs":[{"name":"linkId","type":"string","internalType":"string"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"expireStaleClaim","inputs":[{"name":"claimId","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"getActualLink","inputs":[{"name":"linkId","type":"string","internalType":"string"}],"outputs":[{"name":"","type":"string","internalType":"string"}],"stateMutability":"view"},
  {"type":"function","name":"getAllLinkIds","inputs":[],"outputs":[{"name":"","type":"string[]","internalType":"string[]"}],"stateMutability":"view"},
  {"type":"function","name":"getFeaturedLinkIds","inputs":[],"outputs":[{"name":"","type":"string[]","internalType":"string[]"}],"stateMutability":"view"},
  {"type":"function","name":"getLinkIdCount","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},
  {"type":"function","name":"hasClaimed","inputs":[{"name":"","type":"string","internalType":"string"},{"name":"","type":"address","internalType":"address"}],"outputs":[{"name":"","type":"bool","internalType":"bool"}],"stateMutability":"view"},
  {"type":"function","name":"listings","inputs":[{"name":"","type":"string","internalType":"string"}],"outputs":[{"name":"creator","type":"address","internalType":"address"},{"name":"title","type":"string","internalType":"string"},{"name":"description","type":"string","internalType":"string"},{"name":"actualLink","type":"string","internalType":"string"},{"name":"extraBonus","type":"int256","internalType":"int256"},{"name":"maxClaims","type":"uint256","internalType":"uint256"},{"name":"claimedCount","type":"uint256","internalType":"uint256"},{"name":"settledCount","type":"uint256","internalType":"uint256"},{"name":"cancelledCount","type":"uint256","internalType":"uint256"},{"name":"completed","type":"bool","internalType":"bool"},{"name":"boostedUntil","type":"uint256","internalType":"uint256"},{"name":"isFeatured","type":"bool","internalType":"bool"},{"name":"deactivated","type":"bool","internalType":"bool"},{"name":"claimTimeout","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},
  {"type":"function","name":"nextClaimId","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},
  {"type":"function","name":"owner","inputs":[],"outputs":[{"name":"","type":"address","internalType":"address"}],"stateMutability":"view"},
  {"type":"function","name":"pause","inputs":[],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"paused","inputs":[],"outputs":[{"name":"","type":"bool","internalType":"bool"}],"stateMutability":"view"},
  {"type":"function","name":"platformFee","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},
  {"type":"function","name":"platformWallet","inputs":[],"outputs":[{"name":"","type":"address","internalType":"address"}],"stateMutability":"view"},
  {"type":"function","name":"reactivateListing","inputs":[{"name":"linkId","type":"string","internalType":"string"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"rejectClaim","inputs":[{"name":"claimId","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"setBoostPrice","inputs":[{"name":"newPrice","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"setClaimTimeout","inputs":[{"name":"linkId","type":"string","internalType":"string"},{"name":"timeout","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"setFeatured","inputs":[{"name":"linkId","type":"string","internalType":"string"},{"name":"featured","type":"bool","internalType":"bool"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"setPlatformFee","inputs":[{"name":"newFee","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"setPlatformWallet","inputs":[{"name":"newWallet","type":"address","internalType":"address"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"settle","inputs":[{"name":"claimId","type":"uint256","internalType":"uint256"}],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"totalValueLocked","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},
  {"type":"function","name":"unpause","inputs":[],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"usdc","inputs":[],"outputs":[{"name":"","type":"address","internalType":"contract IERC20"}],"stateMutability":"view"},
  {"type":"function","name":"withdrawBoostRevenue","inputs":[],"outputs":[],"stateMutability":"nonpayable"},
]
// Remove Ownable functions we don't use from frontend
const _OWNER = [
  {"type":"function","name":"owner","inputs":[],"outputs":[{"name":"","type":"address","internalType":"address"}],"stateMutability":"view"},
  {"type":"function","name":"renounceOwnership","inputs":[],"outputs":[],"stateMutability":"nonpayable"},
  {"type":"function","name":"transferOwnership","inputs":[{"name":"newOwner","type":"address","internalType":"address"}],"outputs":[],"stateMutability":"nonpayable"},
]
export const CONTRACT_ABI = [..._ABI, ..._OWNER]

export const USDC_ABI = [
  { type: 'function', name: 'approve', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ name: '', type: 'bool' }], stateMutability: 'nonpayable' },
  { type: 'function', name: 'allowance', inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }], outputs: [{ name: '', type: 'uint256' }], stateMutability: 'view' },
  { type: 'function', name: 'balanceOf', inputs: [{ name: 'account', type: 'address' }], outputs: [{ name: '', type: 'uint256' }], stateMutability: 'view' },
  { type: 'function', name: 'decimals', inputs: [], outputs: [{ name: '', type: 'uint8' }], stateMutability: 'view' },
  { type: 'function', name: 'mint', inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [], stateMutability: 'nonpayable' },
]
