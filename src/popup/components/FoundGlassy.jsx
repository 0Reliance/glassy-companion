import React, { useEffect, useState } from 'react'
import { findGlassy } from '../../lib/home.js'
import { glassyName } from '../../lib/connection.js'

/** A Glassy to use without typing its address: Glassy Desktop here, or the one in this tab. */
export function useFoundGlassy(current) {
  const [found, setFound] = useState(null)
  useEffect(() => {
    if (!current) return undefined
    let alive = true
    findGlassy(current).then((f) => { if (alive) setFound(f) }).catch(() => {})
    return () => { alive = false }
  }, [current])
  return found && found.baseUrl !== current ? found : null
}

export default function FoundGlassy({ found, note, onUse }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(false)
  const desktop = found.where === 'desktop'
  async function use() {
    setBusy(true)
    setProblem(false)
    try { await onUse(found.baseUrl) } catch { setProblem(true) } finally { setBusy(false) }
  }
  return (
    <div role="status" style={{
      display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', borderRadius: 12,
      background: 'rgba(45,212,191,0.09)', border: '1px solid rgba(45,212,191,0.35)',
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'rgba(255,255,255,0.92)' }}>
          {desktop ? 'Glassy Desktop is open on this computer' : `${glassyName(found.baseUrl)} is open in this tab`}
        </div>
        <div style={{ fontSize: 11.5, lineHeight: 1.5, color: problem ? '#fcd34d' : 'rgba(255,255,255,0.68)', marginTop: 2 }}>
          {problem ? 'Capture couldn’t switch to it, so nothing changed. Try once more.' : (note || 'Save to it from this browser.')}
        </div>
      </div>
      <button type="button" onClick={use} disabled={busy} style={{
        flexShrink: 0, padding: '8px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600,
        background: '#2dd4bf', border: 'none', color: '#04201d',
      }}>
        {busy ? 'Connecting…' : 'Connect'}
      </button>
    </div>
  )
}
