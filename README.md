# Regular Pad — Virtual Stream Deck & Remote PC Control Platform

**Regular Pad** turns any smartphone on your local Wi-Fi network into a low-latency, two-way virtual Stream Deck for Windows—with a full Electron desktop application, visual deck editor, soundboard, macro automation, two-way global hotkeys, OBS WebSocket v5 control, custom integrations, plugin architecture, and a configurable AI assistant.

---

## Key Features

- **Desktop App (`.exe`) + Mobile Web Controller**: Electron desktop application running a local Express + WebSocket + UDP discovery server on port `4747`. Connect any Android or iOS browser via QR code or manual LAN IP.
- **Visual Stream Deck Editor**:
  - Customizable grids (`3×3`, `4×4`, `5×5`, `3×5`, `4×6`, or custom dimensions up to `8×8`).
  - Drag-and-drop button swapping, multi-span resizing (`1×1`, `1×2`, `2×1`, `2×2`), custom icons, uploaded button images, custom accent & background colors.
  - Multiple pages, folders, and nested folders with breadcrumb navigation.
  - Single-click, double-click, and long-press multi-action stacks.
- **Profiles & Auto-Switching**: Create, rename, duplicate, delete, import/export JSON profiles, plus optional automatic switching based on the active foreground Windows process (e.g., `obs64.exe`, `Discord.exe`, `steam.exe`).
- **Two-Way Global Hotkey Sync**: Passive Windows `WH_KEYBOARD_LL` listener flashes and fires linked Stream Deck buttons without blocking normal keyboard input, with conflict detection and press/release options.
- **Soundboard**: Import MP3, WAV, and OGG clips, organize by category, adjust per-clip volume and loop, select Windows audio output device, and auto-detect virtual microphone drivers (VB-Cable / VoiceMeeter).
- **Visual Macro Builder**: Chain sequential actions, wait delays, and process-running conditions, and bind macros directly to Stream Deck buttons.
- **Integrations Center & Custom Platform Builder**: Built-in Windows, Discord, Spotify, OBS Studio (WebSocket v5), Steam, YouTube, Twitch, Chrome, and Edge integrations, plus a Custom Platform Builder for any app or API.
- **Plugin System**: Manifest-validated, permission-isolated plugins in `plugins/` (includes `plugins/system-stats`). See [docs/PLUGINS.md](docs/PLUGINS.md).
- **AI Assistant**: Supports Google Gemini API, local Ollama, and OpenAI-compatible endpoints with connection testing and persistent local chat history.
- **Localization & Themes**: English (LTR) and Persian (RTL), plus 3 dark themes (`Crimson Obsidian`, `Amber Forge`, `Midnight Ember`).

---

## Development Setup

```bash
npm install
npm run dev
```

- Desktop UI (Vite): `http://localhost:5173`
- Mobile Controller: `http://localhost:5173/mobile`
- Backend Server: `http://localhost:4747`

### Run Electron in Dev / Production Mode

```bash
npm run build
npm run electron:start
```

### Run Tests & Typecheck

```bash
npm run typecheck
npm test
```

### Build Windows `.exe`

```bash
npm run dist:win
```

Outputs are placed in `release/`:
- `Regular Pad Setup 1.0.0.exe` (Windows NSIS Installer)
- `Regular Pad 1.0.0.exe` (Standalone Portable `.exe`)

---

## Security Notes

- Mobile devices must pair using a 6-digit single-use code (or QR) to receive a device token.
- Unauthenticated LAN clients receive `401 Unauthorized` on protected endpoints and WebSockets.
- Each paired device has granular permissions (`Execute Actions`, `Edit Layout`, `System Power / Custom Commands`) and can be revoked immediately.
- Shell metacharacters are rejected in custom commands and application targets.
