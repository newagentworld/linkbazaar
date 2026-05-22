import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useWriteContract, useWaitForTransactionReceipt } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'
import { ConnectButton } from '@rainbow-me/rainbowkit'

const CLAIM_STATUS = ['Pending', 'Confirmed', 'Settled', 'Cancelled']

const STATUS_COLORS = {
  'Pending': '#f59e0b',
  'Confirmed': '#3b82f6',
  'Settled': '#10b981',
  'Cancelled': '#94a3b8',
}

export default function Dashboard() {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const [tab, setTab] = useState('listings')
  const [actionLoading, setActionLoading] = useState(null)

  const { writeContractAsync } = useWriteContract()

  // Fetch ListingCreated events
  const { data: listingEvents } = useQuery({
    queryKey: ['listingEvents'],
    queryFn: async () => {
      const logs = await publicClient.getLogs({
        address: CONTRACT_ADDRESS,
        event: {
          type: 'event', name: 'ListingCreated',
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
    enabled: !!publicClient && !!address,
  })

  // Fetch Claimed events
  const { data: claimEvents } = useQuery({
    queryKey: ['claimEvents'],
    queryFn: async () => {
      const logs = await publicClient.getLogs({
        address: CONTRACT_ADDRESS,
        event: {
          type: 'event', name: 'Claimed',
          inputs: [
            { indexed: true, type: 'uint256', name: 'claimId' },
            { indexed: true, type: 'string', name: 'linkId' },
            { indexed: true, type: 'address', name: 'claimant' },
          ],
        },
        fromBlock: 0n,
        toBlock: 'latest',
      })
      return logs
    },
    enabled: !!publicClient && !!address,
  })

  const myListings = (listingEvents || []).filter(e => e.args?.creator?.toLowerCase() === address?.toLowerCase())
  const myClaims = (claimEvents || []).filter(e => e.args?.claimant?.toLowerCase() === address?.toLowerCase())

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
      alert(`${fn} failed: ${e.shortMessage || e.message}`)
    }
    setActionLoading(null)
  }

  if (!isConnected) {
    return (
      <div style={{ textAlign: 'center', marginTop: 80 }}>
        <h2 style={{ marginBottom: 16 }}>连接钱包查看我的数据</h2>
        <ConnectButton />
      </div>
    )
  }

  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 16 }}>我的</h1>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 24, borderBottom: '2px solid #e2e8f0' }}>
        <TabBtn active={tab === 'listings'} onClick={() => setTab('listings')}>
          我的发布 ({myListings.length})
        </TabBtn>
        <TabBtn active={tab === 'claims'} onClick={() => setTab('claims')}>
          我的领取 ({myClaims.length})
        </TabBtn>
      </div>

      {tab === 'listings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {myListings.length === 0 && (
            <p style={{ color: '#94a3b8', textAlign: 'center', marginTop: 48 }}>暂无发布</p>
          )}
          {myListings.map((e, i) => (
            <ListingCard
              key={i}
              event={e}
              actionLoading={actionLoading}
              onAction={handleAction}
              publicClient={publicClient}
            />
          ))}
        </div>
      )}

      {tab === 'claims' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {myClaims.length === 0 && (
            <p style={{ color: '#94a3b8', textAlign: 'center', marginTop: 48 }}>暂无领取记录</p>
          )}
          {myClaims.map((e, i) => (
            <ClaimCard
              key={i}
              event={e}
              actionLoading={actionLoading}
              onAction={handleAction}
              publicClient={publicClient}
              address={address}
            />
          ))}
        </div>
      )}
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

function ListingCard({ event, actionLoading, onAction, publicClient }) {
  const linkId = event.args?.linkId
  const extraBonus = event.args?.extraBonus?.toString()
  const maxClaims = event.args?.maxClaims?.toString()

  const { data: listingData } = useQuery({
    queryKey: ['listing', linkId],
    queryFn: async () => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'listings',
        args: [linkId],
      })
    },
    enabled: !!linkId && !!publicClient,
    refetchInterval: 5000,
  })

  const completed = listingData?.completed
  const claimedCount = listingData?.claimedCount?.toString()
  const settledCount = listingData?.settledCount?.toString()

  return (
    <div style={{
      background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16,
    }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>
        {linkId}
        {completed && <span style={{ marginLeft: 8, fontSize: 12, color: '#10b981' }}>✅ 已完成</span>}
      </div>
      <div style={{ fontSize: 13, color: '#64748b' }}>
        返利: <b>{extraBonus > 0 ? '+' : ''}{extraBonus} USDC</b> | 领取: {claimedCount}/{maxClaims}
      </div>
    </div>
  )
}

function ClaimCard({ event, actionLoading, onAction, publicClient, address }) {
  const claimId = event.args?.claimId?.toString()
  const linkId = event.args?.linkId

  const { data: claimData } = useQuery({
    queryKey: ['claim', claimId],
    queryFn: async () => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'claims',
        args: [BigInt(claimId)],
      })
    },
    enabled: !!claimId && !!publicClient,
    refetchInterval: 5000,
  })

  // Fetch listing to check if user is creator (can settle)
  const { data: listingData } = useQuery({
    queryKey: ['listing-claim', linkId],
    queryFn: async () => {
      if (!linkId) return null
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'listings',
        args: [linkId],
      })
    },
    enabled: !!linkId && !!publicClient,
  })

  if (!claimData) return null

  const status = CLAIM_STATUS[Number(claimData[2])] || 'Unknown'
  const createdAt = Number(claimData[3]) * 1000
  const confirmedAt = Number(claimData[4]) * 1000
  const isCreator = listingData?.creator?.toLowerCase() === address?.toLowerCase()
  const THREE_DAYS = 3 * 24 * 60 * 60 * 1000
  const canAutoSettle = status === 'Confirmed' && (Date.now() - confirmedAt) > THREE_DAYS

  return (
    <div style={{
      background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            #{claimId} — {linkId}
          </div>
          <div style={{ fontSize: 13, color: '#64748b' }}>
            状态: <span style={{ color: STATUS_COLORS[status], fontWeight: 600 }}>{status}</span>
            &nbsp;| {new Date(createdAt).toLocaleDateString()}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {status === 'Pending' && (
            <>
              <ActionBtn
                label="确认成交"
                loading={actionLoading === 'confirm'}
                onClick={() => onAction('confirm', [BigInt(claimId)], 'confirm')}
              />
              <ActionBtn
                label="取消"
                variant="secondary"
                loading={actionLoading === 'cancel'}
                onClick={() => onAction('cancel', [BigInt(claimId)], 'cancel')}
              />
            </>
          )}
          {status === 'Confirmed' && isCreator && (
            <ActionBtn
              label="结算"
              loading={actionLoading === 'settle'}
              onClick={() => onAction('settle', [BigInt(claimId)], 'settle')}
            />
          )}
          {status === 'Confirmed' && canAutoSettle && (
            <ActionBtn
              label="自动结算"
              loading={actionLoading === 'autoSettle'}
              onClick={() => onAction('autoSettle', [BigInt(claimId)], 'autoSettle')}
            />
          )}
        </div>
      </div>
    </div>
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
