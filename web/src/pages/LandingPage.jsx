import { Link } from 'react-router-dom'
import { useAccount } from 'wagmi'
import { useTranslation, Trans } from 'react-i18next'

export default function LandingPage() {
  const { isConnected } = useAccount()
  const { t } = useTranslation()

  return (
    <div>
      {/* ── Hero ── */}
      <section style={{
        textAlign: 'center',
        padding: '80px 16px 60px',
        background: 'linear-gradient(135deg, #0a0a1a 0%, #1a1040 50%, #0a0a2a 100%)',
        borderRadius: 16,
        marginBottom: 48,
        border: '1px solid rgba(83, 216, 251, 0.15)',
        position: 'relative',
        overflow: 'hidden',
      }}>
        <div style={{
          position: 'absolute', top: -60, right: -60, width: 200, height: 200,
          background: 'radial-gradient(circle, rgba(233,69,96,0.15) 0%, transparent 70%)',
          borderRadius: '50%',
        }} />
        <div style={{
          position: 'absolute', bottom: -80, left: -40, width: 250, height: 250,
          background: 'radial-gradient(circle, rgba(83,216,251,0.1) 0%, transparent 70%)',
          borderRadius: '50%',
        }} />

        <div style={{ position: 'relative', zIndex: 1 }}>
          <h1 style={{
            fontSize: 42, fontWeight: 800, marginBottom: 16,
            background: 'linear-gradient(135deg, #53d8fb, #e94560)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}>
            {t('landing.hero_title')}
          </h1>
          <p style={{
            fontSize: 18, color: '#94a3b8', maxWidth: 540,
            margin: '0 auto 32px', lineHeight: 1.6,
          }}>
            {t('landing.hero_subtitle')}
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link
              to="/explore"
              style={{
                padding: '12px 32px', borderRadius: 10, border: 'none',
                background: 'linear-gradient(135deg, #53d8fb, #3b82f6)',
                color: '#fff', fontWeight: 700, fontSize: 16,
                textDecoration: 'none', cursor: 'pointer',
                boxShadow: '0 4px 20px rgba(59,130,246,0.3)',
              }}
            >
              {t('landing.cta_explore')}
            </Link>
            {isConnected ? (
              <Link
                to="/create"
                style={{
                  padding: '12px 32px', borderRadius: 10, border: '1px solid rgba(83,216,251,0.3)',
                  background: 'transparent', color: '#53d8fb', fontWeight: 600, fontSize: 16,
                  textDecoration: 'none', cursor: 'pointer',
                }}
              >
                {t('landing.cta_create')}
              </Link>
            ) : (
              <span style={{
                padding: '12px 32px', borderRadius: 10, border: '1px solid rgba(148,163,184,0.3)',
                background: 'transparent', color: '#94a3b8', fontWeight: 600, fontSize: 16,
              }}>
                {t('landing.cta_create')}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* ── 产品简介 ── */}
      <section style={{ marginBottom: 48 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 16, color: '#53d8fb' }}>
          {t('landing.feature_c2c')}
        </h2>
        <p style={{ color: '#94a3b8', lineHeight: 1.7, fontSize: 15, maxWidth: 640 }}>
          <Trans i18nKey="landing.feature_c2c_desc">
            LinkBazaar 是一个<strong style={{ color: '#eee' }}>C2C 推广链接集市</strong>。
            你有某个产品的优惠链接、邀请码、推广链接？发布到这里，设置返利金额。
            其他人通过你的链接注册/购买后，你赚推广佣金，他们拿返利。
          </Trans>
        </p>
        <p style={{ color: '#94a3b8', lineHeight: 1.7, fontSize: 15, marginTop: 12, maxWidth: 640 }}>
          <Trans i18nKey="landing.feature_fee">
            不同于传统返利平台抽走大部分佣金，LinkBazaar 只有<strong style={{ color: '#eee' }}>5% 平台费</strong>，
            剩下的全部在发布者和领取者之间分配。所有资金在链上托管，没人能卷款跑路。
          </Trans>
        </p>
      </section>

      {/* ── 适用场景 ── */}
      <section style={{ marginBottom: 48 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 20, color: '#53d8fb' }}>
          {t('landing.scenario_title')}
        </h2>
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: 16,
        }}>
          {[
            { emoji: '🤖', title: t('landing.scenario_1_title'), desc: t('landing.scenario_1_desc') },
            { emoji: '☁️', title: t('landing.scenario_2_title'), desc: t('landing.scenario_2_desc') },
            { emoji: '🔗', title: t('landing.scenario_3_title'), desc: t('landing.scenario_3_desc') },
            { emoji: '📦', title: t('landing.scenario_4_title'), desc: t('landing.scenario_4_desc') },
            { emoji: '🎮', title: t('landing.scenario_5_title'), desc: t('landing.scenario_5_desc') },
            { emoji: '💳', title: t('landing.scenario_6_title'), desc: t('landing.scenario_6_desc') },
          ].map((item, i) => (
            <div key={i} style={{
              background: '#111128', borderRadius: 12, padding: 20,
              border: '1px solid rgba(83,216,251,0.08)',
              transition: 'border-color 0.2s, transform 0.2s',
            }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(83,216,251,0.3)'; e.currentTarget.style.transform = 'translateY(-2px)' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(83,216,251,0.08)'; e.currentTarget.style.transform = 'translateY(0)' }}
            >
              <div style={{ fontSize: 28, marginBottom: 8 }}>{item.emoji}</div>
              <div style={{ fontWeight: 600, color: '#e2e8f0', marginBottom: 4, fontSize: 15 }}>
                {item.title}
              </div>
              <div style={{ color: '#64748b', fontSize: 13, lineHeight: 1.5 }}>
                {item.desc}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── 怎么玩 ── */}
      <section style={{ marginBottom: 48 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 20, color: '#53d8fb' }}>
          {t('landing.how_title')}
        </h2>
        <div style={{
          display: 'flex', gap: 24, flexWrap: 'wrap',
          justifyContent: 'center',
        }}>
          {[
            { step: '01', title: t('landing.how_step1'), desc: t('landing.how_step1_desc') },
            { step: '02', title: t('landing.how_step2'), desc: t('landing.how_step2_desc') },
            { step: '03', title: t('landing.how_step3'), desc: t('landing.how_step3_desc') },
          ].map((item, i) => (
            <div key={i} style={{
              flex: '1 0 220px', maxWidth: 300,
              background: '#111128', borderRadius: 14, padding: 28,
              border: '1px solid rgba(83,216,251,0.08)',
              textAlign: 'center',
            }}>
              <div style={{
                width: 48, height: 48, borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(83,216,251,0.2), rgba(233,69,96,0.2))',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 16px', fontSize: 18, fontWeight: 800, color: '#53d8fb',
              }}>
                {item.step}
              </div>
              <div style={{ fontWeight: 700, color: '#e2e8f0', marginBottom: 8, fontSize: 16 }}>
                {item.title}
              </div>
              <div style={{ color: '#64748b', fontSize: 13, lineHeight: 1.5 }}>
                {item.desc}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── 为什么用链上 ── */}
      <section style={{
        background: '#111128', borderRadius: 14, padding: '32px 24px', marginBottom: 48,
        border: '1px solid rgba(83,216,251,0.08)',
      }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 20, color: '#53d8fb' }}>
          {t('landing.feature_title')}
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {[
            { emoji: '🔒', title: t('landing.feature_chain_1_title'), desc: t('landing.feature_chain_1_desc') },
            { emoji: '📊', title: t('landing.feature_chain_2_title'), desc: t('landing.feature_chain_2_desc') },
            { emoji: '💸', title: t('landing.feature_chain_3_title'), desc: t('landing.feature_chain_3_desc') },
            { emoji: '🌐', title: t('landing.feature_chain_4_title'), desc: t('landing.feature_chain_4_desc') },
          ].map((item, i) => (
            <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 24, flexShrink: 0 }}>{item.emoji}</span>
              <div>
                <div style={{ fontWeight: 600, color: '#e2e8f0', marginBottom: 2, fontSize: 14 }}>
                  {item.title}
                </div>
                <div style={{ color: '#64748b', fontSize: 13, lineHeight: 1.5 }}>
                  {item.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── 行动号召 ── */}
      <section style={{ textAlign: 'center', padding: '24px 0 48px' }}>
        <p style={{ color: '#94a3b8', marginBottom: 20, fontSize: 15 }}>
          {t('landing.footer')}
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link
            to="/explore"
            style={{
              padding: '12px 32px', borderRadius: 10, border: 'none',
              background: 'linear-gradient(135deg, #53d8fb, #3b82f6)',
              color: '#fff', fontWeight: 700, fontSize: 16,
              textDecoration: 'none',
              boxShadow: '0 4px 20px rgba(59,130,246,0.3)',
            }}
          >
            {t('landing.cta_explore')}
          </Link>
          {isConnected && (
            <Link
              to="/create"
              style={{
                padding: '12px 32px', borderRadius: 10, border: '1px solid rgba(233,69,96,0.4)',
                background: 'transparent', color: '#e94560', fontWeight: 600, fontSize: 16,
                textDecoration: 'none',
              }}
            >
              {t('landing.cta_create')}
            </Link>
          )}
        </div>
      </section>
    </div>
  )
}
