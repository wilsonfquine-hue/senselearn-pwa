SENSELEARN — ASSESSMENT CODE + LRN + BULK STUDENT IMPORT

NEW FEATURES
- Every assessment has its own editable Assessment Code.
- Student access uses Assessment Code + LRN.
- The student session is restricted to the assessment connected to the code.
- Admin can bulk import students from CSV or pasted Excel/Google Sheets rows.
- Required import columns: LRN, Full Name, Section. Status is optional.
- Existing Activity Type, timer, anti-cheating, offline mode, caching, and pagination remain.

UPDATE GOOGLE APPS SCRIPT
1. Back up the Google Sheet.
2. Replace Apps Script Code.gs with backend/Code.gs.
3. Save and run setupApp once.
4. Deploy > Manage deployments > Edit > New version > Deploy.
5. Keep the same /exec deployment URL.

UPDATE GITHUB / VERCEL
1. Replace the files in the existing VS Code project.
2. Do not delete the hidden .git folder.
3. Run:
   git add .
   git commit -m "Add assessment code LRN access and bulk student import"
   git push
4. Wait for the Vercel deployment to show Ready.
5. Open the app online and refresh once so the service worker updates.

BULK IMPORT FORMAT
LRN,Full Name,Section,Status
123456789012,Juan Dela Cruz,Grade 10-Rizal,Active

STUDENT ACCESS
1. Teacher publishes the assessment and gives the Assessment Code.
2. Student opens the app.
3. Student enters Assessment Code and LRN.
4. The correct assessment opens directly.

SECURITY
Assessment Code + LRN is convenient but weaker than a personal password. Keep LRNs private, use different assessment codes, and close assessments after use.
