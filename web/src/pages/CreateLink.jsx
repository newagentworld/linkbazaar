import { useState } from 'react'
import { useAccount } from 'wagmi'
import { useWriteContract, useWaitForTransactionReceipt } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI, USDC_ADDRESS, USDC_ABI } from '../contract'
import { ConnectButton } from '@rainbow-me/rainbowkit'

export default function CreateLink() {
  const { isConnected } = useAccount()
  const [linkId, setLinkId] = useState('')
  const [extraBonus, setExtraBonus] = useState('')
  const [maxClaims, setMaxClaims] = useState('1')
  const [step, setStep] = useState('form') // form | approve | create | done
  const [txHash, setTxHash] = useState(null)
  const [error, setError] = useState(null)

  const { writeContractAsync: approveUSDC } = useWriteContract()
  const { writeContractAsync: createTx } = useWriteContract()

  const { isLoading: isApproving, isSuccess: approved } =
    useWaitForTransactionReceipt({ hash: txHash })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    const bonus = BigInt(extraBonus)
    const claims = BigInt(maxClaims)

    if (bonus > 0n) {
      setStep('approve')
      const total = bonus * claims
      try {
        const hash = await approveUSDC({
          address: USDC_ADDRESS,
          abi: USDC_ABI,
          functionName: 'approve',
          args: [CONTRACT_ADDRESS, total],
        })
        setTxHash(hash)
      } catch (e) {
        setError('Approve failed: ' + (e.shortMessage || e.message))
        setStep('form')
        return
      }
    } else {
      // 负数或 0，直接创建
      await doCreate(bonus, claims)
    }
  }

  // 检测 approve 成功
  const doCreate = async (bonus, claims) => {
    setStep('create')
    setError(null)
    try {
      const hash = await createTx({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'createListing',
        args: [linkId, bonus, claims],
      })
      setTxHash(hash)
      setStep('done')
    } catch (e) {
      setError('Create failed: ' + (e.shortMessage || e.message))
      setStep('form')
    }
  }

  // Approve 后自动创建
  const handleApproveDone = async () => {
    const bonus = BigInt(extraBonus)
    const claims = BigInt(maxClaims)
    await doCreate(bonus, claims)
  }

  if (!isConnected) {
    return (
      <div style={{ textAlign: 'center', marginTop: 80 }}>
        <h2 style={{ marginBottom: 16 }}>连接钱包以创建推广链接</h2>
        <ConnectButton />
      </div>
    )
  }

  if (step === 'done') {
    return (
      <div style={{ textAlign: 'center', marginTop: 80 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
        <h2>创建成功!</h2>
        {txHash && (
          <p style={{ fontSize: 13, color: '#64748b', wordBreak: 'break-all' }}>
            交易: {txHash}
          </p>
        )}
        <button
          onClick={() => { setStep('form'); setLinkId(''); setExtraBonus(''); setMaxClaims('1'); setTxHash(null) }}
          style={{
            marginTop: 16, padding: '10px 24px', borderRadius: 8, border: 'none',
            background: '#3b82f6', color: '#fff', fontWeight: 600, cursor: 'pointer',
          }}
        >
          再创建一个
        </button>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 480, margin: '0 auto' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>创建推广链接</h1>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>链接 ID</label>
          <input
            required
            value={linkId}
            onChange={e => setLinkId(e.target.value)}
            placeholder="例如: my-openai-referral"
            style={inputStyle}
          />
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>唯一标识，用于在链上索引</div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            额外返利 (USDC) <span style={{ fontWeight: 400, color: '#64748b' }}>正数=你出钱，负数=用户付费</span>
          </label>
          <input
            required
            type="number"
            step="0.01"
            value={extraBonus}
            onChange={e => setExtraBonus(e.target.value)}
            placeholder="例如: 5 或 -2"
            style={inputStyle}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>可领取次数</label>
          <input
            required
            type="number"
            min="1"
            value={maxClaims}
            onChange={e => setMaxClaims(e.target.value)}
            style={inputStyle}
          />
        </div>

        {error && (
          <div style={{ padding: 12, background: '#fef2f2', borderRadius: 8, color: '#dc2626', fontSize: 14 }}>
            {error}
          </div>
        )}

        {step === 'approve' ? (
          <div>
            <p style={{ fontSize: 14, color: '#64748b', marginBottom: 12 }}>
              请先授权合约使用 USDC ({extraBonus} × {maxClaims} = {BigInt(extraBonus) * BigInt(maxClaims) / 10n ** 6n} USDC)
            </p>
            {txHash && !approved ? (
              <p style={{ fontSize: 13, color: '#f59e0b' }}>等待确认...</p>
            ) : approved ? (
              <div>
                <p style={{ fontSize: 13, color: '#10b981', marginBottom: 8 }}>✅ 授权成功</p>
                <button
                  type="button"
                  onClick={handleApproveDone}
                  style={primaryBtnStyle}
                >
                  继续创建
                </button>
              </div>
            ) : (
              <p style={{ fontSize: 13, color: '#f59e0b' }}>请在钱包中确认...</p>
            )}
          </div>
        ) : step === 'create' ? (
          <p style={{ fontSize: 14, color: '#f59e0b' }}>创建中，请在钱包确认...</p>
        ) : (
          <button type="submit" style={primaryBtnStyle}>
            创建链接
          </button>
        )}
      </form>
    </div>
  )
}

const inputStyle = {
  width: '100%',
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px solid #e2e8f0',
  fontSize: 14,
  outline: 'none',
  boxSizing: 'border-box',
}

const primaryBtnStyle = {
  width: '100%',
  padding: '12px 24px',
  borderRadius: 8,
  border: 'none',
  background: '#3b82f6',
  color: '#fff',
  fontWeight: 600,
  fontSize: 15,
  cursor: 'pointer',
}
