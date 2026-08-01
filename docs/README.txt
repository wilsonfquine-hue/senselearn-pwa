SENSELEARN INSTALLABLE PWA
Google Sheets + Apps Script backend + Vercel frontend
No Firebase required

WHAT THIS VERSION DOES
- Installable on Android and iPhone Home Screen
- Opens the app shell even without internet after first successful online visit
- Student accounts, teacher accounts, and administrator account
- Checks assigned activities whenever the student opens or returns to the app online
- “Check new” button and NEW badges for newly published or updated activities
- Students can download an activity before going offline
- Offline answers, timer, and anti-cheating logs are stored on the same device
- Pending results synchronize to Google Sheets when internet returns
- Admin and teacher panels remain online

FILES
- Code.gs: Google Apps Script backend/API
- index.html: installable PWA frontend
- manifest.webmanifest: installation information
- sw.js: offline app-shell service worker
- api/apps-script.js: Vercel serverless proxy
- vercel.json: PWA headers
- icons/: app icons

PART 1 — UPDATE THE GOOGLE APPS SCRIPT BACKEND
1. Make a backup copy of the Google Sheet currently used by SenseLearn.
2. Open the Sheet, then Extensions > Apps Script.
3. Replace the old Code.gs with the Code.gs from this package.
4. Save the project.
5. Select setupApp and press Run once.
6. Approve the requested Google authorization.
7. Choose Deploy > Manage deployments.
8. Edit the existing web-app deployment, or create a new Web app deployment.
9. Use:
   Execute as: Me
   Who has access: Anyone
10. Choose New version, then Deploy.
11. Copy the deployment URL ending in /exec.

IMPORTANT:
Use the /exec deployment URL, not the /dev test URL.
Opening that URL should display “SenseLearn API is running.”

PART 2 — DEPLOY THE INSTALLABLE FRONTEND TO VERCEL
OPTION A: Vercel CLI
1. Extract this ZIP to a folder.
2. Open the folder in VS Code.
3. Open Terminal > New Terminal.
4. Run:
   npm install -g vercel
5. Run:
   vercel
6. Follow the prompts to create/link the project.
7. In the Vercel website, open the project:
   Settings > Environment Variables
8. Add this variable:
   Name: APPS_SCRIPT_URL
   Value: the Google Apps Script /exec URL copied in Part 1
9. Enable it for Production, Preview, and Development when available.
10. Redeploy after adding the variable:
    vercel --prod

OPTION B: GitHub + Vercel
1. Upload all files and folders in this package to a GitHub repository.
2. Import the repository into Vercel.
3. Do not select a framework; use Other when asked.
4. Leave the build command blank.
5. Add APPS_SCRIPT_URL under Project Settings > Environment Variables.
6. Redeploy the project.

PART 3 — TEST THE APP
1. Open the Vercel production URL.
2. Log in using the administrator account.
3. Confirm that Accounts and Activities load.
4. Log in using one student test account.
5. Publish an activity assigned to the student’s section.
6. Press Check new and confirm that the NEW badge appears.
7. Press Download offline.
8. Turn off mobile data/Wi-Fi.
9. Close and reopen the installed app.
10. Confirm that the dashboard and downloaded activity open offline.
11. Complete and submit the activity offline.
12. Turn internet back on and confirm that the result synchronizes.

HOW STUDENTS INSTALL IT
ANDROID / CHROME
1. Open the Vercel URL in Chrome.
2. Press Install SenseLearn, or use Chrome menu > Install app / Add to Home screen.
3. Open SenseLearn from the phone’s app screen.

IPHONE / IPAD / SAFARI
1. Open the Vercel URL in Safari.
2. Tap Share.
3. Tap Add to Home Screen.
4. Tap Add.

HOW NEW ACTIVITIES WORK
- The app requests the latest assigned activities when opened online.
- It also checks again when the student returns to the app after it has been in the background.
- The student can press Check new manually.
- A NEW badge appears for an activity the student has not opened, or an activity updated by the teacher.
- This version does not send push notifications while the app is closed.

OFFLINE REQUIREMENTS
- The student must log in online at least once on that phone/browser.
- Each activity must be downloaded before internet is lost.
- Do not use Incognito/Private Browsing.
- Do not clear website data before pending work is synchronized.
- The same student should use the same browser/device for offline work.

500-STUDENT USE
- The PWA app shell is served by Vercel, reducing repeated Apps Script page loading.
- Accounts and results still use Google Sheets/Apps Script.
- Ask students to log in/download by section or in small time groups rather than all 500 in the same second.
- Offline answering greatly reduces continuous server use.

SECURITY NOTES
- APPS_SCRIPT_URL stays in a Vercel server environment variable and is not written into the browser code.
- Passwords remain hashed in the Users sheet.
- The app uses session tokens after login.
- Browser anti-cheating can record common actions, but cannot prevent a student from using another device.

UPDATING THE APP LATER
1. Replace changed frontend files in the Vercel project.
2. Redeploy.
3. The service worker updates the app shell when students next open it online.
4. For Apps Script changes, create a New version under Manage deployments.

OFFICIAL REFERENCES
Google Apps Script Web Apps:
https://developers.google.com/apps-script/guides/web

Vercel Environment Variables:
https://vercel.com/docs/environment-variables/managing-environment-variables

Vercel CLI Deployment:
https://vercel.com/docs/cli/deploy
