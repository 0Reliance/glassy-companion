import React from 'react'

const BASE_TABS = [
  { id: 'save', label: 'Save', icon: '🔖' },
  { id: 'note', label: 'Note', icon: '📝' },
  { id: 'search', label: 'Bookmarks', icon: '🔍' },
  { id: 'kb', label: 'Library', icon: '🧠' },
]

/**
 * The tab list as a function of what the instance can actually serve.
 *
 * The vault is an APPLIANCE capability: it needs the Obsidian bridge/plugin running on
 * the owner's own hardware, which a multi-tenant instance can never reach. This was a
 * hardcoded constant, so the tab rendered on cloud where every vault call must fail —
 * while the dashboard hid it correctly on the same rule (glassy-dash
 * src/components/Sidebar.jsx:136). Exported so the surface-gate guard can assert on it
 * without rendering.
 *
 * Defaults to hidden: a caller that forgets the prop fails closed.
 */
export function tabsFor({ vaultAvailable = false } = {}) {
  // Copy before splicing: mutating a module-level constant would add a second Vault tab
  // on every call after the first.
  const tabs = [...BASE_TABS]
  // Index 3 preserves the order users know: save, note, search, vault, kb.
  if (vaultAvailable) tabs.splice(3, 0, { id: 'vault', label: 'Vault', icon: '📁' })
  return tabs
}

export default function AppShell({ activeView, onNavigate, user, showSettings, onToggleSettings,
  unreadNotifications = 0, onOpenNotifications, vaultAvailable = false, children }) {
  const TABS = tabsFor({ vaultAvailable })
  // Layout concern, not availability: 'vault' stays listed so the tab bar renders
  // correctly during the one frame between a redirect and its effect committing.
  const isContentView = ['save', 'note', 'search', 'vault', 'kb'].includes(activeView)

  return (
    <div className="popup-root" style={{
      width: 'var(--popup-width, 380px)', fontFamily: "'Inter', sans-serif",
      background: '#08080c', color: 'rgba(255,255,255,0.95)', minHeight: 200,
      // 'clip', not 'hidden': hidden makes this box a scroll container of its own that never
      // scrolls, and the Save button's sticky footer then has nothing to stick to.
      position: 'relative', overflow: 'clip'
    }}>
      {/* Background radial glow */}
      <div style={{
        position: 'absolute', top: -100, right: -50, width: 200, height: 200,
        background: 'radial-gradient(circle, rgba(99,102,241,0.08) 0%, transparent 70%)',
        pointerEvents: 'none'
      }} />

      {/* Header */}
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 16px',
        background: 'rgba(255,255,255,0.02)',
        borderBottom: '1px solid rgba(255,255,255,0.05)',
        backdropFilter: 'blur(10px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <GlassyLogo />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontWeight: 800, fontSize: 13, letterSpacing: '-0.02em', color: '#fff', lineHeight: 1 }}>
              Glassy
            </span>
            <span style={{ fontSize: 9, fontWeight: 500, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Capture
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* The awareness lane in the browser (self-host only — the parent gates
              this on the capability manifest): one click opens the dashboard's
              Agent Review surface where notifications and agent questions live. */}
          {user && unreadNotifications > 0 && (
            <button
              data-testid="notifications-badge"
              onClick={onOpenNotifications}
              title={`${unreadNotifications} unread agent notification${unreadNotifications === 1 ? '' : 's'} — open Agent Review`}
              className="glass-card"
              style={{
                background: 'rgba(239,68,68,0.12)',
                borderColor: 'rgba(239,68,68,0.35)',
                padding: '6px 8px',
                color: '#fca5a5',
                cursor: 'pointer', fontSize: 12, lineHeight: 1,
              }}
            >
              🔔 {unreadNotifications}
            </button>
          )}
          {user && (
            <button
              onClick={onToggleSettings}
              title={showSettings ? 'Close settings' : 'Settings'}
              aria-label={showSettings ? 'Close settings' : 'Settings'}
              className="glass-card"
              style={{
                background: showSettings ? 'rgba(99,102,241,0.1)' : 'rgba(255,255,255,0.03)',
                borderColor: showSettings ? 'rgba(99,102,241,0.3)' : 'rgba(255,255,255,0.08)',
                padding: '6px 8px',
                color: showSettings ? '#818cf8' : 'rgba(255,255,255,0.4)',
                cursor: 'pointer', fontSize: 14, lineHeight: 1,
              }}
            >
              {showSettings ? '✕' : '⚙'}
            </button>
          )}
        </div>
      </header>

      {/* Tab bar */}
      {isContentView && !showSettings && (
        <nav style={{
          display: 'flex', gap: 4,
          padding: '8px 16px 0',
          background: 'rgba(255,255,255,0.01)',
        }}>
          {TABS.map(tab => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onNavigate(tab.id)}
                style={{
                  flex: 1,
                  padding: '10px 4px',
                  background: active ? 'rgba(255,255,255,0.04)' : 'transparent',
                  border: 'none',
                  borderRadius: '10px 10px 0 0',
                  color: active ? '#fff' : 'rgba(255,255,255,0.4)',
                  fontSize: 11, fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  position: 'relative'
                }}
              >
                <span style={{ fontSize: 14, opacity: active ? 1 : 0.6 }}>{tab.icon}</span>
                {tab.label}
                {active && (
                  <div style={{
                    position: 'absolute', bottom: 0, left: '20%', right: '20%',
                    height: 2, background: 'var(--accent)', borderRadius: '2px 2px 0 0',
                    boxShadow: '0 0 8px var(--accent)'
                  }} />
                )}
              </button>
            )
          })}
        </nav>
      )}

      {/* Main body wrapper */}
      <div style={{
        borderTop: isContentView && !showSettings ? '1px solid rgba(255,255,255,0.06)' : 'none',
      }}>
        {children}
      </div>
    </div>
  )
}

function GlassyLogo() {
  return (
    <svg width="24" height="24" viewBox="0 0 120 120" aria-label="Glassy" style={{ flexShrink: 0, borderRadius: 6 }}>
      <defs>
        <linearGradient id="gLogoTop" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a8b1ff" />
          <stop offset="100%" stopColor="#563b9e" />
        </linearGradient>
        <linearGradient id="gLogoLeft" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4df0ff" />
          <stop offset="100%" stopColor="#1b4b82" />
        </linearGradient>
        <linearGradient id="gLogoRight" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#d661ff" />
          <stop offset="100%" stopColor="#3a1d63" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="26" fill="#0c0c14" />
      <polygon points="60,20 95,40 60,60 25,40" fill="url(#gLogoTop)" opacity="0.95" />
      <polygon points="25,40 60,60 60,100 25,80" fill="url(#gLogoLeft)" opacity="0.95" />
      <polygon points="95,40 95,80 60,100 60,60" fill="url(#gLogoRight)" opacity="0.95" />
      <polyline points="25,40 60,60 95,40" fill="none" stroke="#fff" strokeWidth="1.5" strokeOpacity="0.6" />
      <line x1="60" y1="60" x2="60" y2="100" stroke="#fff" strokeWidth="1.5" strokeOpacity="0.6" />
    </svg>
  )
}
