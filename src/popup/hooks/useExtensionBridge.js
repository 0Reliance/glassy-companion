/**
 * Extension bridge — wraps chrome.runtime.sendMessage for clean async usage.
 */

function sendMessage(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError)
      resolve(response)
    })
  })
}

export function checkAuth() {
  return sendMessage({ type: 'CHECK_AUTH' })
}

export function getActiveTabMeta() {
  return sendMessage({ type: 'GET_ACTIVE_TAB_META' })
}

export function saveBookmark(payload) {
  return sendMessage({ type: 'SAVE_BOOKMARK', payload })
}

export function saveNote(payload) {
  return sendMessage({ type: 'SAVE_NOTE', payload })
}

export function saveAllTabs() {
  return sendMessage({ type: 'SAVE_ALL_TABS' })
}

export function searchBookmarks(query) {
  return sendMessage({ type: 'SEARCH_BOOKMARKS', query })
}

export function logout() {
  return sendMessage({ type: 'LOGOUT' })
}

/** Save to another Glassy from now on. Ends the sign-in here; waiting saves stay queued. */
export function switchServer(url) {
  return sendMessage({ type: 'SWITCH_SERVER', url })
}

/** Connect with Allow (lib/connect.js). Runs in the background; the popup only shows it. */
export function startConnect() {
  return sendMessage({ type: 'CONNECT_START' })
}

export function getConnectState() {
  return sendMessage({ type: 'CONNECT_STATUS' })
}

export function cancelConnect() {
  return sendMessage({ type: 'CONNECT_CANCEL' })
}

export function getQueueLength() {
  return sendMessage({ type: 'GET_QUEUE_LENGTH' })
}

export function checkDuplicateUrl(url) {
  return sendMessage({ type: 'CHECK_DUPLICATE_URL', url })
}

export function setActiveAccount(accountId) {
  return sendMessage({ type: 'SET_ACTIVE_ACCOUNT', accountId })
}

export function deleteCapture(id) {
  return sendMessage({ type: 'DELETE_CAPTURE', id })
}
