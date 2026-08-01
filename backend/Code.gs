const APP = {
  name: 'SenseLearn Classroom',
  sessionHours: 12,
  authCacheSeconds: 300,
  dataCacheSeconds: 300,
  formCacheSeconds: 600,
  lastSeenWriteMinutes: 10,
  offlinePackageDays: 7,
  sheets: {
    users: 'Users',
    sessions: 'Sessions',
    forms: 'Forms',
    questions: 'Questions',
    responses: 'Responses',
    attempts: 'Attempts',
    formStats: 'FormStats',
    studentProgress: 'StudentProgress',
    settings: 'Settings',
    reattempts: 'Reattempts'
  },
  headers: {
    Users: [
      'UserID', 'Username', 'PasswordHash', 'PasswordSalt', 'FullName', 'Role',
      'StudentID', 'Section', 'Status', 'CreatedAt', 'UpdatedAt', 'LastLogin',
      'MustChangePassword'
    ],
    Sessions: [
      'SessionTokenHash', 'UserID', 'Username', 'Role', 'CreatedAt',
      'ExpiresAt', 'LastSeenAt', 'Status', 'AccessFormID'
    ],
    Forms: [
      'FormID', 'Title', 'Description', 'IsQuiz', 'Status',
      'LimitOneResponse', 'ShowScore', 'CreatedAt', 'UpdatedAt',
      'Subject', 'EstimatedMinutes', 'Accent', 'Icon',
      'TimeLimitMinutes', 'AntiCheatEnabled', 'MaxViolations', 'RequireFullscreen',
      'OwnerUserID', 'OwnerName', 'TargetSections', 'QuestionCount', 'ActivityType',
      'AssessmentCode'
    ],
    Questions: [
      'FormID', 'QuestionID', 'Order', 'Type', 'Question',
      'Required', 'OptionsJSON', 'AnswerJSON', 'Points', 'ImageURL', 'OptionImagesJSON'
    ],
    Responses: [
      'Timestamp', 'FormID', 'ResponseID', 'StudentID', 'StudentName',
      'Section', 'Score', 'TotalPoints', 'AnswersJSON',
      'Percentage', 'DurationSeconds', 'AttemptToken', 'ViolationCount',
      'ViolationDetailsJSON', 'AutoSubmitted', 'SubmissionReason',
      'SubmittedByUserID', 'ClientSubmissionID', 'OfflineMode',
      'OfflineQueuedAt', 'SyncedAt', 'AttemptNumber'
    ],
    Attempts: [
      'AttemptToken', 'FormID', 'StudentID', 'StudentName', 'Section',
      'StartedAt', 'DeadlineAt', 'Status', 'SubmittedAt', 'UserID',
      'PreparedAt', 'PermitExpiresAt', 'OfflineStartedAt', 'Mode', 'AttemptNumber'
    ],
    FormStats: [
      'FormID', 'ResponseCount', 'ScoredCount', 'PercentageSum',
      'AveragePercentage', 'HighestPercentage', 'LowestPercentage',
      'DurationSum', 'AverageDurationSeconds', 'LastResponseAt'
    ],
    StudentProgress: [
      'UserID', 'StudentID', 'ProgressJSON', 'UpdatedAt'
    ],
    Settings: [
      'Key', 'Value', 'UpdatedAt'
    ],
    Reattempts: [
      'FormID', 'UserID', 'StudentID', 'Allowance', 'GrantedAt',
      'GrantedByUserID', 'GrantedByName', 'UpdatedAt'
    ]
  }
};

var RUNTIME = {
  headerMaps: {},
  sheetHeaders: {}
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu(APP.name)
    .addItem('Set up / update sheets', 'setupApp')
    .addItem('Reset main admin password', 'resetMainAdminPasswordPrompt')
    .addItem('Show app information', 'showAppInformation')
    .addToUi();
}

function doGet() {
  return HtmlService.createHtmlOutput(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>SenseLearn API</title><div style="font-family:system-ui;padding:32px;max-width:680px;margin:auto">' +
    '<h1>SenseLearn API is running</h1><p>This deployment is the Google Sheets backend for the installable PWA.</p></div>'
  ).setTitle(APP.name + ' API');
}

/**
 * JSON API used by the installable PWA hosted on Vercel.
 * The Vercel serverless proxy forwards same-origin requests here.
 */
function doPost(e) {
  try {
    var request = safeJson_(e && e.postData ? e.postData.contents : '', {});
    var action = String(request.action || '').trim();
    var args = Array.isArray(request.args) ? request.args : [];
    var actions = {
      login: login,
      loginStudent: loginStudent,
      loginAssessment: loginAssessment,
      logout: logout,
      bootstrapApp: bootstrapApp,
      changeOwnPassword: changeOwnPassword,
      listUsers: listUsers,
      listUsersPage: listUsersPage,
      saveUser: saveUser,
      bulkImportStudents: bulkImportStudents,
      uploadQuestionImage: uploadQuestionImage,
      resetUserPassword: resetUserPassword,
      setUserStatus: setUserStatus,
      getAdminSettings: getAdminSettings,
      saveSchoolCode: saveSchoolCode,
      saveForm: saveForm,
      listForms: listForms,
      getFormForEdit: getFormForEdit,
      setFormStatus: setFormStatus,
      deleteForm: deleteForm,
      getResponses: getResponses,
      getResponsesPage: getResponsesPage,
      grantReattempt: grantReattempt,
      listPublishedForms: listPublishedForms,
      getPublishedForm: getPublishedForm,
      prepareOfflineActivity: prepareOfflineActivity,
      beginAttempt: beginAttempt,
      submitResponse: submitResponse
    };

    if (!actions[action]) throw new Error('Unknown API action.');
    var result = actions[action].apply(null, args);
    return jsonOutput_({ ok: true, result: result });
  } catch (error) {
    return jsonOutput_({
      ok: false,
      error: error && error.message ? error.message : String(error)
    });
  }
}

function jsonOutput_(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function setupApp() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(APP.headers).forEach(function(name) {
    ensureSheet_(ss, name, APP.headers[name]);
  });
  var usersSheetForFormat = ss.getSheetByName(APP.sheets.users);
  var studentIdColumn = headerMap_(usersSheetForFormat).StudentID;
  if (studentIdColumn && usersSheetForFormat.getMaxRows() > 1) {
    usersSheetForFormat.getRange(2, studentIdColumn, usersSheetForFormat.getMaxRows() - 1, 1).setNumberFormat('@');
  }

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PASSWORD_PEPPER')) {
    props.setProperty('PASSWORD_PEPPER', Utilities.getUuid() + Utilities.getUuid());
  }

  ensureDefaultSettings_(ss);
  var admin = ensureDefaultAdmin_(ss);
  migrateExistingOwnership_(ss, admin);
  ensureAssessmentCodes_(ss);
  rebuildQuestionCounts_(ss);
  rebuildAttemptNumbers_(ss);
  rebuildFormStats_(ss);
  rebuildStudentProgress_(ss);
  cleanupExpiredSessions_();

  props.setProperty('APP_SCHEMA_READY', 'true');
  if (!props.getProperty('FORMS_VERSION')) touchVersion_('FORMS_VERSION');
  if (!props.getProperty('RESPONSES_VERSION')) touchVersion_('RESPONSES_VERSION');
  if (!props.getProperty('USERS_VERSION')) touchVersion_('USERS_VERSION');

  return {
    ok: true,
    appName: APP.name,
    defaultAdminCreated: admin.created,
    defaultUsername: admin.created ? 'admin' : '',
    defaultSchoolCode: getSetting_('SCHOOL_CODE')
  };
}

function ensureSheet_(ss, name, requiredHeaders) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
  } else {
    var existingHeaders = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn()))
      .getValues()[0]
      .map(String);
    var missing = requiredHeaders.filter(function(h) { return existingHeaders.indexOf(h) === -1; });
    if (missing.length) {
      sheet.getRange(1, existingHeaders.length + 1, 1, missing.length).setValues([missing]);
    }
  }

  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, sheet.getLastColumn())
    .setFontWeight('bold')
    .setBackground('#1f2937')
    .setFontColor('#ffffff');
  sheet.autoResizeColumns(1, sheet.getLastColumn());
  RUNTIME.headerMaps = {};
  RUNTIME.sheetHeaders = {};
  return sheet;
}

function ensureDefaultSettings_(ss) {
  var sheet = ss.getSheetByName(APP.sheets.settings);
  if (!sheet) return;
  if (!findObjectRow_(sheet, 'Key', 'SCHOOL_CODE')) {
    appendObject_(sheet, {
      Key: 'SCHOOL_CODE',
      Value: 'SENSE2026',
      UpdatedAt: new Date()
    });
  }
}

function getSetting_(key) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.settings);
  if (!sheet) return '';
  var row = findObjectRow_(sheet, 'Key', String(key || '').trim());
  if (!row) return '';
  return String(rowObject_(sheet, row).Value || '').trim();
}

function setSetting_(key, value) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.settings);
  if (!sheet) throw new Error('Settings sheet is missing. Run setupApp first.');
  var cleanKey = String(key || '').trim();
  var row = findObjectRow_(sheet, 'Key', cleanKey);
  var object = { Key: cleanKey, Value: String(value || '').trim(), UpdatedAt: new Date() };
  if (row) writeObjectRow_(sheet, row, object);
  else appendObject_(sheet, object);
}

function normalizeSchoolCode_(value) {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '');
}

function getAdminSettings(sessionToken) {
  requireSession_(sessionToken, ['admin']);
  return { schoolCode: getSetting_('SCHOOL_CODE') || 'SENSE2026' };
}

function saveSchoolCode(sessionToken, schoolCode) {
  requireSession_(sessionToken, ['admin']);
  var clean = normalizeSchoolCode_(schoolCode);
  if (!/^[A-Z0-9-]{4,20}$/.test(clean)) {
    throw new Error('School code must be 4 to 20 letters, numbers, or hyphens.');
  }
  setSetting_('SCHOOL_CODE', clean);
  return { ok: true, schoolCode: clean };
}

function ensureDefaultAdmin_(ss) {
  var usersSheet = ss.getSheetByName(APP.sheets.users);
  var users = sheetObjects_(usersSheet);
  var admins = users.filter(function(u) {
    return normalize_(u.Role) === 'admin';
  });

  if (admins.length) return { created: false, user: admins[0] };

  var now = new Date();
  var salt = makeSalt_();
  var user = {
    UserID: makeId_('U'),
    Username: 'admin',
    PasswordHash: hashPassword_('admin123', salt),
    PasswordSalt: salt,
    FullName: 'System Administrator',
    Role: 'admin',
    StudentID: '',
    Section: '',
    Status: 'active',
    CreatedAt: now,
    UpdatedAt: now,
    LastLogin: '',
    MustChangePassword: true
  };
  appendObject_(usersSheet, user);
  return { created: true, user: user };
}

function migrateExistingOwnership_(ss, adminResult) {
  var admin = adminResult.user || adminResult;
  if (!admin || !admin.UserID) return;
  var formsSheet = ss.getSheetByName(APP.sheets.forms);
  var rows = sheetObjects_(formsSheet);
  rows.forEach(function(form) {
    if (!String(form.OwnerUserID || '').trim()) {
      var row = findObjectRow_(formsSheet, 'FormID', form.FormID);
      if (row) {
        writeObjectRow_(formsSheet, row, {
          OwnerUserID: admin.UserID,
          OwnerName: admin.FullName,
          TargetSections: form.TargetSections || ''
        });
      }
    }
  });
}

