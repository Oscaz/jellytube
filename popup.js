// JellyTube - Popup Script

const api = typeof browser !== 'undefined' ? browser : chrome;

// Maps HTML element IDs to storage keys and input types
const SETTING_FIELDS = [
  { id: 'server-url',         key: 'serverUrl',              type: 'text' },
  { id: 'username',           key: 'username',               type: 'text' },
  { id: 'password',           key: 'password',               type: 'text' },
  { id: 'library-path',       key: 'targetLibraryPath',      type: 'text' },
  { id: 'resolution',         key: 'defaultResolution',      type: 'select' },
  { id: 'prefer-free-format', key: 'preferFreeFormat',       type: 'checkbox' },
  { id: 'use-creator-folder', key: 'useCreatorFolder',       type: 'checkbox' },
  { id: 'filename-template',  key: 'outputFilenameTemplate', type: 'text' },
];

// --- Tab switching ---

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tabId = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach(b => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.hidden = true;
    });
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    const panel = document.getElementById(`tab-${tabId}`);
    panel.hidden = false;
  });
});

// --- Settings ---

async function loadSettings() {
  const keys = SETTING_FIELDS.map(f => f.key);
  const stored = await api.storage.local.get(keys);
  SETTING_FIELDS.forEach(({ id, key, type }) => {
    const el = document.getElementById(id);
    if (!el || stored[key] === undefined) return;
    if (type === 'checkbox') {
      el.checked = stored[key];
    } else {
      el.value = stored[key];
    }
  });
}

async function saveSettings() {
  const data = {};
  SETTING_FIELDS.forEach(({ id, key, type }) => {
    const el = document.getElementById(id);
    if (!el) return;
    data[key] = type === 'checkbox' ? el.checked : el.value.trim();
  });
  await api.storage.local.set(data);
  // Invalidate cached auth token whenever settings change
  await api.storage.local.remove('accessToken');
}

function readFormSettings() {
  const data = {};
  SETTING_FIELDS.forEach(({ id, key, type }) => {
    const el = document.getElementById(id);
    if (!el) return;
    data[key] = type === 'checkbox' ? el.checked : el.value.trim();
  });
  return data;
}

// --- Status messages ---

function showStatus(elementId, message, type = 'info') {
  const el = document.getElementById(elementId);
  el.textContent = message;
  el.className = `status-msg status-${type}`;
  if (type !== 'error') {
    setTimeout(() => {
      el.textContent = '';
      el.className = 'status-msg';
    }, 4000);
  }
}

// --- Settings tab buttons ---

document.getElementById('save-settings-btn').addEventListener('click', async () => {
  await saveSettings();
  showStatus('settings-status', 'Settings saved.', 'success');
});

document.getElementById('test-connection-btn').addEventListener('click', async () => {
  const btn = document.getElementById('test-connection-btn');
  btn.disabled = true;
  showStatus('settings-status', 'Testing connection…', 'info');

  try {
    const formSettings = readFormSettings();
    const response = await api.runtime.sendMessage({
      type: 'TEST_CONNECTION',
      payload: formSettings
    });
    showStatus(
      'settings-status',
      response.success ? 'Connection successful!' : `Failed: ${response.error}`,
      response.success ? 'success' : 'error'
    );
  } catch (e) {
    showStatus('settings-status', `Error: ${e.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
});

// --- Download tab ---

function extractVideoId(input) {
  input = input.trim();
  if (!input) return null;

  // Try as a URL
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      return url.searchParams.get('v');
    }
    if (host === 'youtu.be') {
      return url.pathname.slice(1).split('?')[0] || null;
    }
  } catch {
    // Not a URL — fall through to raw ID check
  }

  // Raw video ID: 11 alphanumeric chars (including - and _)
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) return input;

  return null;
}

document.getElementById('download-btn').addEventListener('click', async () => {
  const input = document.getElementById('video-url').value;
  const videoId = extractVideoId(input);

  if (!videoId) {
    showStatus('download-status', 'Invalid YouTube URL or video ID.', 'error');
    return;
  }

  const btn = document.getElementById('download-btn');
  btn.disabled = true;
  showStatus('download-status', 'Sending to Jellyfin…', 'info');

  try {
    const response = await api.runtime.sendMessage({
      type: 'DOWNLOAD',
      payload: { videoId, creatorFolder: '' }
    });
    showStatus(
      'download-status',
      response.success ? `Queued! (${videoId})` : `Error: ${response.error || 'Unknown error'}`,
      response.success ? 'success' : 'error'
    );
    if (response.success) {
      document.getElementById('video-url').value = '';
    }
  } catch (e) {
    showStatus('download-status', `Error: ${e.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
});

// Also allow pressing Enter in the URL input
document.getElementById('video-url').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('download-btn').click();
});

// --- Auto-prefill from active tab ---

async function tryPrefillFromActiveTab() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) return;
    const videoId = extractVideoId(tab.url);
    if (videoId) {
      document.getElementById('video-url').value = tab.url;
    }
  } catch {
    // Silently ignore — activeTab may not apply here
  }
}

// --- Init ---

loadSettings();
tryPrefillFromActiveTab();
