# SenseLearn — Re-attempt, Image Questions, and Engaging Results

This version keeps the existing Assessment Code + LRN login, bulk student import, timer, anti-cheating, automatic scoring, offline answering, and Google Sheets backend.

## New features

### Teacher-controlled re-attempt
- Open an assessment's **Results** page.
- Find the student's latest result.
- Press **Allow re-attempt**.
- The student enters the same Assessment Code and LRN again.
- Each click grants one additional submission.
- Every response is labeled Attempt 1, Attempt 2, and so on.

The `Reattempts` sheet records the allowance and the teacher who granted it.

### Images in questions and choices
- In the activity editor, press **Upload question image**.
- Each choice also has an **Image** button.
- Images are compressed in the browser before uploading.
- Apps Script saves them in a Google Drive folder named `SenseLearn Question Images - <Spreadsheet Name>`.
- The folder's images are shared as Anyone with the link so they can display in the student PWA.
- Offline download converts the assessment images into local data so they remain visible without internet.

Important: Some managed Google Workspace domains prohibit Anyone-with-link sharing. If image upload reports that restriction, the Workspace administrator must allow link sharing, or the backend must use a Google account that permits it.

### More engaging design
- Visual choice cards with optional images
- Improved question screen and progress display
- Celebratory student result page with performance feedback
- Teacher results dashboard with performance bands
- Student result cards with attempt number, time, security status, answers, and re-attempt controls

## Google Sheets changes

Run `setupApp()` once after replacing `Code.gs`. It adds missing sheets and columns without deleting existing records:

- New sheet: `Reattempts`
- `Questions`: `ImageURL`, `OptionImagesJSON`
- `Responses`: `AttemptNumber`
- `Attempts`: `AttemptNumber`

It also rebuilds attempt numbers and student progress for existing results.

## Update Google Apps Script

1. Back up the Google Sheet.
2. Open **Extensions → Apps Script**.
3. Replace the old `Code.gs` with `backend/Code.gs` from this package.
4. Save.
5. Select `setupApp` and press **Run** once.
6. Approve the new Google Drive permission requested for image uploads.
7. Open **Deploy → Manage deployments**.
8. Edit the existing Web app deployment.
9. Select **New version** and press **Deploy**.
10. Keep the existing `/exec` URL so the Vercel environment variable does not need to change.

## Update VS Code / GitHub / Vercel

Copy the files in this package over the files in the existing project. Keep the hidden `.git` folder.

Run:

```bash
git add .
git commit -m "Add reattempt image questions and engaging results"
git push
```

Vercel should deploy automatically. This package adds `api/image-proxy.js`; make sure the `api` folder is included in the GitHub commit.

When Vercel shows **Ready**:

1. Open the app online.
2. Refresh once.
3. Close the installed PWA.
4. Open it again to activate the new service worker.

## Recommended test

1. Create or edit a test assessment.
2. Add one question image and one choice image.
3. Publish the assessment.
4. Use a test student's Assessment Code + LRN.
5. Complete Attempt 1.
6. Open Results as the teacher and press **Allow re-attempt**.
7. Enter the same code and LRN again and complete Attempt 2.
8. Confirm both attempts appear in Results.
9. Download an image assessment offline and verify the images remain visible with Wi-Fi/data off.