function showAppInformation() {
  SpreadsheetApp.getUi().alert(
    APP.name,
    'Default login after first setup:\n\nUsername: admin\nPassword: admin123\n\nChange the password immediately after logging in.',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function resetMainAdminPasswordPrompt() {
  setupApp();
  var ui = SpreadsheetApp.getUi();
  var response = ui.prompt(
    'Reset Main Admin Password',
    'Enter a new password with at least 8 characters:',
    ui.ButtonSet.OK_CANCEL
  );
  if (response.getSelectedButton() !== ui.Button.OK) return;

  var value = String(response.getResponseText() || '');
  validatePassword_(value);

  var usersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var users = sheetObjects_(usersSheet);
  var admin = users.find(function(u) { return normalize_(u.Username) === 'admin'; }) ||
    users.find(function(u) { return normalize_(u.Role) === 'admin'; });
  if (!admin) throw new Error('No administrator account was found. Run setupApp first.');

  var salt = makeSalt_();
  var row = findObjectRow_(usersSheet, 'UserID', admin.UserID);
  writeObjectRow_(usersSheet, row, {
    PasswordSalt: salt,
    PasswordHash: hashPassword_(value, salt),
    MustChangePassword: false,
    UpdatedAt: new Date()
  });
  revokeUserSessions_(admin.UserID);
  ui.alert('Administrator password updated.');
}

// -----------------------------------------------------------------------------
// Authentication and account management
// -----------------------------------------------------------------------------

function login(username, password) {
  assertAppReady_();
  maybeCleanupExpiredSessions_();
  var uname = normalizeUsername_(username);
  if (!uname || !password) throw new Error('Enter your username and password.');

  var usersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var userRow = findObjectRow_(usersSheet, 'Username', uname);
  var user = userRow ? rowObject_(usersSheet, userRow) : null;

  if (!user || normalize_(user.Status) !== 'active') {
    throw new Error('Incorrect username or password.');
  }
  if (normalize_(user.Role) === 'student') {
    throw new Error('Students must use an assessment code and LRN.');
  }

  var candidate = hashPassword_(String(password), String(user.PasswordSalt || ''));
  if (candidate !== String(user.PasswordHash || '')) {
    throw new Error('Incorrect username or password.');
  }
  return createSessionForUser_(user, userRow);
}

function loginAssessment(assessmentCode, lrn) {
  assertAppReady_();
  maybeCleanupExpiredSessions_();

  var cleanCode = normalizeAssessmentCode_(assessmentCode);
  var cleanLrn = normalizeLrn_(lrn);
  if (!cleanCode || !cleanLrn) throw new Error('Enter the assessment code and your LRN.');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var form = findFormByAssessmentCode_(ss, cleanCode);
  if (!form || normalize_(form.Status) !== 'published') {
    throw new Error('The assessment code or LRN is incorrect, or the assessment is not open.');
  }

  var usersSheet = ss.getSheetByName(APP.sheets.users);
  var userRow = findObjectRow_(usersSheet, 'StudentID', cleanLrn);
  var user = userRow ? rowObject_(usersSheet, userRow) : null;
  if (!user) {
    var matching = sheetObjects_(usersSheet).find(function(item) {
      return normalizeLrn_(item.StudentID) === cleanLrn;
    });
    if (matching) {
      user = matching;
      userRow = findObjectRow_(usersSheet, 'UserID', matching.UserID);
    }
  }

  if (!user || normalize_(user.Role) !== 'student' || normalize_(user.Status) !== 'active') {
    throw new Error('The assessment code or LRN is incorrect, or the assessment is not open.');
  }
  if (!studentCanAccessForm_(user, form)) {
    throw new Error('This assessment is not assigned to your section.');
  }

  var access = getAttemptAccess_(user, form);
  if (!access.allowed) {
    throw new Error('You have already submitted this assessment. Ask your teacher to allow a re-attempt.');
  }

  if (toBool_(user.MustChangePassword)) {
    writeObjectRow_(usersSheet, userRow, { MustChangePassword: false, UpdatedAt: new Date() });
    user.MustChangePassword = false;
  }

  var result = createSessionForUser_(user, userRow, String(form.FormID || ''));
  result.formId = String(form.FormID || '');
  result.assessmentCode = cleanCode;
  return result;
}

// Backward-compatible API name. The first field is now the assessment code.
function loginStudent(assessmentCode, studentId) {
  return loginAssessment(assessmentCode, studentId);
}

function createSessionForUser_(user, userRow, accessFormId) {
  var token = makeSessionToken_();
  var now = new Date();
  var expires = new Date(now.getTime() + APP.sessionHours * 60 * 60 * 1000);
  var sessionsSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.sessions);
  appendObject_(sessionsSheet, {
    SessionTokenHash: hashToken_(token),
    UserID: user.UserID,
    Username: user.Username,
    Role: normalize_(user.Role),
    CreatedAt: now,
    ExpiresAt: expires,
    LastSeenAt: now,
    Status: 'active',
    AccessFormID: String(accessFormId || '')
  });

  var usersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  if (userRow) writeObjectRow_(usersSheet, userRow, { LastLogin: now });
  cacheAuth_(hashToken_(token), user, expires.getTime(), now.getTime(), String(accessFormId || ''));

  return {
    ok: true,
    sessionToken: token,
    expiresAt: expires.getTime(),
    accessFormId: String(accessFormId || ''),
    user: sanitizeUser_(user)
  };
}

function logout(sessionToken) {
  if (!sessionToken) return { ok: true };
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.sessions);
  if (!sheet) return { ok: true };
  var sessionHash = hashToken_(sessionToken);
  var row = findObjectRow_(sheet, 'SessionTokenHash', sessionHash);
  if (row) writeObjectRow_(sheet, row, { Status: 'revoked', LastSeenAt: new Date() });
  clearAuthCacheByHash_(sessionHash);
  return { ok: true };
}

function getCurrentUser(sessionToken) {
  var auth = requireSession_(sessionToken);
  return sanitizeUser_(auth.user);
}

function bootstrapApp(sessionToken) {
  var auth = requireSession_(sessionToken);
  return {
    user: sanitizeUser_(auth.user),
    formsVersion: getVersion_('FORMS_VERSION'),
    responsesVersion: getVersion_('RESPONSES_VERSION'),
    serverTime: Date.now()
  };
}

function changeOwnPassword(sessionToken, currentPassword, newPassword) {
  var auth = requireSession_(sessionToken);
  validatePassword_(newPassword);

  var user = auth.user;
  var existingHash = hashPassword_(String(currentPassword || ''), String(user.PasswordSalt || ''));
  if (existingHash !== String(user.PasswordHash || '')) {
    throw new Error('Your current password is incorrect.');
  }

  var salt = makeSalt_();
  var usersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var row = findObjectRow_(usersSheet, 'UserID', user.UserID);
  writeObjectRow_(usersSheet, row, {
    PasswordSalt: salt,
    PasswordHash: hashPassword_(newPassword, salt),
    MustChangePassword: false,
    UpdatedAt: new Date()
  });
  revokeUserSessionsExcept_(user.UserID, auth.sessionHash);
  clearAuthCacheByHash_(auth.sessionHash);
  touchVersion_('USERS_VERSION');
  return { ok: true };
}

function listUsers(sessionToken) {
  requireSession_(sessionToken, ['admin']);
  var cacheKey = 'users_' + getVersion_('USERS_VERSION');
  var cached = getJsonCache_(cacheKey);
  if (cached) return cached;

  var users = sheetObjects_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users));
  var result = users.map(sanitizeUser_).sort(function(a, b) {
    var roleOrder = { admin: 1, teacher: 2, student: 3 };
    var r = (roleOrder[a.role] || 9) - (roleOrder[b.role] || 9);
    return r || a.fullName.localeCompare(b.fullName);
  });
  putJsonCache_(cacheKey, result, APP.dataCacheSeconds);
  return result;
}

function listUsersPage(sessionToken, page, pageSize, query, role, section) {
  requireSession_(sessionToken, ['admin']);
  var all = listUsers(sessionToken);
  var q = normalize_(query);
  var roleFilter = normalize_(role);
  var sectionFilter = normalize_(section);
  var filtered = all.filter(function(user) {
    if (roleFilter && roleFilter !== 'all' && user.role !== roleFilter) return false;
    if (sectionFilter && sectionFilter !== 'all' && normalize_(user.section) !== sectionFilter) return false;
    if (!q) return true;
    return normalize_([
      user.fullName, user.username, user.studentId, user.section, user.role
    ].join(' ')).indexOf(q) >= 0;
  });

  var size = Math.min(100, Math.max(10, Number(pageSize || 50)));
  var total = filtered.length;
  var totalPages = Math.max(1, Math.ceil(total / size));
  var currentPage = Math.min(totalPages, Math.max(1, Number(page || 1)));
  var start = (currentPage - 1) * size;
  var summary = {
    admins: all.filter(function(u) { return u.role === 'admin'; }).length,
    teachers: all.filter(function(u) { return u.role === 'teacher'; }).length,
    students: all.filter(function(u) { return u.role === 'student'; }).length,
    active: all.filter(function(u) { return u.status === 'active'; }).length
  };

  return {
    users: filtered.slice(start, start + size),
    summary: summary,
    page: currentPage,
    pageSize: size,
    total: total,
    totalPages: totalPages
  };
}

function saveUser(sessionToken, payload) {
  var auth = requireSession_(sessionToken, ['admin']);
  if (!payload) throw new Error('Account information is missing.');

  var usersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var userId = String(payload.userId || '').trim();
  var fullName = String(payload.fullName || '').trim();
  var role = normalize_(payload.role);
  var studentId = role === 'student' ? normalizeLrn_(payload.studentId) : String(payload.studentId || '').trim();
  var username = normalizeUsername_(payload.username);
  if (role === 'student' && studentId) username = normalizeUsername_('student-' + studentId.replace(/[^a-zA-Z0-9_-]/g, ''));
  var section = String(payload.section || '').trim();
  var status = ['active', 'inactive'].indexOf(normalize_(payload.status)) >= 0
    ? normalize_(payload.status) : 'active';
  var password = String(payload.password || '');

  if (role !== 'student' && !username) throw new Error('Username is required.');
  if (!fullName) throw new Error('Full name is required.');
  if (['admin', 'teacher', 'student'].indexOf(role) === -1) throw new Error('Select a valid account role.');
  if (role === 'student') validateLrn_(studentId);
  if (role === 'student' && !section) throw new Error('Section is required for student accounts.');

  var users = sheetObjects_(usersSheet);
  var duplicateUsername = users.find(function(u) {
    return normalize_(u.Username) === normalize_(username) && String(u.UserID) !== userId;
  });
  if (duplicateUsername) throw new Error('That username is already being used.');

  if (studentId) {
    var duplicateStudentId = users.find(function(u) {
      return normalize_(u.StudentID) === normalize_(studentId) && String(u.UserID) !== userId;
    });
    if (duplicateStudentId) throw new Error('That LRN is already assigned to another student.');
  }

  var now = new Date();
  if (userId) {
    var row = findObjectRow_(usersSheet, 'UserID', userId);
    if (!row) throw new Error('Account not found.');
    var existing = rowObject_(usersSheet, row);

    if (String(existing.UserID) === String(auth.user.UserID) && status !== 'active') {
      throw new Error('You cannot deactivate your own administrator account.');
    }
    if (String(existing.UserID) === String(auth.user.UserID) && role !== 'admin') {
      throw new Error('You cannot remove the administrator role from your own account.');
    }
    if (normalize_(existing.Role) === 'admin' && (role !== 'admin' || status !== 'active')) {
      var activeAdmins = users.filter(function(u) {
        return normalize_(u.Role) === 'admin' && normalize_(u.Status) === 'active';
      });
      if (activeAdmins.length <= 1) throw new Error('At least one active administrator account is required.');
    }

    var updates = {
      Username: username,
      FullName: fullName,
      Role: role,
      StudentID: role === 'student' ? studentId : '',
      Section: role === 'student' ? section : '',
      Status: status,
      UpdatedAt: now
    };
    if (password && role !== 'student') {
      validatePassword_(password);
      var newSalt = makeSalt_();
      updates.PasswordSalt = newSalt;
      updates.PasswordHash = hashPassword_(password, newSalt);
      updates.MustChangePassword = Boolean(payload.mustChangePassword !== false);
    }
    if (role === 'student') updates.MustChangePassword = false;
    writeObjectRow_(usersSheet, row, updates);
    clearUserAuthCaches_(userId);
    if (status !== 'active' || role !== normalize_(existing.Role) || password) revokeUserSessions_(userId);
    touchVersion_('USERS_VERSION');
    return { ok: true, userId: userId, updated: true };
  }

  if (role !== 'student') validatePassword_(password);
  if (role === 'student' && !password) password = Utilities.getUuid() + Utilities.getUuid();
  var salt = makeSalt_();
  var newUser = {
    UserID: makeId_('U'),
    Username: username,
    PasswordHash: hashPassword_(password, salt),
    PasswordSalt: salt,
    FullName: fullName,
    Role: role,
    StudentID: role === 'student' ? studentId : '',
    Section: role === 'student' ? section : '',
    Status: status,
    CreatedAt: now,
    UpdatedAt: now,
    LastLogin: '',
    MustChangePassword: role === 'student' ? false : Boolean(payload.mustChangePassword !== false)
  };
  appendObject_(usersSheet, newUser);
  touchVersion_('USERS_VERSION');
  return { ok: true, userId: newUser.UserID, updated: false };
}


function bulkImportStudents(sessionToken, rows, options) {
  requireSession_(sessionToken, ['admin']);
  if (!Array.isArray(rows) || !rows.length) throw new Error('No student rows were provided.');
  if (rows.length > 1000) throw new Error('Import a maximum of 1,000 students at a time.');

  options = options || {};
  var updateExisting = options.updateExisting !== false;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var headers = getSheetHeaders_(sheet);
  var index = {};
  headers.forEach(function(header, i) { index[header] = i; });

  var lastRow = sheet.getLastRow();
  var existingValues = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, headers.length).getValues()
    : [];
  var byLrn = {};
  var usernames = {};

  existingValues.forEach(function(values, rowIndex) {
    var lrn = normalizeLrn_(values[index.StudentID]);
    if (lrn) byLrn[lrn] = rowIndex;
    var username = normalizeUsername_(values[index.Username]);
    if (username) usernames[username] = true;
  });

  var seen = {};
  var newRows = [];
  var created = 0;
  var updated = 0;
  var skipped = 0;
  var errors = [];
  var now = new Date();

  rows.forEach(function(raw, rowIndex) {
    raw = raw || {};
    var displayRow = Number(raw.rowNumber || rowIndex + 2);
    var lrn = normalizeLrn_(raw.lrn || raw.LRN || raw.studentId || raw.StudentID);
    var fullName = String(raw.fullName || raw.FullName || raw.name || raw.Name || '').trim();
    var section = String(raw.section || raw.Section || '').trim();
    var status = normalize_(raw.status || raw.Status || 'active');
    if (['active', 'inactive'].indexOf(status) === -1) status = 'active';

    try {
      validateLrn_(lrn);
      if (!fullName) throw new Error('Full name is required.');
      if (!section) throw new Error('Section is required.');
      if (seen[lrn]) throw new Error('Duplicate LRN in the import file.');
      seen[lrn] = true;

      if (Object.prototype.hasOwnProperty.call(byLrn, lrn)) {
        var existingIndex = byLrn[lrn];
        var values = existingValues[existingIndex];
        var existingRole = normalize_(values[index.Role]);
        if (existingRole && existingRole !== 'student') {
          throw new Error('This LRN is already attached to a non-student account.');
        }
        if (!updateExisting) {
          skipped++;
          return;
        }

        values[index.FullName] = fullName;
        values[index.Role] = 'student';
        values[index.StudentID] = lrn;
        values[index.Section] = section;
        values[index.Status] = status;
        values[index.UpdatedAt] = now;
        values[index.MustChangePassword] = false;
        if (!values[index.Username]) values[index.Username] = makeUniqueStudentUsername_(lrn, usernames);
        updated++;
        return;
      }

      var username = makeUniqueStudentUsername_(lrn, usernames);
      var object = {
        UserID: makeId_('U'),
        Username: username,
        PasswordHash: 'STUDENT_ASSESSMENT_CODE_LOGIN_ONLY',
        PasswordSalt: makeSalt_(),
        FullName: fullName,
        Role: 'student',
        StudentID: lrn,
        Section: section,
        Status: status,
        CreatedAt: now,
        UpdatedAt: now,
        LastLogin: '',
        MustChangePassword: false
      };
      newRows.push(headers.map(function(header) {
        return object[header] === undefined ? '' : object[header];
      }));
      byLrn[lrn] = existingValues.length + newRows.length - 1;
      created++;
    } catch (error) {
      skipped++;
      if (errors.length < 100) {
        errors.push({
          row: displayRow,
          lrn: lrn,
          message: error && error.message ? error.message : String(error)
        });
      }
    }
  });

  if (updated && existingValues.length) {
    sheet.getRange(2, 1, existingValues.length, headers.length).setValues(existingValues);
  }
  if (newRows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, headers.length).setValues(newRows);
  }

  if (created || updated) touchVersion_('USERS_VERSION');
  return {
    ok: true,
    totalRows: rows.length,
    created: created,
    updated: updated,
    skipped: skipped,
    errors: errors
  };
}

