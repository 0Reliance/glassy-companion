// Extension constants
// The base URL is the primary Glassy instance.
// Users can override via extension settings (stored in chrome.storage.local).
export const DEFAULT_BASE_URL = 'https://app.glassy.fyi'

export const API_PATHS = {
  login: '/api/auth/login',
  // Second step for accounts with two-step sign-in: { mfaToken, code } → { token, user }.
  loginCode: '/api/auth/2fa-complete',
  // Swap a still-valid sign-in for a fresh one (glassy ≥ 2.65.29). Older servers answer 404.
  renewSession: '/api/auth/renew',
  me: '/api/ext/me',
  ping: '/api/ext/ping',
  calendarEvents: '/api/ext/calendar/events',
  collections: '/api/ext/collections',
  checkUrl: '/api/ext/check-url',
  bookmarks: '/api/ext/bookmarks',
  highlights: '/api/ext/bookmarks/:id/highlights',
  highlightsDelete: '/api/ext/highlights/:id',
  tags: '/api/ext/tags',
  documents: '/api/ext/documents',
  notes: '/api/ext/notes',
  // Search uses the Keep API surface which natively supports ?q= full-text search
  searchBookmarks: '/api/keep/bookmarks',
  captures: '/api/captures',
  captureRules: '/api/capture-rules',
  captureImage: '/api/ext/capture-image',
  items: '/api/items',
  // Knowledge Base — Second Brain search
  kbSearch: '/api/kb/query',
  kbStatus: '/api/kb/status',
  kbMcpToken: '/api/ext/mcp-token',
  // glassy-dash v2.40.0 agent-principal surfaces (both self-host only; the
  // capabilities manifest gates their use)
  mcpKeys: '/api/mcp-keys',
  notifications: '/api/notifications',
  // Public capability manifest — the single source of truth for what this instance
  // can do. Unauthenticated by design, so it can gate the login screen too.
  capabilities: '/api/capabilities',
  health: '/api/health',
  // Connect with Allow (lib/connect.js). Only where the manifest says browserConnect.
  connectRequests: '/api/connect/requests',
  connectToken: '/api/connect/browser/token',
  connectProve: '/api/connect/browser/prove',
  connectCurrent: '/api/connect/browser/current',
  // Obsidian vault — Phase A: Vault Browser (all routed through the server bridge)
  obsidianVault: '/api/obsidian/vault',
  obsidianVaultFile: '/api/obsidian/vault-file',
  obsidianRender: '/api/obsidian/render',
  obsidianOpen: '/api/obsidian/open',
  obsidianStatus: '/api/obsidian/status',
  // Obsidian daily note — Phase B: Quick Note + Daily Note
  obsidianDaily: '/api/obsidian/daily',
  obsidianDailyAppend: '/api/obsidian/daily/append',
  obsidianPush: '/api/obsidian/push',
  // Obsidian search + tags — Phase C/D
  obsidianSearch: '/api/obsidian/search',
  obsidianTags: '/api/obsidian/tags',
}

export const STORAGE_KEYS = {
  token: 'glassy_token',
  user: 'glassy_user',
  activeAccountId: 'glassy_active_account_id',
  baseUrl: 'glassy_base_url',
  settings: 'glassy_settings',
  offlineQueue: 'glassy_offline_queue',
  serverContract: 'glassy_server_contract',
  // Glassy Desktop at another address (lib/home.js)
  home: 'glassy_home',
  connection: 'glassy_connection',
}

export const DEFAULT_SETTINGS = {
  aiAutoTag: true,
  showQuickActions: true,
  defaultCollection: null,
  badgeCount: true,
  showNotifications: true,
  savedPageMark: false,
}

// Context menu IDs
export const CTX_SAVE_PAGE = 'glassy_save_page'
export const CTX_SAVE_LINK = 'glassy_save_link'
export const CTX_SAVE_SELECTION = 'glassy_save_selection'
export const CTX_SAVE_HIGHLIGHT = 'glassy_save_highlight'
export const CTX_QUICK_NOTE = 'glassy_quick_note'

// Alarm names
export const ALARM_OFFLINE_SYNC = 'glassy_offline_sync'


// Cache TTLs
export const COLLECTIONS_CACHE_TTL_MS = 5 * 60 * 1000  // 5 minutes
