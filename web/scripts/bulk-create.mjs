import { createWalletClient, createPublicClient, http } from 'viem'
import { baseSepolia } from 'viem/chains'
import { privateKeyToAccount } from 'viem/accounts'

const CONTRACT = '0xd96cd665d2497f1be856ea286f1cc40b18aa3033'
const PK = '0x362e31cd4361198bbedf64ca904f8464c58cf0ba9875dd1a663bab8046c1cf01'
const account = privateKeyToAccount(PK)

const ABI = [{type:'function',name:'createListing',inputs:[{type:'string'},{type:'string'},{type:'string'},{type:'string'},{type:'int256'},{type:'uint256'}],outputs:[],stateMutability:'nonpayable'}]

const publicClient = createPublicClient({ chain: baseSepolia, transport: http() })
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http() })

async function main() {
  const ids = await publicClient.readContract({ address: CONTRACT, abi: [{type:'function',name:'getAllLinkIds',inputs:[],outputs:[{type:'string[]'}],stateMutability:'view'}], functionName: 'getAllLinkIds' })
  const existing = new Set(ids)
  console.log('Existing:', existing.size)

  const items = [
    {id:'ai-chatgpt-01',title:'ChatGPT Plus 拼车',desc:'OpenAI ChatGPT Plus 共享账号 月付30元'},
    {id:'ai-claude-01',title:'Claude Pro 拼车',desc:'Anthropic Claude Pro 拼车 低价长期'},
    {id:'ai-gemini-01',title:'Google Gemini 白嫖',desc:'Google Gemini Pro 免费使用攻略'},
    {id:'ai-copilot-01',title:'GitHub Copilot 学生包',desc:'学生认证免费申请 GitHub Copilot'},
    {id:'ai-midjourney-01',title:'Midjourney 代充',desc:'Midjourney 代充 低于官网价'},
    {id:'ai-stable-01',title:'Stable Diffusion 本地部署',desc:'免费本地部署教程 无需显卡'},
    {id:'ai-perplexity-01',title:'Perplexity Pro 试用',desc:'Perplexity AI 30天免费试用'},
    {id:'ai-deepseek-01',title:'DeepSeek API 白嫖',desc:'DeepSeek 大模型 API 免费额度'},
    {id:'vps-aws-01',title:'AWS 免费套餐',desc:'AWS 12个月免费 含EC2 750小时'},
    {id:'vps-azure-01',title:'Azure 学生免费',desc:'Azure 学生认证 $100 免费额度'},
    {id:'vps-gcp-01',title:'Google Cloud 免费层',desc:'GCP Always Free 免费VPS'},
    {id:'vps-oracle-01',title:'Oracle 永久免费',desc:'Oracle Cloud 免费AMD+ARM 各两台'},
    {id:'vps-vultr-01',title:'Vultr 新用户赠金',desc:'Vultr 注册送 $100 体验金'},
    {id:'vps-linode-01',title:'Linode 新用户试用',desc:'Linode/Akamai $100 免费额度'},
    {id:'vps-digitalocean-01',title:'DigitalOcean 赠金',desc:'DO 新用户 $200 体验90天'},
    {id:'vps-hetzner-01',title:'Hetzner 云服务',desc:'德国Hetzner 高性价比VPS'},
    {id:'vps-racknerd-01',title:'RackNerd 特价VPS',desc:'RackNerd 年付$10起 稳定便宜'},
    {id:'vps-buyvm-01',title:'BuyVM 卢森堡VPS',desc:'BuyVM 不限流量 卢森堡机房'},
    {id:'vps-contabo-01',title:'Contabo 大硬盘VPS',desc:'Contabo 超低价 VPS 大存储方案'},
    {id:'vps-hostinger-01',title:'Hostinger 虚拟主机',desc:'Hostinger 建站 月付$2起'},
    {id:'domain-namesilo-01',title:'Namesilo 域名转入',desc:'Namesilo .com 域名转入 $8.99'},
    {id:'domain-cloudflare-01',title:'Cloudflare 域名注册',desc:'Cloudflare 成本价域名 不加价'},
    {id:'domain-porkbun-01',title:'Porkbun 特价域名',desc:'Porkbun .com $7.99 常年低价'},
    {id:'domain-spaceship-01',title:'Spaceship 域名',desc:'Spaceship 新注册 .com $5.99'},
    {id:'domain-dynadot-01',title:'Dynadot 域名拍卖',desc:'Dynadot 过期域名抢注平台'},
    {id:'domain-sav-01',title:'Sav.com 首年优惠',desc:'Sav.com .com首年 $4.99 限时'},
    {id:'cdn-cloudflare-01',title:'Cloudflare 免费CDN',desc:'全球CDN DDoS防护 免费套餐'},
    {id:'cdn-fastly-01',title:'Fastly 免费额度',desc:'Fastly CDN 每月 $50 免费流量'},
    {id:'cdn-bunny-01',title:'BunnyCDN 全球加速',desc:'BunnyCDN 按量计费 低至$0.01/GB'},
    {id:'cdn-quic-01',title:'QUIC.cloud 加速',desc:'QUIC.cloud WordPress 免费CDN'},
    {id:'ssl-letsencrypt-01',title:"Let's Encrypt 免费SSL",desc:'90天免费SSL证书 自动续签'},
    {id:'ssl-zero-01',title:'ZeroSSL 免费证书',desc:'ZeroSSL 90天免费 支持通配符'},
    {id:'ssl-certbot-01',title:'Certbot 自动续签',desc:'Certbot 一键配置 SSL'},
    {id:'dev-vercel-01',title:'Vercel 免费托管',desc:'前端项目免费部署 100GB流量'},
    {id:'dev-netlify-01',title:'Netlify 免费托管',desc:'静态网站免费托管 支持云函数'},
    {id:'dev-github-pages-01',title:'GitHub Pages 部署',desc:'免费静态网站 自定义域名'},
    {id:'dev-cf-pages-01',title:'Cloudflare Pages',desc:'Cloudflare Pages 免费部署 不限流量'},
    {id:'dev-render-01',title:'Render 免费后端',desc:'Render 免费托管后端服务 限500GB'},
    {id:'dev-flyio-01',title:'Fly.io 免费容器',desc:'Fly.io 3台免费VM 每月5GB流量'},
    {id:'dev-supabase-01',title:'Supabase 免费数据库',desc:'PostgreSQL 500MB 免费额度'},
    {id:'dev-mongodb-01',title:'MongoDB Atlas 免费',desc:'MongoDB 512MB 免费云数据库'},
    {id:'proxy-proxyman-01',title:'ProxyMan 代理',desc:'HTTP代理 免费试用100MB'},
    {id:'proxy-brightdata-01',title:'BrightData 试用',desc:'BrightData 住宅代理 7天试用'},
    {id:'proxy-oxylabs-01',title:'Oxylabs 免费试用',desc:'Oxylabs 数据中心代理 免费1GB'},
    {id:'vpn-wireguard-01',title:'WireGuard 自建VPN',desc:'WireGuard 一键部署脚本 免费'},
    {id:'email-temp-01',title:'临时邮箱服务',desc:'10分钟临时邮箱 匿名收发邮件'},
    {id:'email-forward-01',title:'Cloudflare 邮件转发',desc:'自定义域名邮箱 免费转发'},
    {id:'email-proton-01',title:'ProtonMail 免费邮箱',desc:'ProtonMail 免费5GB 加密邮箱'},
    {id:'email-tutanota-01',title:'Tutanota 安全邮箱',desc:'德国加密邮箱 免费1GB'},
  ]

  let created = 0
  let skipped = 0
  for (const item of items) {
    if (existing.has(item.id)) {
      skipped++
      continue
    }
    console.log('Creating', item.id, '...')
    const tx = await wallet.writeContract({
      address: CONTRACT, abi: ABI,
      functionName: 'createListing',
      args: [item.id, item.title, item.desc, 'https://' + item.id.split('-')[0] + '.example.com/' + item.id, 0n, 10n],
    })
    console.log('  Tx:', tx)
    await publicClient.waitForTransactionReceipt({ hash: tx })
    created++
  }
  console.log('Created:', created, 'Skipped:', skipped)
}

main().catch(e => { console.error(e); process.exit(1) })