function makeUniqueStudentUsername_(lrn, used) {
  var base = normalizeUsername_('student-' + String(lrn || ''));
  var candidate = base;
  var suffix = 2;
  while (used[candidate]) {
    candidate = base + '-' + suffix;
    suffix++;
  }
  used[candidate] = true;
  return candidate;
}


function resetUserPassword(sessionToken, userId, newPassword) {
  requireSession_(sessionToken, ['admin']);
  validatePassword_(newPassword);
  var usersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var row = findObjectRow_(usersSheet, 'UserID', userId);
  if (!row) throw new Error('Account not found.');
  var salt = makeSalt_();
  writeObjectRow_(usersSheet, row, {
    PasswordSalt: salt,
    PasswordHash: hashPassword_(newPassword, salt),
    MustChangePassword: true,
    UpdatedAt: new Date()
  });
  revokeUserSessions_(userId);
  touchVersion_('USERS_VERSION');
  return { ok: true };
}

function setUserStatus(sessionToken, userId, status) {
  var auth = requireSession_(sessionToken, ['admin']);
  var normalizedStatus = normalize_(status);
  if (['active', 'inactive'].indexOf(normalizedStatus) === -1) throw new Error('Invalid account status.');
  if (String(auth.user.UserID) === String(userId) && normalizedStatus !== 'active') {
    throw new Error('You cannot deactivate your own administrator account.');
  }
  var usersSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var row = findObjectRow_(usersSheet, 'UserID', userId);
  if (!row) throw new Error('Account not found.');
  var target = rowObject_(usersSheet, row);
  if (normalize_(target.Role) === 'admin' && normalizedStatus !== 'active') {
    var activeAdmins = sheetObjects_(usersSheet).filter(function(u) {
      return normalize_(u.Role) === 'admin' && normalize_(u.Status) === 'active';
    });
    if (activeAdmins.length <= 1) throw new Error('At least one active administrator account is required.');
  }
  writeObjectRow_(usersSheet, row, { Status: normalizedStatus, UpdatedAt: new Date() });
  if (normalizedStatus !== 'active') revokeUserSessions_(userId);
  touchVersion_('USERS_VERSION');
  return { ok: true };
}


function uploadQuestionImage(sessionToken, payload) {
  requireSession_(sessionToken, ['admin', 'teacher']);
  payload = payload || {};
  var dataUrl = String(payload.dataUrl || '');
  var match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,(.+)$/i);
  if (!match) throw new Error('Select a valid PNG, JPG, WEBP, or GIF image.');
  var bytes = Utilities.base64Decode(match[2]);
  if (bytes.length > 4 * 1024 * 1024) throw new Error('The compressed image must be smaller than 4 MB.');
  var mime = match[1].toLowerCase().replace('image/jpg', 'image/jpeg');
  var extension = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : mime === 'image/gif' ? '.gif' : '.jpg';
  var cleanName = String(payload.fileName || 'question-image').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/\.(png|jpe?g|webp|gif)$/i, '');
  var blob = Utilities.newBlob(bytes, mime, cleanName + '-' + Date.now() + extension);
  var folder = getOrCreateImageFolder_();
  var file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (error) {
    file.setTrashed(true);
    throw new Error('Your Google Workspace does not allow public image links. Ask the administrator to allow anyone-with-link sharing, or use a personal Google account for the app backend.');
  }
  return {
    ok: true,
    fileId: file.getId(),
    url: 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(file.getId()) + '&sz=w1600'
  };
}

function getOrCreateImageFolder_() {
  var props = PropertiesService.getScriptProperties();
  var existingId = props.getProperty('QUESTION_IMAGE_FOLDER_ID');
  if (existingId) {
    try { return DriveApp.getFolderById(existingId); } catch (error) {}
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var name = 'SenseLearn Question Images - ' + String(ss.getName() || 'Classroom').slice(0, 80);
  var folder = DriveApp.createFolder(name);
  props.setProperty('QUESTION_IMAGE_FOLDER_ID', folder.getId());
  return folder;
}

function grantReattempt(sessionToken, formId, studentId) {
  var auth = requireSession_(sessionToken, ['admin', 'teacher']);
  var form = getFormData_(String(formId || '').trim(), false);
  requireFormPermission_(auth.user, form);
  var student = findStudentByLrn_(studentId);
  if (!student) throw new Error('Student account was not found.');

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.reattempts);
  var recordRow = findReattemptRow_(sheet, form.formId, student);
  var current = recordRow ? rowObject_(sheet, recordRow) : null;
  var allowance = Number(current && current.Allowance || 0) + 1;
  var object = {
    FormID: form.formId,
    UserID: student.UserID,
    StudentID: student.StudentID,
    Allowance: allowance,
    GrantedAt: new Date(),
    GrantedByUserID: auth.user.UserID,
    GrantedByName: auth.user.FullName,
    UpdatedAt: new Date()
  };
  if (recordRow) writeObjectRow_(sheet, recordRow, object);
  else appendObject_(sheet, object);
  revokeScopedStudentSessions_(student.UserID, form.formId);
  CacheService.getScriptCache().remove('student_progress_' + student.UserID);
  CacheService.getScriptCache().remove('published_' + student.UserID + '_' + form.formId + '_' + getVersion_('FORMS_VERSION'));
  return {
    ok: true,
    allowance: allowance,
    message: 'One additional attempt is now available for ' + student.FullName + '.'
  };
}

function findStudentByLrn_(studentId) {
  var clean = normalizeLrn_(studentId);
  if (!clean) return null;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  return sheetObjects_(sheet).find(function(user) {
    return normalize_(user.Role) === 'student' && normalizeLrn_(user.StudentID) === clean;
  }) || null;
}

function findReattemptRow_(sheet, formId, user) {
  if (!sheet || sheet.getLastRow() < 2) return 0;
  for (var row = 2; row <= sheet.getLastRow(); row += 1) {
    var record = rowObject_(sheet, row);
    if (String(record.FormID || '') !== String(formId || '')) continue;
    var sameUser = record.UserID && String(record.UserID) === String(user.UserID);
    var sameLrn = normalizeLrn_(record.StudentID) === normalizeLrn_(user.StudentID);
    if (sameUser || sameLrn) return row;
  }
  return 0;
}

function getReattemptAllowance_(formId, user) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.reattempts);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var match = sheetObjects_(sheet).find(function(record) {
    return String(record.FormID || '') === String(formId || '') &&
      ((record.UserID && String(record.UserID) === String(user.UserID || user.userId)) ||
       normalizeLrn_(record.StudentID) === normalizeLrn_(user.StudentID || user.studentId));
  });
  return Math.max(0, Number(match && match.Allowance || 0));
}

function getAttemptAccess_(user, form, forceFresh, suppliedProgress) {
  var progress = suppliedProgress || getStudentProgressMap_(user, Boolean(forceFresh));
  var item = progress[String(form.FormID || form.formId)] || null;
  var submissionCount = item ? Math.max(1, Number(item.attemptCount || 1)) : 0;
  var limitOne = toBool_(form.LimitOneResponse !== undefined ? form.LimitOneResponse : form.limitOneResponse);
  var allowance = limitOne ? getReattemptAllowance_(String(form.FormID || form.formId), user) : 999999;
  var maxAttempts = limitOne ? 1 + allowance : null;
  return {
    allowed: !limitOne || submissionCount < maxAttempts,
    submissionCount: submissionCount,
    allowance: allowance,
    maxAttempts: maxAttempts,
    nextAttemptNumber: submissionCount + 1,
    remaining: limitOne ? Math.max(0, maxAttempts - submissionCount) : null
  };
}

function revokeScopedStudentSessions_(userId, formId) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.sessions);
  if (!sheet || sheet.getLastRow() < 2) return;
  sheetObjects_(sheet).forEach(function(session) {
    if (String(session.UserID || '') !== String(userId || '')) return;
    if (String(session.AccessFormID || '') !== String(formId || '')) return;
    var row = findObjectRow_(sheet, 'SessionTokenHash', session.SessionTokenHash);
    if (row) writeObjectRow_(sheet, row, { Status: 'revoked' });
    clearAuthCacheByHash_(String(session.SessionTokenHash || ''));
  });
}

function safeImageUrl_(value) {
  var url = String(value || '').trim();
  if (!url) return '';
  return /^https:\/\//i.test(url) ? url : '';
}

// -----------------------------------------------------------------------------
// Activities: administrators can access all; teachers access their own
// -----------------------------------------------------------------------------

function saveForm(sessionToken, form) {
  var auth = requireSession_(sessionToken, ['admin', 'teacher']);
  validateForm_(form);

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var formsSheet = ss.getSheetByName(APP.sheets.forms);
    var questionsSheet = ss.getSheetByName(APP.sheets.questions);
    var now = new Date();
    var formId = String(form.formId || '').trim() || makeId_('F');
    var existingRow = findObjectRow_(formsSheet, 'FormID', formId);
    var existing = existingRow ? rowObject_(formsSheet, existingRow) : null;

    if (existing) requireFormPermission_(auth.user, existing);

    var status = ['draft', 'published', 'closed'].indexOf(form.status) >= 0 ? form.status : 'draft';
    var ownerUserId = existing ? String(existing.OwnerUserID || '') : String(auth.user.UserID);
    var ownerName = existing ? String(existing.OwnerName || '') : String(auth.user.FullName);

    if (normalize_(auth.user.Role) === 'admin' && form.ownerUserId) {
      var selectedOwner = getUserById_(String(form.ownerUserId));
      if (!selectedOwner || ['admin', 'teacher'].indexOf(normalize_(selectedOwner.Role)) === -1) {
        throw new Error('Selected activity owner is invalid.');
      }
      ownerUserId = selectedOwner.UserID;
      ownerName = selectedOwner.FullName;
    }

    var assessmentCode = normalizeAssessmentCode_(
      form.assessmentCode || (existing ? existing.AssessmentCode : '')
    );
    if (!assessmentCode) assessmentCode = generateAssessmentCode_(ss, formId);
    validateAssessmentCode_(assessmentCode);
    var duplicateCode = sheetObjects_(formsSheet).find(function(item) {
      return String(item.FormID || '') !== formId &&
        normalizeAssessmentCode_(item.AssessmentCode) === assessmentCode;
    });
    if (duplicateCode) throw new Error('That assessment code is already being used.');

    var formObject = {
      FormID: formId,
      Title: String(form.title || '').trim(),
      Description: String(form.description || '').trim(),
      IsQuiz: Boolean(form.isQuiz),
      Status: status,
      LimitOneResponse: form.limitOneResponse !== false,
      ShowScore: Boolean(form.showScore),
      CreatedAt: existing && existing.CreatedAt ? existing.CreatedAt : now,
      UpdatedAt: now,
      Subject: String(form.subject || 'General').trim() || 'General',
      EstimatedMinutes: Math.max(1, Number(form.estimatedMinutes || 10)),
      Accent: normalizeAccent_(form.accent),
      Icon: String(form.icon || '📘').trim() || '📘',
      TimeLimitMinutes: Math.max(0, Number(form.timeLimitMinutes || 0)),
      AntiCheatEnabled: Boolean(form.antiCheatEnabled),
      MaxViolations: Math.max(1, Number(form.maxViolations || 3)),
      RequireFullscreen: Boolean(form.requireFullscreen),
      OwnerUserID: ownerUserId,
      OwnerName: ownerName,
      TargetSections: normalizeSectionList_(form.targetSections),
      QuestionCount: (form.questions || []).length,
      ActivityType: normalizeActivityType_(form.activityType, form.isQuiz),
      AssessmentCode: assessmentCode
    };

    if (existingRow) writeObjectRow_(formsSheet, existingRow, formObject);
    else appendObject_(formsSheet, formObject);

    replaceQuestions_(questionsSheet, formId, form.questions || []);
    touchVersion_('FORMS_VERSION');
    return { ok: true, formId: formId, status: status };
  } finally {
    lock.releaseLock();
  }
}

