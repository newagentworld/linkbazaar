import { useState } from 'react'
import { useAccount } from 'wagmi'
import { useWriteContract, useWaitForTransactionReceipt } from 'wagmi'
import { CONTRACT_ADDRESS, CONTRACT_ABI, USDC_ADDRESS, USDC_ABI } from '../contract'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { useTranslation } from 'react-i18next'
import '../i18n'

export default function CreateLink() {
  const { t } = useTranslation()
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
        setError(t('create.failed') + ': ' + (e.shortMessage || e.message))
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
      setError(t('create.failed') + ': ' + (e.shortMessage || e.message))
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
        <h2 style={{ marginBottom: 16 }}>{t('create.subtitle')}</h2>
        <ConnectButton />
      </div>
    )
  }

  if (step === 'done') {
    return (
      <div style={{ textAlign: 'center', marginTop: 80 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
        <h2>{t('create.success')}</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 8 }}>{t('create.actual_link_hint')}</p>
        {txHash && <p style={{ fontSize: 13, color: '#64748b', wordBreak: 'break-all' }}>{t('create.success')}: {txHash}</p>}
        <button onClick={resetForm} style={{ marginTop: 16, padding: '10px 24px', borderRadius: 8, border: 'none', background: '#3b82f6', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>{t('create.submit')}</button>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 480, margin: '0 auto' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('create.title')}</h1>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            {t('create.link_id')} <span style={{ fontWeight: 400, color: '#64748b' }}>{t('create.link_id_hint')}</span>
          </label>
          <input required value={linkId} onChange={e => setLinkId(e.target.value)}
            placeholder={t('create.link_id_placeholder')} style={inputStyle} />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            {t('create.title_field')} <span style={{ fontWeight: 400, color: '#64748b' }}>{t('create.title_hint')}</span>
          </label>
          <input required value={title} onChange={e => setTitle(e.target.value)}
            placeholder={t('create.title_placeholder')} style={inputStyle} />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            {t('create.description')} <span style={{ fontWeight: 400, color: '#64748b' }}>{t('create.description_hint')}</span>
          </label>
          <textarea value={description} onChange={e => setDescription(e.target.value)}
            placeholder={t('create.description_placeholder')} rows={3}
            style={{ ...inputStyle, resize: 'vertical' }} />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            {t('create.actual_link')} <span style={{ fontWeight: 400, color: '#ef4444' }}>{t('create.actual_link_hint')}</span>
          </label>
          <input required value={actualLink} onChange={e => setActualLink(e.target.value)}
            placeholder={t('create.actual_link_placeholder')} style={inputStyle} />
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{t('create.actual_link_hint')}</div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            {t('create.extra_bonus')} <span style={{ fontWeight: 400, color: '#10b981' }}>{t('create.extra_bonus_hint')}</span>
          </label>
          <input required type="number" step="0.01" min="0" value={extraBonus}
            onChange={e => setExtraBonus(e.target.value)}
            placeholder={t('create.extra_bonus')} style={inputStyle} />
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{t('create.extra_bonus_hint')}</div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{t('create.max_claims')}</label>
          <input required type="number" min="1" value={maxClaims}
            onChange={e => setMaxClaims(e.target.value)} style={inputStyle} />
        </div>

        {error && <div style={{ padding: 12, background: '#fef2f2', borderRadius: 8, color: '#dc2626', fontSize: 14 }}>{error}</div>}

        {step === 'approve' ? (
          <div>
            <p style={{ fontSize: 14, color: '#64748b', marginBottom: 12 }}>
              {t('create.approve_first')} ({extraBonus} × {maxClaims} = {parseFloat(extraBonus) * parseInt(maxClaims)} USDC)
            </p>
            {txHash && !approved ? <p style={{ fontSize: 13, color: '#f59e0b' }}>{t('create.submitting')}</p>
              : approved ? (
                <div>
                  <p style={{ fontSize: 13, color: '#10b981', marginBottom: 8 }}>✅ {t('create.success')}</p>
                  <button type="button" onClick={handleApproveDone} style={primaryBtnStyle}>{t('create.submit')}</button>
                </div>
              ) : <p style={{ fontSize: 13, color: '#f59e0b' }}>{t('create.submitting')}</p>}
          </div>
        ) : step === 'create' ? (
          <p style={{ fontSize: 14, color: '#f59e0b' }}>{t('create.submitting')}</p>
        ) : (
          <button type="submit" style={primaryBtnStyle}>{t('create.submit')}</button>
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
