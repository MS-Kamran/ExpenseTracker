# Hishab — Personal Expense, Income & Wallet Tracker PWA

A zero-cost, mobile-first Personal Expense, Income & Payment Channel Tracker Progressive Web App backed by your Google Sheet via a headless Google Apps Script API.

## Project Structure

```text
expense-tracker/
├── backend/
│   └── Code.gs              # Google Apps Script REST API (doGet / doPost)
├── frontend/
│   ├── index.html           # Mobile-first PWA shell
│   ├── styles.css           # Strict monochrome design system (#000000 / #0E0E0E / #FFFFFF)
│   ├── app.js               # State, localStorage cache, optimistic UI, Chart.js, API client
│   ├── manifest.json        # Standalone PWA manifest
│   ├── sw.js                # Offline cache Service Worker
│   └── icons/               # Monochrome SVG app icons
└── README.md
```

---

## 1. Deploy the Google Sheets Backend (`Code.gs`)

1. Open your Google Sheet: [Expense Tracker Sheet](https://docs.google.com/spreadsheets/d/16BR17emwnQKL3Sc2_VYTUj8H4q942V0xc7_Z6hNFCVo/edit?usp=sharing).
2. In the top menu, click **Extensions → Apps Script**.
3. Delete any default code in `Code.gs`, paste the entire contents of `backend/Code.gs`, and click **Save** (`Ctrl+S` / `Cmd+S`).
4. Click **Deploy → New deployment**.
5. Click the gear icon next to *Select type* and choose **Web app**.
6. Configure the deployment:
   - **Description:** `Expense Tracker API v1`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
7. Click **Deploy**, authorize the requested Google Sheets permissions (if Google shows an unverified app warning, click **Advanced → Go to ... (unsafe) → Allow**), and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
8. Open `frontend/app.js` and paste that URL into `CONFIG.APPS_SCRIPT_URL` at the top of the file (you can also paste it directly inside the app by tapping the sync status pill).

> Note: `Code.gs` automatically creates or backfills the `Expenses` (with `Payment_Method`), `Income` (with `Payment_Method`), and `Savings` tabs on first request. If updating from an older version, re-deploy `Code.gs` as a **New deployment** (or **Manage deployments → Edit → New version**) in Google Apps Script.

---

## 2. Host `/frontend` for Free (2 Minutes)

### Option A: Cloudflare Pages (Fastest)
1. Go to [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Pages → Upload assets**.
2. Drag and drop the `frontend/` folder (containing `index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js`, and `icons/`).
3. Click **Deploy site** to get your live `https://<your-app>.pages.dev` URL.

### Option B: GitHub Pages
1. Push the `frontend/` folder contents to a GitHub repository (or put `frontend/` in a repo and enable Pages from `/frontend` or root).
2. Go to **Settings → Pages**, select the branch and folder, and click **Save**.
3. Open your live `https://<username>.github.io/<repo>/` URL.

---

## 3. Install on Your Phone Home Screen

### Android (Chrome)
1. Open your hosted URL in **Chrome**.
2. Tap the **⋮** menu (top right) → **Add to Home screen** / **Install app**.
3. Tap **Install**. The app launches full-screen with its monochrome icon.

### iPhone / iPad (Safari)
1. Open your hosted URL in **Safari**.
2. Tap the **Share** button (square with upward arrow).
3. Scroll down and tap **Add to Home Screen** → **Add**.
4. Open **Hishab** from your Home Screen to run it in standalone mode.
