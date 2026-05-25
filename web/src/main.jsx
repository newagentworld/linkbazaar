import React, { useState, useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { WagmiProvider, http } from 'wagmi'
import { base, baseSepolia } from 'wagmi/chains'
import { RainbowKitProvider, getDefaultConfig, lightTheme } from '@rainbow-me/rainbowkit'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import '@rainbow-me/rainbowkit/styles.css'
import App from './App'
import i18n from './i18n'
import './index.css'

const config = getDefaultConfig({
  appName: 'LinkBazaar',
  projectId: 'linkbazaar', // RainbowKit requires a WalletConnect project ID
  chains: [base, baseSepolia],
  transports: {
    [base.id]: http(),
    [baseSepolia.id]: http(),
  },
})

const queryClient = new QueryClient()

function RainbowKitWrapper({ children }) {
  const [locale, setLocale] = useState(() => i18n.language?.slice(0, 2) || 'en')

  useEffect(() => {
    const onChange = (lng) => setLocale(lng.slice(0, 2))
    i18n.on('languageChanged', onChange)
    return () => i18n.off('languageChanged', onChange)
  }, [])

  return (
    <RainbowKitProvider
      locale={locale}
      theme={lightTheme({
        accentColor: '#3b82f6',
        borderRadius: 'medium',
      })}
    >
      {children}
    </RainbowKitProvider>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitWrapper>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </RainbowKitWrapper>
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
)
