import { useState } from 'react'
import { useAccount } from 'wagmi'
import { useWriteContract, useWaitForTransactionReceipt } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI, USDC_ADDRESS, USDC_ABI } from '../contract'
import { ConnectButton } from '@rainbow-me/rainbowkit'

export default function CreateLink() {
  const { isConnected } = useAccount()
  const [linkId, setLinkId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [actualLink, setActualLink] = useState('')
  const [extraBonus, setExtraBonus] = useState('')
  const [maxClaims, setMaxClaims] = useState('1')
  const [step, setStep] = useState('form')
  const [txHash, setTxHash] = useState(null)
  const [error, setError] = useState(null)

  const { writeContractAsync: approveUSDC } = useWriteContract()
  const { writeContractAsync: createTx } = useWriteContract()
  const { isLoading: isApproving, isSuccess: approved } =
    useWaitForTransactionReceipt({ hash: txHash })

  const toSmallestUnit = (value) => {
    const isNeg = value.startsWith('-')
    const abs = isNeg ? value.slice(1) : value
    const parts = abs.split('.')
    const int = parts[0]
    const dec = (parts[1] || '').padEnd(6, '0').slice(0, 6)
    return BigInt(int) * 1_000_000n + BigInt(dec)
  }

  const validateBonus = (v) => /^-?\d+(\.\d{1,6})?$/.test(v)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    if (!linkId.trim()) { setError('链接标识不能为空'); return }
    if (!title.trim()) { setError('标题不能为空'); return }
    if (!actualLink.trim()) { setError('实际链接不能为空'); return }
    if (!extraBonus.trim() || !validateBonus(extraBonus)) { setError('请填写有效的返利金额'); return }

    const bonusVal = parseFloat(extraBonus)
    if (bonusVal < 0) { setError('返利不能为负数（当前只支持发布者付费模式）'); return }

    if (!maxClaims.trim() || parseInt(maxClaims) < 1) { setError('可领取次数必须 >= 1'); return }

    const bonus = toSmallestUnit(extraBonus)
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
      }
    } else {
      await doCreate(bonus, claims)
    }
  }

  const doCreate = async (bonus, claims) => {
    setStep('create')
    setError(null)
    try {
      const hash = await createTx({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'createListing',
        args: [linkId, title, description, actualLink, bonus, claims],
      })
      setTxHash(hash)
      setStep('done')
    } catch (e) {
      setError('创建失败: ' + (e.shortMessage || e.message))
      setStep('form')
    }
  }

  const handleApproveDone = async () => {
    const bonus = toSmallestUnit(extraBonus)
    const claims = BigInt(maxClaims)
    await doCreate(bonus, claims)
  }

  const resetForm = () => {
    setStep('form')
    setLinkId(''); setTitle(''); setDescription('')
    setActualLink(''); setExtraBonus(''); setMaxClaims('1')
    setTxHash(null)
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
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 8 }}>链接已上链，仅领取后可见</p>
        {txHash && <p style={{ fontSize: 13, color: '#64748b', wordBreak: 'break-all' }}>交易: {txHash}</p>}
        <button onClick={resetForm} style={{ marginTop: 16, padding: '10px 24px', borderRadius: 8, border: 'none', background: '#3b82f6', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>再创建一个</button>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 480, margin: '0 auto' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>创建推广链接</h1>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            链接标识 <span style={{ fontWeight: 400, color: '#64748b' }}>短 ID，显示在列表和详情页</span>
          </label>
          <input required value={linkId} onChange={e => setLinkId(e.target.value)}
            placeholder="例如: openai-gift-001" style={inputStyle} />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            标题 <span style={{ fontWeight: 400, color: '#64748b' }}>公开显示</span>
          </label>
          <input required value={title} onChange={e => setTitle(e.target.value)}
            placeholder="例如: OpenAI $10 赠金邀请" style={inputStyle} />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            说明 <span style={{ fontWeight: 400, color: '#64748b' }}>详情页显示</span>
          </label>
          <textarea value={description} onChange={e => setDescription(e.target.value)}
            placeholder="使用条件、有效期等说明..." rows={3}
            style={{ ...inputStyle, resize: 'vertical' }} />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            实际链接 <span style={{ fontWeight: 400, color: '#ef4444' }}>仅领取后可见</span>
          </label>
          <input required value={actualLink} onChange={e => setActualLink(e.target.value)}
            placeholder="https://example.com/refer/abc123" style={inputStyle} />
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>真实推广链接/优惠码，上链但前端只在领取后显示</div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            每条返利 (USDC) <span style={{ fontWeight: 400, color: '#10b981' }}>发布者出钱</span>
          </label>
          <input required type="number" step="0.01" min="0" value={extraBonus}
            onChange={e => setExtraBonus(e.target.value)}
            placeholder="例如: 5" style={inputStyle} />
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>付款后领取者提交凭证，你审核结算后自动发放</div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>可领取次数</label>
          <input required type="number" min="1" value={maxClaims}
            onChange={e => setMaxClaims(e.target.value)} style={inputStyle} />
        </div>

        {error && <div style={{ padding: 12, background: '#fef2f2', borderRadius: 8, color: '#dc2626', fontSize: 14 }}>{error}</div>}

        {step === 'approve' ? (
          <div>
            <p style={{ fontSize: 14, color: '#64748b', marginBottom: 12 }}>
              请先授权合约使用 USDC ({extraBonus} × {maxClaims} = {parseFloat(extraBonus) * parseInt(maxClaims)} USDC)
            </p>
            {txHash && !approved ? <p style={{ fontSize: 13, color: '#f59e0b' }}>等待确认...</p>
              : approved ? (
                <div>
                  <p style={{ fontSize: 13, color: '#10b981', marginBottom: 8 }}>✅ 授权成功</p>
                  <button type="button" onClick={handleApproveDone} style={primaryBtnStyle}>继续创建</button>
                </div>
              ) : <p style={{ fontSize: 13, color: '#f59e0b' }}>请在钱包中确认...</p>}
          </div>
        ) : step === 'create' ? (
          <p style={{ fontSize: 14, color: '#f59e0b' }}>创建中...</p>
        ) : (
          <button type="submit" style={primaryBtnStyle}>创建链接</button>
        )}
      </form>
    </div>
  )
}

const inputStyle = {
  width: '100%', padding: '10px 14px', borderRadius: 8,
  border: '1px solid #e2e8f0', fontSize: 14, outline: 'none', boxSizing: 'border-box',
}
const primaryBtnStyle = {
  width: '100%', padding: '12px 24px', borderRadius: 8, border: 'none',
  background: '#3b82f6', color: '#fff', fontWeight: 600, fontSize: 15, cursor: 'pointer',
}