function listForms(sessionToken) {
  var auth = requireSession_(sessionToken, ['admin', 'teacher']);
  var cacheKey = 'forms_' + auth.user.UserID + '_' + getVersion_('FORMS_VERSION') + '_' + getVersion_('RESPONSES_VERSION');
  var cached = getJsonCache_(cacheKey);
  if (cached) return cached;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var forms = sheetObjects_(ss.getSheetByName(APP.sheets.forms));
  var statsByForm = {};
  sheetObjects_(ss.getSheetByName(APP.sheets.formStats)).forEach(function(stat) {
    statsByForm[String(stat.FormID || '')] = stat;
  });

  if (normalize_(auth.user.Role) !== 'admin') {
    forms = forms.filter(function(r) { return String(r.OwnerUserID) === String(auth.user.UserID); });
  }

  var result = forms.map(function(r) {
    var stat = statsByForm[String(r.FormID)] || {};
    var scoredCount = Number(stat.ScoredCount || 0);
    var avg = scoredCount > 0 ? Number(stat.AveragePercentage || 0) : null;

    return {
      formId: r.FormID,
      title: r.Title,
      description: r.Description,
      subject: r.Subject || 'General',
      estimatedMinutes: Number(r.EstimatedMinutes || 10),
      accent: normalizeAccent_(r.Accent),
      icon: r.Icon || '📘',
      isQuiz: toBool_(r.IsQuiz),
      activityType: normalizeActivityType_(r.ActivityType, toBool_(r.IsQuiz)),
      assessmentCode: normalizeAssessmentCode_(r.AssessmentCode),
      status: r.Status || 'draft',
      limitOneResponse: toBool_(r.LimitOneResponse),
      showScore: toBool_(r.ShowScore),
      timeLimitMinutes: Math.max(0, Number(r.TimeLimitMinutes || 0)),
      antiCheatEnabled: toBool_(r.AntiCheatEnabled),
      maxViolations: Math.max(1, Number(r.MaxViolations || 3)),
      requireFullscreen: toBool_(r.RequireFullscreen),
      ownerUserId: r.OwnerUserID,
      ownerName: r.OwnerName || 'Unassigned',
      targetSections: String(r.TargetSections || ''),
      responseCount: Number(stat.ResponseCount || 0),
      averagePercentage: avg === null ? null : Math.round(avg),
      updatedAt: formatDate_(r.UpdatedAt)
    };
  }).reverse();

  putJsonCache_(cacheKey, result, APP.dataCacheSeconds);
  return result;
}

function getFormForEdit(sessionToken, formId) {
  var auth = requireSession_(sessionToken, ['admin', 'teacher']);
  var data = getFormData_(formId, false);
  requireFormPermission_(auth.user, data);
  return data;
}

function setFormStatus(sessionToken, formId, status) {
  var auth = requireSession_(sessionToken, ['admin', 'teacher']);
  if (['draft', 'published', 'closed'].indexOf(status) === -1) throw new Error('Invalid activity status.');

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.forms);
  var row = findObjectRow_(sheet, 'FormID', formId);
  if (!row) throw new Error('Activity not found.');
  var form = rowObject_(sheet, row);
  requireFormPermission_(auth.user, form);
  writeObjectRow_(sheet, row, { Status: status, UpdatedAt: new Date() });
  touchVersion_('FORMS_VERSION');
  return { ok: true };
}

function deleteForm(sessionToken, formId) {
  var auth = requireSession_(sessionToken, ['admin', 'teacher']);

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var formsSheet = ss.getSheetByName(APP.sheets.forms);
  var formRow = findObjectRow_(formsSheet, 'FormID', formId);
  if (!formRow) throw new Error('Activity not found.');
  requireFormPermission_(auth.user, rowObject_(formsSheet, formRow));

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    deleteRowsMatchingHeader_(formsSheet, 'FormID', formId);
    deleteRowsMatchingHeader_(ss.getSheetByName(APP.sheets.questions), 'FormID', formId);
    deleteRowsMatchingHeader_(ss.getSheetByName(APP.sheets.formStats), 'FormID', formId);
    removeFormFromAllProgress_(formId);
    touchVersion_('FORMS_VERSION');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function getResponses(sessionToken, formId) {
  return getResponsesPage(sessionToken, formId, 1, 500, '');
}

function getResponsesPage(sessionToken, formId, page, pageSize, query) {
  var auth = requireSession_(sessionToken, ['admin', 'teacher']);
  var cleanFormId = String(formId || '').trim();
  var form = getFormData_(cleanFormId, false);
  requireFormPermission_(auth.user, form);

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var responsesSheet = ss.getSheetByName(APP.sheets.responses);
  var allRowNumbers = getResponseRowNumbersForForm_(responsesSheet, cleanFormId).reverse();
  var rowNumbers = allRowNumbers.slice();
  var q = normalize_(query);

  if (q) {
    rowNumbers = rowNumbers.filter(function(rowNumber) {
      var row = rowObject_(responsesSheet, rowNumber);
      return normalize_([row.StudentName, row.StudentID, row.Section].join(' ')).indexOf(q) >= 0;
    });
  }

  var size = Math.min(100, Math.max(10, Number(pageSize || 50)));
  var total = rowNumbers.length;
  var totalPages = Math.max(1, Math.ceil(total / size));
  var currentPage = Math.min(totalPages, Math.max(1, Number(page || 1)));
  var studentColumn = headerMap_(responsesSheet).StudentID;
  var allStudentValues = responsesSheet.getLastRow() > 1 && studentColumn
    ? responsesSheet.getRange(2, studentColumn, responsesSheet.getLastRow() - 1, 1).getValues()
    : [];
  var attemptCounts = {};
  var latestRowByStudent = {};
  allRowNumbers.forEach(function(rowNumber) {
    var studentKey = normalizeLrn_(allStudentValues[rowNumber - 2] && allStudentValues[rowNumber - 2][0]);
    if (!studentKey) return;
    attemptCounts[studentKey] = (attemptCounts[studentKey] || 0) + 1;
    latestRowByStudent[studentKey] = Math.max(latestRowByStudent[studentKey] || 0, rowNumber);
  });
  var reattemptMap = {};
  sheetObjects_(ss.getSheetByName(APP.sheets.reattempts)).forEach(function(record) {
    if (String(record.FormID || '') !== cleanFormId) return;
    reattemptMap[normalizeLrn_(record.StudentID)] = Math.max(0, Number(record.Allowance || 0));
  });

  var selectedRows = rowNumbers.slice((currentPage - 1) * size, currentPage * size);
  var rows = readObjectRows_(responsesSheet, selectedRows).map(function(row, index) {
    var client = responseRowForClient_(row);
    var key = normalizeLrn_(row.StudentID);
    var allowance = reattemptMap[key] || 0;
    var count = attemptCounts[key] || 1;
    client.attemptCount = count;
    client.reattemptAllowance = allowance;
    client.reattemptRemaining = form.limitOneResponse ? Math.max(0, 1 + allowance - count) : null;
    client.isLatestAttempt = selectedRows[index] === latestRowByStudent[key];
    return client;
  });

  var statsSheet = ss.getSheetByName(APP.sheets.formStats);
  var statsRow = findObjectRow_(statsSheet, 'FormID', cleanFormId);
  var stat = statsRow ? rowObject_(statsSheet, statsRow) : {};
  var uniqueStudents = Object.keys(attemptCounts).length;
  var percentageColumn = headerMap_(responsesSheet).Percentage;
  var allPercentageValues = responsesSheet.getLastRow() > 1 && percentageColumn
    ? responsesSheet.getRange(2, percentageColumn, responsesSheet.getLastRow() - 1, 1).getValues()
    : [];
  var bands = { excellent: 0, proficient: 0, developing: 0, needsSupport: 0 };
  allRowNumbers.forEach(function(rowNumber) {
    var value = Number(allPercentageValues[rowNumber - 2] && allPercentageValues[rowNumber - 2][0]);
    if (!isFinite(value)) return;
    if (value >= 90) bands.excellent += 1;
    else if (value >= 75) bands.proficient += 1;
    else if (value >= 60) bands.developing += 1;
    else bands.needsSupport += 1;
  });
  var summary = {
    responseCount: Number(stat.ResponseCount || total || 0),
    uniqueStudents: uniqueStudents,
    averagePercentage: Number(stat.ScoredCount || 0) > 0 ? Math.round(Number(stat.AveragePercentage || 0)) : null,
    highestPercentage: Number(stat.ScoredCount || 0) > 0 ? Math.round(Number(stat.HighestPercentage || 0)) : null,
    lowestPercentage: Number(stat.ScoredCount || 0) > 0 ? Math.round(Number(stat.LowestPercentage || 0)) : null,
    averageDurationSeconds: Number(stat.AverageDurationSeconds || 0),
    performanceBands: bands
  };

  return {
    form: form,
    responses: rows,
    summary: summary,
    page: currentPage,
    pageSize: size,
    total: total,
    totalPages: totalPages
  };
}

function getResponseRowNumbersForForm_(sheet, formId) {
  var map = headerMap_(sheet);
  var column = map.FormID;
  var lastRow = sheet.getLastRow();
  if (!column || lastRow < 2) return [];
  var values = sheet.getRange(2, column, lastRow - 1, 1).getValues();
  var rows = [];
  values.forEach(function(value, index) {
    if (String(value[0]) === String(formId)) rows.push(index + 2);
  });
  return rows;
}

function readObjectRows_(sheet, rowNumbers) {
  if (!rowNumbers || !rowNumbers.length) return [];
  var headers = getSheetHeaders_(sheet);
  var a1 = rowNumbers.map(function(row) {
    return 'A' + row + ':' + columnLetter_(headers.length) + row;
  });
  var ranges = sheet.getRangeList(a1).getRanges().map(function(range) {
    return range.getValues()[0];
  });
  return ranges.map(function(values) {
    var object = {};
    headers.forEach(function(header, index) { object[header] = values[index]; });
    return object;
  });
}

function responseRowForClient_(r) {
  return {
    timestamp: formatDate_(r.Timestamp),
    responseId: r.ResponseID,
    studentId: r.StudentID,
    studentName: r.StudentName,
    section: r.Section,
    score: Number(r.Score || 0),
    totalPoints: Number(r.TotalPoints || 0),
    percentage: Number(r.TotalPoints || 0) > 0 ? Math.round(percentageOf_(r)) : null,
    durationSeconds: Number(r.DurationSeconds || 0),
    violationCount: Number(r.ViolationCount || 0),
    violations: safeJson_(r.ViolationDetailsJSON, []),
    autoSubmitted: toBool_(r.AutoSubmitted),
    submissionReason: String(r.SubmissionReason || 'manual'),
    offlineMode: toBool_(r.OfflineMode),
    offlineQueuedAt: formatDate_(r.OfflineQueuedAt),
    syncedAt: formatDate_(r.SyncedAt),
    attemptNumber: Math.max(1, Number(r.AttemptNumber || 1)),
    answers: safeJson_(r.AnswersJSON, {})
  };
}

// -----------------------------------------------------------------------------
// Student activity flow
// -----------------------------------------------------------------------------

function listPublishedForms(sessionToken) {
  var auth = requireSession_(sessionToken, ['student']);
  var scopeFormId = String(auth.session.AccessFormID || '');
  if (!scopeFormId) throw new Error('Enter the assessment code and LRN again.');
  var cacheKey = 'published_' + auth.user.UserID + '_' + scopeFormId + '_' + getVersion_('FORMS_VERSION');
  var cached = getJsonCache_(cacheKey);
  if (cached) return cached;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var forms = sheetObjects_(ss.getSheetByName(APP.sheets.forms))
    .filter(function(r) {
      if (scopeFormId && String(r.FormID || '') !== scopeFormId) return false;
      return String(r.Status) === 'published' && studentCanAccessForm_(auth.user, r);
    });
  var progress = getStudentProgressMap_(auth.user);

  var result = forms.map(function(r) {
    var latest = progress[String(r.FormID)] || null;
    var access = getAttemptAccess_(auth.user, r, false, progress);
    return {
      formId: r.FormID,
      title: r.Title,
      description: r.Description,
      subject: r.Subject || 'General',
      estimatedMinutes: Number(r.EstimatedMinutes || 10),
      accent: normalizeAccent_(r.Accent),
      icon: r.Icon || '📘',
      isQuiz: toBool_(r.IsQuiz),
      activityType: normalizeActivityType_(r.ActivityType, toBool_(r.IsQuiz)),
      assessmentCode: normalizeAssessmentCode_(r.AssessmentCode),
      timeLimitMinutes: Math.max(0, Number(r.TimeLimitMinutes || 0)),
      antiCheatEnabled: toBool_(r.AntiCheatEnabled),
      maxViolations: Math.max(1, Number(r.MaxViolations || 3)),
      requireFullscreen: toBool_(r.RequireFullscreen),
      questionCount: Number(r.QuestionCount || 0),
      updatedAt: formatDate_(r.UpdatedAt || r.CreatedAt),
      updatedAtMs: new Date(r.UpdatedAt || r.CreatedAt || 0).getTime(),
      completed: Boolean(latest) && !access.allowed,
      reattemptAvailable: Boolean(latest) && access.allowed,
      attemptCount: access.submissionCount,
      maxAttempts: access.maxAttempts,
      lastScore: latest && Number(latest.totalPoints || 0) > 0 ? Number(latest.score || 0) : null,
      lastTotal: latest && Number(latest.totalPoints || 0) > 0 ? Number(latest.totalPoints || 0) : null,
      lastPercentage: latest && Number(latest.totalPoints || 0) > 0 ? Math.round(Number(latest.percentage || 0)) : null,
      completedAt: latest ? formatDate_(latest.completedAt) : ''
    };
  }).reverse();

  putJsonCache_(cacheKey, result, APP.dataCacheSeconds);
  return result;
}

function getPublishedForm(sessionToken, formId) {
  var auth = requireSession_(sessionToken, ['student']);
  requireAssessmentScope_(auth, formId);
  var data = getFormData_(String(formId || '').trim(), true);
  if (!data) throw new Error('Learning activity not found.');
  if (data.status !== 'published') throw new Error('This activity is not accepting responses.');
  if (!studentCanAccessForm_(auth.user, data)) throw new Error('This activity is not assigned to your section.');
  var access = getAttemptAccess_(auth.user, data);
  if (!access.allowed) throw new Error('You have already completed this activity. Ask your teacher to allow a re-attempt.');
  var publicForm = publicStudentForm_(data);
  publicForm.attemptNumber = access.nextAttemptNumber;
  publicForm.maxAttempts = access.maxAttempts;
  return publicForm;
}

function publicStudentForm_(data) {
  var copy = {};
  Object.keys(data || {}).forEach(function(key) {
    if (key !== 'questions') copy[key] = data[key];
  });
  copy.questions = (data.questions || []).map(function(q) {
    return {
      questionId: q.questionId,
      order: q.order,
      type: q.type,
      question: q.question,
      imageUrl: q.imageUrl || '',
      required: q.required,
      options: q.options,
      optionImages: q.optionImages || [],
      points: q.points
    };
  });
  return copy;
}

function prepareOfflineActivity(sessionToken, formId) {
  var auth = requireSession_(sessionToken, ['student']);
  requireAssessmentScope_(auth, formId);
  var form = getFormData_(String(formId || '').trim(), true);
  if (!form || form.status !== 'published') throw new Error('This activity is not available for offline download.');
  if (!studentCanAccessForm_(auth.user, form)) throw new Error('This activity is not assigned to your section.');

  var student = auth.user;
  var studentId = String(student.StudentID || '').trim();
  if (!studentId) throw new Error('Your student record has no LRN.');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var access = getAttemptAccess_(student, form);
  if (!access.allowed) {
    throw new Error('You have already completed this activity. Ask your teacher to allow a re-attempt.');
  }

  var attemptsSheet = ss.getSheetByName(APP.sheets.attempts);
  var now = new Date();
  var existing = sheetObjects_(attemptsSheet)
    .filter(function(a) {
      var expiry = a.PermitExpiresAt ? new Date(a.PermitExpiresAt).getTime() : 0;
      return String(a.FormID) === form.formId &&
        String(a.UserID || '') === String(student.UserID) &&
        String(a.Status) === 'prepared' && expiry > now.getTime();
    })
    .sort(function(a, b) { return new Date(b.PreparedAt || 0) - new Date(a.PreparedAt || 0); })[0] || null;

  var attemptToken;
  var issuedAt;
  var expiresAt;
  if (existing) {
    attemptToken = String(existing.AttemptToken);
    issuedAt = new Date(existing.PreparedAt).getTime();
    expiresAt = new Date(existing.PermitExpiresAt).getTime();
  } else {
    attemptToken = makeId_('A');
    issuedAt = now.getTime();
    expiresAt = issuedAt + APP.offlinePackageDays * 24 * 60 * 60 * 1000;
    appendObject_(attemptsSheet, {
      AttemptToken: attemptToken,
      FormID: form.formId,
      StudentID: studentId,
      StudentName: String(student.FullName || '').trim(),
      Section: String(student.Section || '').trim(),
      StartedAt: '',
      DeadlineAt: '',
      Status: 'prepared',
      SubmittedAt: '',
      UserID: student.UserID,
      PreparedAt: new Date(issuedAt),
      PermitExpiresAt: new Date(expiresAt),
      OfflineStartedAt: '',
      Mode: 'offline_prepared',
      AttemptNumber: access.nextAttemptNumber
    });
  }

  var permit = {
    version: 1,
    attemptToken: attemptToken,
    formId: form.formId,
    userId: student.UserID,
    issuedAt: issuedAt,
    expiresAt: expiresAt,
    formFingerprint: offlineFormFingerprint_(form)
  };
  permit.signature = offlinePermitSignature_(permit);

  return {
    ok: true,
    packageVersion: 1,
    form: Object.assign(publicStudentForm_(form), { attemptNumber: access.nextAttemptNumber, maxAttempts: access.maxAttempts }),
    attemptToken: attemptToken,
    permit: permit,
    preparedAt: issuedAt,
    expiresAt: expiresAt
  };
}

function offlineFormFingerprint_(form) {
  var snapshot = {
    formId: form.formId,
    isQuiz: form.isQuiz,
    activityType: form.activityType,
    limitOneResponse: form.limitOneResponse,
    showScore: form.showScore,
    timeLimitMinutes: form.timeLimitMinutes,
    antiCheatEnabled: form.antiCheatEnabled,
    maxViolations: form.maxViolations,
    requireFullscreen: form.requireFullscreen,
    targetSections: form.targetSections,
    questions: (form.questions || []).map(function(q) {
      return {
        questionId: q.questionId,
        order: q.order,
        type: q.type,
        question: q.question,
        imageUrl: q.imageUrl || '',
        required: q.required,
        options: q.options,
        optionImages: q.optionImages || [],
        answer: q.answer,
        points: q.points
      };
    })
  };
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify(snapshot),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64EncodeWebSafe(bytes);
}

function offlinePermitSignature_(permit) {
  var message = [
    permit.version,
    permit.attemptToken,
    permit.formId,
    permit.userId,
    permit.issuedAt,
    permit.expiresAt,
    permit.formFingerprint
  ].join('|');
  var key = PropertiesService.getScriptProperties().getProperty('PASSWORD_PEPPER') || '';
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(message, key));
}

