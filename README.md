# SenseLearn — Assessment Code + LRN + Bulk Student Import

This update keeps the installable PWA, Google Sheets/Apps Script backend, offline mode, timer, anti-cheating, multi-account roles, activity types, and fast-loading optimizations.

## New student access flow

Students no longer use the shared school code. To open an assessment, they enter:

1. **Assessment Code** — created by the teacher for that specific assessment.
2. **LRN** — the learner's registered LRN from the Users sheet.

The student session is limited to the assessment connected to that code. Admin and Teacher accounts still use username and password.

## Assessment code in the activity editor

When creating or editing an activity, use the **Assessment code** field.

- A six-character code is generated automatically.
- The teacher may replace it with a custom code.
- Allowed format: 4–20 letters, numbers, or hyphens.
- Codes are converted to uppercase.
- Duplicate codes are rejected.
- Existing activities receive codes when `setupApp()` is run.

The activity list shows the code and includes a **Copy code** button.

## Bulk import students

Log in as Administrator, then open:

`Accounts → Bulk import students`

You can:

- upload a CSV file;
- download the built-in CSV template; or
- copy rows from Excel/Google Sheets and paste them into the importer.

Required headers:

```csv
LRN,Full Name,Section,Status
123456789012,Juan Dela Cruz,Grade 10-Rizal,Active
```

`Status` is optional and defaults to `Active`.

The importer can process up to 1,000 rows at a time. Existing students with the same LRN can be updated instead of duplicated.

A copy of the template is included at:

`templates/Student_Import_Template.csv`

## Updating Google Apps Script

1. Back up the Google Sheet.
2. Open `backend/Code.gs` in VS Code.
3. Copy all of its contents.
4. Open the Sheet → **Extensions → Apps Script**.
5. Replace the old `Code.gs`.
6. Save.
7. Select `setupApp` and click **Run** once.
8. Approve permissions if requested.
9. Open **Deploy → Manage deployments → Edit**.
10. Select **New version**, then deploy.

Running `setupApp()` adds these columns without deleting existing data:

- `AssessmentCode` in Forms
- `AccessFormID` in Sessions

It also creates assessment codes for existing activities that do not yet have one.

## Updating GitHub and Vercel

Copy the updated project files into the existing local repository. Do not delete the hidden `.git` folder.

Run:

```bash
git add .
git commit -m "Add assessment code LRN access and bulk student import"
git push
```

Vercel should deploy automatically after the push. Open the app online once so the updated service worker can replace the old cached version.

## Test checklist

1. Create or edit an activity and note its assessment code.
2. Publish the activity.
3. Bulk import one test student with LRN, full name, and section.
4. Log out of the Admin account.
5. On the Student tab, enter the assessment code and test LRN.
6. Confirm that the correct assessment opens directly.
7. Test the timer, anti-cheating, submission, and results.
8. Test downloading and completing the assessment offline.

## Security note

Assessment Code + LRN is convenient, but it is weaker than an individual password. Keep LRNs private, use different codes for different assessments, and close the assessment after the testing period.
