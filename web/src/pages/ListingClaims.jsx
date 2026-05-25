import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'

const CLAIM_STATUS = ['Pending', 'Confirmed', 'Settled', 'Cancelled']
const STATUS_COLORS = {
  'Pending': '#f59e0b',
  'Confirmed': '#3b82f6',
  'Settled': '#10b981',
  'Cancelled': '#94a3b8',
}

const formatUSDC = (raw) => {
  if (raw === undefined || raw === null) return '0'
  const rawBig = BigInt(raw)
  const isNeg = rawBig < 0n
  const abs = isNeg ? -rawBig : rawBig
  const intPart = abs / 1_000_000n
  const decPart = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  const dec = decPart ? '.' + decPart : ''
  return (isNeg ? '-' : '+') + intPart.toString() + dec
}

export default function ListingClaims() {
  const { linkId } = useParams()
  const decodedId = decodeURIComponent(linkId)
  const { address } = useAccount()
  const publicClient = usePublicClient()
  const { writeContractAsync } = useWriteContract()
  const [actionLoading, setActionLoading] = useState(null)

  // 获取 listing 详情
  const { data: listing } = useQuery({
    queryKey: ['listing', decodedId],
    queryFn: async () => {
      const d = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'listings',
        args: [decodedId],
      })
      return d
    },
    enabled: !!publicClient && !!decodedId,
  })

  // 获取所有 claim 记录并过滤出属于该 linkId 的
  const { data: claims, isLoading } = useQuery({
    queryKey: ['listingClaims', decodedId],
    queryFn: async () => {
      const totalClaims = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'nextClaimId',
      })
      const results = []
      // 这里的遍历逻辑在 claim 很多时会有性能问题，但目前先沿用 Dashboard 的逻辑
      for (let i = 0n; i < totalClaims; i++) {
        const claim = await publicClient.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'claims',
          args: [i],
        })
        if (claim[0] === decodedId) {
          results.push({ claimId: i, data: claim })
        }
        if (i > 200n) break // 稍微放宽一点限制
      }
      return results.reverse() // 最新的在前面
    },
    enabled: !!publicClient && !!decodedId,
    refetchInterval: 5000,
  })

  const handleAction = async (fn, args, label) => {
    setActionLoading(label)
    try {
      await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: fn,
        args,
      })
    } catch (e) {
      alert(`${fn} 失败: ${e.shortMessage || e.message}`)
    }
    setActionLoading(null)
  }

  const isPublisher = listing && listing[0].toLowerCase() === address?.toLowerCase()

  if (isLoading) return <p style={{ textAlign: 'center', marginTop: 80, color: '#94a3b8' }}>加载中...</p>

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      <div style={{ marginBottom: 20 }}>
        <Link to="/dashboard" style={{ fontSize: 14, color: '#3b82f6', textDecoration: 'none' }}>
          ← 返回 Dashboard
        </Link>
      </div>

      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: 24, marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 8px' }}>{decodedId}</h1>
        {listing && (
          <div style={{ fontSize: 14, color: '#64748b' }}>
            返利: <b>{listing[4] >= 0n ? '+' : ''}{formatUSDC(listing[4])} USDC</b> | 
            领取进度: {listing[6].toString()}/{listing[5].toString()} | 
            状态: {listing[9] ? <span style={{ color: '#10b981' }}>✅ 已完成</span> : <span>进行中</span>}
          </div>
        )}
      </div>

      <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>领取记录 ({claims?.length || 0})</h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {(!claims || claims.length === 0) && (
          <div style={{ textAlign: 'center', padding: 48, background: '#f8fafc', borderRadius: 12, border: '1px dashed #cbd5e1' }}>
            <p style={{ color: '#94a3b8' }}>暂无领取记录</p>
          </div>
        )}
        {(claims || []).map((claim, ci) => {
          const c = claim.data
          const statusIdx = Number(c[2])
          const status = CLAIM_STATUS[statusIdx] || 'Unknown'
          const notes = c[5]
          const contact = c[6]
          const createdAt = Number(c[3]) * 1000

          return (
            <div key={ci} style={{
              padding: 20,
              background: '#fff',
              borderRadius: 12,
              border: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start'
            }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <span style={{ fontSize: 16, fontWeight: 600 }}>#{claim.claimId.toString()}</span>
                  <span style={{ 
                    fontSize: 12, 
                    padding: '2px 8px', 
                    borderRadius: 20, 
                    background: STATUS_COLORS[status] + '20', 
                    color: STATUS_COLORS[status],
                    fontWeight: 600
                  }}>
                    {status}
                  </span>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>
                    {new Date(createdAt).toLocaleString()}
                  </span>
                </div>
                
                <div style={{ fontSize: 14, color: '#475569', marginBottom: 12 }}>
                  领取者: <code style={{ background: '#f1f5f9', padding: '2px 4px', borderRadius: 4 }}>{c[1]}</code>
                </div>

                {(status === 'Confirmed' || status === 'Settled') && notes && (
                  <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid #f1f5f9' }}>
                    <div style={{ fontSize: 13, color: '#64748b', marginBottom: 4, fontWeight: 600 }}>📋 提交凭证</div>
                    <div style={{ fontSize: 14, color: '#0f172a', whiteSpace: 'pre-wrap' }}>{notes}</div>
                    {contact && (
                      <div style={{ marginTop: 8, fontSize: 13, color: '#64748b' }}>
                        <span style={{ fontWeight: 600 }}>📞 联系方式:</span> {contact}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {isPublisher && status === 'Confirmed' && (
                <div style={{ display: 'flex', gap: 8, marginLeft: 20 }}>
                  <button
                    onClick={() => handleAction('settle', [BigInt(claim.claimId)], 'settle-' + claim.claimId)}
                    disabled={!!actionLoading}
                    style={{
                      padding: '8px 16px', borderRadius: 8, border: 'none',
                      background: '#3b82f6', color: '#fff', fontSize: 14, fontWeight: 600,
                      cursor: 'pointer', opacity: actionLoading === 'settle-' + claim.claimId ? 0.6 : 1
                    }}
                  >
                    {actionLoading === 'settle-' + claim.claimId ? '处理中...' : '通过并结算'}
                  </button>
                  <button
                    onClick={() => handleAction('rejectClaim', [BigInt(claim.claimId)], 'reject-' + claim.claimId)}
                    disabled={!!actionLoading}
                    style={{
                      padding: '8px 16px', borderRadius: 8, border: '1px solid #e2e8f0',
                      background: '#fff', color: '#ef4444', fontSize: 14, fontWeight: 600,
                      cursor: 'pointer', opacity: actionLoading === 'reject-' + claim.claimId ? 0.6 : 1
                    }}
                  >
                    {actionLoading === 'reject-' + claim.claimId ? '处理中...' : '驳回'}
                  </button>
                </div>
              )}

              {status === 'Settled' && (
                <div style={{ color: '#10b981', fontWeight: 600, fontSize: 14, marginLeft: 20 }}>
                  ✅ 已结算
                </div>
              )}
              {status === 'Cancelled' && (
                <div style={{ color: '#94a3b8', fontWeight: 600, fontSize: 14, marginLeft: 20 }}>
                  ❌ 已取消/驳回
                </div>
              )}
              {status === 'Pending' && (
                <div style={{ color: '#f59e0b', fontSize: 13, marginLeft: 20 }}>
                  等待领取者确认
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
