import React, { useState, useCallback, useEffect, Suspense, lazy } from 'react'
import AppShell from './components/AppShell.jsx'
import LoginCard from './components/LoginCard.jsx'
import ConnectionNotice from './components/ConnectionNotice.jsx'
import Skeleton from './components/Skeleton.jsx'
import useAppState from './hooks/useAppState.js'
import useServerContract from './hooks/useServerContract.js'
import useNotifications from './hooks/useNotifications.js'
import { getBaseUrl } from '../lib/auth.js'

// ── Code-split views ─────────────────────────────────────────────────────────
// Each view is loaded on demand so the popup's main chunk stays small
// (Chrome Web Store requires all chunks under 200 KB). The lazy() calls
// produce separate chunks: SaveView, NoteView, SearchView, KbSearchView,
// SettingsView. KbSearchView was already in the 'kb-view' manual chunk.
const SaveView = lazy(() => import('./views/SaveView.jsx'))
const NoteView = lazy(() => import('./views/NoteView.jsx'))
const SearchView = lazy(() => import('./views/SearchView.jsx'))
const VaultBrowserView = lazy(() => import('./views/VaultBrowserView.jsx'))
const KbSearchView = lazy(() => import('./views/KbSearchView.jsx'))
const SettingsView = lazy(() => import('./views/SettingsView.jsx'))

// ── Root Popup component ──────────────────────────────────────────────────────

export default function Popup() {
  const {
    view, user, reachable, recheck, pageMeta, ruleDefaults, alreadySaved, saveStatus, errorMessage, lastCaptureId,
    pendingElement, pendingScreenshot,
    navigate, handleLoginSuccess,
    setSaving, setSaved, setDuplicate, setQueued, setError, resetSaveStatus, clearPending,
    setUser, setPageMeta, setLastCaptureId, setAlreadySaved,
  } = useAppState()

  const [showSettings, setShowSettings] = useState(false)

  // The client-side capability gate + the awareness-lane badge (self-host only: the
  // poller never fetches while the manifest says unavailable).
  const { contract, resolved: contractSettled } = useServerContract()
  const isAuthed = !['loading', 'login'].includes(view)

  // The same conjunction the dashboard uses: the instance must support the vault AND
  // the user must have turned it on. Gating on either alone is the defect class the
  // capability-split guard exists to prevent — capability-only shows the vault to a
  // self-host user who never enabled it; column-only shows it on cloud, where the
  // profile column can survive as 1 on an instance that can never serve the feature.
  const vaultAvailable = contract.vault.available && !!user?.obsidian_enabled

  const { unreadCount } = useNotifications({
    available: !!(isAuthed && contract.notifications.available),
  })

  // resolveInitialView() can land on 'vault' from a #vault hash or a session hint set
  // before the manifest arrived. Without this the popup renders a vault view with no
  // tab to leave it by. Wait for BOTH the contract and the user before deciding, or a
  // slow manifest redirects an appliance user away from a vault they do have.
  useEffect(() => {
    if (view !== 'vault') return
    if (!contractSettled || !user) return
    if (!vaultAvailable) navigate('save')
  }, [view, contractSettled, user, vaultAvailable, navigate])

  const handleOpenNotifications = useCallback(async () => {
    const baseUrl = await getBaseUrl()
    if (baseUrl) chrome.tabs.create({ url: `${baseUrl}/#/reviews` })
  }, [])

  const handleLogout = useCallback(() => {
    setShowSettings(false)
    setUser(null)
    setPageMeta(null)
    navigate('login')
  }, [navigate, setUser, setPageMeta])

  // Glassy Desktop at a new address: straight on to Allow there.
  const [connectNow, setConnectNow] = useState(false)
  const handleMoved = useCallback(() => {
    setConnectNow(true)
    handleLogout()
  }, [handleLogout])

  const handleSignedIn = useCallback((u) => {
    setConnectNow(false)
    handleLoginSuccess(u)
  }, [handleLoginSuccess])

  const toggleSettings = useCallback(() => {
    setShowSettings(s => !s)
  }, [])

  return (
    <AppShell
      activeView={view}
      onNavigate={navigate}
      user={isAuthed ? user : null}
      showSettings={showSettings}
      onToggleSettings={toggleSettings}
      unreadNotifications={unreadCount}
      onOpenNotifications={handleOpenNotifications}
      vaultAvailable={vaultAvailable}
    >
      {/* Settings overlay */}
      {showSettings && isAuthed && (
        <Suspense fallback={<Skeleton variant="settings" />}>
          <SettingsView
            user={user}
            onClose={() => setShowSettings(false)}
            onLogout={handleLogout}
          />
        </Suspense>
      )}

      {/* Main content — hidden when settings open */}
      {!showSettings && (
        <main style={{ padding: '12px 14px 14px' }}>
          {view === 'loading' && <LoadingView />}
          {isAuthed && !reachable && <ConnectionNotice onCheckAgain={recheck} onMoved={handleMoved} refreshOn={saveStatus} />}

          {view === 'login' && (
            <LoginCard onLoginSuccess={handleSignedIn} connectNow={connectNow} />
          )}

          {view === 'save' && (
            <Suspense fallback={<Skeleton variant="save" />}>
              <SaveView
                key={pageMeta?.url || 'no-page'}
                pageMeta={pageMeta}
                user={user}
                ruleDefaults={ruleDefaults}
                alreadySaved={alreadySaved}
                saveStatus={saveStatus}
                errorMessage={errorMessage}
                lastCaptureId={lastCaptureId}
                pendingElement={pendingElement}
                pendingScreenshot={pendingScreenshot}
                setSaving={setSaving}
                setSaved={setSaved}
                setDuplicate={setDuplicate}
                setQueued={setQueued}
                setError={setError}
                resetSaveStatus={resetSaveStatus}
                clearPending={clearPending}
                setLastCaptureId={setLastCaptureId}
                setAlreadySaved={setAlreadySaved}
              />
            </Suspense>
          )}

          {view === 'note' && (
            <Suspense fallback={<Skeleton variant="note" />}>
              <NoteView pageMeta={pageMeta} />
            </Suspense>
          )}

          {view === 'search' && (
            <Suspense fallback={<Skeleton variant="search" />}>
              <SearchView />
            </Suspense>
          )}

          {view === 'vault' && (
            <Suspense fallback={<Skeleton variant="vault" />}>
              <VaultBrowserView />
            </Suspense>
          )}

          {view === 'kb' && (
            <Suspense fallback={<Skeleton variant="kb" />}>
              <KbSearchView />
            </Suspense>
          )}
        </main>
      )}
    </AppShell>
  )
}

function LoadingView() {
  return (
    <div style={{ padding: '12px 14px 14px' }}>
      <Skeleton variant="save" />
    </div>
  )
}
