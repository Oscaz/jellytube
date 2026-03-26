// JellyTube - Background Service Worker
// Handles all Jellyfin API communication

const api = typeof browser !== 'undefined' ? browser : chrome;

const SETTINGS_KEYS = [
  'serverUrl', 'username', 'password', 'targetLibraryPath',
  'defaultResolution', 'preferFreeFormat', 'useCreatorFolder',
  'outputFilenameTemplate'
];

// --- Message Router ---

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch(err => sendResponse({ success: false, error: err.message }));
  return true; // Keep channel open for async response
});

async function handleMessage(message) {
  switch (message.type) {
    case 'DOWNLOAD':
      return await initiateDownload(message.payload);
    case 'TEST_CONNECTION':
      return await testConnection(message.payload);
    default:
      throw new Error(`Unknown message type: ${message.type}`);
  }
}

// --- Settings ---

async function getSettings() {
  return api.storage.local.get(SETTINGS_KEYS);
}

// --- Device ID ---

async function getOrCreateDeviceId() {
  const stored = await api.storage.local.get('deviceId');
  if (stored.deviceId) return stored.deviceId;
  const id = crypto.randomUUID();
  await api.storage.local.set({ deviceId: id });
  return id;
}

// --- Authentication ---

async function authenticate(settings) {
  const { serverUrl, username, password } = settings;
  if (!serverUrl || !username || !password) {
    throw new Error('Server URL, username, and password are required in settings.');
  }

  const deviceId = await getOrCreateDeviceId();

  const response = await fetch(`${serverUrl}/Users/AuthenticateByName`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `MediaBrowser Client="JellyTube", Device="Browser", DeviceId="${deviceId}", Version="1.0.0"`
    },
    body: JSON.stringify({ Username: username, Pw: password })
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Authentication failed (${response.status}): ${text || response.statusText}`);
  }

  const data = await response.json();
  const token = data.AccessToken;
  if (!token) throw new Error('No AccessToken in authentication response.');

  await api.storage.local.set({ accessToken: token, cachedServerUrl: serverUrl });
  return token;
}

async function getAccessToken(settings) {
  const stored = await api.storage.local.get(['accessToken', 'cachedServerUrl']);
  // Use cached token only if it's for the same server
  if (stored.accessToken && stored.cachedServerUrl === settings.serverUrl) {
    return stored.accessToken;
  }
  return await authenticate(settings);
}

// --- Download ---

async function initiateDownload(payload) {
  const settings = await getSettings();

  let token;
  try {
    token = await getAccessToken(settings);
  } catch (e) {
    // Token might be stale — clear and retry once
    await api.storage.local.remove('accessToken');
    token = await authenticate(settings);
  }

  const deviceId = await getOrCreateDeviceId();

  const body = JSON.stringify({
    ytid: payload.videoId,
    targetlibrary: settings.targetLibraryPath || '',
    targetfilename: settings.outputFilenameTemplate || '',
    targetfolder: payload.creatorFolder || '',
    videoresolution: settings.defaultResolution || '1080',
    audioonly: false,
    preferfreeformat: settings.preferFreeFormat || false,
    artist: '',
    album: '',
    title: '',
    track: 0
  });

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `MediaBrowser Client="Jellyfin Web", Device="Browser", DeviceId="${deviceId}", Version="10.10.7", Token="${token}"`
  };

  // Fire-and-forget: let the request hang until the server responds (or forever).
  // The server holds the connection open while yt-dlp runs — do NOT abort it.
  fetch(`${settings.serverUrl}/fintube/submit_dl`, {
    method: 'POST',
    headers,
    body
  }).catch(err => {
    console.warn('JellyTube: FinTube request ended with error (may be harmless):', err.message);
  });

  // Return immediately — don't wait for the download to finish
  return { success: true, message: 'Download queued on server' };
}

// --- Test Connection ---

async function testConnection(overrideSettings) {
  try {
    // Always force a fresh auth (don't use cache) for test
    await api.storage.local.remove('accessToken');
    await authenticate(overrideSettings);
    return { success: true, message: 'Connected successfully' };
  } catch (e) {
    return { success: false, error: e.message };
  }
}
