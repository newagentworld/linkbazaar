import { useState, useMemo } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'
import { ConnectButton } from '@rainbow-me/rainbowkit'

const CLAIM_STATUS = ['Pending', 'Confirmed', 'Settled', 'Cancelled']
const STATUS_COLORS = {
  Pending: '#f59e0b', Confirmed: '#3b82f6',
  Settled: '#10b981', Cancelled: '#94a3b8',
}

function getReputationBadge(settled, cancelled) {
  const total = settled + cancelled
  if (total === 0n) return { emoji: '🆕', label: '新链接', color: '#94a3b8' }
  const rate = Number(settled * 100n / total)
  if (rate >= 95) return { emoji: '⭐', label: `${rate}% 放款率`, color: '#10b981' }
  if (rate >= 80) return { emoji: '👍', label: `${rate}% 放款率`, color: '#22c55e' }
  if (rate >= 60) return { emoji: '📊', label: `${rate}% 放款率`, color: '#f59e0b' }
  return { emoji: '⚠️', label: `${rate}% 放款率`, color: '#ef4444' }
}

const formatUSDC = (raw) => {
  const rawBig = BigInt(raw)
  const isNeg = rawBig < 0n
  const abs = isNeg ? -rawBig : rawBig
  const intPart = abs / 1_000_000n
  const decPart = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  const dec = decPart ? '.' + decPart : ''
  return (isNeg ? '-' : '+') + intPart.toString() + dec
}

