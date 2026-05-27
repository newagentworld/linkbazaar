import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { Link } from 'react-router-dom'

const STATUS_COLORS = {
  0: '#f59e0b',
  1: '#3b82f6',
  2: '#10b981',
  3: '#94a3b8',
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

export default function Dashboard() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const [tab, setTab] = useState('listings')
  const [boostModal, setBoostModal] = useState(null) // linkId or null
  const [boostDays, setBoostDays] = useState(1)
  const [actionLoading, setActionLoading] = useState(null)
  const [confirmModal, setConfirmModal] = useState(null) // { claimId } or null
  const [confirmNotes, setConfirmNotes] = useState('')
  const [confirmContact, setConfirmContact] = useState('')
  const [timeoutModal, setTimeoutModal] = useState(null) // linkId or null
  const [timeoutDays, setTimeoutDays] = useState(7)

  const [listingsPage, setListingsPage] = useState(1)
  const [claimsPage, setClaimsPage] = useState(1)
  const PAGE_SIZE = 5

  const { writeContractAsync } = useWriteContract()

  // 获取所有 linkId
  const { data: allLinkIds } = useQuery({
    queryKey: ['dashboardLinkIds'],
    queryFn: async () => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getAllLinkIds',
      })
    },
    enabled: !!publicClient && !!address,
    refetchInterval: 5000,
  })

  // 读取每个 listing 的详情
  const { data: listingsData } = useQuery({
    queryKey: ['dashboardListings', allLinkIds],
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
    enabled: !!publicClient && !!allLinkIds && !!address,
    refetchInterval: 5000,
  })

  // 我的发布
  const myListings = (listingsData || []).filter(
    item => item.data && item.data[0]?.toLowerCase() === address?.toLowerCase()
  )
  const pagedListings = myListings.slice((listingsPage - 1) * PAGE_SIZE, listingsPage * PAGE_SIZE)

  // 获取所有 claim 记录
  const { data: allClaims } = useQuery({
    queryKey: ['allClaims'],
    queryFn: async () => {
      const totalClaims = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'nextClaimId',
      })
      const results = []
      for (let i = 0n; i < totalClaims; i++) {
        const claim = await publicClient.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'claims',
          args: [i],
        })
        results.push({ claimId: i, data: claim })
        if (i > 100n) break
      }
      return results
    },
    enabled: !!publicClient,
    refetchInterval: 5000,
  })

  // 我的领取（按地址过滤）
  const myClaims = (allClaims || []).filter(
    item => item.data[1]?.toLowerCase() === address?.toLowerCase()
  )
  const pagedClaims = myClaims.slice((claimsPage - 1) * PAGE_SIZE, claimsPage * PAGE_SIZE)

  // 为每个 listing 查找关联的 claims
  const listingClaims = (linkId) => {
    return (allClaims || []).filter(item => item.data[0] === linkId)
  }

  // 确认我的发布中每个 claim 的 creator
  const getClaimCreator = (linkId) => {
    const listing = (listingsData || []).find(l => l.linkId === linkId)
    return listing?.data?.[0]
  }

  const handleConfirmWithEvidence = async (claimId) => {
    setActionLoading('confirm')
    try {
      await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'confirm',
        args: [BigInt(claimId), confirmNotes, confirmContact],
      })
      setConfirmModal(null)
      setConfirmNotes('')
      setConfirmContact('')
    } catch (e) {
      alert(t('dashboard.confirm_failed') + ': ' + (e.shortMessage || e.message))
    }
    setActionLoading(null)
  }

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
      alert(t('dashboard.action_failed') + ': ' + (e.shortMessage || e.message))
    }
    setActionLoading(null)
  }

  if (!isConnected) {
    return (
      <div style={{ textAlign: 'center', marginTop: 80 }}>
        <h2 style={{ marginBottom: 16 }}>{t('dashboard.connect')}</h2>
        <ConnectButton />
      </div>
    )
  }

  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 16 }}>{t('dashboard.title')}</h1>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 24, borderBottom: '2px solid #e2e8f0' }}>
        <TabBtn active={tab === 'listings'} onClick={() => { setTab('listings'); setListingsPage(1) }}>
          {t('dashboard.tab_listings')} ({myListings.length})
        </TabBtn>
        <TabBtn active={tab === 'claims'} onClick={() => { setTab('claims'); setClaimsPage(1) }}>
          {t('dashboard.tab_claims')} ({(myClaims || []).length})
        </TabBtn>
      </div>

      {/* 信誉档案 */}
      <div style={{
        background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0',
        padding: '14px 18px', marginBottom: 20, display: 'flex', gap: 24, flexWrap: 'wrap',
      }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
            🔵 {t('dashboard.as_publisher')}
          </div>
          {(() => {
            const settled = myListings.reduce((s, l) => s + BigInt(l.data[7]), 0n)
            const cancelled = myListings.reduce((s, l) => s + BigInt(l.data[8]), 0n)
            const total = settled + cancelled
            const rate = total > 0n ? Number(settled * 100n / total) : null
            return (
              <div style={{ fontSize: 13, color: '#64748b' }}>
                {t('dashboard.links_count', { count: myListings.length })} | {t('dashboard.settled', { count: settled.toString() })} | {t('dashboard.rejected', { count: cancelled.toString() })}
                {rate !== null && (
                  <span style={{ marginLeft: 8, fontWeight: 600, color: rate >= 80 ? '#10b981' : '#ef4444' }}>
                    | {t('dashboard.settle_rate', { rate })}
                  </span>
                )}
                {rate === null && <span style={{ marginLeft: 8, color: '#94a3b8' }}>| {t('dashboard.no_data')}</span>}
              </div>
            )
          })()}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
            🟢 {t('dashboard.as_claimant')}
          </div>
          {(() => {
            const settled = (myClaims || []).filter(c => Number(c.data[2]) === 2).length
            const cancelled = (myClaims || []).filter(c => Number(c.data[2]) === 3).length
            const total = settled + cancelled
            const rate = total > 0 ? Math.round(settled * 100 / total) : null
            return (
              <div style={{ fontSize: 13, color: '#64748b' }}>
                {t('dashboard.claims_count', { count: (myClaims || []).length })} | {t('dashboard.deals', { count: settled })} | {t('dashboard.canceled', { count: cancelled })}
                {rate !== null && (
                  <span style={{ marginLeft: 8, fontWeight: 600, color: rate >= 80 ? '#10b981' : '#ef4444' }}>
                    | {t('dashboard.deal_rate', { rate })}
                  </span>
                )}
                {rate === null && <span style={{ marginLeft: 8, color: '#94a3b8' }}>| {t('dashboard.no_data')}</span>}
              </div>
            )
          })()}
        </div>
      </div>

      {/* 我的发布 Tab */}
      {tab === 'listings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {myListings.length === 0 && (
            <p style={{ color: '#94a3b8', textAlign: 'center', marginTop: 48 }}>{t('dashboard.no_listings')}</p>
          )}
          {pagedListings.map((item, i) => {
            const d = item.data
            const extraBonus = d[4]
            const maxClaims = d[5]
            const claimedCount = d[6]
            const completed = d[9]
            const claimList = listingClaims(item.linkId)

            return (
              <div key={i} style={{
                background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>
                      {item.linkId}
                      {completed && <span style={{ marginLeft: 8, fontSize: 12, color: '#10b981' }}>✅ {t('dashboard.settled_done')}</span>}
                      {d[12] && <span style={{ marginLeft: 8, fontSize: 12, color: '#ef4444' }}>🚫 {t('dashboard.deactivated')}</span>}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b' }}>
                      {t('dashboard.bonus')}: <b>{extraBonus >= 0n ? '+' : ''}{formatUSDC(extraBonus)} USDC</b> | {t('dashboard.quota')}: {claimedCount.toString()}/{maxClaims.toString()}
                    </div>
                  </div>
                  <Link 
                    to={`/dashboard/listing/${encodeURIComponent(item.linkId)}/claims`}
                    style={{ 
                      fontSize: 13, color: '#3b82f6', textDecoration: 'none', 
                      padding: '6px 12px', borderRadius: 6, background: '#eff6ff',
                      fontWeight: 600
                    }}
                  >
                    {t('dashboard.manage_claims')} {claimList.length > 0 ? `(${claimList.length})` : ''} →
                  </Link>
                  <button
                    onClick={() => setBoostModal(item.linkId)}
                    style={{
                      marginLeft: 8, padding: '6px 12px', borderRadius: 6,
                      border: '1px solid #3b82f6', background: '#fff',
                      color: '#3b82f6', fontSize: 13, fontWeight: 600,
                      cursor: 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    📌 {t('dashboard.boost')}
                  </button>
                  <button
                    onClick={() => handleAction(d[12] ? 'reactivateListing' : 'deactivateListing', [item.linkId], d[12] ? 'reactivate' : 'deactivate')}
                    style={{
                      marginLeft: 8, padding: '6px 12px', borderRadius: 6,
                      border: d[12] ? '1px solid #10b981' : '1px solid #ef4444',
                      background: '#fff',
                      color: d[12] ? '#10b981' : '#ef4444', fontSize: 13, fontWeight: 600,
                      cursor: 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    {d[12] ? t('dashboard.reactivate') : t('dashboard.deactivate')}
                  </button>
                  <button
                    onClick={() => { setTimeoutModal(item.linkId); setTimeoutDays(d[13] > 0n ? Number(d[13]) / 86400 : 7); }}
                    style={{
                      marginLeft: 8, padding: '6px 12px', borderRadius: 6,
                      border: '1px solid #f59e0b', background: '#fff',
                      color: '#f59e0b', fontSize: 13, fontWeight: 600,
                      cursor: 'pointer', whiteSpace: 'nowrap',
                    }}
                  >
                    ⏱ {t('dashboard.timeout')}
                  </button>
                </div>
              </div>
            )
          })}

          <Pagination 
            current={listingsPage} 
            total={myListings.length} 
            pageSize={PAGE_SIZE} 
            onChange={setListingsPage} 
          />
        </div>
      )}

      {/* 我的领取 Tab */}
      {tab === 'claims' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(!myClaims || myClaims.length === 0) && (
            <p style={{ color: '#94a3b8', textAlign: 'center', marginTop: 48 }}>{t('dashboard.no_claims')}</p>
          )}
          {pagedClaims.map((item, i) => {
            const claim = item.data
            const linkId = claim[0]
            const statusIdx = Number(claim[2])
            const createdAt = Number(claim[3]) * 1000
            const notes = claim[5]
            const contact = claim[6]

            return (
              <div key={i} style={{
                background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>
                      #{item.claimId.toString()} — {t('dashboard.listing_id')}: {linkId}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b' }}>
                      {t('dashboard.status')}: <span style={{ color: STATUS_COLORS[statusIdx], fontWeight: 600 }}>{t('contract.status_' + statusIdx)}</span>
                      &nbsp;| {new Date(createdAt).toLocaleDateString()}
                    </div>
                    {(statusIdx === 2 || statusIdx === 3) && (
                      <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                        {statusIdx === 2 ? t('dashboard.settled_done') : t('dashboard.cancelled_done')}
                      </div>
                    )}
                    {/* 已提交的凭证信息 */}
                    {(statusIdx === 1 || statusIdx === 2) && notes && (
                      <div style={{ fontSize: 12, marginTop: 4, padding: '6px 8px', background: '#f1f5f9', borderRadius: 4 }}>
                        <div style={{ color: '#475569' }}>📋 {t('dashboard.evidence')}: {notes}</div>
                        {contact && <div style={{ color: '#475569' }}>📞 {t('dashboard.contact')}: {contact}</div>}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexShrink: 0, marginLeft: 10 }}>
                    {statusIdx === 0 && (
                      <>
                        <ActionBtn
                          label={t('dashboard.confirm')}
                          loading={actionLoading === 'confirm'}
                          onClick={() => setConfirmModal({ claimId: item.claimId })}
                        />
                        <ActionBtn
                          label={t('dashboard.cancel')}
                          variant="secondary"
                          loading={actionLoading === 'cancel'}
                          onClick={() => handleAction('cancel', [BigInt(item.claimId)], 'cancel')}
                        />
                      </>
                    )}
                    {statusIdx === 1 && (
                      <span style={{ fontSize: 12, color: '#94a3b8' }}>{t('dashboard.waiting_review')}</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}

          <Pagination 
            current={claimsPage} 
            total={myClaims.length} 
            pageSize={PAGE_SIZE} 
            onChange={setClaimsPage} 
          />
        </div>
      )}

      {/* 确认弹窗：输入凭证信息 */}
      {confirmModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex',
          justifyContent: 'center', alignItems: 'center', zIndex: 1000,
        }} onClick={() => setConfirmModal(null)}>
          <div style={{
            background: '#fff', borderRadius: 12, padding: 24,
            maxWidth: 420, width: '90%', boxShadow: '0 10px 30px rgba(0,0,0,0.15)',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 16px', fontSize: 18 }}>{t('dashboard.confirm_modal_title')} — #{confirmModal.claimId.toString()}</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
              {t('dashboard.confirm_modal_hint')}
            </p>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4, color: '#374151' }}>
                {t('dashboard.evidence')} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <textarea
                placeholder={t('dashboard.confirm_evidence_placeholder')}
                value={confirmNotes}
                onChange={e => setConfirmNotes(e.target.value)}
                rows={3}
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: 8,
                  border: '1px solid #e2e8f0', fontSize: 14,
                  outline: 'none', resize: 'vertical', boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4, color: '#374151' }}>
                {t('dashboard.contact')}
              </label>
              <input
                type="text"
                placeholder={t('dashboard.confirm_contact_placeholder')}
                value={confirmContact}
                onChange={e => setConfirmContact(e.target.value)}
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: 8,
                  border: '1px solid #e2e8f0', fontSize: 14,
                  outline: 'none', boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={() => { setConfirmModal(null); setConfirmNotes(''); setConfirmContact('') }}
                style={{
                  padding: '8px 18px', borderRadius: 8, border: '1px solid #e2e8f0',
                  background: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                  color: '#475569',
                }}
              >
                {t('dashboard.cancel_action')}
              </button>
              <button
                onClick={() => handleConfirmWithEvidence(confirmModal.claimId)}
                disabled={!confirmNotes.trim() || actionLoading === 'confirm'}
                style={{
                  padding: '8px 18px', borderRadius: 8, border: 'none',
                  background: confirmNotes.trim() ? '#3b82f6' : '#cbd5e1',
                  color: '#fff', fontSize: 14, fontWeight: 600,
                  cursor: confirmNotes.trim() ? 'pointer' : 'not-allowed',
                  opacity: actionLoading === 'confirm' ? 0.6 : 1,
                }}
              >
                {actionLoading === 'confirm' ? t('dashboard.confirming') : t('dashboard.confirm_submit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 置顶弹窗 */}
      {boostModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex',
          justifyContent: 'center', alignItems: 'center', zIndex: 1000,
        }} onClick={() => setBoostModal(null)}>
          <div style={{
            background: '#fff', borderRadius: 12, padding: 24,
            maxWidth: 380, width: '90%',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>📌 {t('dashboard.boost_modal_title')}</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
              {t('dashboard.boost_modal_id')}: {boostModal}<br />
              {t('dashboard.boost_modal_desc')}
            </p>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 14, color: '#475569', fontWeight: 600, marginBottom: 6, display: 'block' }}>
                {t('dashboard.boost_days')}
              </label>
              <input
                type="number" min={1} max={365} value={boostDays}
                onChange={e => setBoostDays(Math.max(1, Math.min(365, parseInt(e.target.value) || 1)))}
                style={{
                  width: '100%', padding: 10, borderRadius: 8,
                  border: '1px solid #e2e8f0', fontSize: 14, outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setBoostModal(null)}
                style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                {t('dashboard.cancel_action')}
              </button>
              <button onClick={async () => {
                setActionLoading('boost')
                try {
                  await writeContractAsync({
                    address: CONTRACT_ADDRESS,
                    abi: CONTRACT_ABI,
                    functionName: 'boostListing',
                    args: [boostModal, BigInt(boostDays)],
                  })
                  setBoostModal(null)
                } catch (e) {
                  alert(t('dashboard.boost_failed') + ': ' + (e.shortMessage || e.message))
                }
                setActionLoading(null)
              }} disabled={actionLoading === 'boost'}
                style={{
                  padding: '8px 18px', borderRadius: 8, border: 'none',
                  background: '#3b82f6', color: '#fff', fontSize: 14, fontWeight: 600,
                  cursor: 'pointer', opacity: actionLoading === 'boost' ? 0.6 : 1,
                }}>
                {actionLoading === 'boost' ? t('dashboard.boost_processing') : t('dashboard.boost_confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 超时设置弹窗 */}
      {timeoutModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex',
          justifyContent: 'center', alignItems: 'center', zIndex: 1000,
        }} onClick={() => setTimeoutModal(null)}>
          <div style={{
            background: '#fff', borderRadius: 12, padding: 24,
            maxWidth: 380, width: '90%',
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>⏱ {t('dashboard.timeout_modal_title')}</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
              {t('dashboard.timeout_modal_id')}: {timeoutModal}<br />
              {t('dashboard.timeout_modal_desc')}
            </p>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 14, color: '#475569', fontWeight: 600, marginBottom: 6, display: 'block' }}>
                {t('dashboard.timeout_days')}
              </label>
              <input
                type="number" min={0} max={30} value={timeoutDays}
                onChange={e => setTimeoutDays(Math.max(0, Math.min(30, parseInt(e.target.value) || 0)))}
                style={{
                  width: '100%', padding: 10, borderRadius: 8,
                  border: '1px solid #e2e8f0', fontSize: 14, outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{t('dashboard.timeout_hint')}</p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setTimeoutModal(null)}
                style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                {t('dashboard.cancel_action')}
              </button>
              <button onClick={async () => {
                setActionLoading('timeout')
                try {
                  await writeContractAsync({
                    address: CONTRACT_ADDRESS,
                    abi: CONTRACT_ABI,
                    functionName: 'setClaimTimeout',
                    args: [timeoutModal, BigInt(timeoutDays * 86400)],
                  })
                  setTimeoutModal(null)
                } catch (e) {
                  alert(t('dashboard.timeout_failed') + ': ' + (e.shortMessage || e.message))
                }
                setActionLoading(null)
              }} disabled={actionLoading === 'timeout'}
                style={{
                  padding: '8px 18px', borderRadius: 8, border: 'none',
                  background: '#3b82f6', color: '#fff', fontSize: 14, fontWeight: 600,
                  cursor: 'pointer', opacity: actionLoading === 'timeout' ? 0.6 : 1,
                }}>
                {actionLoading === 'timeout' ? t('dashboard.timeout_processing') : t('dashboard.timeout_confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Pagination({ current, total, pageSize, onChange }) {
  const { t } = useTranslation()
  const totalPages = Math.ceil(total / pageSize)
  if (totalPages <= 1) return null

  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 12 }}>
      <button 
        disabled={current === 1}
        onClick={() => onChange(current - 1)}
        style={{
          padding: '6px 12px', borderRadius: 6, border: '1px solid #e2e8f0',
          background: '#fff', fontSize: 13, cursor: current === 1 ? 'not-allowed' : 'pointer',
          opacity: current === 1 ? 0.5 : 1
        }}
      >
        {t('dashboard.page_prev')}
      </button>
      <span style={{ fontSize: 13, color: '#64748b' }}>
        {t('dashboard.page_of', { current, total: totalPages })}
      </span>
      <button 
        disabled={current === totalPages}
        onClick={() => onChange(current + 1)}
        style={{
          padding: '6px 12px', borderRadius: 6, border: '1px solid #e2e8f0',
          background: '#fff', fontSize: 13, cursor: current === totalPages ? 'not-allowed' : 'pointer',
          opacity: current === totalPages ? 0.5 : 1
        }}
      >
        {t('dashboard.page_next')}
      </button>
    </div>
  )
}
function TabBtn({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '10px 20px',
        border: 'none',
        background: 'transparent',
        fontSize: 14,
        fontWeight: active ? 600 : 400,
        color: active ? '#3b82f6' : '#64748b',
        borderBottom: active ? '2px solid #3b82f6' : '2px solid transparent',
        marginBottom: -2,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

function ActionBtn({ label, variant = 'primary', loading, onClick }) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      style={{
        padding: '6px 14px',
        borderRadius: 6,
        border: 'none',
        fontSize: 13,
        fontWeight: 600,
        cursor: loading ? 'not-allowed' : 'pointer',
        opacity: loading ? 0.6 : 1,
        background: variant === 'primary' ? '#3b82f6' : '#e2e8f0',
        color: variant === 'primary' ? '#fff' : '#475569',
      }}
    >
      {loading ? '...' : label}
    </button>
  )
}
