// JellyTube - Content Script
// Injects download buttons on YouTube watch pages and video cards

const api = typeof browser !== 'undefined' ? browser : chrome;

const WATCH_BTN_ID = 'jellytube-watch-btn';
const STYLES_ID = 'jellytube-styles';
const CARD_ATTR = 'data-jellytube-injected';

// --- Selectors ---

// Watch page: actions row containing Like/Share buttons
const WATCH_ACTIONS_SELECTORS = [
  '#actions-inner',
  '#top-level-buttons-computed',
  'ytd-watch-metadata #actions',
];

// Watch page: channel name
const CHANNEL_NAME_SELECTORS = [
  '#owner ytd-channel-name yt-formatted-string a',
  '#owner ytd-channel-name a',
  'ytd-video-owner-renderer ytd-channel-name #text a',
  'ytd-video-owner-renderer ytd-channel-name a',
  '#upload-info ytd-channel-name a',
  'ytd-channel-name yt-formatted-string a',
  'ytd-channel-name a',
  // Fallback: plain text node (no anchor) for rare channel layouts
  '#owner ytd-channel-name yt-formatted-string',
  'ytd-video-owner-renderer ytd-channel-name yt-formatted-string',
];

// Video card types to target on non-watch pages
const CARD_SELECTORS = [
  'ytd-rich-item-renderer',
  'ytd-video-renderer',
  'ytd-compact-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-playlist-video-renderer',
];

// Old-layout menu containers — insert our button BEFORE these
const OLD_CARD_MENU_CONTAINER_SELECTORS = [
  '#menu-container',
  'ytd-menu-renderer#menu',
  'ytd-menu-renderer',
];

// --- Utilities ---

function getWatchVideoId() {
  const params = new URLSearchParams(window.location.search);
  return params.get('v');
}

function isWatchPage() {
  return window.location.pathname === '/watch' && !!getWatchVideoId();
}

function getChannelNameFromWatch() {
  for (const sel of CHANNEL_NAME_SELECTORS) {
    const el = document.querySelector(sel);
    if (el && el.textContent.trim()) return el.textContent.trim();
  }
  return '';
}

function getVideoIdFromCard(card) {
  // New lockup layout (home page 2024+)
  const link = card.querySelector(
    'a.yt-lockup-view-model__content-image[href], a#thumbnail[href], a.ytd-thumbnail[href]'
  );
  if (!link) return null;
  try {
    const url = new URL(link.href, 'https://www.youtube.com');
    return url.searchParams.get('v');
  } catch {
    return null;
  }
}

function getChannelNameFromCard(card) {
  const sel = [
    // New lockup layout (home page 2024+) — channel link under metadata row
    '.yt-content-metadata-view-model__metadata-row a[href^="/@"]',
    '.yt-content-metadata-view-model__metadata-row a[href^="/channel/"]',
    '.yt-lockup-metadata-view-model a[href^="/@"]',
    // Old layout
    'ytd-channel-name a',
    '#channel-name a',
    '.ytd-channel-name a',
    'yt-formatted-string.ytd-channel-name',
  ];
  for (const s of sel) {
    const el = card.querySelector(s);
    if (el && el.textContent.trim()) return el.textContent.trim();
  }
  return '';
}

// --- Styles ---

function injectStyles() {
  if (document.getElementById(STYLES_ID)) return;
  const style = document.createElement('style');
  style.id = STYLES_ID;
  style.textContent = `
    /* Watch page button */
    #${WATCH_BTN_ID} {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: none;
      border: none;
      cursor: pointer;
      color: var(--yt-spec-text-secondary, #606060);
      font-size: 14px;
      font-family: Roboto, Arial, sans-serif;
      font-weight: 500;
      padding: 0 16px;
      height: 36px;
      border-radius: 18px;
      transition: background 0.15s, color 0.15s;
      white-space: nowrap;
    }
    #${WATCH_BTN_ID}:hover {
      background: var(--yt-spec-badge-chip-background, rgba(0,0,0,0.05));
      color: var(--yt-spec-text-primary, #0f0f0f);
    }
    #${WATCH_BTN_ID}:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    #${WATCH_BTN_ID}.jellytube-loading svg {
      animation: jellytube-spin 0.8s linear infinite;
    }

    /* Card button */
    .jellytube-card-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: none;
      border: none;
      cursor: pointer;
      color: var(--yt-spec-text-secondary, #606060);
      width: 36px;
      height: 36px;
      border-radius: 50%;
      padding: 0;
      flex-shrink: 0;
      transition: background 0.15s, color 0.15s;
      vertical-align: middle;
    }
    .jellytube-card-btn:hover {
      background: var(--yt-spec-badge-chip-background, rgba(0,0,0,0.05));
      color: var(--yt-spec-text-primary, #0f0f0f);
    }
    .jellytube-card-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .jellytube-card-btn.jellytube-loading svg {
      animation: jellytube-spin 0.8s linear infinite;
    }

    @keyframes jellytube-spin {
      to { transform: rotate(360deg); }
    }

    /* Toast */
    #jellytube-toast {
      position: fixed;
      bottom: 80px;
      left: 50%;
      transform: translateX(-50%) translateY(12px);
      background: #1a1a2e;
      color: #fff;
      padding: 10px 20px;
      border-radius: 8px;
      font-size: 14px;
      font-family: Roboto, Arial, sans-serif;
      z-index: 99999;
      opacity: 0;
      transition: opacity 0.25s, transform 0.25s;
      pointer-events: none;
      max-width: 320px;
      text-align: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    }
    #jellytube-toast.jellytube-toast-visible {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
    #jellytube-toast.jellytube-toast-error { background: #b71c1c; }
    #jellytube-toast.jellytube-toast-success { background: #1b5e20; }
  `;
  document.head.appendChild(style);
}

