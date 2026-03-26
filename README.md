# JellyTube

A Manifest V3 browser extension (Firefox + Chrome) that adds a download button to YouTube videos, queuing them for download on your [Jellyfin](https://jellyfin.org) server via the [FinTube](https://github.com/herring-swe/fintube) plugin.

# AI Disclosure
This repo was created more or less purely with AI. Use at your own risk. Deliberate on your own ethics. I was just not bothered to write something manually that I knew could be one-shotted.

Not tested with Firefox, but it should work in theory.

## Features

- Download button on YouTube watch pages (next to Like/Share)
- Download button on video cards across the home page, search results, and recommendations
- Popup with a manual download tab (paste any YouTube URL or video ID)
- Settings: server URL, credentials, target library, resolution, free format preference, creator subfolder, filename template
- Fire-and-forget — returns immediately without waiting for the download to complete

## Requirements

- Jellyfin server with the [FinTube plugin](https://github.com/herring-swe/fintube) installed
- Firefox 121+ or Chrome/Chromium (any recent version with MV3 support)

## Installation

### 1. Generate icons

Open `dev/generate-icons.html` in a browser and download the three PNG files into `icons/`:
- `icons/icon16.png`
- `icons/icon48.png`
- `icons/icon128.png`

### 2. Load the extension

**Firefox:**
1. Go to `about:debugging` → "This Firefox"
2. Click "Load Temporary Add-on"
3. Select `manifest.json`

**Chrome/Chromium:**
1. Go to `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `jellytube/` directory

### 3. Configure

Click the extension icon → **Settings** tab:

| Field | Description |
|---|---|
| Server URL | Your Jellyfin URL, e.g. `http://192.168.1.100:8096` (HTTP is fine for local servers) |
| Username / Password | Your Jellyfin credentials |
| Target Library Path | Server-side path passed to FinTube, e.g. `/mnt/media/Youtube` |
| Default Resolution | Max resolution to request (360p – 4K or best available) |
| Prefer free formats | Prefer WebM/Opus over MP4/AAC (`--prefer-free-formats` in yt-dlp) |
| Use creator as subfolder | Sets `targetfolder` to the channel name |
| Output filename template | yt-dlp output template, e.g. `%(title)s [%(id)s]` |

Click **Test Connection** to verify, then **Save Settings**.

## Usage

### On YouTube

A download button (↓) appears:
- In the Like/Share row on watch pages
- Next to the three-dots menu on video cards (home, search, recommendations)

Click it — the video is queued on the server and a toast notification confirms it.

### From the popup

Paste a YouTube URL or bare video ID into the **Download** tab and click **Download to Jellyfin**. The popup auto-fills the URL if you're already on a watch page.

## How it works

The extension authenticates with Jellyfin (`/Users/AuthenticateByName`) and caches the token. On download, it POSTs to `/fintube/submit_dl` with the video ID and your settings. The request is fire-and-forget — the connection is left open while FinTube runs yt-dlp on the server side, and any eventual response or timeout is ignored.

## File structure

```
jellytube/
├── manifest.json        Extension manifest (MV3, Firefox + Chrome)
├── background.js        Service worker: Jellyfin auth + API calls
├── content.js           YouTube button injection + SPA navigation
├── popup.html           Popup UI
├── popup.js             Popup logic
├── popup.css            Popup styles
├── icons/
│   ├── icon.svg         Source icon
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── dev/
    └── generate-icons.html   Browser utility to render SVG → PNG icons
```
