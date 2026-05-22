import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWriteContract, useWaitForTransactionReceipt } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'

const STATUS_MAP = ['Pending', 'Confirmed', 'Settled', 'Cancelled']

export default function Home() {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const [search, setSearch] = useState('')
  const [claiming, setClaiming] = useState(null)

  const { data: listingEvents, isLoading } = useQuery({
    queryKey: ['listingEvents'],
    queryFn: async () => {
      const logs = await publicClient.getLogs({
        address: CONTRACT_ADDRESS,
        event: {
          type: 'event',
          name: 'ListingCreated',
          inputs: [
            { indexed: true, type: 'string', name: 'linkId' },
            { indexed: true, type: 'address', name: 'creator' },
            { indexed: false, type: 'int256', name: 'extraBonus' },
            { indexed: false, type: 'uint256', name: 'maxClaims' },
          ],
        },
        fromBlock: 0n,
        toBlock: 'latest',
      })
      return logs
    },
    enabled: !!publicClient,
  })

  const { writeContractAsync: writeClaim } = useWriteContract()

  // Decode linkId from topics
  const listings = (listingEvents || [])
    .map(e => {
      // topic[1] is the indexed linkId (keccak256 hash)
      // We can't reverse it, so we store linkIds separately
      const linkIdTopic = e.topics?.[1]
      return {
        linkId: linkIdTopic, // hex
        creator: e.args?.creator,
        extraBonus: e.args?.extraBonus?.toString(),
        maxClaims: e.args?.maxClaims?.toString(),
        raw: e,
      }
    })

  const handleClaim = async (linkId) => {
    setClaiming(linkId)
    try {
      await writeClaim({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'claim',
        args: [linkId],
      })
    } catch (e) {
      console.error(e)
      alert('Claim failed: ' + (e.shortMessage || e.message))
    }
    setClaiming(null)
  }

  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>推广链接市场</h1>
      <p style={{ color: '#64748b', marginBottom: 24 }}>
        浏览推广链接，点击领取使用
      </p>

      <input
        type="text"
        placeholder="搜索链接 ID..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        style={{
          width: '100%',
          padding: '10px 14px',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          fontSize: 14,
          marginBottom: 24,
          outline: 'none',
          boxSizing: 'border-box',
        }}
      />

      {isLoading && <p style={{ color: '#94a3b8' }}>加载中...</p>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {listings
          .filter(l => !search || l.linkId?.toLowerCase().includes(search.toLowerCase()))
          .map((item, i) => (
            <div key={i} style={{
              background: '#fff',
              borderRadius: 10,
              border: '1px solid #e2e8f0',
              padding: 16,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
                    {item.linkId ? item.linkId.slice(0, 10) + '...' : 'unknown'}
                  </div>
                  <div style={{ fontSize: 13, color: '#64748b', marginBottom: 4 }}>
                    发布者: {item.creator ? item.creator.slice(0, 6) + '...' + item.creator.slice(-4) : '-'}
                  </div>
                  <div style={{ fontSize: 13, color: '#64748b' }}>
                    返利: <span style={{ color: item.extraBonus > 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                      {item.extraBonus > 0 ? '+' : ''}{item.extraBonus} USDC
                    </span>
                    &nbsp;| 配额: {item.maxClaims}
                  </div>
                </div>
                <button
                  onClick={() => handleClaim(item.linkId)}
                  disabled={claiming === item.linkId || !isConnected}
                  style={{
                    padding: '8px 20px',
                    borderRadius: 8,
                    border: 'none',
                    background: isConnected ? '#3b82f6' : '#cbd5e1',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: 14,
                    cursor: isConnected ? 'pointer' : 'not-allowed',
                    marginLeft: 12,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {claiming === item.linkId ? '处理中...' : isConnected ? '领取' : '连接钱包'}
                </button>
              </div>
            </div>
          ))}
      </div>

      {!isLoading && listings.length === 0 && (
        <p style={{ color: '#94a3b8', textAlign: 'center', marginTop: 48 }}>
          暂无推广链接。请先连接钱包创建。
        </p>
      )}
    </div>
  )
}
