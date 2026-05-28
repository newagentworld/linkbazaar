import { useState, useEffect, useCallback } from 'react'
import { useAccount, useSignMessage, useSignTypedData, useWriteContract } from 'wagmi'
import { SAFE_ADDRESS, SAFE_ABI, CONTRACT_ADDRESS, CONTRACT_ABI } from '../contract'
import { API_BASE } from '../env'

// ── Admin function definitions ──────────────────────────────────────────────
const ADMIN_FUNCTIONS = [
  { name: 'pause', label: 'Pause Contract', params: [], icon: '⏸️' },
  { name: 'unpause', label: 'Unpause Contract', params: [], icon: '▶️' },
  { name: 'setPlatformFee', label: 'Set Platform Fee', params: [{ name: 'newFee', type: 'uint', placeholder: 'e.g. 50 (0.05%)' }], icon: '💰' },
  { name: 'setPlatformWallet', label: 'Set Platform Wallet', params: [{ name: 'newWallet', type: 'address', placeholder: '0x...' }], icon: '👛' },
  { name: 'setBoostPrice', label: 'Set Boost Price', params: [{ name: 'newPrice', type: 'uint', placeholder: 'USDC amount (6 decimals)' }], icon: '🚀' },
  { name: 'setFeatured', label: 'Set Listing Featured', params: [{ name: 'linkId', type: 'string', placeholder: 'link-id-xxx' }, { name: 'featured', type: 'bool' }], icon: '⭐' },
  { name: 'withdrawBoostRevenue', label: 'Withdraw Boost Revenue', params: [], icon: '💵' },
  { name: 'transferOwnership', label: 'Transfer Ownership', params: [{ name: 'newOwner', type: 'address', placeholder: '0x...' }], icon: '🔑' },
  { name: 'renounceOwnership', label: 'Renounce Ownership', params: [], icon: '⚠️' },
]

const OWNER_ADDRESS = '0xE938fC5ce47f0F8fFC753D69FA3C4b6806a68d73'