// SVG icon (down arrow into a tray)
function makeIcon(size = 20) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `
    <path d="M12 4v10.17l-3.88-3.88-1.41 1.42L12 17l5.29-5.29-1.41-1.42L13 14.17V4h-1z"/>
    <path d="M5 19h14v2H5v-2z"/>
  `;
  return svg;
}

// --- Toast ---

function showToast(message, type = 'success') {
  const existing = document.getElementById('jellytube-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'jellytube-toast';
  toast.className = `jellytube-toast-${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => toast.classList.add('jellytube-toast-visible'));
  });

  setTimeout(() => {
    toast.classList.remove('jellytube-toast-visible');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// --- Download trigger ---

async function triggerDownload(videoId, channelName, btn) {
  btn.disabled = true;
  btn.classList.add('jellytube-loading');

  try {
    const settings = await api.storage.local.get(['useCreatorFolder']);
    const creatorFolder = settings.useCreatorFolder ? (channelName || '') : '';

    const response = await api.runtime.sendMessage({
      type: 'DOWNLOAD',
      payload: { videoId, creatorFolder }
    });

    showToast(
      response.success ? `Queued: ${videoId}` : `Error: ${response.error || 'Unknown error'}`,
      response.success ? 'success' : 'error'
    );
  } catch (e) {
    showToast(`Error: ${e.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.classList.remove('jellytube-loading');
  }
}

// --- Watch page injection ---

function injectWatchButton() {
  if (!isWatchPage()) return;
  if (document.getElementById(WATCH_BTN_ID)) return;

  let actionsRow = null;
  for (const sel of WATCH_ACTIONS_SELECTORS) {
    actionsRow = document.querySelector(sel);
    if (actionsRow) break;
  }
  if (!actionsRow) return;

  const btn = document.createElement('button');
  btn.id = WATCH_BTN_ID;
  btn.title = 'Download to Jellyfin';
  btn.appendChild(makeIcon(20));

  const label = document.createElement('span');
  label.textContent = 'Jellyfin';
  btn.appendChild(label);

  btn.addEventListener('click', async () => {
    const videoId = getWatchVideoId();
    if (!videoId) return;
    const channelName = getChannelNameFromWatch();
    await triggerDownload(videoId, channelName, btn);
  });

  actionsRow.appendChild(btn);
}

function removeWatchButton() {
  const btn = document.getElementById(WATCH_BTN_ID);
  if (btn) btn.remove();
}

// --- Card injection ---

function injectCardButton(card) {
  if (card.hasAttribute(CARD_ATTR)) return;

  const videoId = getVideoIdFromCard(card);
  if (!videoId) return;

  // New lockup layout: the three-dots lives inside this div — append ours inside it too
  const lockupMenuDiv = card.querySelector('.yt-lockup-metadata-view-model__menu-button');

  // Old layout: find the menu container and insert before it
  let oldMenuContainer = null;
  if (!lockupMenuDiv) {
    for (const sel of OLD_CARD_MENU_CONTAINER_SELECTORS) {
      oldMenuContainer = card.querySelector(sel);
      if (oldMenuContainer) break;
    }
  }

  if (!lockupMenuDiv && !oldMenuContainer) return;

  card.setAttribute(CARD_ATTR, '1');

  const btn = document.createElement('button');
  btn.className = 'jellytube-card-btn';
  btn.title = 'Download to Jellyfin';
  btn.appendChild(makeIcon(18));

  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const channelName = getChannelNameFromCard(card);
    await triggerDownload(videoId, channelName, btn);
  });

  if (lockupMenuDiv) {
    // Insert inside the same div as the three-dots so they're always co-located
    lockupMenuDiv.insertBefore(btn, lockupMenuDiv.firstChild);
  } else {
    // Old layout: insert before the menu container
    oldMenuContainer.parentNode.insertBefore(btn, oldMenuContainer);
  }
}

function injectAllCardButtons() {
  for (const sel of CARD_SELECTORS) {
    document.querySelectorAll(`${sel}:not([${CARD_ATTR}])`).forEach(injectCardButton);
  }
}

// --- SPA navigation ---

window.addEventListener('yt-navigate-finish', () => {
  removeWatchButton();
  // Give YouTube time to render the new page
  setTimeout(() => {
    injectStyles();
    injectWatchButton();
    injectAllCardButtons();
  }, 600);
});

// --- MutationObserver (fallback + card detection) ---

let mutationTimer = null;
const observer = new MutationObserver(() => {
  clearTimeout(mutationTimer);
  mutationTimer = setTimeout(() => {
    injectStyles();
    if (isWatchPage() && !document.getElementById(WATCH_BTN_ID)) {
      injectWatchButton();
    }
    injectAllCardButtons();
  }, 300);
});

observer.observe(document.body, { childList: true, subtree: true });

// --- Initial run ---

injectStyles();
injectWatchButton();
injectAllCardButtons();
