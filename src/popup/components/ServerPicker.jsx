import React, { useState } from 'react'
import { DEFAULT_BASE_URL } from '../../lib/constants.js'
import {
  CLEAR_BASE_URL, readServerInput, checkGlassyAt, addressProblem,
  needsLocalPermission, requestLocalPermission,
} from '../../lib/connection.js'
import { switchServer } from '../hooks/useExtensionBridge.js'

export const OWN_GLASSY_LESSON_URL = 'https://learn.glassy.fyi/lessons/companion/05-capture-with-glassy-desktop-or-your-own-glassy/'

const CHOICES = [
  { id: 'cloud', label: 'Glassy', detail: 'app.glassy.fyi, Free and Pro', url: DEFAULT_BASE_URL },
  { id: 'clear', label: 'Clear', detail: 'clear.glassy.fyi', url: CLEAR_BASE_URL },
  { id: 'own', label: 'Glassy Desktop or your own', detail: 'On this computer or your own server', url: null },
]

/** Choose which Glassy this browser saves to. Nothing changes until that Glassy answers. */
export default function ServerPicker({ current, found, onDone, onCancel }) {
  const start = CHOICES.find(c => c.url === current)?.id || 'own'
  const [choice, setChoice] = useState(start)
  const [address, setAddress] = useState(found || (start === 'own' ? current : ''))
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState('')
  const [askLocal, setAskLocal] = useState(null)

  async function use() {
    const url = choice === 'own' ? readServerInput(address) : CHOICES.find(c => c.id === choice).url
    setAskLocal(null)
    if (!url) { setProblem(addressProblem('unreadable')); return }
    setChecking(true)
    setProblem('')
    try {
      const found = await checkGlassyAt(url)
      if (!found.ok) {
        setProblem(addressProblem(found.reason, url))
        if (found.reason === 'no-answer' && await needsLocalPermission(url)) setAskLocal(url)
        return
      }
      const res = await switchServer(url)
      if (!res?.ok) { setProblem('Capture couldn’t save that address, so nothing changed. Try once more.'); return }
      onDone(url)
    } catch {
      setProblem('Capture couldn’t save that address, so nothing changed. Try once more.')
    } finally {
      setChecking(false)
    }
  }

  async function allowLocal() {
    if (await requestLocalPermission(askLocal)) await use()
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); use() }}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <legend style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.8)', padding: 0, marginBottom: 8 }}>
          Where is your Glassy?
        </legend>
        {CHOICES.map((c) => (
          <label
            key={c.id}
            style={{
              display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px', borderRadius: 8, cursor: 'pointer',
              background: choice === c.id ? 'rgba(99,102,241,0.14)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${choice === c.id ? 'rgba(129,140,248,0.55)' : 'rgba(255,255,255,0.09)'}`,
            }}
          >
            <input
              type="radio" name="glassy-place" value={c.id} checked={choice === c.id}
              onChange={() => { setChoice(c.id); setProblem(''); setAskLocal(null) }}
              style={{ accentColor: '#818cf8', margin: 0 }}
            />
            <span>
              <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.88)' }}>{c.label}</span>
              <span style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>{c.detail}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {choice === 'own' && (
        <div>
          <label htmlFor="companion-server" style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.7)', marginBottom: 5 }}>
            {found && address === found ? 'Capture found this address' : 'Its address, shown in Glassy under Apps'}
          </label>
          <input
            id="companion-server"
            className="glass-input"
            type="text"
            inputMode="url"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={problem ? 'companion-server-problem' : undefined}
            style={{ fontSize: 12, width: '100%', boxSizing: 'border-box' }}
          />
          <button type="button" onClick={() => chrome.tabs.create({ url: OWN_GLASSY_LESSON_URL })} style={linkStyle}>
            Show me how
          </button>
        </div>
      )}

      {problem && (
        <div id="companion-server-problem" role="alert" style={{ fontSize: 12, lineHeight: 1.5, color: '#fcd34d' }}>{problem}</div>
      )}
      {askLocal && (
        <button type="button" onClick={allowLocal} style={quietButton}>
          If Glassy is open, let Capture reach this computer
        </button>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={onCancel} style={{ ...quietButton, flex: 1 }}>Cancel</button>
        <button
          type="submit"
          disabled={checking || (choice === 'own' && !address.trim())}
          style={{ ...quietButton, flex: 1, background: 'rgba(99,102,241,0.25)', border: '1px solid rgba(129,140,248,0.5)', color: '#e0e7ff' }}
        >
          {checking ? 'Checking…' : 'Use this Glassy'}
        </button>
      </div>
    </form>
  )
}

const quietButton = {
  padding: '8px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600,
  background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.8)',
}
const linkStyle = {
  background: 'none', border: 'none', padding: '6px 0 0', cursor: 'pointer', fontSize: 11, color: '#a5b4fc', textDecoration: 'underline',
}
