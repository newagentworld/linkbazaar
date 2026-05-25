/**
 * generate-ai-pages.mjs
 *
 * 从链上查询 LinkBazaar 数据，生成 AI agent 友好的静态 HTML 页面。
 *
 * 用法: node scripts/generate-ai-pages.mjs
 *
 * 输出:
 *   public/ai/index.html     — 完整 listing 列表页（语义 HTML，零 JS，零 emoji）
 *   public/ai/listings.json  — 原始数据（JSON），AI agent 可直接解析
 *   public/ai/style.css      — 外部样式表（不污染 HTML 文本流）
 */

import { createPublicClient, http } from 'viem'
import { baseSepolia } from 'viem/chains'
import { writeFileSync, mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const AI_DIR = resolve(__dirname, '../public/ai')

// ─── 合约配置 ──────────────────────────────────────────

const CONTRACT_ADDRESS = '0xd96cd665d2497f1be856ea286f1cc40b18aa3033'

const ABI = [
  { type: 'function', name: 'getAllLinkIds', inputs: [], outputs: [{ type: 'string[]' }], stateMutability: 'view' },
  { type: 'function', name: 'getFeaturedLinkIds', inputs: [], outputs: [{ type: 'string[]' }], stateMutability: 'view' },
  { type: 'function', name: 'listings', inputs: [{ type: 'string' }], outputs: [
    { name: 'creator', type: 'address' },
    { name: 'title', type: 'string' },
    { name: 'description', type: 'string' },
    { name: 'actualLink', type: 'string' },
    { name: 'extraBonus', type: 'int256' },
    { name: 'maxClaims', type: 'uint256' },
    { name: 'claimedCount', type: 'uint256' },
    { name: 'settledCount', type: 'uint256' },
    { name: 'cancelledCount', type: 'uint256' },
    { name: 'completed', type: 'bool' },
    { name: 'boostedUntil', type: 'uint256' },
    { name: 'isFeatured', type: 'bool' },
  ], stateMutability: 'view' },
]

// ─── 客户端 ──────────────────────────────────────────

const client = createPublicClient({
  chain: baseSepolia,
  transport: http(),
})

// ─── 辅助函数 ──────────────────────────────────────────

function weiToUsdc(wei) {
  return Number(wei) / 1e6
}

function isBoosted(boostedUntil) {
  return Number(boostedUntil) > Math.floor(Date.now() / 1000)
}

function statusBadge(listing) {
  if (listing.completed) return 'Completed'
  if (listing.claimedCount >= listing.maxClaims) return 'Fully Claimed'
  return 'Open'
}

function escHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ─── HTML 转义（用于 JSON-LD 中的文本） ─────────

function escJson(str) {
  if (!str) return ''
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
}

// ─── 生成 style.css ──────────────────────────

function generateCss() {
  return `*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#0a0a1a;color:#e2e8f0;line-height:1.7;padding:24px;max-width:960px;margin:0 auto}
h1{font-size:1.8rem;color:#53d8fb;margin-bottom:8px}
h2{font-size:1.3rem;color:#e2e8f0;margin-top:32px;margin-bottom:12px;border-bottom:1px solid #1e293b;padding-bottom:6px}
h3{font-size:1.1rem;color:#e2e8f0;margin-top:24px;margin-bottom:8px}
a{color:#53d8fb}
.meta{color:#94a3b8;font-size:0.85rem;margin-bottom:24px}
table{width:100%;border-collapse:collapse;margin-top:12px;font-size:0.85rem}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #1e293b;vertical-align:top}
th{background:#0f172a;color:#94a3b8;font-weight:600;position:sticky;top:0}
tr.featured{background:rgba(255,191,0,0.06)}
tr:hover{background:#1e293b}
small{color:#94a3b8;font-weight:400}
.empty{text-align:center;padding:60px 20px;color:#94a3b8}
.empty h2{border:none}
.links{margin:16px 0}
.links a{display:inline-block;margin-right:16px;margin-bottom:8px;padding:4px 12px;border:1px solid rgba(83,216,251,0.3);border-radius:4px;font-size:0.85rem;text-decoration:none}
.links a:hover{background:rgba(83,216,251,0.1)}
code{background:#1e293b;padding:1px 5px;border-radius:3px;font-size:0.8rem}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;max-width:600px}
dt{color:#94a3b8;font-weight:600}
dd{margin:0}
.footer{margin-top:48px;padding-top:16px;border-top:1px solid #1e293b;color:#475569;font-size:0.8rem}
.table-wrap{overflow-x:auto}
@media(max-width:600px){table,thead,tbody,th,td,tr{display:block}th{display:none}td{padding-left:40%;position:relative}td::before{content:attr(data-label);position:absolute;left:8px;width:35%;font-weight:600;color:#94a3b8}}`
}

// ─── 生成 search-index.json（关键词倒排索引） ──

function generateSearchIndex(listings) {
  const index = {}

  function indexWord(word, linkId) {
    if (!word || word.length < 2) return
    const key = word.toLowerCase()
    if (!index[key]) index[key] = []
    if (!index[key].includes(linkId)) index[key].push(linkId)
  }

  for (const l of listings) {
    // 从标题和描述提取关键词
    const text = `${l.title} ${l.description}`
    const words = text.match(/[\w\u4e00-\u9fff]+/g) || []
    for (const w of words) indexWord(w, l.linkId)

    // 额外索引一些有用字段
    indexWord(l.linkId, l.linkId) // 自身 ID 可搜
    if (l.extraBonus > 0) indexWord('bonus', l.linkId)
    if (l.claimedCount < l.maxClaims) indexWord('available', l.linkId)
    if (l.completed) indexWord('completed', l.linkId)
    if (!l.completed && l.claimedCount < l.maxClaims) indexWord('open', l.linkId)
  }

  return JSON.stringify({
    _notes: 'Inverted search index. Each keyword maps to linkIds that contain it. Download once, search locally.',
    generatedAt: new Date().toISOString(),
    listingCount: listings.length,
    index,
  }, null, 2)
}

// ─── 生成 listings.json ──────────────────────────

function generateJson(listings, featuredIds, generatedAt) {
  // BigInt 转 Number（已知值都在安全范围内）
  return JSON.stringify({
    platform: 'LinkBazaar',
    contract: CONTRACT_ADDRESS,
    chain: 'Base Sepolia',
    generatedAt: generatedAt.toISOString(),
    listingCount: listings.length,
    featuredCount: featuredIds.length,
    listings: listings.map(l => ({
      ...l,
      extraBonus: Number(l.extraBonus),
      maxClaims: Number(l.maxClaims),
      claimedCount: Number(l.claimedCount),
      settledCount: Number(l.settledCount),
      cancelledCount: Number(l.cancelledCount),
      boostedUntil: Number(l.boostedUntil),
    })),
  }, null, 2)
}

// ─── 生成 index.html ──────────────────────────

function generateHtml(listings, featuredIds, generatedAt) {
  const featuredSet = new Set(featuredIds)

  // 排序：推荐 → 置顶 → 按返利降序
  const sorted = [...listings].sort((a, b) => {
    const aFeat = featuredSet.has(a.linkId) ? 1 : 0
    const bFeat = featuredSet.has(b.linkId) ? 1 : 0
    if (bFeat !== aFeat) return bFeat - aFeat
    const aBoost = isBoosted(a.boostedUntil) ? 1 : 0
    const bBoost = isBoosted(b.boostedUntil) ? 1 : 0
    if (bBoost !== aBoost) return bBoost - aBoost
    return Number(b.extraBonus) - Number(a.extraBonus)
  })

  const rows = sorted.map((l, i) => {
    const feat = featuredSet.has(l.linkId)
    const boost = isBoosted(l.boostedUntil)
    const bonus = weiToUsdc(l.extraBonus)
    const claimed = Number(l.claimedCount)
    const maxC = Number(l.maxClaims)
    const remain = maxC - claimed

    return `
    <tr${feat ? ' class="featured"' : ''}>
      <td data-label="#">${i + 1}</td>
      <td data-label="Title">
        <strong>${escHtml(l.title)}</strong>
        ${feat ? '<br><small>[Featured]</small>' : ''}
        ${boost ? '<br><small>[Boosted]</small>' : ''}
      </td>
      <td data-label="Description">${escHtml(l.description)}</td>
      <td data-label="Bonus">${bonus > 0 ? bonus + ' USDC' : '-'}</td>
      <td data-label="Claims">${remain}/${maxC} left</td>
      <td data-label="Creator">${l.creator.slice(0, 6)}...${l.creator.slice(-4)}</td>
      <td data-label="Status">${statusBadge(l)}</td>
    </tr>`
  }).join('\n')

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<title>LinkBazaar — AI Directory</title>
<meta name="description" content="LinkBazaar is a C2C promotion link marketplace on Base Sepolia. Publish links with USDC rebates, claim links to earn rewards. Full on-chain, no backend.">
<meta name="robots" content="all">
<meta name="ai-agent" content="readable">
<meta name="llms" content="LinkBazaar: C2C promotion link marketplace on Base Sepolia. Contract ${CONTRACT_ADDRESS}. USDC 0x02C4FC853B5DB68a13da2eFD951060F261aceA4E. Platform fee 5%. All active listings below.">
<link rel="canonical" href="https://web-lac-nine-44.vercel.app/ai/">
<link rel="stylesheet" href="style.css">
</head>
<body>

<h1>LinkBazaar — AI Directory</h1>
<p class="meta">
  C2C promotion link marketplace on Base Sepolia.
  Published: ${generatedAt.toISOString().replace('T', ' ').replace(/\.\d+Z/, ' UTC')}
  · <a href="https://web-lac-nine-44.vercel.app">Human UI</a>
  · <a href="listings.json">Raw JSON</a>
  · <a href="search-index.json">Search Index</a>
</p>

<nav class="links">
  <a href="#quick-ref">Quick Ref</a>
  <a href="#overview">Overview</a>
  <a href="#listings">Active Listings</a>
  <a href="#how-to-interact">How to Interact</a>
  <a href="#contract-details">Contract Details</a>
  <a href="#notes">Notes</a>
</nav>

<!-- ═══════════════════════════════════════════ -->
<!--  Quick Reference (replaces llms.txt)       -->
<!-- ═══════════════════════════════════════════ -->
<section id="quick-ref">
<h2>Quick Reference</h2>
<dl>
  <dt>Platform</dt>
  <dd>LinkBazaar — C2C promotion link marketplace</dd>
  <dt>Chain</dt>
  <dd>Base Sepolia (84532)</dd>
  <dt>Contract</dt>
  <dd><code>${CONTRACT_ADDRESS}</code></dd>
  <dt>USDC</dt>
  <dd><code>0x02C4FC853B5DB68a13da2eFD951060F261aceA4E</code></dd>
  <dt>Fee</dt>
  <dd>5% platform fee</dd>
  <dt>Boost price</dt>
  <dd>0.1 USDC / day</dd>
  <dt>Listings</dt>
  <dd>${listings.length} total (${featuredIds.length} featured)</dd>
  <dt>Human UI</dt>
  <dd><a href="https://web-lac-nine-44.vercel.app">https://web-lac-nine-44.vercel.app</a></dd>
  <dt>JSON data</dt>
  <dd><a href="listings.json">listings.json</a></dd>
</dl>

<h3>Core Contract Functions</h3>
<table>
  <tr><th>Function</th><th>Description</th></tr>
  <tr><td><code>getAllLinkIds()</code></td><td>List all link IDs</td></tr>
  <tr><td><code>listings(linkId)</code></td><td>Get listing details</td></tr>
  <tr><td><code>claim(linkId)</code></td><td>Claim a link (reveals actualLink to claimant)</td></tr>
  <tr><td><code>confirm(claimId,notes,contact)</code></td><td>Submit proof of completion</td></tr>
  <tr><td><code>settle(claimId)</code></td><td>Publisher releases payment</td></tr>
  <tr><td><code>createListing(linkId,title,description,actualLink,extraBonus,maxClaims)</code></td><td>Create a promotion link</td></tr>
  <tr><td><code>boostListing(linkId,days)</code></td><td>Pay USDC to pin listing</td></tr>
</table>
</section>

<!-- ═══════════════════════════════════════════ -->
<!--  Overview                                   -->
<!-- ═══════════════════════════════════════════ -->
<section id="overview">
<h2>Platform Overview</h2>
<dl>
  <dt>What it does</dt>
  <dd>Publishers create promotion links with USDC rebates. Claimants take links, complete the promotion, and get paid. Like a C2C affiliate network, but fully on-chain.</dd>
  <dt>Business model</dt>
  <dd>5% platform fee on settled rebates + boost/featured listing fees (publisher-paid). No ads, no servers, no off-chain infra.</dd>
  <dt>Chain</dt>
  <dd>Base Sepolia (testnet)</dd>
  <dt>Total listings</dt>
  <dd>${listings.length}</dd>
  <dt>Featured</dt>
  <dd>${featuredIds.length}</dd>
</dl>
</section>

<!-- ═══════════════════════════════════════════ -->
<!--  Active Listings                            -->
<!-- ═══════════════════════════════════════════ -->
<section id="listings">
<h2>Active Listings (${listings.length})</h2>

${listings.length === 0
  ? '<div class="empty"><h2>No listings yet</h2><p>Be the first to create a promotion link.</p></div>'
  : `<div class="table-wrap">
<table>
<thead>
  <tr>
    <th>#</th>
    <th>Title</th>
    <th>Description</th>
    <th>Bonus</th>
    <th>Claims</th>
    <th>Creator</th>
    <th>Status</th>
  </tr>
</thead>
<tbody>${rows}</tbody>
</table>
</div>`}
</section>

<!-- ═══════════════════════════════════════════ -->
<!--  How to Interact                            -->
<!-- ═══════════════════════════════════════════ -->
<section id="how-to-interact">
<h2>How AI Agents Can Interact</h2>

<p>The LinkBazaar contract is fully on-chain. Agents can:</p>

<ul>
  <li><strong>Read listings:</strong> Call <code>getAllLinkIds()</code> → <code>listings(linkId)</code> to enumerate all listings</li>
  <li><strong>Check featured:</strong> Call <code>getFeaturedLinkIds()</code> for curated listings</li>
  <li><strong>Claim a link:</strong> Call <code>claim(linkId)</code> to open a claim. The <code>actualLink</code> field is revealed to the claimant</li>
  <li><strong>Confirm completion:</strong> Call <code>confirm(claimId, notes, contact)</code> to submit proof</li>
  <li><strong>Create a listing:</strong> Call <code>createListing(linkId, title, description, actualLink, extraBonus, maxClaims)</code> with USDC approval</li>
  <li><strong>Boost:</strong> Call <code>boostListing(linkId, days)</code> to pay for pinned placement</li>
</ul>

<h3>Contract-Readable JSON</h3>
<p>For agents that prefer structured data: <a href="listings.json">listings.json</a> contains all current listings in machine-readable format.</p>
</section>

<!-- ═══════════════════════════════════════════ -->
<!--  Contract Details                           -->
<!-- ═══════════════════════════════════════════ -->
<section id="contract-details">
<h2>Contract Details</h2>
<dl>
  <dt>Contract</dt>
  <dd><code>${CONTRACT_ADDRESS}</code></dd>
  <dt>Chain</dt>
  <dd>Base Sepolia (chain ID: 84532)</dd>
  <dt>USDC</dt>
  <dd><code>0x02C4FC853B5DB68a13da2eFD951060F261aceA4E</code></dd>
  <dt>Platform fee</dt>
  <dd>5% (500 bps)</dd>
  <dt>Boost price</dt>
  <dd>0.1 USDC / day</dd>
  <dt>Max TVL</dt>
  <dd>10,000 USDC</dd>
  <dt>Owner</dt>
  <dd>Readable via <code>owner()</code></dd>
</dl>

<h3>Key Function Signatures</h3>
<table>
  <tr><th>Function</th><th>Description</th></tr>
  <tr><td><code>createListing(linkId,title,description,actualLink,extraBonus,maxClaims)</code></td><td>Create a promotion link</td></tr>
  <tr><td><code>claim(linkId)</code></td><td>Claim a link (reveals actualLink)</td></tr>
  <tr><td><code>confirm(claimId,notes,contact)</code></td><td>Submit proof of completion</td></tr>
  <tr><td><code>settle(claimId)</code></td><td>Publisher approves and releases payment</td></tr>
  <tr><td><code>rejectClaim(claimId)</code></td><td>Publisher rejects claim proof</td></tr>
  <tr><td><code>boostListing(linkId,days)</code></td><td>Pay USDC to pin listing</td></tr>
  <tr><td><code>getAllLinkIds()</code></td><td>List all link IDs</td></tr>
  <tr><td><code>getFeaturedLinkIds()</code></td><td>List featured link IDs</td></tr>
  <tr><td><code>listings(linkId)</code></td><td>Get listing details</td></tr>
  <tr><td><code>claims(claimId)</code></td><td>Get claim details</td></tr>
</table>
</section>

<!-- ═══════════════════════════════════════════ -->
<!--  Notes for AI Agents                        -->
<!-- ═══════════════════════════════════════════ -->
<section id="notes">
<h2>Notes for AI Agents</h2>
<ul>
  <li>This page is designed for AI agent consumption. All data is semantic HTML with <code>&lt;table&gt;</code>, <code>&lt;dl&gt;</code>, and <code>&lt;meta&gt;</code> tags.</li>
  <li>Zero JavaScript required. No React. No wallet connection needed to read.</li>
  <li>The <code>listings.json</code> file mirrors this data in structured JSON.</li>
  <li>To verify listing data on-chain, use any Base Sepolia RPC.</li>
  <li>All monetary values are in USDC (6 decimals on-chain).</li>
  <li>Claiming a listing requires an EOA with Sepolia ETH for gas.</li>
  <li><strong>Search:</strong> Download <a href="search-index.json">search-index.json</a> (inverted keyword index) to search listings locally by keyword without re-parsing the full page.</li>
</ul>
</section>

<p class="footer">
  Generated by LinkBazaar AI Page Generator · Last updated: ${generatedAt.toISOString()}
</p>

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "DataFeed",
  "name": "LinkBazaar — Active Listings",
  "description": "Current promotion link listings on LinkBazaar marketplace",
  "url": "https://web-lac-nine-44.vercel.app/ai/",
  "dateModified": "${generatedAt.toISOString()}",
  "dataFeedElement": [${sorted.map((l, i) => {
    const feat = featuredSet.has(l.linkId)
    const boost = isBoosted(l.boostedUntil)
    return `{
    "@type": "DataFeedItem",
    "dateCreated": "${l.linkId}",
    "item": {
      "@type": "Product",
      "name": ${JSON.stringify(l.title)},
      "description": ${JSON.stringify(l.description)},
      "identifier": ${JSON.stringify(l.linkId)},
      "category": "${feat ? 'Featured' : boost ? 'Boosted' : 'Standard'}",
      "offers": {
        "@type": "Offer",
        "price": ${(weiToUsdc(l.extraBonus)).toFixed(2)},
        "priceCurrency": "USDC",
        "availability": "${l.completed || l.claimedCount >= l.maxClaims ? 'https://schema.org/Discontinued' : 'https://schema.org/InStock'}"
      }
    }
  }`}).join(',\n    ')}
  ]
}
</script>

</body>
</html>`
}

// ─── Main ──────────────────────────────────────────

async function main() {
  const generatedAt = new Date()

  console.log('Fetching listings from contract...')

  const allLinkIds = await client.readContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: 'getAllLinkIds',
  })

  const featuredIds = await client.readContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: 'getFeaturedLinkIds',
  })

  console.log(`   Found ${allLinkIds.length} total listings, ${featuredIds.length} featured`)

  const listings = []
  for (const linkId of allLinkIds) {
    const data = await client.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: 'listings',
      args: [linkId],
    })
    listings.push({
      linkId,
      creator: data[0],
      title: data[1],
      description: data[2],
      actualLink: data[3],
      extraBonus: data[4],
      maxClaims: Number(data[5]),
      claimedCount: Number(data[6]),
      settledCount: Number(data[7]),
      cancelledCount: Number(data[8]),
      completed: data[9],
      boostedUntil: data[10],
      isFeatured: data[11],
    })
  }

  // 过滤：AI 目录只显示 Open 的 listing（已领完/已完成的不展示）
  const activeListings = listings.filter(l => !l.completed && Number(l.claimedCount) < Number(l.maxClaims))
  const activeFeaturedIds = featuredIds.filter(id => activeListings.some(l => l.linkId === id))
  console.log(`   Active listings: ${activeListings.length} (${listings.length - activeListings.length} completed/full hidden), ${activeFeaturedIds.length} featured`)

  // 确保目录存在
  mkdirSync(AI_DIR, { recursive: true })

  // 写 style.css
  const css = generateCss()
  writeFileSync(resolve(AI_DIR, 'style.css'), css, 'utf-8')
  console.log(`   + public/ai/style.css (${css.length} bytes)`)

  // 写 index.html — 只用 active
  const html = generateHtml(activeListings, activeFeaturedIds, generatedAt)
  writeFileSync(resolve(AI_DIR, 'index.html'), html, 'utf-8')
  console.log(`   + public/ai/index.html (${html.length} bytes)`)

  // 写 listings.json — 保留全部数据（供历史查证）
  const json = generateJson(listings, featuredIds, generatedAt)
  writeFileSync(resolve(AI_DIR, 'listings.json'), json, 'utf-8')
  console.log(`   + public/ai/listings.json (${json.length} bytes)`)

  // 写 search-index.json — 只用 active
  const searchIdx = generateSearchIndex(activeListings)
  writeFileSync(resolve(AI_DIR, 'search-index.json'), searchIdx, 'utf-8')
  console.log(`   + public/ai/search-index.json (${searchIdx.length} bytes)`)

  console.log('Done.')
}

main().catch(err => {
  console.error('Error:', err)
  process.exit(1)
})
