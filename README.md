# Koma — Minimalist Self-Photobooth System

A local-first, minimalist, event-rental **Self-Photobooth** powered by a **Windows laptop** (Operator Hub), a **tablet/iPad** (Customer Kiosk over local Wi-Fi), a **universal camera setup** (DSLR USB / HDMI Capture Card / Webcam), and an **Epson L3256** printer.

---

## Quick Start (Windows)

1. Install **Node.js 22.13+ (or 24+)** and **pnpm** (`npm install -g pnpm`).
2. Double-click **`start-koma.bat`** (or run `pnpm install && pnpm build && pnpm start`).
3. Your laptop automatically opens the **Operator Dashboard** at `http://localhost:3000/operator`.
4. Connect your **iPad / Tablet** to the same Wi-Fi (or Windows Mobile Hotspot), go to **Hardware & Wi-Fi** in the Operator Dashboard, and scan the pairing QR code to open the **HTTPS Kiosk** (`https://<laptop-ip>:3443/kiosk`, required for the tablet's built-in camera).
   * *First visit on tablet:* Tap **Show Details → Visit this website** (iPad Safari) or **Advanced → Proceed** (Chrome) to trust your local Koma booth certificate.
   * *Tip for iPad:* In Safari, tap **Share → Add to Home Screen** and enable **Guided Access** so guests stay locked inside Koma.

---

## Hardware Setup

### 1. Universal Camera Support
Switch camera drivers anytime in **Operator → Hardware & Wi-Fi**:
* **DSLR USB (`digiCamControl`)** — *Best quality for Canon, Nikon & Sony*
  1. Install [digiCamControl](https://digicamcontrol.com/) on Windows.
  2. Enable its **Web Server** (`File → Settings → Webserver`, default port `5513`).
  3. Select **DSLR USB (digiCamControl)** in Koma.
* **HDMI Capture Card / Webcam (UVC)** — *Works with any camera*
  1. Install FFmpeg on Windows and ensure `ffmpeg` is on `PATH`.
  2. Connect your camera via an HDMI-to-USB capture card (or plug in a USB webcam).
  3. Select **HDMI Capture Card / Webcam (UVC)** in Koma.
* **Demo Mode** — Works offline with studio sample shots for designing templates and testing.

### 2. Epson L3256 Silent Borderless Printing
1. Open **Windows Settings → Printers & Scanners → EPSON L3256 Series → Printing Preferences**.
2. Set default preferences to:
   * **Document Size:** `4 × 6 in (4R)`
   * **Borderless:** `Checked (On)`
   * **Paper Type:** `Epson Photo Paper Glossy`
   * **Quality:** `High`
3. In Koma **Hardware & Wi-Fi**, select `EPSON L3256 Series` and keep **Auto-tile two 2×6 strips onto one 4R sheet** enabled so 2×6 photo strips print two-up on 4R paper ready to cut down the center.

---

## Project Structure
* `packages/shared` — Shared TypeScript types, filter definitions, and paper dimensions (`4R` 1200×1800 px, `2×6` 600×1800 px @ 300 DPI)
* `apps/server` — Node.js + Express + Socket.IO + SQLite (built-in `node:sqlite`) + `sharp` 300 DPI compositor + universal camera adapters + Windows silent printer
* `apps/web` — React + TypeScript + Tailwind CSS + `react-konva` Template Studio (`/kiosk` and `/operator`)
* `data/` — Local SQLite database (`koma.db`), uploaded PNG frame overlays, and per-event photo folders (`data/events/<event-slug>/`)
