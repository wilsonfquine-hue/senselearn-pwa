# SenseLearn Installable PWA — VS Code Structure

This version separates the frontend into HTML, CSS, and JavaScript files for easier editing in VS Code.

## Folder structure

```text
SenseLearn_Installable_PWA_Split/
├── index.html
├── css/
│   └── styles.css
├── js/
│   └── app.js
├── api/
│   └── apps-script.js
├── backend/
│   └── Code.gs
├── icons/
│   ├── icon-192.png
│   ├── icon-512.png
│   └── icon-maskable-512.png
├── manifest.webmanifest
├── sw.js
├── vercel.json
├── .gitignore
├── .vercelignore
└── docs/
    ├── README.txt
    └── DEPLOY_CHECKLIST.txt
```

## What goes where

- `index.html` — page structure only
- `css/styles.css` — colors, layout, mobile design
- `js/app.js` — login, dashboards, activities, offline storage, timer, anti-cheating, and sync
- `api/apps-script.js` — Vercel serverless proxy to Google Apps Script
- `backend/Code.gs` — paste this into Google Apps Script; `.vercelignore` prevents Vercel from publishing this folder
- `sw.js` — offline app-shell cache
- `manifest.webmanifest` — installation name, icon, and PWA settings

## Open in VS Code

1. Extract the ZIP.
2. In VS Code, choose **File > Open Folder**.
3. Select `SenseLearn_Installable_PWA_Split`.
4. Edit the files and save.
5. Upload or push the project folder to GitHub.
6. Import the GitHub repository into Vercel.
7. Set the Vercel environment variable `APPS_SCRIPT_URL` to your Apps Script `/exec` URL.

## Local preview

Do not double-click `index.html` using a `file://` address because the service worker and API routes need a web server. In the VS Code terminal, use one of these:

```bash
npx serve .
```

or install the **Live Server** extension and choose **Open with Live Server**. The backend login will work fully only after deployment to Vercel with `APPS_SCRIPT_URL` configured.

## Important

Whenever you change `sw.js`, update its cache version so installed phones receive the new files. This package already uses `senselearn-shell-v2`.
