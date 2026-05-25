import { useEffect, useRef } from 'react'

/**
 * 通用广告组件
 * @param {string} type - 广告类型 ('carbon', 'coinzilla', 'placeholder')
 * @param {string} slotId - 广告位 ID（由广告联盟提供）
 */
export default function AdComponent({ type = 'placeholder', slotId }) {
  const adRef = useRef(null)

  useEffect(() => {
    if (type === 'placeholder') return

    // 清空容器
    if (adRef.current) {
      adRef.current.innerHTML = ''
    }

    if (type === 'carbon') {
      // Carbon Ads 集成示例
      const script = document.createElement('script')
      script.src = `//cdn.carbonads.com/carbon.js?serve=${slotId}&placement=linkbazaar`
      script.id = '_carbonads_js'
      script.async = true
      adRef.current.appendChild(script)
    } 
    else if (type === 'coinzilla') {
      // Coinzilla 集成示例
      const script = document.createElement('script')
      script.innerHTML = `window.coinzilla_display = window.coinzilla_display || [];
      var c_display = {
        side: "center",
        container: "coinzilla-ad-${slotId}",
        max_width: "728",
        max_height: "90",
        p: "${slotId}"
      };
      window.coinzilla_display.push(c_display);`
      
      const mainScript = document.createElement('script')
      mainScript.src = "https://coinzilla.com/ads/display.js"
      mainScript.async = true
      
      adRef.current.appendChild(script)
      adRef.current.appendChild(mainScript)
    }
  }, [type, slotId])

  if (type === 'placeholder') {
    return (
      <div style={{
        width: '100%',
        minHeight: 100,
        background: '#f8fafc',
        borderRadius: 8,
        border: '1px dashed #cbd5e1',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        color: '#94a3b8',
        fontSize: 12,
        margin: '16px 0'
      }}>
        <div style={{ marginBottom: 4 }}>第三方广告位 (待对接)</div>
        <div style={{ fontSize: 10, opacity: 0.7 }}>申请广告联盟后在此处插入脚本</div>
      </div>
    )
  }

  return <div ref={adRef} id={type === 'coinzilla' ? `coinzilla-ad-${slotId}` : undefined} />
}
