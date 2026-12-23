import React, { useEffect, useState } from 'react'
import { glassyName, isThisComputer } from '../../lib/connection.js'
import { getBaseUrl } from '../../lib/auth.js'
import { getQueueLength } from '../hooks/useExtensionBridge.js'

/**
 * Shown over the normal popup when Glassy can't be reached. The person is still signed in and
 * can keep saving; the notice says what is wrong, what is waiting, and what will happen.
 */
export default function ConnectionNotice({ onCheckAgain, refreshOn }) {
  const [url, setUrl] = useState('')
  const [waiting, setWaiting] = useState(0)
  const [checking, setChecking] = useState(false)

  useEffect(() => { getBaseUrl().then(setUrl).catch(() => {}) }, [])
  useEffect(() => {
    getQueueLength().then((r) => setWaiting(r?.count || 0)).catch(() => {})
  }, [refreshOn])

  const local = isThisComputer(url)
  const saves = waiting === 0
    ? 'You can keep saving. Saves wait here and send when it answers.'
    : `${waiting === 1 ? '1 save is' : `${waiting} saves are`} waiting here and will send when it answers.`

  async function check() {
    setChecking(true)
    try { await onCheckAgain() } finally { setChecking(false) }
  }

  return (
    <div role="status" style={{
      display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', marginBottom: 12, borderRadius: 10,
      background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.28)',
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: '#fcd34d' }}>{glassyName(url)} isn’t answering</div>
        <div style={{ fontSize: 11.5, lineHeight: 1.5, color: 'rgba(255,255,255,0.72)', marginTop: 2 }}>
          {local ? 'It may be closed. ' : ''}{saves}
        </div>
      </div>
      <button type="button" onClick={check} disabled={checking} style={{
        flexShrink: 0, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 11.5, fontWeight: 600,
        background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.16)', color: 'rgba(255,255,255,0.88)',
      }}>
        {checking ? 'Checking…' : 'Check again'}
      </button>
    </div>
  )
}