export default function AdminPage() {
  const { address, isConnected } = useAccount()
  const { signMessageAsync } = useSignMessage()
  const { signTypedDataAsync } = useSignTypedData()
  const { writeContractAsync } = useWriteContract()

  // Auth state
  const [token, setToken] = useState(() => localStorage.getItem('admin_token') || null)
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState(null)

  // Form state
  const [paramValues, setParamValues] = useState({})
  const [boolValues, setBoolValues] = useState({})
  const [actionLoading, setActionLoading] = useState(null)
  const [lastResult, setLastResult] = useState(null)
  const [lastError, setLastError] = useState(null)

  const isOwner = isConnected && address?.toLowerCase() === OWNER_ADDRESS.toLowerCase()

  // ── SIWE Login ────────────────────────────────────────────────────────────
  const handleLogin = useCallback(async () => {
    setAuthLoading(true)
    setAuthError(null)
    try {
      // 1. Get nonce
      const nonceResp = await fetch(`${API_BASE}/auth/nonce`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wallet: address }),
      })
      if (!nonceResp.ok) throw new Error('Failed to get nonce')
      const { message } = await nonceResp.json()

      // 2. Sign with MetaMask
      const signature = await signMessageAsync({ message })

      // 3. Verify + get JWT
      const verifyResp = await fetch(`${API_BASE}/auth/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wallet: address, message, signature }),
      })
      if (!verifyResp.ok) throw new Error('Signature verification failed')
      const { access_token } = await verifyResp.json()

      localStorage.setItem('admin_token', access_token)
      setToken(access_token)
    } catch (e) {
      if (e?.code !== 4001 && !e?.message?.includes('user rejected')) {
        setAuthError(e.message)
      }
    }
    setAuthLoading(false)
  }, [address, signMessageAsync])

  const handleLogout = () => {
    localStorage.removeItem('admin_token')
    setToken(null)
  }

  // ── Execute admin function via Safe ──────────────────────────────────────
  const executeAdmin = async (fnDef) => {
    const fname = fnDef.name
    setActionLoading(fname)
    setLastResult(null)
    setLastError(null)

    try {
      // Build args from form
      const args = fnDef.params.map(p => {
        if (p.type === 'bool') return boolValues[fname] ?? false
        const raw = paramValues[`${fname}_${p.name}`]
        return raw ?? ''
      })

      // 1. Build Safe tx via backend
      const resp = await fetch(`${API_BASE}/safe/build-tx`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ function_name: fname, args }),
      })
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ detail: resp.statusText }))
        throw new Error(err.detail || 'Failed to build Safe tx')
      }
      const { typed_data, exec_args } = await resp.json()

      // 2. Sign EIP-712 via MetaMask
      const signature = await signTypedDataAsync({
        domain: typed_data.domain,
        types: typed_data.types,
        primaryType: typed_data.primaryType,
        message: typed_data.message,
      })

      // 3. Call Safe.execTransaction
      exec_args[exec_args.length - 1] = signature
      const txHash = await writeContractAsync({
        address: SAFE_ADDRESS,
        abi: SAFE_ABI,
        functionName: 'execTransaction',
        args: exec_args,
      })

      setLastResult({ fn: fname, txHash })
    } catch (e) {
      if (e?.code !== 4001 && !e?.message?.includes('user rejected')) {
        setLastError({ fn: fname, message: e.shortMessage || e.message })
      }
    }
    setActionLoading(null)
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>⚙️ Admin Panel</h1>
      <p style={{ fontSize: 14, color: '#64748b', marginBottom: 24 }}>
        All admin operations go through Safe ({SAFE_ADDRESS.slice(0, 10)}...). Only the Safe owner ({OWNER_ADDRESS.slice(0, 10)}...) can execute.
      </p>

      {/* Auth */}
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: 20, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>Auth Status:</strong>{' '}
            {!isConnected ? (
              <span style={{ color: '#f59e0b' }}>Connect wallet first</span>
            ) : !isOwner ? (
              <span style={{ color: '#ef4444' }}>Wrong wallet — need {OWNER_ADDRESS.slice(0, 10)}...</span>
            ) : token ? (
              <span style={{ color: '#10b981' }}>✅ Logged in</span>
            ) : (
              <span style={{ color: '#f59e0b' }}>Not logged in</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {!token && isOwner && (
              <button onClick={handleLogin} disabled={authLoading}
                style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#3b82f6', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                {authLoading ? 'Signing...' : '🔑 Login (SIWE)'}
              </button>
            )}
            {token && (
              <button onClick={handleLogout}
                style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', fontSize: 14, cursor: 'pointer' }}>
                Logout
              </button>
            )}
          </div>
        </div>
        {authError && <p style={{ color: '#ef4444', fontSize: 13, marginTop: 8 }}>{authError}</p>}
      </div>

      {/* Function list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {ADMIN_FUNCTIONS.map(fnDef => {
          const isLoading = actionLoading === fnDef.name
          const hasResult = lastResult?.fn === fnDef.name
          const hasError = lastError?.fn === fnDef.name

          return (
            <div key={fnDef.name} style={{
              background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: 20,
              opacity: token ? 1 : 0.5,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 4px' }}>
                    {fnDef.icon} {fnDef.label}
                  </h3>
                  <code style={{ fontSize: 12, color: '#94a3b8' }}>{fnDef.name}(
                    {fnDef.params.map(p => p.name).join(', ')})</code>

                  {/* Input fields */}
                  {fnDef.params.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {fnDef.params.map(p => (
                        p.type === 'bool' ? (
                          <label key={p.name} style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input type="checkbox" checked={boolValues[fnDef.name] ?? false}
                              onChange={e => setBoolValues(v => ({ ...v, [fnDef.name]: e.target.checked }))} />
                            {p.name}
                          </label>
                        ) : (
                          <input key={p.name}
                            value={paramValues[`${fnDef.name}_${p.name}`] ?? ''}
                            onChange={e => setParamValues(v => ({ ...v, [`${fnDef.name}_${p.name}`]: e.target.value }))}
                            placeholder={p.placeholder || p.name}
                            style={{
                              padding: '8px 12px', borderRadius: 6, border: '1px solid #e2e8f0',
                              fontSize: 13, fontFamily: p.type === 'address' ? 'monospace' : 'inherit',
                            }} />
                        )
                      ))}
                    </div>
                  )}
                </div>

                <button onClick={() => executeAdmin(fnDef)}
                  disabled={!token || isLoading}
                  style={{
                    padding: '8px 20px', borderRadius: 8, border: 'none',
                    background: token ? '#3b82f6' : '#cbd5e1', color: '#fff',
                    fontSize: 14, fontWeight: 600, cursor: token ? 'pointer' : 'not-allowed',
                    opacity: isLoading ? 0.6 : 1, marginLeft: 16, whiteSpace: 'nowrap',
                  }}>
                  {isLoading ? 'Executing...' : 'Execute'}
                </button>
              </div>

              {hasResult && (
                <p style={{ fontSize: 13, color: '#10b981', marginTop: 8 }}>
                  ✅ Success: <code style={{ wordBreak: 'break-all' }}>{lastResult.txHash}</code>
                </p>
              )}
              {hasError && (
                <p style={{ fontSize: 13, color: '#ef4444', marginTop: 8 }}>
                  ❌ {lastError.message}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
