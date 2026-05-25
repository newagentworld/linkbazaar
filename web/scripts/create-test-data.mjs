#!/usr/bin/env node
/**
 * LinkBazaar 测试数据创建脚本
 *
 * 用法:
 *   node web/scripts/create-test-data.mjs
 *
 * 私钥来源:
 *   - 部署者钱包: .deploy-key 文件 (gitignored)
 *   - 领取钱包:   .wallet2-key 文件 (gitignored)
 *
 * 也可通过环境变量覆盖:
 *   DEPLOYER_PK=0x... WALLET2_PK=0x... node web/scripts/create-test-data.mjs
 */

import { createWalletClient, createPublicClient, http, parseUnits } from 'viem'
import { baseSepolia } from 'viem/chains'
import { privateKeyToAccount } from 'viem/accounts'
import { writeFileSync, readFileSync, existsSync } from 'fs'

const CONTRACT = '0xFAe956E99F39bd5d7fdE59646D2e0Fdc05Ad2336'
const USDC = '0x02C4FC853B5DB68a13da2eFD951060F261aceA4E'

// ── 私钥加载 ──────────────────────────────────────────────
// 优先级: 环境变量 > 文件
const DEPLOYER_PK = process.env.DEPLOYER_PK
  || (existsSync('.deploy-key') && readFileSync('.deploy-key', 'utf8').trim())
  || (existsSync('../.deploy-key') && readFileSync('../.deploy-key', 'utf8').trim())

const WALLET2_PK = process.env.WALLET2_PK
  || (existsSync('.wallet2-key') && readFileSync('.wallet2-key', 'utf8').trim())
  || (existsSync('../.wallet2-key') && readFileSync('../.wallet2-key', 'utf8').trim())

if (!DEPLOYER_PK) {
  console.error('错误: 找不到部署者私钥。')
  console.error('请创建 .deploy-key 文件（一行私钥，含 0x 前缀），或设置 DEPLOYER_PK 环境变量。')
  process.exit(1)
}
if (!WALLET2_PK) {
  console.error('错误: 找不到领取钱包私钥。')
  console.error('请创建 .wallet2-key 文件（一行私钥，含 0x 前缀），或设置 WALLET2_PK 环境变量。')
  process.exit(1)
}
// ──────────────────────────────────────────────────────────

const ABI = [
  { type: 'function', name: 'createListing', inputs: [
    {type:'string'},{type:'string'},{type:'string'},{type:'string'},{type:'int256'},{type:'uint256'}
  ], outputs: [], stateMutability: 'nonpayable' },
  { type: 'function', name: 'claim', inputs: [{type:'string'}], outputs: [], stateMutability: 'nonpayable' },
  { type: 'function', name: 'confirm', inputs: [{type:'uint256'},{type:'string'},{type:'string'}], outputs: [], stateMutability: 'nonpayable' },
  { type: 'function', name: 'settle', inputs: [{type:'uint256'}], outputs: [], stateMutability: 'nonpayable' },
  { type: 'function', name: 'listings', inputs: [{type:'string'}], outputs: [
    {type:'address'},{type:'string'},{type:'string'},{type:'string'},{type:'int256'},
    {type:'uint256'},{type:'uint256'},{type:'uint256'},{type:'uint256'},
    {type:'bool'},{type:'uint256'},{type:'bool'}
  ], stateMutability: 'view' },
  { type: 'function', name: 'getAllLinkIds', inputs: [], outputs: [{type:'string[]'}], stateMutability: 'view' },
  { type: 'function', name: 'boostListing', inputs: [{type:'string'},{type:'uint256'}], outputs: [], stateMutability: 'nonpayable' },
  { type: 'function', name: 'setFeatured', inputs: [{type:'string'},{type:'bool'}], outputs: [], stateMutability: 'nonpayable' },
]

const USDC_ABI = [
  { type: 'function', name: 'balanceOf', inputs: [{type:'address'}], outputs: [{type:'uint256'}], stateMutability: 'view' },
  { type: 'function', name: 'approve', inputs: [{type:'address'},{type:'uint256'}], outputs: [{type:'bool'}], stateMutability: 'nonpayable' },
  { type: 'function', name: 'mint', inputs: [{type:'address'},{type:'uint256'}], outputs: [], stateMutability: 'nonpayable' },
]

const account1 = privateKeyToAccount(DEPLOYER_PK)
const account2 = privateKeyToAccount(WALLET2_PK)

const publicClient = createPublicClient({ chain: baseSepolia, transport: http() })
const wallet1 = createWalletClient({ account: account1, chain: baseSepolia, transport: http() })

