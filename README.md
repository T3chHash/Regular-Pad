<p align="center"><img src="docs/regular-pad-logo.png" width="180" alt="Regular Pad"></p>

<h1 align="center">Regular Pad</h1>

<p align="center">
  <b>English</b> ·
  <a href="docs/README.fa.md">فارسی (Persian)</a>
</p>

<p align="center">
  <b>Turn your Android smartphone into a full-screen virtual Stream Deck &amp; live PC control panel.</b><br>
  Real-time system stats, Control Deck shortcuts, Discord &amp; OBS controls, media, soundboard, and automation over USB or Wi-Fi.<br>
  Windows (.NET 10) + Android 5+ · No cloud account required.
</p>

<p align="center">
  <a href="https://github.com/T3chHash/Regular-Pad/releases/latest"><b>Download Latest Release (.exe &amp; .apk)</b></a> ·
  <a href="#quick-start"><b>Quick Start</b></a> ·
  <a href="docs/README.fa.md"><b>راهنمای فارسی</b></a>
</p>

---

## What is Regular Pad?

**Regular Pad** pairs a lightweight **Windows Desktop Agent** (`Regular-Pad.exe`) with a full-screen **Android Controller App** (`Regular-Pad.apk`). Built on a battle-tested .NET 10 + native Android WebView architecture, it lets you design custom multi-page touch panels from your browser at `http://127.0.0.1:8765` and control your PC over a **USB cable (ADB reverse)** or **local Wi-Fi / Tailscale**.

### Core Capabilities

- **Virtual Stream Deck & Touch Controls (`Control Deck`)**:
  - Launch apps, open URLs, trigger Windows system actions (`Lock`, `Screen Off`, `Mute`), and send keyboard shortcuts or multi-step macros.
  - Per-application audio mixers, microphone mute/unmute, media playback controls, and OBS Studio / Discord integrations.
- **Live PC Monitoring**:
  - Real-time CPU, GPU, RAM, disk, network throughput, ping, and running process controls.
- **USB Wired & Wi-Fi / Tailscale Pairing**:
  - **USB Wired**: Plug in an Android phone with USB Debugging enabled; Regular Pad automatically creates an `adb reverse` tunnel and wakes the panel.
  - **Wi-Fi**: Pair with a QR code and 6-digit check code—no USB cable required.
- **Visual Panel Editor & Themes**:
  - Built-in 12×6 grid editor with live preview, 150+ widgets, 30+ page templates, custom icons, wallpapers, and dark charcoal + red/orange/yellow themes.
- **Multilingual UI (Including Persian / فارسی RTL)**:
  - Full English, Persian (`فارسی`, RTL), and 20+ additional interface languages.

---

## Quick Start

### 1. Download & Run the Windows Agent
1. Download **`Regular-Pad-v1.2.0.exe`** (or latest) from [**GitHub Releases**](https://github.com/T3chHash/Regular-Pad/releases/latest).
2. Run the `.exe`—Regular Pad sits in your Windows System Tray and opens its settings & panel editor at **`http://127.0.0.1:8765`**.

### 2. Install on Android
Choose either method:
- **Direct APK**: Download **`Regular-Pad-v1.2.0.apk`** from [**GitHub Releases**](https://github.com/T3chHash/Regular-Pad/releases/latest) and install it on your Android 5+ phone.
- **Auto-Install via USB**: Enable **Developer options → USB debugging**, plug your phone into your PC, open **`http://127.0.0.1:8765` → Settings → General → Phone connection**, and click **Install the phone app**.

> **Troubleshooting `App not installed as package conflicts with an existing package`**:
> If you previously installed an upstream PhoneBox APK or have a Dual Apps / Second Space copy, uninstall `PhoneBox` / `Regular Pad` from all users (or run `adb uninstall net.oxog.phonebox.deskpanel`) before installing `Regular-Pad-v1.2.0.apk`.

---

## Building from Source

- **Windows Agent (.NET 10 SDK)**:
  ```powershell
  dotnet publish agent/PhoneBox.Agent/PhoneBox.Agent.csproj -c Release -f net10.0-windows10.0.19041.0 -r win-x64 --self-contained true -p:PublishSingleFile=true -o release/win-agent
  ```
- **Android APK (JDK 17+ & Android SDK 35)**:
  ```powershell
  cd android
  .\gradlew.bat assembleRelease
  ```

---

## Acknowledgments & License

Regular Pad is built upon the open-source [PhoneBox](https://github.com/ersinkoc/phonebox) project (MIT License), customized with Regular Pad branding, fire identity, dark red/orange/yellow palette, Persian (`فارسی` RTL) localization, and direct `T3chHash/Regular-Pad` release integration. See [LICENSE](LICENSE).