function verifyOfflinePermit_(permit, attemptToken, form, user) {
  if (!permit || typeof permit !== 'object') throw new Error('The offline permit is missing. Download the activity again.');
  if (Number(permit.version || 0) !== 1) throw new Error('Unsupported offline package version.');
  if (String(permit.attemptToken || '') !== String(attemptToken || '')) throw new Error('The offline attempt token is invalid.');
  if (String(permit.formId || '') !== String(form.formId || '')) throw new Error('The offline permit is for another activity.');
  if (String(permit.userId || '') !== String(user.UserID || '')) throw new Error('The offline package belongs to another account.');
  if (String(permit.formFingerprint || '') !== offlineFormFingerprint_(form)) throw new Error('This activity was updated. Download the latest offline copy.');
  var expected = offlinePermitSignature_(permit);
  if (String(expected) !== String(permit.signature || '')) throw new Error('The offline permit could not be verified.');
  return true;
}

function beginAttempt(sessionToken, formId) {
  var auth = requireSession_(sessionToken, ['student']);
  requireAssessmentScope_(auth, formId);
  var form = getFormData_(String(formId || ''), true);
  if (!form || form.status !== 'published') throw new Error('This activity is not accepting responses.');
  if (!studentCanAccessForm_(auth.user, form)) throw new Error('This activity is not assigned to your section.');

  var student = auth.user;
  var studentId = String(student.StudentID || '').trim();
  var studentName = String(student.FullName || '').trim();
  var section = String(student.Section || '').trim();
  if (!studentId) throw new Error('Your student record has no LRN. Ask the administrator to update it.');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var access = getAttemptAccess_(student, form);
  if (!access.allowed) {
    throw new Error('You have already completed this activity. Ask your teacher to allow a re-attempt.');
  }

  var attemptsSheet = ss.getSheetByName(APP.sheets.attempts);
  var now = new Date();
  var attempts = sheetObjects_(attemptsSheet)
    .filter(function(a) {
      return String(a.FormID) === form.formId &&
        (String(a.UserID || '') === String(student.UserID) || normalize_(a.StudentID) === normalize_(studentId));
    })
    .sort(function(a, b) {
      return new Date(b.StartedAt || b.PreparedAt || 0) - new Date(a.StartedAt || a.PreparedAt || 0);
    });

  var existingStarted = attempts.find(function(a) { return String(a.Status) === 'started'; }) || null;
  if (existingStarted) {
    var oldDeadline = existingStarted.DeadlineAt ? new Date(existingStarted.DeadlineAt) : null;
    if (!oldDeadline || oldDeadline.getTime() > now.getTime()) {
      return {
        ok: true,
        attemptToken: existingStarted.AttemptToken,
        startedAt: new Date(existingStarted.StartedAt).getTime(),
        deadlineAt: oldDeadline ? oldDeadline.getTime() : null,
        attemptNumber: Number(existingStarted.AttemptNumber || access.nextAttemptNumber)
      };
    }
  }

  var prepared = attempts.find(function(a) {
    return String(a.Status) === 'prepared' &&
      a.PermitExpiresAt && new Date(a.PermitExpiresAt).getTime() > now.getTime();
  }) || null;

  var attemptToken = prepared ? String(prepared.AttemptToken) : makeId_('A');
  var deadlineAt = form.timeLimitMinutes > 0
    ? new Date(now.getTime() + form.timeLimitMinutes * 60 * 1000)
    : '';

  if (prepared) {
    var preparedRow = findObjectRow_(attemptsSheet, 'AttemptToken', attemptToken);
    writeObjectRow_(attemptsSheet, preparedRow, {
      StartedAt: now,
      DeadlineAt: deadlineAt,
      Status: 'started',
      Mode: 'online_started',
      AttemptNumber: access.nextAttemptNumber
    });
  } else {
    appendObject_(attemptsSheet, {
      AttemptToken: attemptToken,
      FormID: form.formId,
      StudentID: studentId,
      StudentName: studentName,
      Section: section,
      StartedAt: now,
      DeadlineAt: deadlineAt,
      Status: 'started',
      SubmittedAt: '',
      UserID: student.UserID,
      PreparedAt: '',
      PermitExpiresAt: '',
      OfflineStartedAt: '',
      Mode: 'online_started',
      AttemptNumber: access.nextAttemptNumber
    });
  }

  return {
    ok: true,
    attemptToken: attemptToken,
    startedAt: now.getTime(),
    deadlineAt: deadlineAt ? deadlineAt.getTime() : null,
    attemptNumber: access.nextAttemptNumber
  };
}

