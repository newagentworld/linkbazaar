import { Link, useLocation } from 'react-router-dom'
import { ConnectButton } from '@rainbow-me/rainbowkit'

const navLinks = [
  { path: '/', label: '首页' },
  { path: '/explore', label: '探索' },
  { path: '/create', label: '发布' },
  { path: '/dashboard', label: '我的' },
]

export default function Navbar() {
  const location = useLocation()

  return (
    <nav style={{
      background: '#0f0f25',
      borderBottom: '1px solid rgba(83,216,251,0.1)',
      padding: '0 16px',
      position: 'sticky',
      top: 0,
      zIndex: 50,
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
          {navLinks.map(link => (
            <Link
              key={link.path}
              to={link.path}
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                fontSize: 14,
                fontWeight: location.pathname === link.path ? 600 : 400,
                color: location.pathname === link.path ? '#53d8fb' : '#94a3b8',
                background: location.pathname === link.path ? 'rgba(83,216,251,0.1)' : 'transparent',
                textDecoration: 'none',
                transition: 'all 0.15s',
              }}
            >
              {link.label}
            </Link>
          ))}
        </div>

        <ConnectButton
          accountStatus={{ smallScreen: 'avatar', largeScreen: 'full' }}
          showBalance={{ smallScreen: false, largeScreen: true }}
        />
      </div>
    </nav>
  )
}
