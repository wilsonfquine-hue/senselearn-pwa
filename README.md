# SenseLearn — Activity Types + Quick Student Login

This version adds:

- Activity type dropdown: **Quiz, Assignment, Summative, Activity, Exam**
- Student login using **School Code + Student ID Number**
- Admin setting to change the School Code
- Admin/Teacher login remains username + password
- Students no longer need a password
- Existing timer, anti-cheating, offline mode, caching, pagination, and Google Sheets storage remain

## Update Google Apps Script

1. Back up the current Google Sheet.
2. Replace Apps Script `Code.gs` with `backend/Code.gs`.
3. Save and run `setupApp()` once.
4. Deploy > Manage deployments > Edit > New version > Deploy.
5. Keep the same `/exec` deployment URL.

`setupApp()` adds:

- `Settings` sheet
- `ActivityType` column in `Forms`
- Default School Code: `SENSE2026`

## Update GitHub / Vercel

Replace the project files, then run:

```bash
git add .
git commit -m "Add activity types and quick student login"
git push
```

Vercel should deploy automatically. Open the app online once and refresh so the service worker updates.

## Change the School Code

Log in as Admin, then open:

`Settings > School Code`

Use 4–20 letters, numbers, or hyphens.

## Add a Student

Admin > Accounts > Add account:

- Full Name
- Role: Student
- Student ID
- Section
- Status: Active

No student password is required. The student signs in using the shared School Code and their own Student ID.

## Security note

School Code + Student ID is faster but less secure than an individual password or PIN. Keep Student IDs private and change the School Code when needed.