export default function ListingDetail() {
  const { linkId } = useParams()
  const decodedId = decodeURIComponent(linkId)
  const navigate = useNavigate()
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const [claiming, setClaiming] = useState(null)
  const [confirmModal, setConfirmModal] = useState(false)
  const [confirmNotes, setConfirmNotes] = useState('')
  const [confirmContact, setConfirmContact] = useState('')

  const { writeContractAsync } = useWriteContract()

  // 获取 listing 详情
  const { data: listing, isLoading } = useQuery({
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
    refetchInterval: 5000,
  })

  // 获取发布者信誉（遍历所有 listings）
  const { data: allListings } = useQuery({
    queryKey: ['allListingsForRep'],
    queryFn: async () => {
      const ids = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getAllLinkIds',
      })
      const results = await Promise.all(
        ids.map(async (id) => {
          const d = await publicClient.readContract({
            address: CONTRACT_ADDRESS,
            abi: CONTRACT_ABI,
            functionName: 'listings',
            args: [id],
          })
          return d
        })
      )
      return results
    },
    enabled: !!publicClient,
  })

  // 计算发布者信誉
  const pubRep = useMemo(() => {
    if (!allListings || !listing) return { settled: 0n, cancelled: 0n }
    const creator = listing[0].toLowerCase()
    let settled = 0n, cancelled = 0n
    for (const l of allListings) {
      if (l[0].toLowerCase() === creator) {
        settled += l[7]
        cancelled += l[8]
      }
    }
    return { settled, cancelled }
  }, [allListings, listing])

  const badge = getReputationBadge(pubRep.settled, pubRep.cancelled)

  // 获取当前用户的 claim 记录
  const { data: myClaim } = useQuery({
    queryKey: ['myClaim', decodedId, address],
    queryFn: async () => {
      if (!address) return null
      const total = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'nextClaimId',
      })
      for (let i = 0n; i < total; i++) {
        const c = await publicClient.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'claims',
          args: [i],
        })
        if (c[0] === decodedId && c[1].toLowerCase() === address.toLowerCase()) {
          return { claimId: i, data: c }
        }
        if (i > 100n) break
      }
      return null
    },
    enabled: !!publicClient && !!address,
    refetchInterval: 5000,
  })

  // 获取实际链接（仅已领取者可用）
  const { data: actualLink } = useQuery({
    queryKey: ['actualLink', decodedId, address],
    queryFn: async () => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getActualLink',
        args: [decodedId],
      })
    },
    enabled: !!publicClient && !!address && !!myClaim && !!decodedId,
    refetchInterval: 5000,
  })

  const handleClaim = async () => {
    setClaiming(true)
    try {
      await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'claim',
        args: [decodedId],
      })
    } catch (e) {
      alert('领取失败: ' + (e.shortMessage || e.message))
    }
    setClaiming(null)
  }

  const handleConfirm = async () => {
    if (!myClaim) return
    setClaiming('confirm')
    try {
      await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'confirm',
        args: [BigInt(myClaim.claimId), confirmNotes, confirmContact],
      })
      setConfirmModal(false)
      setConfirmNotes('')
      setConfirmContact('')
    } catch (e) {
      alert('确认失败: ' + (e.shortMessage || e.message))
    }
    setClaiming(null)
  }

  if (isLoading) return <p style={{ textAlign: 'center', marginTop: 80, color: '#94a3b8' }}>加载中...</p>
  if (!listing) return <p style={{ textAlign: 'center', marginTop: 80, color: '#ef4444' }}>链接不存在</p>

  const creator = listing[0]
  const title = listing[1] || '(无标题)'
  const description = listing[2] || ''
  const extraBonus = listing[4]
  const maxClaims = listing[5]
  const claimedCount = listing[6]
  const settledCount = listing[7]
  const cancelledCount = listing[8]
  const completed = listing[9]
  const boostedUntil = listing[10] || 0n
  const isBoosted = boostedUntil > 0n && BigInt(Math.floor(Date.now() / 1000)) < boostedUntil
  const isFull = claimedCount >= maxClaims
  const isPublisher = address?.toLowerCase() === creator?.toLowerCase()
  const claimStatus = myClaim ? Number(myClaim.data[2]) : null

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <Link to="/" style={{ fontSize: 14, color: '#3b82f6', textDecoration: 'none', marginBottom: 16, display: 'inline-block' }}>
        ← 返回市场
      </Link>

      <div style={{
        background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0',
        padding: 24, marginTop: 8,
      }}>
        {/* 标题 */}
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 4px' }}>{title}</h1>
        {completed && <span style={{ color: '#10b981', fontSize: 14, fontWeight: 600 }}>✅ 已完成</span>}
        {isBoosted && <span style={{ marginLeft: 8, color: '#3b82f6', fontSize: 12, fontWeight: 600 }}>📌 置顶</span>}

        {/* 说明 */}
        {description && (
          <div style={{
            marginTop: 16, padding: 14, background: '#f8fafc', borderRadius: 8,
            border: '1px solid #e2e8f0', fontSize: 14, color: '#475569', lineHeight: 1.6,
          }}>
            {description}
          </div>
        )}

        {/* 简介板块 */}
        <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>发布者</span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{creator.slice(0, 6)}...{creator.slice(-4)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>发布者信誉</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: badge.color }}>{badge.emoji} {badge.label} ({pubRep.settled.toString()}/{pubRep.settled + pubRep.cancelled > 0n ? (pubRep.settled + pubRep.cancelled).toString() : '0'})</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>返利</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: extraBonus >= 0n ? '#10b981' : '#ef4444' }}>
              {formatUSDC(extraBonus)} USDC
              {extraBonus > 0n && <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}> &nbsp;发布者出钱</span>}
              {extraBonus === 0n && <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 12 }}> &nbsp;纯追踪</span>}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>配额</span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              {claimedCount.toString()} / {maxClaims.toString()}
              {isFull && <span style={{ marginLeft: 8, color: '#ef4444', fontSize: 12 }}>已满</span>}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>本链接信誉</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#64748b' }}>
              {getReputationBadge(settledCount, cancelledCount).emoji} 结算 {settledCount.toString()} / 驳回 {cancelledCount.toString()}
            </span>
          </div>
        </div>

        {/* 链接内容 - 仅对已领取者可见 */}
        <div style={{
          marginTop: 20, padding: 14, borderRadius: 8,
          background: myClaim ? '#f0fdf4' : '#f8fafc',
          border: myClaim ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6, color: myClaim ? '#059669' : '#94a3b8' }}>
            {myClaim ? '🔓 链接内容（已领取可见）' : '🔒 链接内容（领取后可见）'}
          </div>
          {myClaim ? (
            <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', wordBreak: 'break-all' }}>
              {actualLink || decodedId}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#94a3b8' }}>领取后即可查看链接内容</div>
          )}
        </div>

        {/* 我的领取状态 + 操作按钮 */}
        <div style={{ marginTop: 24, textAlign: 'center' }}>
          {!isConnected ? (
            <ConnectButton />
          ) : isPublisher ? (
            <p style={{ fontSize: 14, color: '#94a3b8' }}>这是你发布的链接，不能领取自己的链接</p>
          ) : myClaim && claimStatus === 0 ? (
            <div>
              <p style={{ fontSize: 14, color: '#f59e0b', marginBottom: 12, fontWeight: 600 }}>
                已领取，状态: {CLAIM_STATUS[claimStatus]}
              </p>
              <button
                onClick={() => setConfirmModal(true)}
                disabled={claiming === 'confirm'}
                style={{
                  padding: '12px 28px', borderRadius: 8, border: 'none',
                  background: '#3b82f6', color: '#fff', fontWeight: 600,
                  fontSize: 15, cursor: 'pointer', marginRight: 10,
                }}
              >
                {claiming === 'confirm' ? '处理中...' : '确认成交'}
              </button>
              <Link to="/dashboard" style={{ fontSize: 14, color: '#3b82f6' }}>
                查看详情 →
              </Link>
            </div>
          ) : myClaim ? (
            <div>
              <p style={{ fontSize: 14, fontWeight: 600, color: STATUS_COLORS[CLAIM_STATUS[claimStatus]] }}>
                状态: {CLAIM_STATUS[claimStatus]}
                {claimStatus === 1 && <span style={{ fontWeight: 400, color: '#94a3b8', marginLeft: 8 }}>等待发布者审核</span>}
                {claimStatus === 2 && <span style={{ fontWeight: 400, color: '#10b981', marginLeft: 8 }}>✅ 已结算</span>}
                {claimStatus === 3 && <span style={{ fontWeight: 400, color: '#94a3b8', marginLeft: 8 }}>❌ 已取消/驳回</span>}
              </p>
              {myClaim.data[5] && (
                <div style={{ fontSize: 13, color: '#64748b', marginTop: 8 }}>
                  提交凭证: {myClaim.data[5]}
                </div>
              )}
              <Link to="/dashboard" style={{ fontSize: 14, color: '#3b82f6', marginTop: 8, display: 'inline-block' }}>
                去 Dashboard 查看详情 →
              </Link>
            </div>
          ) : (
            <button
              onClick={handleClaim}
              disabled={claiming || isFull}
              style={{
                padding: '12px 32px', borderRadius: 8, border: 'none',
                background: !isFull ? '#3b82f6' : '#cbd5e1',
                color: '#fff', fontWeight: 600, fontSize: 16,
                cursor: !isFull ? 'pointer' : 'not-allowed',
              }}
            >
              {claiming ? '处理中...' : isFull ? '已满' : '领取此链接'}
            </button>
          )}
        </div>
      </div>

      {confirmModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex',
          justifyContent: 'center', alignItems: 'center', zIndex: 1000,
        }} onClick={() => setConfirmModal(false)}>
          <div style={{
            background: '#fff', borderRadius: 12, padding: 24,
            maxWidth: 420, width: '90%',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>确认成交</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
              标识：{decodedId}<br />
              请提供凭证信息，方便发布者核实
            </p>
            <textarea
              placeholder="凭证信息（订单号/购买截图链接等）"
              value={confirmNotes}
              onChange={e => setConfirmNotes(e.target.value)}
              rows={3}
              style={{
                width: '100%', padding: 10, borderRadius: 8,
                border: '1px solid #e2e8f0', fontSize: 14,
                outline: 'none', resize: 'vertical', boxSizing: 'border-box', marginBottom: 12,
              }}
            />
            <input
              type="text"
              placeholder="联系方式（选填）"
              value={confirmContact}
              onChange={e => setConfirmContact(e.target.value)}
              style={{
                width: '100%', padding: 10, borderRadius: 8,
                border: '1px solid #e2e8f0', fontSize: 14,
                outline: 'none', boxSizing: 'border-box', marginBottom: 16,
              }}
            />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => { setConfirmModal(false); setConfirmNotes(''); setConfirmContact('') }}
                style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                取消
              </button>
              <button onClick={handleConfirm} disabled={!confirmNotes.trim() || claiming === 'confirm'}
                style={{
                  padding: '8px 18px', borderRadius: 8, border: 'none',
                  background: confirmNotes.trim() ? '#3b82f6' : '#cbd5e1',
                  color: '#fff', fontSize: 14, fontWeight: 600,
                  cursor: confirmNotes.trim() ? 'pointer' : 'not-allowed',
                  opacity: claiming === 'confirm' ? 0.6 : 1,
                }}>
                {claiming === 'confirm' ? '提交中...' : '确认并提交凭证'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