function submitResponse(sessionToken, payload) {
  var auth = requireSession_(sessionToken, ['student']);
  if (!payload || !payload.formId) throw new Error('Missing activity ID.');
  requireAssessmentScope_(auth, payload.formId);

  var form = getFormData_(String(payload.formId), true);
  if (!form) throw new Error('Learning activity not found.');
  if (!studentCanAccessForm_(auth.user, form)) throw new Error('This activity is not assigned to your section.');

  var studentId = String(auth.user.StudentID || '').trim();
  var studentName = String(auth.user.FullName || '').trim();
  var section = String(auth.user.Section || '').trim();
  var clientDurationSeconds = Math.max(0, Math.round(Number(payload.durationSeconds || 0)));
  var attemptToken = String(payload.attemptToken || '').trim();
  var violations = Array.isArray(payload.violations) ? payload.violations.slice(0, 100) : [];
  var autoSubmitted = Boolean(payload.autoSubmitted);
  var submissionReason = String(payload.submissionReason || (autoSubmitted ? 'automatic' : 'manual')).trim();
  var clientSubmissionId = String(payload.clientSubmissionId || '').trim();
  var offlineMode = Boolean(payload.offlineMode);
  var offlineQueuedAt = payload.offlineQueuedAt ? new Date(Number(payload.offlineQueuedAt)) : '';
  var syncedAt = new Date();

  if (!studentId) throw new Error('Your student record has no LRN.');
  if (!clientSubmissionId) clientSubmissionId = makeId_('C');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var responseSheet = ss.getSheetByName(APP.sheets.responses);
  var attemptsSheet = ss.getSheetByName(APP.sheets.attempts);
  var duplicateRow = findObjectRow_(responseSheet, 'ClientSubmissionID', clientSubmissionId);
  var duplicate = duplicateRow ? rowObject_(responseSheet, duplicateRow) : null;
  if (duplicate && responseBelongsToUser_(duplicate, auth.user)) {
    return responseResultFromRow_(form, duplicate, true);
  }
  var attemptAccess = getAttemptAccess_(auth.user, form);
  if (!attemptAccess.allowed) {
    throw new Error('You have already completed this activity. Ask your teacher to allow a re-attempt.');
  }

  var durationSeconds = clientDurationSeconds;
  var attemptRow = 0;
  var attempt = null;
  if (attemptToken) {
    attemptRow = findObjectRow_(attemptsSheet, 'AttemptToken', attemptToken);
    if (!attemptRow) throw new Error('The attempt record could not be verified. Reopen or download the activity again.');
    attempt = rowObject_(attemptsSheet, attemptRow);
    if (String(attempt.FormID) !== form.formId) throw new Error('Invalid attempt record.');
    if (String(attempt.UserID || '') && String(attempt.UserID) !== String(auth.user.UserID)) throw new Error('This attempt belongs to another account.');
    if (!String(attempt.UserID || '') && normalize_(attempt.StudentID) !== normalize_(studentId)) throw new Error('The LRN does not match this attempt.');
    if (String(attempt.Status) === 'submitted') throw new Error('This attempt has already been submitted.');

    if (offlineMode) {
      verifyOfflinePermit_(payload.offlinePermit, attemptToken, form, auth.user);
      if (['prepared', 'started'].indexOf(String(attempt.Status)) === -1) throw new Error('This offline attempt is no longer valid.');

      var offlineStartedMs = Number(payload.offlineStartedAt || 0);
      var offlineSubmittedMs = Number(payload.offlineSubmittedAt || 0);
      var permitIssued = Number(payload.offlinePermit.issuedAt || 0);
      var permitExpires = Number(payload.offlinePermit.expiresAt || 0);
      var tolerance = 5 * 60 * 1000;
      if (!offlineStartedMs || !offlineSubmittedMs || offlineSubmittedMs < offlineStartedMs) {
        throw new Error('The offline timer record is invalid.');
      }
      if (offlineStartedMs < permitIssued - tolerance || offlineStartedMs > syncedAt.getTime() + tolerance) {
        throw new Error('The offline start time could not be verified.');
      }
      if (offlineStartedMs > permitExpires || offlineSubmittedMs > permitExpires + tolerance) {
        throw new Error('The offline package expired before submission.');
      }

      durationSeconds = Math.max(0, Math.round((offlineSubmittedMs - offlineStartedMs) / 1000));
      if (form.timeLimitMinutes > 0 && durationSeconds >= form.timeLimitMinutes * 60) {
        submissionReason = 'time_expired';
        autoSubmitted = true;
      }
    } else {
      if (String(attempt.Status) !== 'started') throw new Error('This attempt has not been started online.');
      var startedAt = new Date(attempt.StartedAt);
      var clientSubmittedMs = Number(payload.clientSubmittedAt || 0);
      var nowMs = Date.now();
      var effectiveSubmittedMs = clientSubmittedMs >= startedAt.getTime() && clientSubmittedMs <= nowMs + 5 * 60 * 1000
        ? clientSubmittedMs
        : nowMs;
      durationSeconds = Math.max(0, Math.round((effectiveSubmittedMs - startedAt.getTime()) / 1000));
      var deadline = attempt.DeadlineAt ? new Date(attempt.DeadlineAt) : null;
      if (deadline && effectiveSubmittedMs >= deadline.getTime()) {
        submissionReason = 'time_expired';
        autoSubmitted = true;
      }
    }
  } else if (form.timeLimitMinutes > 0 || form.antiCheatEnabled) {
    throw new Error('A verified attempt is required. Reopen or download the activity and begin again.');
  }

  if (form.status !== 'published' && !attempt) {
    throw new Error('This activity is no longer accepting responses.');
  }


  var answers = payload.answers || {};
  var missing = [];
  form.questions.forEach(function(q) {
    if (!q.required) return;
    var value = answers[q.questionId];
    var emptyArray = Array.isArray(value) && value.length === 0;
    if (value === undefined || value === null || String(value).trim() === '' || emptyArray) {
      missing.push(q.question);
    }
  });
  var forcedSubmission = autoSubmitted || submissionReason === 'time_expired' || submissionReason === 'violation_limit';
  if (missing.length && !forcedSubmission) throw new Error('Please answer all required questions.');

  var score = 0;
  var totalPoints = 0;
  form.questions.forEach(function(q) {
    var points = Number(q.points || 0);
    if (form.isQuiz && points > 0) totalPoints += points;
    if (form.isQuiz && points > 0 && isCorrect_(q.type, answers[q.questionId], q.answer)) score += points;
  });

  var percentage = totalPoints > 0 ? Math.round((score / totalPoints) * 100) : '';
  var responseId = makeId_('R');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var freshDuplicateRow = findObjectRow_(responseSheet, 'ClientSubmissionID', clientSubmissionId);
    var freshDuplicate = freshDuplicateRow ? rowObject_(responseSheet, freshDuplicateRow) : null;
    if (freshDuplicate && responseBelongsToUser_(freshDuplicate, auth.user)) {
      return responseResultFromRow_(form, freshDuplicate, true);
    }
    var freshAccess = getAttemptAccess_(auth.user, form, true);
    if (!freshAccess.allowed) {
      throw new Error('You have already completed this activity. Ask your teacher to allow a re-attempt.');
    }
    var attemptNumber = freshAccess.nextAttemptNumber;

    var submittedAt = new Date();
    appendObject_(responseSheet, {
      Timestamp: submittedAt,
      FormID: form.formId,
      ResponseID: responseId,
      StudentID: studentId,
      StudentName: studentName,
      Section: section,
      Score: score,
      TotalPoints: totalPoints,
      AnswersJSON: JSON.stringify(answers),
      Percentage: percentage,
      DurationSeconds: durationSeconds,
      AttemptToken: attemptToken,
      ViolationCount: violations.length,
      ViolationDetailsJSON: JSON.stringify(violations),
      AutoSubmitted: forcedSubmission,
      SubmissionReason: submissionReason,
      SubmittedByUserID: auth.user.UserID,
      ClientSubmissionID: clientSubmissionId,
      OfflineMode: offlineMode,
      OfflineQueuedAt: offlineQueuedAt,
      SyncedAt: syncedAt,
      AttemptNumber: attemptNumber
    });
    if (attemptRow) {
      var attemptUpdate = { Status: 'submitted', SubmittedAt: submittedAt, AttemptNumber: attemptNumber };
      if (offlineMode) {
        attemptUpdate.OfflineStartedAt = new Date(Number(payload.offlineStartedAt));
        attemptUpdate.StartedAt = new Date(Number(payload.offlineStartedAt));
        attemptUpdate.DeadlineAt = form.timeLimitMinutes > 0
          ? new Date(Number(payload.offlineStartedAt) + form.timeLimitMinutes * 60 * 1000)
          : '';
        attemptUpdate.Mode = 'offline_submitted';
      }
      writeObjectRow_(attemptsSheet, attemptRow, attemptUpdate);
    }
    updateFormStats_(ss.getSheetByName(APP.sheets.formStats), form.formId, totalPoints > 0 ? percentage : null, durationSeconds, submittedAt);
    updateStudentProgress_(auth.user, form.formId, {
      responseId: responseId,
      score: score,
      totalPoints: totalPoints,
      percentage: totalPoints > 0 ? percentage : null,
      completedAt: submittedAt.getTime(),
      attemptCount: attemptNumber
    });
    touchVersion_('RESPONSES_VERSION');
  } finally {
    lock.releaseLock();
  }

  return {
    ok: true,
    responseId: responseId,
    title: form.title,
    score: form.isQuiz && form.showScore ? score : null,
    totalPoints: form.isQuiz && form.showScore ? totalPoints : null,
    percentage: form.isQuiz && form.showScore && totalPoints > 0 ? percentage : null,
    message: offlineMode
      ? 'Your offline submission was synchronized successfully.'
      : (forcedSubmission
        ? (submissionReason === 'time_expired'
          ? 'Time expired. Your saved answers were submitted automatically.'
          : 'Your saved answers were submitted automatically.')
        : (form.isQuiz && !form.showScore
          ? 'Your work was submitted. Your teacher will release the score.'
          : 'Your work was submitted successfully.')),
    autoSubmitted: forcedSubmission,
    submissionReason: submissionReason,
    violationCount: violations.length,
    durationSeconds: durationSeconds,
    attemptNumber: attemptNumber,
    offlineMode: offlineMode,
    duplicate: false
  };
}

function responseResultFromRow_(form, row, duplicate) {
  var totalPoints = Number(row.TotalPoints || 0);
  var score = Number(row.Score || 0);
  var percentage = totalPoints > 0 ? Math.round(percentageOf_(row)) : null;
  return {
    ok: true,
    responseId: row.ResponseID,
    title: form.title,
    score: form.isQuiz && form.showScore ? score : null,
    totalPoints: form.isQuiz && form.showScore ? totalPoints : null,
    percentage: form.isQuiz && form.showScore ? percentage : null,
    message: 'This submission was already synchronized.',
    autoSubmitted: toBool_(row.AutoSubmitted),
    submissionReason: String(row.SubmissionReason || 'manual'),
    violationCount: Number(row.ViolationCount || 0),
    durationSeconds: Number(row.DurationSeconds || 0),
    attemptNumber: Math.max(1, Number(row.AttemptNumber || 1)),
    offlineMode: toBool_(row.OfflineMode),
    duplicate: Boolean(duplicate)
  };
}

// -----------------------------------------------------------------------------
// Data helpers
// -----------------------------------------------------------------------------

function rebuildAttemptNumbers_(ss) {
  var sheet = ss.getSheetByName(APP.sheets.responses);
  if (!sheet || sheet.getLastRow() < 2) return;
  var headers = headerMap_(sheet);
  if (!headers.AttemptNumber) return;
  var rows = sheetObjects_(sheet).map(function(item, index) { item.__row = index + 2; return item; });
  rows.sort(function(a, b) { return new Date(a.Timestamp || 0) - new Date(b.Timestamp || 0); });
  var counts = {};
  rows.forEach(function(item) {
    var key = String(item.FormID || '') + '|' + normalizeLrn_(item.StudentID);
    counts[key] = (counts[key] || 0) + 1;
    if (Number(item.AttemptNumber || 0) !== counts[key]) {
      sheet.getRange(item.__row, headers.AttemptNumber).setValue(counts[key]);
    }
  });
}

function rebuildQuestionCounts_(ss) {
  var formsSheet = ss.getSheetByName(APP.sheets.forms);
  var questionsSheet = ss.getSheetByName(APP.sheets.questions);
  if (!formsSheet || !questionsSheet || formsSheet.getLastRow() < 2) return;
  var counts = {};
  sheetObjects_(questionsSheet).forEach(function(question) {
    var formId = String(question.FormID || '');
    counts[formId] = (counts[formId] || 0) + 1;
  });
  var map = headerMap_(formsSheet);
  var formIdColumn = map.FormID;
  var countColumn = map.QuestionCount;
  if (!formIdColumn || !countColumn) return;
  var lastRow = formsSheet.getLastRow();
  var formIds = formsSheet.getRange(2, formIdColumn, lastRow - 1, 1).getValues();
  var values = formIds.map(function(row) { return [counts[String(row[0])] || 0]; });
  formsSheet.getRange(2, countColumn, values.length, 1).setValues(values);
}

function rebuildFormStats_(ss) {
  var statsSheet = ss.getSheetByName(APP.sheets.formStats);
  var responsesSheet = ss.getSheetByName(APP.sheets.responses);
  if (!statsSheet || !responsesSheet) return;

  var grouped = {};
  sheetObjects_(responsesSheet).forEach(function(response) {
    var formId = String(response.FormID || '').trim();
    if (!formId) return;
    if (!grouped[formId]) {
      grouped[formId] = {
        FormID: formId,
        ResponseCount: 0,
        ScoredCount: 0,
        PercentageSum: 0,
        AveragePercentage: '',
        HighestPercentage: '',
        LowestPercentage: '',
        DurationSum: 0,
        AverageDurationSeconds: 0,
        LastResponseAt: ''
      };
    }

    var stat = grouped[formId];
    stat.ResponseCount += 1;
    stat.DurationSum += Number(response.DurationSeconds || 0);
    if (Number(response.TotalPoints || 0) > 0) {
      var percentage = percentageOf_(response);
      stat.ScoredCount += 1;
      stat.PercentageSum += percentage;
      stat.HighestPercentage = stat.HighestPercentage === '' ? percentage : Math.max(Number(stat.HighestPercentage), percentage);
      stat.LowestPercentage = stat.LowestPercentage === '' ? percentage : Math.min(Number(stat.LowestPercentage), percentage);
    }
    if (!stat.LastResponseAt || new Date(response.Timestamp).getTime() > new Date(stat.LastResponseAt).getTime()) {
      stat.LastResponseAt = response.Timestamp;
    }
  });

  if (statsSheet.getLastRow() > 1) {
    statsSheet.getRange(2, 1, statsSheet.getLastRow() - 1, statsSheet.getLastColumn()).clearContent();
  }

  var headers = getSheetHeaders_(statsSheet);
  var rows = Object.keys(grouped).map(function(formId) {
    var stat = grouped[formId];
    stat.AveragePercentage = stat.ScoredCount
      ? Math.round((stat.PercentageSum / stat.ScoredCount) * 100) / 100
      : '';
    stat.AverageDurationSeconds = stat.ResponseCount
      ? Math.round(stat.DurationSum / stat.ResponseCount)
      : 0;
    return headers.map(function(header) {
      return stat[header] === undefined ? '' : stat[header];
    });
  });

  if (rows.length) statsSheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

function updateFormStats_(statsSheet, formId, percentage, durationSeconds, timestamp) {
  var row = findObjectRow_(statsSheet, 'FormID', formId);
  if (!row) {
    appendObject_(statsSheet, {
      FormID: formId,
      ResponseCount: 1,
      ScoredCount: percentage === null ? 0 : 1,
      PercentageSum: percentage === null ? 0 : Number(percentage),
      AveragePercentage: percentage === null ? '' : Number(percentage),
      HighestPercentage: percentage === null ? '' : Number(percentage),
      LowestPercentage: percentage === null ? '' : Number(percentage),
      DurationSum: Number(durationSeconds || 0),
      AverageDurationSeconds: Number(durationSeconds || 0),
      LastResponseAt: timestamp
    });
    return;
  }

  var current = rowObject_(statsSheet, row);
  var responseCount = Number(current.ResponseCount || 0) + 1;
  var scoredCount = Number(current.ScoredCount || 0);
  var percentageSum = Number(current.PercentageSum || 0);
  var durationSum = Number(current.DurationSum || 0) + Number(durationSeconds || 0);
  var highest = current.HighestPercentage === '' ? null : Number(current.HighestPercentage);
  var lowest = current.LowestPercentage === '' ? null : Number(current.LowestPercentage);

  if (percentage !== null) {
    scoredCount += 1;
    percentageSum += Number(percentage);
    highest = highest === null ? Number(percentage) : Math.max(highest, Number(percentage));
    lowest = lowest === null ? Number(percentage) : Math.min(lowest, Number(percentage));
  }

  writeObjectRow_(statsSheet, row, {
    ResponseCount: responseCount,
    ScoredCount: scoredCount,
    PercentageSum: percentageSum,
    AveragePercentage: scoredCount ? Math.round((percentageSum / scoredCount) * 100) / 100 : '',
    HighestPercentage: highest === null ? '' : highest,
    LowestPercentage: lowest === null ? '' : lowest,
    DurationSum: durationSum,
    AverageDurationSeconds: responseCount ? Math.round(durationSum / responseCount) : 0,
    LastResponseAt: timestamp
  });
}

function rebuildStudentProgress_(ss) {
  var progressSheet = ss.getSheetByName(APP.sheets.studentProgress);
  var responsesSheet = ss.getSheetByName(APP.sheets.responses);
  var usersSheet = ss.getSheetByName(APP.sheets.users);
  if (!progressSheet || !responsesSheet || !usersSheet) return;

  var usersByStudentId = {};
  sheetObjects_(usersSheet).forEach(function(user) {
    if (normalize_(user.Role) === 'student' && user.StudentID) {
      usersByStudentId[normalizeLrn_(user.StudentID)] = user;
    }
  });

  var grouped = {};
  sheetObjects_(responsesSheet).forEach(function(response) {
    var userId = String(response.SubmittedByUserID || '');
    var user = userId ? null : usersByStudentId[normalizeLrn_(response.StudentID)];
    if (!userId && user) userId = String(user.UserID || '');
    if (!userId) return;
    var formId = String(response.FormID || '');
    if (!formId) return;
    if (!grouped[userId]) grouped[userId] = { studentId: response.StudentID || (user && user.StudentID) || '', progress: {} };
    var existing = grouped[userId].progress[formId] || { attemptCount: 0, completedAt: 0 };
    existing.attemptCount = Number(existing.attemptCount || 0) + 1;
    var timestamp = new Date(response.Timestamp || 0).getTime();
    if (timestamp >= Number(existing.completedAt || 0)) {
      existing.responseId = response.ResponseID;
      existing.score = Number(response.Score || 0);
      existing.totalPoints = Number(response.TotalPoints || 0);
      existing.percentage = Number(response.TotalPoints || 0) > 0 ? Math.round(percentageOf_(response)) : null;
      existing.completedAt = timestamp;
    }
    grouped[userId].progress[formId] = existing;
  });

  if (progressSheet.getLastRow() > 1) {
    progressSheet.getRange(2, 1, progressSheet.getLastRow() - 1, progressSheet.getLastColumn()).clearContent();
  }
  var headers = getSheetHeaders_(progressSheet);
  var rows = Object.keys(grouped).map(function(userId) {
    var item = grouped[userId];
    var object = {
      UserID: userId,
      StudentID: item.studentId,
      ProgressJSON: JSON.stringify(item.progress),
      UpdatedAt: new Date()
    };
    return headers.map(function(header) { return object[header] === undefined ? '' : object[header]; });
  });
  if (rows.length) progressSheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

function getStudentProgressMap_(user, forceFresh) {
  var userId = String(user.UserID || user.userId || '');
  if (!userId) return {};
  var cacheKey = 'student_progress_' + userId;
  if (!forceFresh) {
    var cached = getJsonCache_(cacheKey);
    if (cached) return cached;
  }
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.studentProgress);
  var row = findObjectRow_(sheet, 'UserID', userId);
  var result = row ? safeJson_(rowObject_(sheet, row).ProgressJSON, {}) : {};
  putJsonCache_(cacheKey, result, APP.dataCacheSeconds);
  return result;
}

function updateStudentProgress_(user, formId, progressItem) {
  var userId = String(user.UserID || user.userId || '');
  if (!userId) return;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.studentProgress);
  var row = findObjectRow_(sheet, 'UserID', userId);
  var progress = row ? safeJson_(rowObject_(sheet, row).ProgressJSON, {}) : {};
  progress[String(formId)] = progressItem;
  var object = {
    UserID: userId,
    StudentID: user.StudentID || user.studentId || '',
    ProgressJSON: JSON.stringify(progress),
    UpdatedAt: new Date()
  };
  if (row) writeObjectRow_(sheet, row, object);
  else appendObject_(sheet, object);
  putJsonCache_('student_progress_' + userId, progress, APP.dataCacheSeconds);
  CacheService.getScriptCache().remove('published_' + userId + '_' + String(formId) + '_' + getVersion_('FORMS_VERSION'));
}

