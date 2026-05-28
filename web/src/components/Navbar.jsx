import { Link, useLocation } from 'react-router-dom'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { useTranslation } from 'react-i18next'
import { useAccount } from 'wagmi'

const LANGUAGES = [
  { code: 'zh', label: '中文' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'ru', label: 'Русский' },
  { code: 'ar', label: 'العربية' },
]

const SAFE_OWNER = '0xE938fC5ce47f0F8fFC753D69FA3C4b6806a68d73'

export default function Navbar() {
  const location = useLocation()
  const { t, i18n } = useTranslation()
  const { address } = useAccount()
  const currentLang = i18n.language?.slice(0, 2) || 'zh'
  const isAdmin = address?.toLowerCase() === SAFE_OWNER.toLowerCase()

  return (
    <nav style={{
      background: '#0f0f25',
      borderBottom: '1px solid rgba(83,216,251,0.1)',
      padding: '0 16px',
      position: 'sticky',
      top: 0,
      zIndex: 50,
      direction: currentLang === 'ar' ? 'rtl' : 'ltr',
    }}>
      <div style={{
        maxWidth: 1024,
        margin: '0 auto',
        display: 'flex',
        alignItems: 'center',
        height: 60,
        gap: 24,
      }}>
        <Link to="/" style={{
          fontSize: 20,
          fontWeight: 800,
          color: '#53d8fb',
          textDecoration: 'none',
        }}>
          LinkBazaar
        </Link>

        <div style={{ display: 'flex', gap: 4, flex: 1 }}>
          <Link
            to="/"
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              fontSize: 14,
              fontWeight: location.pathname === '/' ? 600 : 400,
              color: location.pathname === '/' ? '#53d8fb' : '#94a3b8',
              background: location.pathname === '/' ? 'rgba(83,216,251,0.1)' : 'transparent',
              textDecoration: 'none',
            }}
          >
            {t('nav.home')}
          </Link>
          <Link
            to="/explore"
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              fontSize: 14,
              fontWeight: location.pathname === '/explore' ? 600 : 400,
              color: location.pathname === '/explore' ? '#53d8fb' : '#94a3b8',
              background: location.pathname === '/explore' ? 'rgba(83,216,251,0.1)' : 'transparent',
              textDecoration: 'none',
            }}
          >
            {t('nav.market')}
          </Link>
          <Link
            to="/create"
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              fontSize: 14,
              fontWeight: location.pathname === '/create' ? 600 : 400,
              color: location.pathname === '/create' ? '#53d8fb' : '#94a3b8',
              background: location.pathname === '/create' ? 'rgba(83,216,251,0.1)' : 'transparent',
              textDecoration: 'none',
            }}
          >
            {t('nav.create')}
          </Link>
          <Link
            to="/dashboard"
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              fontSize: 14,
              fontWeight: location.pathname === '/dashboard' ? 600 : 400,
              color: location.pathname === '/dashboard' ? '#53d8fb' : '#94a3b8',
              background: location.pathname === '/dashboard' ? 'rgba(83,216,251,0.1)' : 'transparent',
              textDecoration: 'none',
            }}
          >
            {t('nav.dashboard')}
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                fontSize: 14,
                fontWeight: location.pathname === '/admin' ? 600 : 400,
                color: location.pathname === '/admin' ? '#53d8fb' : '#94a3b8',
                background: location.pathname === '/admin' ? 'rgba(83,216,251,0.1)' : 'transparent',
                textDecoration: 'none',
              }}
            >
              ⚙️
            </Link>
          )}
        </div>

        {/* 语言切换器 */}
        <div style={{ position: 'relative', marginRight: 12 }}>
          <select
            value={currentLang}
            onChange={e => i18n.changeLanguage(e.target.value)}
            style={{
              padding: '6px 10px',
              borderRadius: 6,
              border: '1px solid rgba(83,216,251,0.3)',
              background: 'rgba(83,216,251,0.08)',
              color: '#53d8fb',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            {LANGUAGES.map(lang => (
              <option key={lang.code} value={lang.code} style={{ color: '#0f172a', background: '#fff' }}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <ConnectButton
          accountStatus={{ smallScreen: 'avatar', largeScreen: 'full' }}
          showBalance={{ smallScreen: false, largeScreen: true }}
        />
      </div>
    </nav>
  )
}
