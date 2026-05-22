import { Link, useLocation } from 'react-router-dom'
import { ConnectButton } from '@rainbow-me/rainbowkit'

const navLinks = [
  { path: '/', label: '首页' },
  { path: '/create', label: '创建链接' },
  { path: '/dashboard', label: '我的' },
]

export default function Navbar() {
  const location = useLocation()

  return (
    <nav style={{
      background: '#fff',
      borderBottom: '1px solid #e2e8f0',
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
          fontWeight: 700,
          color: '#1e293b',
          textDecoration: 'none',
        }}>
          LinkBazaar
        </Link>

        <div style={{ display: 'flex', gap: 8, flex: 1 }}>
          {navLinks.map(link => (
            <Link
              key={link.path}
              to={link.path}
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                fontSize: 14,
                fontWeight: location.pathname === link.path ? 600 : 400,
                color: location.pathname === link.path ? '#3b82f6' : '#64748b',
                background: location.pathname === link.path ? '#eff6ff' : 'transparent',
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