function removeFormFromAllProgress_(formId) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.studentProgress);
  if (!sheet || sheet.getLastRow() < 2) return;
  var rows = sheetObjects_(sheet);
  rows.forEach(function(item) {
    var progress = safeJson_(item.ProgressJSON, {});
    if (!Object.prototype.hasOwnProperty.call(progress, formId)) return;
    delete progress[formId];
    var row = findObjectRow_(sheet, 'UserID', item.UserID);
    if (row) writeObjectRow_(sheet, row, { ProgressJSON: JSON.stringify(progress), UpdatedAt: new Date() });
  });
}

function validateForm_(form) {
  if (!form) throw new Error('Activity data is missing.');
  if (!String(form.title || '').trim()) throw new Error('Activity title is required.');
  if (!Array.isArray(form.questions) || form.questions.length === 0) throw new Error('Add at least one question.');

  form.questions.forEach(function(q, index) {
    var questionText = String(q.question || '').trim();
    var imageUrl = safeImageUrl_(q.imageUrl);
    if (!questionText && !imageUrl) throw new Error('Question ' + (index + 1) + ' needs text or an image.');
    var type = String(q.type || 'multiple_choice');
    if (['multiple_choice', 'checkbox', 'dropdown'].indexOf(type) >= 0) {
      var rawOptions = Array.isArray(q.options) ? q.options : [];
      var optionImages = Array.isArray(q.optionImages) ? q.optionImages : [];
      var validCount = 0;
      rawOptions.forEach(function(v, optionIndex) {
        if (String(v || '').trim() || safeImageUrl_(optionImages[optionIndex])) validCount += 1;
      });
      if (validCount < 2) throw new Error('Question ' + (index + 1) + ' needs at least two choices.');
    }
  });
}

function replaceQuestions_(sheet, formId, questions) {
  deleteRowsMatchingHeader_(sheet, 'FormID', formId);
  if (!questions.length) return;

  var headers = getSheetHeaders_(sheet);
  var values = questions.map(function(q, index) {
    var type = String(q.type || 'multiple_choice');
    var rawOptions = Array.isArray(q.options) ? q.options : [];
    var rawImages = Array.isArray(q.optionImages) ? q.optionImages : [];
    var options = [];
    var optionImages = [];
    rawOptions.forEach(function(value, optionIndex) {
      var text = String(value || '').trim();
      var image = safeImageUrl_(rawImages[optionIndex]);
      if (!text && image) text = 'Choice ' + (optionIndex + 1);
      if (!text && !image) return;
      options.push(text);
      optionImages.push(image);
    });
    var answer = q.answer;
    if (type === 'checkbox' && !Array.isArray(answer)) answer = answer ? [answer] : [];
    if (type !== 'checkbox' && Array.isArray(answer)) answer = answer[0] || '';

    var object = {
      FormID: formId,
      QuestionID: q.questionId || makeId_('Q'),
      Order: index + 1,
      Type: type,
      Question: String(q.question || '').trim(),
      Required: Boolean(q.required),
      OptionsJSON: JSON.stringify(options),
      AnswerJSON: JSON.stringify(answer === undefined ? '' : answer),
      Points: Number(q.points || 0),
      ImageURL: safeImageUrl_(q.imageUrl),
      OptionImagesJSON: JSON.stringify(optionImages)
    };
    return headers.map(function(h) { return object[h] === undefined ? '' : object[h]; });
  });

  sheet.getRange(sheet.getLastRow() + 1, 1, values.length, headers.length).setValues(values);
}

function getFormData_(formId, allowMissing) {
  var cleanFormId = String(formId || '').trim();
  var cacheKey = 'form_' + cleanFormId + '_' + getVersion_('FORMS_VERSION');
  var cached = getJsonCache_(cacheKey);
  if (cached) return cached;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var formsSheet = ss.getSheetByName(APP.sheets.forms);
  var formRow = findObjectRow_(formsSheet, 'FormID', cleanFormId);
  var row = formRow ? rowObject_(formsSheet, formRow) : null;

  if (!row) {
    if (allowMissing) return null;
    throw new Error('Activity not found.');
  }

  var questionsSheet = ss.getSheetByName(APP.sheets.questions);
  var questionRows = getRowsMatchingHeader_(questionsSheet, 'FormID', cleanFormId);
  var questions = readObjectRows_(questionsSheet, questionRows)
    .map(function(q) {
      return {
        questionId: q.QuestionID,
        order: Number(q.Order || 0),
        type: q.Type,
        question: q.Question,
        required: toBool_(q.Required),
        options: safeJson_(q.OptionsJSON, []),
        optionImages: safeJson_(q.OptionImagesJSON, []),
        imageUrl: safeImageUrl_(q.ImageURL),
        answer: safeJson_(q.AnswerJSON, ''),
        points: Number(q.Points || 0)
      };
    })
    .sort(function(a, b) { return a.order - b.order; });

  var result = {
    formId: row.FormID,
    title: row.Title,
    description: row.Description,
    subject: row.Subject || 'General',
    estimatedMinutes: Number(row.EstimatedMinutes || 10),
    accent: normalizeAccent_(row.Accent),
    icon: row.Icon || '📘',
    isQuiz: toBool_(row.IsQuiz),
    activityType: normalizeActivityType_(row.ActivityType, toBool_(row.IsQuiz)),
    assessmentCode: normalizeAssessmentCode_(row.AssessmentCode),
    status: row.Status || 'draft',
    limitOneResponse: toBool_(row.LimitOneResponse),
    showScore: toBool_(row.ShowScore),
    timeLimitMinutes: Math.max(0, Number(row.TimeLimitMinutes || 0)),
    antiCheatEnabled: toBool_(row.AntiCheatEnabled),
    maxViolations: Math.max(1, Number(row.MaxViolations || 3)),
    requireFullscreen: toBool_(row.RequireFullscreen),
    ownerUserId: row.OwnerUserID,
    ownerName: row.OwnerName || 'Unassigned',
    targetSections: String(row.TargetSections || ''),
    version: row.UpdatedAt ? new Date(row.UpdatedAt).getTime() : 0,
    questions: questions
  };

  putJsonCache_(cacheKey, result, APP.formCacheSeconds);
  return result;
}

function requireFormPermission_(user, form) {
  if (normalize_(user.Role) === 'admin') return true;
  var owner = String(form.OwnerUserID || form.ownerUserId || '');
  if (owner !== String(user.UserID)) throw new Error('You do not have permission to manage this activity.');
  return true;
}


function requireAssessmentScope_(auth, formId) {
  if (!auth || normalize_(auth.user && auth.user.Role) !== 'student') return true;
  var scoped = String(auth.session && auth.session.AccessFormID || '').trim();
  if (!scoped) throw new Error('Enter the assessment code and LRN again.');
  if (scoped !== String(formId || '').trim()) {
    throw new Error('Enter the assessment code for this activity.');
  }
  return true;
}

function studentCanAccessForm_(student, form) {
  var raw = String(form.TargetSections || form.targetSections || '').trim();
  if (!raw || normalize_(raw) === 'all') return true;
  var allowed = raw.split(',').map(normalize_).filter(Boolean);
  return allowed.indexOf(normalize_(student.Section)) >= 0;
}

function responseBelongsToUser_(response, user) {
  if (String(response.SubmittedByUserID || '') && String(response.SubmittedByUserID) === String(user.UserID)) return true;
  return normalize_(response.StudentID) === normalize_(user.StudentID);
}

function getUserById_(userId) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.users);
  var row = findObjectRow_(sheet, 'UserID', userId);
  return row ? rowObject_(sheet, row) : null;
}

function sanitizeUser_(u) {
  return {
    userId: u.UserID,
    username: u.Username,
    fullName: u.FullName,
    role: normalize_(u.Role),
    studentId: u.StudentID || '',
    section: u.Section || '',
    status: normalize_(u.Status || 'active'),
    mustChangePassword: toBool_(u.MustChangePassword),
    createdAt: formatDate_(u.CreatedAt),
    lastLogin: formatDate_(u.LastLogin)
  };
}

function requireSession_(sessionToken, allowedRoles) {
  assertAppReady_();
  var token = String(sessionToken || '').trim();
  if (!token) throw new Error('Your session has expired. Please log in again.');

  var sessionHash = hashToken_(token);
  var cached = getCachedAuth_(sessionHash);
  if (cached && Number(cached.expiresAt || 0) > Date.now()) {
    var cachedRole = normalize_(cached.user.Role);
    if (allowedRoles && allowedRoles.length && allowedRoles.indexOf(cachedRole) === -1) {
      throw new Error('Your account is not allowed to perform this action.');
    }
    return {
      user: cached.user,
      session: {
        ExpiresAt: new Date(cached.expiresAt),
        LastSeenAt: new Date(cached.lastSeenAt || Date.now()),
        AccessFormID: String(cached.accessFormId || '')
      },
      sessionHash: sessionHash,
      sessionRow: 0
    };
  }

  var sessionsSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.sessions);
  var sessionRow = findObjectRow_(sessionsSheet, 'SessionTokenHash', sessionHash);
  if (!sessionRow) throw new Error('Your session has expired. Please log in again.');

  var session = rowObject_(sessionsSheet, sessionRow);
  if (normalize_(session.Status) !== 'active') throw new Error('Your session is no longer active. Please log in again.');

  var expiresAt = new Date(session.ExpiresAt).getTime();
  if (!expiresAt || expiresAt <= Date.now()) {
    writeObjectRow_(sessionsSheet, sessionRow, { Status: 'expired', LastSeenAt: new Date() });
    clearAuthCacheByHash_(sessionHash);
    throw new Error('Your session has expired. Please log in again.');
  }

  var user = getUserById_(session.UserID);
  if (!user || normalize_(user.Status) !== 'active') {
    writeObjectRow_(sessionsSheet, sessionRow, { Status: 'revoked', LastSeenAt: new Date() });
    clearAuthCacheByHash_(sessionHash);
    throw new Error('This account is inactive. Contact the administrator.');
  }

  var role = normalize_(user.Role);
  if (allowedRoles && allowedRoles.length && allowedRoles.indexOf(role) === -1) {
    throw new Error('Your account is not allowed to perform this action.');
  }

  var lastSeenAt = session.LastSeenAt ? new Date(session.LastSeenAt).getTime() : 0;
  var now = Date.now();
  if (!lastSeenAt || now - lastSeenAt >= APP.lastSeenWriteMinutes * 60 * 1000) {
    writeObjectRow_(sessionsSheet, sessionRow, { LastSeenAt: new Date(now), Role: role });
    lastSeenAt = now;
  }

  cacheAuth_(sessionHash, user, expiresAt, lastSeenAt || now, String(session.AccessFormID || ''));
  return { user: user, session: session, sessionHash: sessionHash, sessionRow: sessionRow };
}

function cleanupExpiredSessions_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(APP.sheets.sessions);
  if (!sheet || sheet.getLastRow() < 2) return;
  var rows = sheetObjects_(sheet);
  rows.forEach(function(s) {
    if (normalize_(s.Status) === 'active' && s.ExpiresAt && new Date(s.ExpiresAt).getTime() <= Date.now()) {
      var row = findObjectRow_(sheet, 'SessionTokenHash', s.SessionTokenHash);
      if (row) writeObjectRow_(sheet, row, { Status: 'expired' });
    }
  });
}

