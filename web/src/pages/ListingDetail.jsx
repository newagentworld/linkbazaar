import { useState, useMemo } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { useTranslation } from 'react-i18next'

const STATUS_COLORS = ['#f59e0b', '#3b82f6', '#10b981', '#94a3b8']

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
  const { t } = useTranslation()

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
      alert(t('detail.claim_failed') + (e.shortMessage || e.message))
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
      alert(t('detail.confirm_failed') + (e.shortMessage || e.message))
    }
    setClaiming(null)
  }

  if (isLoading) return <p style={{ textAlign: 'center', marginTop: 80, color: '#94a3b8' }}>{t('detail.loading')}</p>
  if (!listing) return <p style={{ textAlign: 'center', marginTop: 80, color: '#ef4444' }}>{t('detail.not_found')}</p>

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
        ← {t('detail.back')}
      </Link>

      <div style={{
        background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0',
        padding: 24, marginTop: 8,
      }}>
        {/* 标题 */}
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 4px' }}>{title}</h1>
        {completed && <span style={{ color: '#10b981', fontSize: 14, fontWeight: 600 }}>✅ {t('detail.featured')}</span>}
        {listing[12] && <span style={{ marginLeft: 8, color: '#ef4444', fontSize: 12, fontWeight: 600 }}>🚫 {t('detail.deactivated')}</span>}
        {isBoosted && <span style={{ marginLeft: 8, color: '#3b82f6', fontSize: 12, fontWeight: 600 }}>📌 {t('detail.boosted')}</span>}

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
            <span style={{ color: '#64748b', fontSize: 14 }}>{t('detail.publisher')}</span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{creator.slice(0, 6)}...{creator.slice(-4)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>{t('detail.publisher_rep')}</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: badge.color }}>{badge.emoji} {badge.label} ({pubRep.settled.toString()}/{pubRep.settled + pubRep.cancelled > 0n ? (pubRep.settled + pubRep.cancelled).toString() : '0'})</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>{t('detail.bonus')}</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: extraBonus >= 0n ? '#10b981' : '#ef4444' }}>
              {formatUSDC(extraBonus)} USDC
              {extraBonus > 0n && <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}>&nbsp;{t('detail.bonus_publisher_pays')}</span>}
              {extraBonus === 0n && <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 12 }}>&nbsp;{t('detail.bonus_tracking')}</span>}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>{t('detail.quota')}</span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              {claimedCount.toString()} / {maxClaims.toString()}
              {isFull && <span style={{ marginLeft: 8, color: '#ef4444', fontSize: 12 }}>{t('detail.full')}</span>}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ color: '#64748b', fontSize: 14 }}>{t('detail.link_rep')}</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#64748b' }}>
              {getReputationBadge(settledCount, cancelledCount).emoji} {t('detail.settled')} {settledCount.toString()} / {t('detail.rejected')} {cancelledCount.toString()}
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
            {myClaim ? t('detail.link_unlocked') : t('detail.link_locked')}
          </div>
          {myClaim ? (
            <div style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', wordBreak: 'break-all' }}>
              {actualLink || decodedId}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#94a3b8' }}>{t('detail.link_claimed_hint')}</div>
          )}
        </div>

        {/* 我的领取状态 + 操作按钮 */}
        <div style={{ marginTop: 24, textAlign: 'center' }}>
          {!isConnected ? (
            <ConnectButton />
          ) : isPublisher ? (
            <p style={{ fontSize: 14, color: '#94a3b8' }}>{t('detail.your_link')}</p>
          ) : myClaim && claimStatus === 0 ? (
            <div>
              <p style={{ fontSize: 14, color: '#f59e0b', marginBottom: 12, fontWeight: 600 }}>
                {t('detail.your_claim')} {t(`contract.status_${claimStatus}`)}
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
                {claiming === 'confirm' ? t('detail.confirm_submitting') : t('detail.confirm_modal_title')}
              </button>
              <Link to="/dashboard" style={{ fontSize: 14, color: '#3b82f6' }}>
                查看详情 →
              </Link>
            </div>
          ) : myClaim ? (
            <div>
              <p style={{ fontSize: 14, fontWeight: 600, color: STATUS_COLORS[claimStatus] }}>
                {t('detail.status')} {t(`contract.status_${claimStatus}`)}
                {claimStatus === 1 && <span style={{ fontWeight: 400, color: '#94a3b8', marginLeft: 8 }}>{t('detail.waiting_review')}</span>}
                {claimStatus === 2 && <span style={{ fontWeight: 400, color: '#10b981', marginLeft: 8 }}>{t('detail.settled_done')}</span>}
                {claimStatus === 3 && <span style={{ fontWeight: 400, color: '#94a3b8', marginLeft: 8 }}>{t('detail.cancelled_done')}</span>}
              </p>
              {myClaim.data[5] && (
                <div style={{ fontSize: 13, color: '#64748b', marginTop: 8 }}>
                  提交凭证: {myClaim.data[5]}
                </div>
              )}
              <Link to="/dashboard" style={{ fontSize: 14, color: '#3b82f6', marginTop: 8, display: 'inline-block' }}>
                {t('detail.go_dashboard')}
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
              {claiming ? t('detail.confirm_submitting') : isFull ? t('detail.full') : t('detail.claim_this')}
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
            <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>{t('detail.confirm_modal_title')}</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
              {t('detail.confirm_modal_id')}：{decodedId}<br />
              {t('detail.confirm_modal_hint')}
            </p>
            <textarea
              placeholder={t('detail.confirm_notes_placeholder')}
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
              placeholder={t('detail.confirm_contact_placeholder')}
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
                {t('detail.confirm_cancel')}
              </button>
              <button onClick={handleConfirm} disabled={!confirmNotes.trim() || claiming === 'confirm'}
                style={{
                  padding: '8px 18px', borderRadius: 8, border: 'none',
                  background: confirmNotes.trim() ? '#3b82f6' : '#cbd5e1',
                  color: '#fff', fontSize: 14, fontWeight: 600,
                  cursor: confirmNotes.trim() ? 'pointer' : 'not-allowed',
                  opacity: claiming === 'confirm' ? 0.6 : 1,
                }}>
                {claiming === 'confirm' ? t('detail.confirm_submitting') : t('detail.confirm_submit')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