async function main() {
  console.log('=== Current Listings ===')
  const ids = await publicClient.readContract({ address: CONTRACT, abi: ABI, functionName: 'getAllLinkIds' })
  for (const id of ids) {
    const d = await publicClient.readContract({ address: CONTRACT, abi: ABI, functionName: 'listings', args: [id] })
    console.log(`  ${id}: "${d[1]}" bonus=${Number(d[4])/1e6}USDC claims=${d[6]}/${d[5]} completed=${d[9]}`)
  }
  console.log('---')

  const addr1 = account1.address
  console.log('Deployer:', addr1)
  console.log('Wallet2:', account2.address)

  // Check USDC balance
  const bal1 = await publicClient.readContract({ address: USDC, abi: USDC_ABI, functionName: 'balanceOf', args: [addr1] })
  console.log('Deployer USDC:', Number(bal1)/1e6)

  // If balance is 0, mint some
  if (bal1 === 0n) {
    console.log('Minting USDC to deployer...')
    const tx = await wallet1.writeContract({ address: USDC, abi: USDC_ABI, functionName: 'mint', args: [addr1, parseUnits('5000', 6)] })
    console.log('  Mint tx:', tx)
    await publicClient.waitForTransactionReceipt({ hash: tx })
  }

  // Approve USDC for contract
  const allowance = await publicClient.readContract({ address: USDC, abi: [
    {type:'function',name:'allowance',inputs:[{type:'address'},{type:'address'}],outputs:[{type:'uint256'}],stateMutability:'view'}
  ], functionName: 'allowance', args: [addr1, CONTRACT] })
  if (allowance < parseUnits('1000', 6)) {
    console.log('Approving USDC...')
    const tx = await wallet1.writeContract({ address: USDC, abi: USDC_ABI, functionName: 'approve', args: [CONTRACT, parseUnits('10000', 6)] })
    console.log('  Approve tx:', tx)
    await publicClient.waitForTransactionReceipt({ hash: tx })
  }

  // Create various test listings
  const testListings = [
    { id: 'vps-japan-01', title: '日本VPS 年付5折', desc: '东京机房 1核1G 不限流量，年付仅需99元', bonus: 2, max: 10 },
    { id: 'hk-vps-01', title: '香港VPS 月付7折', desc: 'CN2 GIA线路 50M带宽 免备案', bonus: 1, max: 5 },
    { id: 'domain-com-01', title: '.com域名 首年免费', desc: '新用户注册.com域名首年0元，续费正常', bonus: 0, max: 20 },
    { id: 'cdn-traffic-01', title: 'CDN流量包 买一送一', desc: '全站加速 100GB起购 买一送一限时', bonus: 3, max: 8 },
    { id: 'ssl-cert-01', title: 'SSL证书 企业版5折', desc: 'OV/EV证书 支持通配符 即时签发', bonus: 1, max: 5 },
    { id: 'ai-image-01', title: 'AI绘图 月卡5折', desc: 'Stable Diffusion/Midjourney 代理服务 月卡优惠', bonus: 2, max: 6 },
    { id: 'cloud-db-01', title: '云数据库 首月1折', desc: 'MySQL/PostgreSQL 2核4G 首月仅需5元', bonus: 4, max: 3 },
    { id: 'ddos-protect-01', title: 'DDoS高防 免费试用', desc: '100G防护 免费体验7天 无需信用卡', bonus: 0, max: 10 },
    { id: 'api-proxy-01', title: 'API代理 500万次免费', desc: 'HTTP/SOCKS5 代理 月付套餐 新用户送500万次', bonus: 0, max: 15 },
    { id: 'game-server-01', title: '游戏服务器 首月半价', desc: '高性能游戏服务器 E5-2680 32G 100M', bonus: 5, max: 4 },
  ]

  for (const l of testListings) {
    const alreadyExists = ids.includes(l.id)
    if (alreadyExists) {
      console.log('  SKIP ' + l.id + ' (already exists)')
      continue
    }
    console.log('  Creating ' + l.id + '...')
    const bonusWei = BigInt(l.bonus) * 1000000n
    const totalDeposit = bonusWei * BigInt(l.max)
    console.log('    Bonus: ' + l.bonus + ' USDC/ea, total deposit: ' + (l.bonus * l.max) + ' USDC')
    const tx = await wallet1.writeContract({
      address: CONTRACT,
      abi: ABI,
      functionName: 'createListing',
      args: [l.id, l.title, l.desc, 'https://' + l.id.split('-')[0] + '-example.com/' + l.id, bonusWei, BigInt(l.max)],
    })
    console.log('    Tx:', tx)
    await publicClient.waitForTransactionReceipt({ hash: tx })
  }

  // Boost one listing
  console.log('Boosting vps-japan-01 for 3 days...')
  const boostTx = await wallet1.writeContract({
    address: CONTRACT, abi: ABI,
    functionName: 'boostListing',
    args: ['vps-japan-01', 3n],
  })
  console.log('  Tx:', boostTx)
  await publicClient.waitForTransactionReceipt({ hash: boostTx })

  // Set one as featured
  console.log('Setting ssl-cert-01 as featured...')
  const featTx = await wallet1.writeContract({
    address: CONTRACT, abi: ABI,
    functionName: 'setFeatured',
    args: ['ssl-cert-01', true],
  })
  console.log('  Tx:', featTx)
  await publicClient.waitForTransactionReceipt({ hash: featTx })

  // === Wallet2 operations: claim some links ===
  const wallet2 = createWalletClient({ account: account2, chain: baseSepolia, transport: http() })
  const addr2 = account2.address

  // Make sure wallet2 has some ETH
  const bal2 = await publicClient.getBalance({ address: addr2 })
  console.log('Wallet2 ETH:', Number(bal2)/1e18)
  if (bal2 < 10000000000000000n) { // < 0.01 ETH
    console.log('Sending ETH to wallet2...')
    const sendTx = await wallet1.sendTransaction({ to: addr2, value: 500000000000000n }) // 0.0005 ETH
    await publicClient.waitForTransactionReceipt({ hash: sendTx })
  }

  // Claim a few listings
  const toClaim = ['hk-vps-01', 'cdn-traffic-01', 'domain-com-01']
  for (const id of toClaim) {
    console.log('Wallet2 claiming ' + id + '...')
    const tx = await wallet2.writeContract({
      address: CONTRACT, abi: ABI,
      functionName: 'claim',
      args: [id],
    })
    console.log('  Tx:', tx)
    await publicClient.waitForTransactionReceipt({ hash: tx })
  }

  // Get claim IDs for wallet2
  const totalClaims = await publicClient.readContract({ address: CONTRACT, abi: ABI, functionName: 'nextClaimId' })
  const claimIds = []
  for (let i = 0n; i < totalClaims; i++) {
    const claim = await publicClient.readContract({ address: CONTRACT, abi: [
      {type:'function',name:'claims',inputs:[{type:'uint256'}],outputs:[
        {type:'string'},{type:'address'},{type:'uint8'},{type:'uint256'},{type:'uint256'},{type:'string'},{type:'string'}
      ],stateMutability:'view'}
    ], functionName: 'claims', args: [i] })
    if (claim[1].toLowerCase() === addr2.toLowerCase()) {
      claimIds.push({ id: i, linkId: claim[0], status: claim[2], notes: claim[5] })
    }
  }
  console.log('Wallet2 claims:', JSON.stringify(claimIds.map(c => ({ id: Number(c.id), linkId: c.linkId, status: Number(c.status) }))))

  // Confirm one claim (status 0=Pending -> 1=Confirmed)
  if (claimIds.length > 0) {
    const c = claimIds[0]
    console.log('Confirming claim ' + Number(c.id) + ' (' + c.linkId + ')...')
    const tx = await wallet2.writeContract({
      address: CONTRACT, abi: ABI,
      functionName: 'confirm',
      args: [c.id, '已注册购买，订单号#TEST123', 'telegram:@testuser'],
    })
    console.log('  Tx:', tx)
    await publicClient.waitForTransactionReceipt({ hash: tx })
  }

  // Settle that confirmed claim
  if (claimIds.length > 0) {
    const c = claimIds[0]
    console.log('Settling claim ' + Number(c.id) + ' (' + c.linkId + ')...')
    const tx = await wallet1.writeContract({
      address: CONTRACT, abi: ABI,
      functionName: 'settle',
      args: [c.id],
    })
    console.log('  Tx:', tx)
    await publicClient.waitForTransactionReceipt({ hash: tx })
  }

  console.log('')
  console.log('=== Final Listing State ===')
  const finalIds = await publicClient.readContract({ address: CONTRACT, abi: ABI, functionName: 'getAllLinkIds' })
  for (const id of finalIds) {
    const d = await publicClient.readContract({ address: CONTRACT, abi: ABI, functionName: 'listings', args: [id] })
    const bonus = Number(d[4])/1e6
    const remain = Number(d[5]) - Number(d[6])
    console.log('  ' + (d[11] ? '🔶' : ' ') + ' ' + (Number(d[10]) > Math.floor(Date.now()/1000) ? '📌' : '  ') + ' ' + id + ': "' + d[1] + '" ' + bonus + ' USDC [' + remain + '/' + d[5] + '] ' + (d[9] ? 'DONE' : ''))
  }
  console.log('Done!')
}

main().catch(e => { console.error(e); process.exit(1) })