function revokeUserSessions_(userId) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.sessions);
  if (!sheet || sheet.getLastRow() < 2) return;
  sheetObjects_(sheet).forEach(function(s) {
    if (String(s.UserID) === String(userId) && normalize_(s.Status) === 'active') {
      var row = findObjectRow_(sheet, 'SessionTokenHash', s.SessionTokenHash);
      if (row) writeObjectRow_(sheet, row, { Status: 'revoked', LastSeenAt: new Date() });
      clearAuthCacheByHash_(String(s.SessionTokenHash || ''));
    }
  });
}

function revokeUserSessionsExcept_(userId, keepHash) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.sessions);
  if (!sheet || sheet.getLastRow() < 2) return;
  sheetObjects_(sheet).forEach(function(s) {
    if (String(s.UserID) === String(userId) && String(s.SessionTokenHash) !== String(keepHash) && normalize_(s.Status) === 'active') {
      var row = findObjectRow_(sheet, 'SessionTokenHash', s.SessionTokenHash);
      if (row) writeObjectRow_(sheet, row, { Status: 'revoked', LastSeenAt: new Date() });
      clearAuthCacheByHash_(String(s.SessionTokenHash || ''));
    }
  });
}

function clearUserAuthCaches_(userId) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(APP.sheets.sessions);
  if (!sheet || sheet.getLastRow() < 2) return;
  sheetObjects_(sheet).forEach(function(s) {
    if (String(s.UserID) === String(userId)) {
      clearAuthCacheByHash_(String(s.SessionTokenHash || ''));
    }
  });
}

function assertAppReady_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('APP_SCHEMA_READY') === 'true') return true;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var missing = Object.keys(APP.headers).filter(function(name) {
    return !ss.getSheetByName(name);
  });
  if (missing.length) {
    throw new Error('The app has not been set up. Open the spreadsheet and run setupApp once.');
  }

  props.setProperty('APP_SCHEMA_READY', 'true');
  if (!props.getProperty('FORMS_VERSION')) touchVersion_('FORMS_VERSION');
  if (!props.getProperty('RESPONSES_VERSION')) touchVersion_('RESPONSES_VERSION');
  if (!props.getProperty('USERS_VERSION')) touchVersion_('USERS_VERSION');
  return true;
}

function authCacheKey_(sessionHash) {
  return 'auth_' + String(sessionHash || '');
}

function cacheAuth_(sessionHash, user, expiresAt, lastSeenAt, accessFormId) {
  var remainingSeconds = Math.max(1, Math.floor((Number(expiresAt) - Date.now()) / 1000));
  var ttl = Math.min(APP.authCacheSeconds, remainingSeconds);
  var payload = {
    user: user,
    expiresAt: Number(expiresAt),
    lastSeenAt: Number(lastSeenAt || Date.now()),
    accessFormId: String(accessFormId || '')
  };
  putJsonCache_(authCacheKey_(sessionHash), payload, ttl);
}

function getCachedAuth_(sessionHash) {
  return getJsonCache_(authCacheKey_(sessionHash));
}

function clearAuthCacheByHash_(sessionHash) {
  if (!sessionHash) return;
  CacheService.getScriptCache().remove(authCacheKey_(sessionHash));
}

function getVersion_(name) {
  return PropertiesService.getScriptProperties().getProperty(name) || '1';
}

function touchVersion_(name) {
  var value = String(Date.now()) + '_' + Utilities.getUuid().slice(0, 8);
  PropertiesService.getScriptProperties().setProperty(name, value);
  return value;
}

function getJsonCache_(key) {
  try {
    var value = CacheService.getScriptCache().get(String(key));
    return value ? JSON.parse(value) : null;
  } catch (error) {
    return null;
  }
}

function putJsonCache_(key, value, seconds) {
  try {
    var json = JSON.stringify(value);
    if (json.length > 90000) return false;
    CacheService.getScriptCache().put(String(key), json, Math.max(1, Number(seconds || 60)));
    return true;
  } catch (error) {
    return false;
  }
}

function maybeCleanupExpiredSessions_() {
  var props = PropertiesService.getScriptProperties();
  var last = Number(props.getProperty('LAST_SESSION_CLEANUP') || 0);
  if (Date.now() - last < 6 * 60 * 60 * 1000) return;
  props.setProperty('LAST_SESSION_CLEANUP', String(Date.now()));
  cleanupExpiredSessions_();
}

function hashPassword_(password, salt) {
  var pepper = PropertiesService.getScriptProperties().getProperty('PASSWORD_PEPPER') || '';
  var bytes = Utilities.computeHmacSha256Signature(
    String(password) + '|' + String(salt),
    pepper,
    Utilities.Charset.UTF_8
  );
  return Utilities.base64EncodeWebSafe(bytes);
}

function hashToken_(token) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes);
}

function makeSessionToken_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}

function makeSalt_() {
  return Utilities.getUuid().replace(/-/g, '');
}

function validatePassword_(password) {
  var p = String(password || '');
  if (p.length < 8) throw new Error('Password must contain at least 8 characters.');
}

function normalizeUsername_(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, '');
}

function normalizeSectionList_(value) {
  var items = Array.isArray(value) ? value : String(value || '').split(',');
  var unique = [];
  items.map(function(v) { return String(v).trim(); }).filter(Boolean).forEach(function(v) {
    if (unique.map(normalize_).indexOf(normalize_(v)) === -1) unique.push(v);
  });
  return unique.join(', ');
}

function isCorrect_(type, given, expected) {
  if (expected === undefined || expected === null || expected === '') return false;
  if (type === 'checkbox') {
    var a = (Array.isArray(given) ? given : [given]).map(normalize_).filter(Boolean).sort();
    var b = (Array.isArray(expected) ? expected : [expected]).map(normalize_).filter(Boolean).sort();
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return normalize_(given) === normalize_(expected);
}

function countQuestions_(ss, formId) {
  return sheetObjects_(ss.getSheetByName(APP.sheets.questions))
    .filter(function(q) { return String(q.FormID) === String(formId); }).length;
}

function percentageOf_(row) {
  var total = Number(row.TotalPoints || 0);
  if (!total) return Number(row.Percentage || 0);
  return (Number(row.Score || 0) / total) * 100;
}

function average_(numbers) {
  return numbers.length ? numbers.reduce(function(a, b) { return a + Number(b || 0); }, 0) / numbers.length : 0;
}


function normalizeLrn_(value) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .replace(/\D/g, '');
}

function validateLrn_(value) {
  var lrn = normalizeLrn_(value);
  if (!/^\d{6,20}$/.test(lrn)) {
    throw new Error('LRN must contain 6–20 digits.');
  }
  return lrn;
}

function normalizeAssessmentCode_(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function validateAssessmentCode_(value) {
  var code = normalizeAssessmentCode_(value);
  if (!/^[A-Z0-9][A-Z0-9-]{3,19}$/.test(code)) {
    throw new Error('Assessment code must contain 4–20 letters, numbers, or hyphens.');
  }
  return code;
}

function generateAssessmentCode_(ss, ignoreFormId) {
  var formsSheet = ss.getSheetByName(APP.sheets.forms);
  var used = {};
  sheetObjects_(formsSheet).forEach(function(item) {
    if (String(item.FormID || '') === String(ignoreFormId || '')) return;
    var code = normalizeAssessmentCode_(item.AssessmentCode);
    if (code) used[code] = true;
  });

  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (var attempt = 0; attempt < 100; attempt++) {
    var code = '';
    for (var i = 0; i < 6; i++) {
      code += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    if (!used[code]) return code;
  }
  return 'A' + String(Date.now()).slice(-7);
}

function findFormByAssessmentCode_(ss, assessmentCode) {
  var code = normalizeAssessmentCode_(assessmentCode);
  if (!code) return null;
  var formsSheet = ss.getSheetByName(APP.sheets.forms);
  return sheetObjects_(formsSheet).find(function(item) {
    return normalizeAssessmentCode_(item.AssessmentCode) === code;
  }) || null;
}

function ensureAssessmentCodes_(ss) {
  var sheet = ss.getSheetByName(APP.sheets.forms);
  if (!sheet || sheet.getLastRow() < 2) return false;
  var rows = sheetObjects_(sheet);
  var used = {};
  var changed = false;

  rows.forEach(function(item) {
    var row = findObjectRow_(sheet, 'FormID', item.FormID);
    if (!row) return;

    var code = normalizeAssessmentCode_(item.AssessmentCode);
    if (!code || used[code]) {
      code = generateAssessmentCode_(ss, item.FormID);
      while (used[code]) code = generateAssessmentCode_(ss, item.FormID);
      writeObjectRow_(sheet, row, { AssessmentCode: code, UpdatedAt: item.UpdatedAt || new Date() });
      changed = true;
    }
    used[code] = true;
  });

  if (changed) touchVersion_('FORMS_VERSION');
  return changed;
}

function normalizeActivityType_(value, isQuiz) {
  var type = normalize_(value).replace(/\s+/g, '_');
  var allowed = ['quiz', 'assignment', 'summative', 'activity', 'exam'];
  if (allowed.indexOf(type) >= 0) return type;
  return toBool_(isQuiz) ? 'quiz' : 'activity';
}

function normalizeAccent_(value) {
  var allowed = ['violet', 'blue', 'green', 'orange', 'pink', 'teal'];
  var v = String(value || '').toLowerCase();
  return allowed.indexOf(v) >= 0 ? v : 'violet';
}

function normalize_(value) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getSheetHeaders_(sheet) {
  var key = String(sheet.getSheetId());
  if (RUNTIME.sheetHeaders[key]) return RUNTIME.sheetHeaders[key].slice();
  if (sheet.getLastColumn() === 0) return [];
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  RUNTIME.sheetHeaders[key] = headers;
  return headers.slice();
}

function headerMap_(sheet) {
  var key = String(sheet.getSheetId());
  if (RUNTIME.headerMaps[key]) return RUNTIME.headerMaps[key];
  var headers = getSheetHeaders_(sheet);
  var map = {};
  headers.forEach(function(h, i) { map[h] = i + 1; });
  RUNTIME.headerMaps[key] = map;
  return map;
}

function sheetObjects_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  if (lastRow < 2 || lastColumn < 1) return [];
  var values = sheet.getRange(1, 1, lastRow, lastColumn).getValues();
  var headers = values[0].map(String);
  return values.slice(1)
    .filter(function(row) { return row.some(function(v) { return v !== ''; }); })
    .map(function(row) {
      var obj = {};
      headers.forEach(function(h, i) { obj[h] = row[i]; });
      return obj;
    });
}

function rowObject_(sheet, rowNumber) {
  var headers = getSheetHeaders_(sheet);
  var values = sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0];
  var obj = {};
  headers.forEach(function(h, i) { obj[h] = values[i]; });
  return obj;
}

function writeObjectRow_(sheet, rowNumber, object) {
  var headers = getSheetHeaders_(sheet);
  if (!headers.length) return;
  var range = sheet.getRange(rowNumber, 1, 1, headers.length);
  var row = range.getValues()[0];
  var changed = false;

  headers.forEach(function(header, index) {
    if (Object.prototype.hasOwnProperty.call(object, header)) {
      row[index] = object[header];
      changed = true;
    }
  });

  if (changed) range.setValues([row]);
}

function appendObject_(sheet, object) {
  var headers = getSheetHeaders_(sheet);
  var row = headers.map(function(h) { return object[h] === undefined ? '' : object[h]; });
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
}

function findObjectRow_(sheet, headerName, value) {
  var map = headerMap_(sheet);
  var column = map[headerName];
  var lastRow = sheet.getLastRow();
  if (!column || lastRow < 2) return 0;

  var match = sheet.getRange(2, column, lastRow - 1, 1)
    .createTextFinder(String(value))
    .matchCase(true)
    .matchEntireCell(true)
    .findNext();
  return match ? match.getRow() : 0;
}

function getRowsMatchingHeader_(sheet, headerName, value) {
  var map = headerMap_(sheet);
  var column = map[headerName];
  var lastRow = sheet.getLastRow();
  if (!column || lastRow < 2) return [];
  var values = sheet.getRange(2, column, lastRow - 1, 1).getValues();
  var rows = [];
  values.forEach(function(row, index) {
    if (String(row[0]) === String(value)) rows.push(index + 2);
  });
  return rows;
}

function columnLetter_(column) {
  var value = '';
  var current = Number(column || 0);
  while (current > 0) {
    var remainder = (current - 1) % 26;
    value = String.fromCharCode(65 + remainder) + value;
    current = Math.floor((current - 1) / 26);
  }
  return value || 'A';
}

function deleteRowsMatchingHeader_(sheet, headerName, value) {
  var map = headerMap_(sheet);
  var column = map[headerName];
  var lastRow = sheet.getLastRow();
  if (!column || lastRow < 2) return;

  var values = sheet.getRange(2, column, lastRow - 1, 1).getValues();
  var rows = [];
  values.forEach(function(row, index) {
    if (String(row[0]) === String(value)) rows.push(index + 2);
  });
  if (!rows.length) return;

  var groups = [];
  var start = rows[0];
  var previous = rows[0];
  for (var i = 1; i < rows.length; i++) {
    if (rows[i] === previous + 1) {
      previous = rows[i];
    } else {
      groups.push({ start: start, count: previous - start + 1 });
      start = rows[i];
      previous = rows[i];
    }
  }
  groups.push({ start: start, count: previous - start + 1 });

  groups.reverse().forEach(function(group) {
    sheet.deleteRows(group.start, group.count);
  });
}

function makeId_(prefix) {
  return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase();
}

function safeJson_(value, fallback) {
  try { return JSON.parse(String(value)); } catch (e) { return fallback; }
}

function toBool_(value) {
  return value === true || String(value).toLowerCase() === 'true';
}

function formatDate_(value) {
  if (!value) return '';
  var tz = Session.getScriptTimeZone() || 'Asia/Manila';
  return Utilities.formatDate(new Date(value), tz, 'MMM d, yyyy h:mm a');
}
