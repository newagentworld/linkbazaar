import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'
import { useTranslation } from 'react-i18next'

// 计算发布者的信誉数据（字段索引：title 在 [1]）
function calcPublisherReputation(listingsData) {
  if (!listingsData || listingsData.length === 0) return {}
  const publisherStats = {}
  for (const item of listingsData) {
    if (!item.data) continue
    const d = item.data
    const creator = d[0].toLowerCase()
    if (!publisherStats[creator]) {
      publisherStats[creator] = { settled: 0n, cancelled: 0n }
    }
    publisherStats[creator].settled += d[7] // settledCount
    publisherStats[creator].cancelled += d[8] // cancelledCount
  }
  return publisherStats
}

function getReputationBadge(settled, cancelled, t) {
  const total = settled + cancelled
  if (total === 0n) return { emoji: '🆕', label: t('explore.badge_new'), color: '#94a3b8' }
  const rate = Number(settled * 100n / total)
  if (rate >= 95) return { emoji: '⭐', label: t('explore.badge_settle_rate', { rate }), color: '#10b981' }
  if (rate >= 80) return { emoji: '👍', label: t('explore.badge_settle_rate', { rate }), color: '#22c55e' }
  if (rate >= 60) return { emoji: '📊', label: t('explore.badge_settle_rate', { rate }), color: '#f59e0b' }
  return { emoji: '⚠️', label: t('explore.badge_settle_rate', { rate }), color: '#ef4444' }
}

