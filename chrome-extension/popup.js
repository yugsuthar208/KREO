document.addEventListener('DOMContentLoaded', () => {
  const statusEl = document.getElementById('status')
  const statusText = document.getElementById('status-text')

  chrome.storage.local.get(['kreoConnected'], (data) => {
    if (data && data.kreoConnected) {
      statusEl.className = 'status-badge'
      statusText.textContent = 'CONNECTED TO KREO'
    } else {
      statusEl.className = 'status-badge disconnected'
      statusText.textContent = 'WAITING FOR KREO...'
    }
  })
})