export default function Home() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const [search, setSearch] = useState('')
  const [claiming, setClaiming] = useState(null)
  const [claimedLinks, setClaimedLinks] = useState(new Set())
  const navigate = useNavigate()

  // 1. 获取所有 linkId
  const { data: allLinkIds, isLoading } = useQuery({
    queryKey: ['allLinkIds'],
    queryFn: async () => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getAllLinkIds',
      })
    },
    enabled: !!publicClient,
    refetchInterval: 5000,
  })

  // 2. 读取每个 linkId 的 listing 详情
  const { data: listingsData } = useQuery({
    queryKey: ['allListings', allLinkIds],
    queryFn: async () => {
      if (!allLinkIds || allLinkIds.length === 0) return []
      const results = await Promise.all(
        allLinkIds.map(async (linkId) => {
          const data = await publicClient.readContract({
            address: CONTRACT_ADDRESS,
            abi: CONTRACT_ABI,
            functionName: 'listings',
            args: [linkId],
          })
          return { linkId, data }
        })
      )
      return results
    },
    enabled: !!publicClient && !!allLinkIds,
    refetchInterval: 5000,
  })

  // 3. 如果已连接钱包，获取当前用户的 claim 记录（找出已领取的 linkId）
  const { data: userClaims } = useQuery({
    queryKey: ['userClaims', address],
    queryFn: async () => {
      if (!address) return []
      const totalClaims = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'nextClaimId',
      })
      const claimedIds = []
      for (let i = 0n; i < totalClaims; i++) {
        const claim = await publicClient.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'claims',
          args: [i],
        })
        if (claim[1]?.toLowerCase() === address?.toLowerCase()) {
          claimedIds.push(claim[0]) // claim[0] = linkId
        }
        if (i > 100n) break
      }
      return claimedIds
    },
    enabled: !!publicClient && !!address,
    refetchInterval: 10000,
  })

  // 4. 合并本地+链上已领取列表
  const userClaimedSet = useMemo(() => {
    const s = new Set(claimedLinks)
    if (userClaims) {
      for (const id of userClaims) s.add(id)
    }
    return s
  }, [claimedLinks, userClaims])

  const publisherRep = useMemo(() => calcPublisherReputation(listingsData), [listingsData])

  // 只显示 Open 的 listing（已领完/已完成的不展示）
  const activeListings = useMemo(() =>
    (listingsData || []).filter(item => {
      if (!item.data) return false
      const d = item.data
      return !d[9] && !d[12] && d[6] < d[5]  // not completed, not deactivated, not full
    }),
    [listingsData]
  )

  // 排序：推荐 → 置顶 → 返利高→低
  const sortedListings = useMemo(() => {
    const now = BigInt(Math.floor(Date.now() / 1000))
    return [...activeListings].sort((a, b) => {
      const aFeatured = a.data[11]
      const bFeatured = b.data[11]
      const aBoost = a.data[10] ? (BigInt(a.data[10]) > now) : false
      const bBoost = b.data[10] ? (BigInt(b.data[10]) > now) : false

      // 推荐 > 置顶 > 普通
      if (aFeatured && !bFeatured) return -1
      if (!aFeatured && bFeatured) return 1
      if (aBoost && !bBoost) return -1
      if (!aBoost && bBoost) return 1

      // 同级别按返利降序
      return a.data[4] > b.data[4] ? -1 : a.data[4] < b.data[4] ? 1 : 0
    })
  }, [activeListings])

  const { writeContractAsync: writeClaim } = useWriteContract()

  const handleClaim = async (linkId) => {
    setClaiming(linkId)
    try {
      await writeClaim({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'claim',
        args: [linkId],
      })
      setClaimedLinks(prev => new Set([...prev, linkId]))
    } catch (e) {
      console.error(e)
      alert('Claim failed: ' + (e.shortMessage || e.message))
    }
    setClaiming(null)
  }

  const formatExtraBonus = (raw) => {
    const rawBig = BigInt(raw)
    const isNeg = rawBig < 0n
    const abs = isNeg ? -rawBig : rawBig
    const intPart = abs / 1_000_000n
    const decPart = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
    const dec = decPart ? '.' + decPart : ''
    return (isNeg ? '-' : '+') + intPart.toString() + dec
  }

  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>{t('explore.title')}</h1>
      <p style={{ color: '#94a3b8', marginBottom: 24 }}>
        {t('explore.subtitle')}
      </p>

      <input
        type="text"
        placeholder={t('explore.search_placeholder')}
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

      {isLoading && <p style={{ color: '#94a3b8' }}>{t('explore.loading')}</p>}

      {/* 置顶推荐链接 */}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {sortedListings
          .filter(l => !search || (l.data[1] || '').toLowerCase().includes(search.toLowerCase()))
          .map((item, i) => {
            const d = item.data
            const creator = d[0]
            const title = d[1] || t('explore.untitled')
            const extraBonus = d[4]
            const maxClaims = d[5]
            const claimedCount = d[6]
            const settledCount = d[7]
            const cancelledCount = d[8]
            const completed = d[9]
            const isFull = claimedCount >= maxClaims
            const userHasClaimed = userClaimedSet.has(item.linkId)

            const linkBadge = getReputationBadge(settledCount, cancelledCount, t)
            const pubBadge = getReputationBadge(
              publisherRep[creator.toLowerCase()]?.settled || 0n,
              publisherRep[creator.toLowerCase()]?.cancelled || 0n,
              t
            )

            return (
              <div key={i} style={{
                background: '#fff',
                borderRadius: 10,
                border: d[11] ? '2px solid #f59e0b' : '1px solid #e2e8f0',
                padding: 16,
                position: 'relative',
              }}>
                {/* 推荐/置顶标签 */}
                {d[11] && <div style={{
                  position: 'absolute', top: -1, right: 16,
                  background: '#f59e0b', color: '#fff', fontSize: 11,
                  fontWeight: 700, padding: '3px 10px', borderRadius: '0 0 6px 6px',
                }}>{t('explore.featured_section')}</div>}
                {!d[11] && d[10] && BigInt(d[10]) > BigInt(Math.floor(Date.now() / 1000)) && <div style={{
                  position: 'absolute', top: -1, right: 16,
                  background: '#3b82f6', color: '#fff', fontSize: 11,
                  fontWeight: 700, padding: '3px 10px', borderRadius: '0 0 6px 6px',
                }}>{t('explore.ad_boosted')}</div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
                      {title}
                      {completed && <span style={{ marginLeft: 8, fontSize: 12, color: '#10b981' }}>{t('explore.badge_completed')}</span>}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b', marginBottom: 4 }}>
                      {t('explore.publisher')}: {creator ? creator.slice(0, 6) + '...' + creator.slice(-4) : '-'}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b', marginBottom: 4 }}>
                      {t('explore.bonus')}: <span style={{ color: extraBonus >= 0n ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                        {formatExtraBonus(extraBonus)} USDC
                      </span>
                      &nbsp;| {t('explore.quota')}: {claimedCount.toString()}/{maxClaims.toString()}
                    </div>

                    {/* 链接内容：仅已领取者可见 */}
                    <div style={{ fontSize: 13, marginTop: 2, marginBottom: 4 }}>
                      {userHasClaimed ? (
                        <span style={{ color: '#059669', fontWeight: 600 }}>
                          {t('explore.link_unlocked')}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontWeight: 500 }}>
                          {t('explore.link_locked')}
                        </span>
                      )}
                    </div>

                    {/* 信誉双行展示 */}
                    <div style={{ fontSize: 12, marginTop: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <div>
                        <span style={{ color: '#64748b', fontWeight: 500 }}>{t('explore.link_badge')}: </span>
                        <span style={{ color: linkBadge.color, fontWeight: 600 }}>{linkBadge.emoji} {linkBadge.label}</span>
                        <span style={{ color: '#94a3b8', marginLeft: 4 }}>
                          ({settledCount.toString()}/{settledCount + cancelledCount > 0n ? (settledCount + cancelledCount).toString() : '0'})
                        </span>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontWeight: 500 }}>{t('explore.publisher_badge')}: </span>
                        <span style={{ color: pubBadge.color, fontWeight: 600 }}>{pubBadge.emoji} {pubBadge.label}</span>
                        <span style={{ color: '#94a3b8', marginLeft: 4 }}>
                          ({publisherRep[creator.toLowerCase()]?.settled?.toString() || '0'} / {(publisherRep[creator.toLowerCase()]?.settled || 0n) + (publisherRep[creator.toLowerCase()]?.cancelled || 0n) > 0n
                            ? ((publisherRep[creator.toLowerCase()]?.settled || 0n) + (publisherRep[creator.toLowerCase()]?.cancelled || 0n)).toString()
                            : '0'})
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate(`/listing/${encodeURIComponent(item.linkId)}`)}
                    style={{
                      padding: '8px 14px', borderRadius: 8, border: '1px solid #e2e8f0',
                      background: '#fff', color: '#475569', fontWeight: 600, fontSize: 13,
                      cursor: 'pointer', marginLeft: 12, whiteSpace: 'nowrap', flexShrink: 0,
                    }}
                  >
                    {t('explore.view_detail')}
                  </button>
                  <button
                    onClick={() => handleClaim(item.linkId)}
                    disabled={claiming === item.linkId || !isConnected || isFull || userHasClaimed}
                    style={{
                      padding: '8px 20px',
                      borderRadius: 8,
                      border: 'none',
                      background: isConnected && !isFull && !userHasClaimed ? '#3b82f6' : '#cbd5e1',
                      color: '#fff',
                      fontWeight: 600,
                      fontSize: 14,
                      cursor: isConnected && !isFull && !userHasClaimed ? 'pointer' : 'not-allowed',
                      marginLeft: 12,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {claiming === item.linkId ? t('explore.processing')
                      : userHasClaimed ? t('explore.claimed')
                      : isFull ? t('explore.full')
                      : isConnected ? t('explore.claim') : t('explore.connect_wallet')}
                  </button>
                </div>
              </div>
            )
          })}
      </div>

      {!isLoading && activeListings.length === 0 && (
        <p style={{ color: '#94a3b8', textAlign: 'center', marginTop: 48 }}>
          {t('explore.empty')}
        </p>
      )}
    </div>
  )
}
