const state = {
  token: localStorage.getItem('senselearn_token') || '',
  user: null,
  forms: [],
  users: [],
  currentForm: null,
  currentQuestion: 0,
  answers: {},
  attemptToken: '',
  startedAt: null,
  deadlineAt: null,
  timerHandle: null,
  violations: [],
  submitting: false,
  antiCheatInstalled: false,
  violationCooldown: {},
  pendingFormId: new URLSearchParams(location.search).get('form') || '',
  online: navigator.onLine,
  offlineSession: false,
  offlineMode: false,
  offlinePackage: null,
  offlinePermit: null,
  pendingSyncCount: 0,
  clientSubmissionId: '',
  installPrompt: null,
  lastActivityRefreshAt: 0,
  accountsPage: 1,
  accountsPageSize: 50,
  accountSearchTimer: null,
  resultsFormId: '',
  resultsPage: 1,
  resultsPageSize: 50,
  bulkImportRows: []
};

const app = document.getElementById('app');
const modalRoot = document.getElementById('modalRoot');

window.addEventListener('load', () => {
  initializePwa();
  initializeApp();
});
window.addEventListener('online', handleOnline);
window.addEventListener('offline', handleOffline);
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  state.installPrompt = event;
  refreshInstallButtons();
});
window.addEventListener('appinstalled', () => {
  state.installPrompt = null;
  toast('SenseLearn was installed successfully.');
  refreshInstallButtons();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.user?.role === 'student' && navigator.onLine && !examActive()) {
    if (Date.now() - Number(state.lastActivityRefreshAt || 0) > 120000) renderStudentHome();
  }
});

async function initializeApp() {
  await openOfflineDb();
  const cachedUser = getCachedIdentity();

  if (!state.token) {
    if (!navigator.onLine && cachedUser?.role === 'student') {
      state.user = cachedUser;
      state.offlineSession = true;
      return renderStudentHome(null, {refresh:false});
    }
    return renderLogin();
  }

  // Show cached content immediately while the session is checked in the background.
  if (cachedUser) {
    state.user = cachedUser;
    if (cachedUser.role === 'student') {
      await renderStudentHome(null, {refresh:false, quiet:true});
    } else {
      renderStaffShell('activities', getCachedStaffForms(), false);
    }
  }

  try {
    const bootstrap = await run('bootstrapApp', state.token);
    state.user = bootstrap.user;
    state.offlineSession = false;
    cacheIdentity(state.user);
    if (state.user.mustChangePassword) return openPasswordModal(true);

    if (state.user.role === 'student') {
      syncPendingSubmissions(false); // do not block the dashboard
      if (state.pendingFormId) {
        const formId = state.pendingFormId;
        state.pendingFormId = '';
        return openStudentActivity(formId);
      }
      return renderStudentHome(null, {refresh:true, quiet:true});
    }
    if (!document.getElementById('staffMain')) {
      return renderStaffShell('activities', getCachedStaffForms(), true);
    }
    return loadActivities(null, true);
  } catch (error) {
    if (isNetworkError(error) && cachedUser?.role === 'student') {
      state.user = cachedUser;
      state.offlineSession = true;
      toast('Offline mode: using activities saved on this device.');
      return renderStudentHome(null, {refresh:false});
    }
    clearSession();
    renderLogin(error.message);
  }
}

async function run(functionName, ...args) {
  if (!navigator.onLine) throw new Error('You are offline. This action needs internet.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch('/api/apps-script', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({action:functionName,args}),
      signal: controller.signal,
      cache: 'no-store'
    });
    const text = await response.text();
    let payload;
    try { payload = JSON.parse(text); }
    catch (error) { throw new Error('The server returned an invalid response. Check the Apps Script URL in Vercel.'); }
    if (!response.ok) throw new Error(payload.error || `Server error ${response.status}.`);
    if (!payload.ok) throw new Error(payload.error || 'The request could not be completed.');
    return payload.result;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The connection timed out. Please try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function topbar() {
  if (!state.user) return '';
  const online = navigator.onLine && !state.offlineSession;
  return `<header class="topbar">
    <div class="brand"><div class="brand-mark">S</div><span>SenseLearn</span></div>
    <div class="user-menu">
      <div class="top-status">
        <span id="connectionPill" class="connection-pill ${online?'':'offline'}"><i class="connection-dot"></i><span>${online?'Online':'Offline'}</span></span>
        ${state.user.role==='student'&&state.pendingSyncCount?`<button id="syncPill" class="sync-pill" onclick="syncPendingSubmissions(true)">↻ ${state.pendingSyncCount} pending</button>`:''}
      </div>
      <div class="user-meta"><strong>${esc(state.user.fullName)}</strong><span>${esc(state.user.role)}</span></div>
      ${!isStandalone()?'<button class="btn secondary small install-button" onclick="installApp()">Install</button>':''}
      ${online&&state.user.role!=='student'?'<button class="btn secondary small" onclick="openPasswordModal(false)">Password</button>':''}
      <button class="btn ghost small" onclick="signOut()">${state.user.role==='student'?'Enter new code':'Log out'}</button>
    </div>
  </header>`;
}

function renderLogin(message = '', mode = 'student') {
  state.user = null;
  const cached = getCachedIdentity();
  const canContinueOffline = !navigator.onLine && cached?.role === 'student';
  const studentMode = mode !== 'staff';
  app.innerHTML = `<div class="login-wrap">
    <section class="login-art">
      <div class="brand"><div class="brand-mark">S</div><span>SenseLearn Classroom</span></div>
      <h1>One school app.<br>Online or offline.</h1>
      <p>Students open a specific assessment using the assessment code and their LRN. Teachers and administrators use their secure staff accounts.</p>
      <div class="feature-chips"><span>Assessment code + LRN</span><span>Activity types</span><span>Offline mode</span><span>Timer</span><span>Anti-cheating</span></div>
    </section>
    <section class="login-panel">
      <div class="login-card">
        <div class="login-tabs">
          <button type="button" class="login-tab ${studentMode?'active':''}" onclick="renderLogin('', 'student')">Student</button>
          <button type="button" class="login-tab ${studentMode?'':'active'}" onclick="renderLogin('', 'staff')">Admin / Teacher</button>
        </div>
        ${message ? `<div class="card" style="padding:12px;color:var(--danger);background:#fff4f3;margin-top:14px">${esc(message)}</div>` : ''}
        ${studentMode ? `<form onsubmit="submitStudentLogin(event)">
          <div class="eyebrow" style="margin-top:18px">Student access</div>
          <h2>Open your classroom</h2>
          <p class="muted">Enter the assessment code given by your teacher and your exact LRN.</p>
          <div class="field"><label>Assessment Code</label><input id="studentAssessmentCode" autocomplete="one-time-code" autocapitalize="characters" placeholder="Example: MATH10-A1" required ${navigator.onLine?'':'disabled'}></div>
          <div class="field"><label>LRN</label><input id="studentLrnLogin" inputmode="numeric" autocomplete="username" placeholder="Learner Reference Number" required ${navigator.onLine?'':'disabled'}></div>
          <button id="studentLoginButton" class="btn" type="submit" ${navigator.onLine?'':'disabled'}>Open Assessment</button>
        </form>` : `<form onsubmit="submitLogin(event)">
          <div class="eyebrow" style="margin-top:18px">Staff access</div>
          <h2>Administrator or Teacher</h2>
          <p class="muted">Use your staff username and password.</p>
          <div class="field"><label>Username</label><input id="loginUsername" autocomplete="username" required ${navigator.onLine?'':'disabled'}></div>
          <div class="field"><label>Password</label><input id="loginPassword" type="password" autocomplete="current-password" required ${navigator.onLine?'':'disabled'}></div>
          <button id="loginButton" class="btn" type="submit" ${navigator.onLine?'':'disabled'}>Log in</button>
        </form>`}
        ${!isStandalone()?'<button type="button" class="btn secondary install-button" onclick="installApp()">Install SenseLearn on this phone</button>':''}
        ${canContinueOffline?`<div class="divider"></div><button type="button" class="btn secondary" onclick="continueOffline()">Continue offline as ${esc(cached.fullName)}</button><p class="muted" style="font-size:12px;text-align:center">Only activities previously downloaded on this device will appear.</p>`:''}
      </div>
    </section>
  </div>`;
}

async function completeLogin(result) {
  state.token = result.sessionToken;
  state.user = result.user;
  state.offlineSession = false;
  localStorage.setItem('senselearn_token', state.token);
  cacheIdentity(state.user);
  if (state.user.mustChangePassword) return openPasswordModal(true);
  routeAfterLogin();
}

async function submitStudentLogin(event) {
  event.preventDefault();
  const button = document.getElementById('studentLoginButton');
  button.disabled = true;
  button.textContent = 'Checking assessment…';
  try {
    const result = await run('loginAssessment', document.getElementById('studentAssessmentCode').value, document.getElementById('studentLrnLogin').value);
    state.pendingFormId = result.formId || '';
    await completeLogin(result);
  } catch (error) {
    toast(error.message, true);
    button.disabled = false;
    button.textContent = 'Open Assessment';
  }
}

async function submitLogin(event) {
  event.preventDefault();
  const button = document.getElementById('loginButton');
  button.disabled = true;
  button.textContent = 'Logging in…';
  try {
    const result = await run('login', document.getElementById('loginUsername').value, document.getElementById('loginPassword').value);
    await completeLogin(result);
  } catch (error) {
    toast(error.message, true);
    button.disabled = false;
    button.textContent = 'Log in';
  }
}

function routeAfterLogin() {
  closeModal();
  if (state.user.mustChangePassword) return openPasswordModal(true);
  if (state.user.role === 'student') {
    if (state.pendingFormId) {
      const formId = state.pendingFormId;
      state.pendingFormId = '';
      return openStudentActivity(formId);
    }
    return renderStudentHome(null, {refresh:true});
  }
  renderStaffShell('activities', getCachedStaffForms());
}

async function signOut() {
  if (state.currentForm && state.attemptToken && !state.submitting) {
    if (!confirm('You have an activity in progress. Logging out will not reset its timer. Continue?')) return;
  }
  try { await run('logout', state.token); } catch (error) {}
  clearSession();
  resetExamSession();
  renderLogin();
}

function clearSession() {
  state.token = '';
  state.user = null;
  state.offlineSession = false;
  localStorage.removeItem('senselearn_token');
}

async function continueOffline() {
  const cached = getCachedIdentity();
  if (!cached || cached.role !== 'student') return renderLogin('No saved student profile was found.');
  state.user = cached;
  state.offlineSession = true;
  await renderStudentHome(null, {refresh:false});
}

function openPasswordModal(forced) {
  modalRoot.innerHTML = `<div class="modal-backdrop">
    <form class="modal" onsubmit="submitPasswordChange(event, ${forced ? 'true' : 'false'})">
      <div class="eyebrow">Account security</div>
      <h2>${forced ? 'Change your temporary password' : 'Change password'}</h2>
      <p class="muted">Use at least eight characters.</p>
      <div class="field"><label>Current password</label><input id="currentPassword" type="password" required></div>
      <div class="row2" style="margin-top:13px">
        <div class="field"><label>New password</label><input id="newPassword" type="password" minlength="8" required></div>
        <div class="field"><label>Confirm password</label><input id="confirmPassword" type="password" minlength="8" required></div>
      </div>
      <div class="modal-actions">
        ${forced ? '' : '<button type="button" class="btn secondary" onclick="closeModal()">Cancel</button>'}
        <button id="passwordButton" class="btn" type="submit">Save password</button>
      </div>
    </form>
  </div>`;
}

async function submitPasswordChange(event, forced) {
  event.preventDefault();
  const next = document.getElementById('newPassword').value;
  const confirmValue = document.getElementById('confirmPassword').value;
  if (next !== confirmValue) return toast('The new passwords do not match.', true);
  const button = document.getElementById('passwordButton');
  button.disabled = true;
  try {
    await run('changeOwnPassword', state.token, document.getElementById('currentPassword').value, next);
    state.user.mustChangePassword = false;
    closeModal();
    toast('Password updated.');
    if (forced) routeAfterLogin();
  } catch (error) {
    toast(error.message, true);
    button.disabled = false;
  }
}

function closeModal() { modalRoot.innerHTML = ''; }

// -----------------------------------------------------------------------------
// Staff and administrator views
// -----------------------------------------------------------------------------

function renderStaffShell(section, preloadedForms = null, forceRefresh = true) {
  const isAdmin = state.user.role === 'admin';
  app.innerHTML = topbar() + `<div class="staff-shell">
    <aside class="sidebar">
      <div class="side-title">${isAdmin ? 'Administrator' : 'Teacher'} panel</div>
      <button class="nav-btn ${section === 'activities' ? 'active' : ''}" onclick="showActivities()">📚 Activities</button>
      ${isAdmin ? `<button class="nav-btn ${section === 'accounts' ? 'active' : ''}" onclick="showAccounts()">👥 Accounts</button>` : ''}
      <button class="nav-btn" onclick="openPasswordModal(false)">🔐 Password</button>
    </aside>
    <main id="staffMain" class="staff-main"><div class="card empty">Loading…</div></main>
  </div>`;
  if (section === 'accounts' && isAdmin) loadAccounts();
  else loadActivities(preloadedForms, forceRefresh);
}

function showActivities() { renderStaffShell('activities'); }
function showAccounts() { renderStaffShell('accounts'); }

async function loadActivities(preloadedForms = null, forceRefresh = true) {
  const main = document.getElementById('staffMain');
  if (!main) return;

  const cached = Array.isArray(preloadedForms) && preloadedForms.length
    ? preloadedForms
    : getCachedStaffForms();
  if (cached.length) renderActivitiesView(cached, navigator.onLine && forceRefresh);
  else main.innerHTML = '<div class="card empty">Loading activities…</div>';

  if (!navigator.onLine || !forceRefresh) return;
  try {
    const fresh = await run('listForms', state.token);
    cacheStaffForms(fresh);
    renderActivitiesView(fresh, false);
  } catch (error) {
    if (!cached.length) handleSessionError(error);
    else toast('Could not refresh activities. Showing the saved dashboard.', true);
  }
}

function renderActivitiesView(forms, refreshing) {
  const main = document.getElementById('staffMain');
  if (!main) return;
  state.forms = Array.isArray(forms) ? forms : [];
  const published = state.forms.filter(f => f.status === 'published').length;
  const totalResponses = state.forms.reduce((sum, f) => sum + Number(f.responseCount || 0), 0);
  const averages = state.forms.filter(f => f.averagePercentage !== null).map(f => f.averagePercentage);
  const overall = averages.length ? Math.round(averages.reduce((a,b) => a+b, 0) / averages.length) : '—';
  main.innerHTML = `<div class="section-head">
    <div><div class="eyebrow">${state.user.role === 'admin' ? 'All teachers and activities' : 'Your workspace'}</div><h1>Learning activities</h1>${refreshing?'<div class="refresh-note">Updating in the background…</div>':''}</div>
    <button class="btn" onclick="newActivity()">+ Create activity</button>
  </div>
  <div class="stats-grid">
    <div class="stat"><strong>${state.forms.length}</strong><span>Total activities</span></div>
    <div class="stat"><strong>${published}</strong><span>Published</span></div>
    <div class="stat"><strong>${totalResponses}</strong><span>Responses</span></div>
    <div class="stat"><strong>${overall}${overall === '—' ? '' : '%'}</strong><span>Average performance</span></div>
  </div>
  <div class="activity-list">${state.forms.length ? state.forms.map(activityRow).join('') : '<div class="card empty">No activities yet. Create your first activity.</div>'}</div>`;
}

function activityRow(form) {
  const owner = state.user.role === 'admin' ? `<span class="chip">Owner: ${esc(form.ownerName)}</span>` : '';
  const sections = form.targetSections ? `<span class="chip">Sections: ${esc(form.targetSections)}</span>` : '<span class="chip">All sections</span>';
  return `<div class="activity-row">
    <div class="mini-cover accent-${esc(form.accent)}">${esc(form.icon)}</div>
    <div>
      <h3>${esc(form.title)}</h3>
      <div class="toolbar"><span class="status ${esc(form.status)}">${esc(form.status)}</span><span class="chip">${esc(activityTypeLabel(form.activityType))}</span><span class="code-badge">Code: ${esc(form.assessmentCode || '—')}</span>${owner}${sections}<span class="chip">${form.responseCount} responses</span>${form.timeLimitMinutes ? `<span class="chip">⏱ ${form.timeLimitMinutes} min</span>` : ''}${form.antiCheatEnabled ? '<span class="chip">🛡 Anti-cheat</span>' : ''}</div>
      <div class="muted" style="font-size:12px;margin-top:7px">Updated ${esc(form.updatedAt || '—')}</div>
    </div>
    <div class="activity-actions">
      <button class="btn secondary small" onclick="editActivity('${attr(form.formId)}')">Edit</button>
      <button class="btn secondary small" onclick="viewResults('${attr(form.formId)}')">Results</button>
      ${form.status !== 'published' ? `<button class="btn good small" onclick="changeActivityStatus('${attr(form.formId)}','published')">Publish</button>` : `<button class="btn secondary small" onclick="changeActivityStatus('${attr(form.formId)}','closed')">Close</button>`}
      <button class="btn secondary small" onclick="copyAssessmentCode('${attr(form.assessmentCode || '')}')">Copy code</button>
      <button class="btn danger small" onclick="removeActivity('${attr(form.formId)}')">Delete</button>
    </div>
  </div>`;
}

async function loadAccounts(page = 1) {
  const main = document.getElementById('staffMain');
  if (!main) return;
  state.accountsPage = Math.max(1, Number(page || 1));
  const existingQuery = document.getElementById('accountSearch')?.value || '';
  if (!state.users.length) main.innerHTML = '<div class="card empty">Loading accounts…</div>';
  try {
    const data = await run('listUsersPage', state.token, state.accountsPage, state.accountsPageSize, existingQuery, '', '');
    state.users = data.users || [];
    state.accountsPage = data.page;
    const s = data.summary || {};
    main.innerHTML = `<div class="section-head">
      <div><div class="eyebrow">Administrator control</div><h1>User accounts</h1></div>
      <div class="toolbar"><button class="btn secondary" onclick="openBulkStudentImport()">Bulk import students</button><button class="btn" onclick="openAccountEditor()">+ Add account</button></div>
    </div>
    <div class="stats-grid">
      <div class="stat"><strong>${s.admins||0}</strong><span>Administrators</span></div>
      <div class="stat"><strong>${s.teachers||0}</strong><span>Teachers</span></div>
      <div class="stat"><strong>${s.students||0}</strong><span>Students</span></div>
      <div class="stat"><strong>${s.active||0}</strong><span>Active accounts</span></div>
    </div>
    <div class="card" style="padding:14px"><div class="field"><label>Search accounts</label><input id="accountSearch" value="${attr(existingQuery)}" placeholder="Name, username, LRN, section" oninput="scheduleAccountSearch()"></div></div>
    <div id="accountList" class="account-list">${state.users.length ? state.users.map(accountRow).join('') : '<div class="card empty">No accounts matched your search.</div>'}</div>
    ${paginationControls(data.page, data.totalPages, 'goAccountsPage', data.total)} `;
  } catch (error) { handleSessionError(error); }
}


function openBulkStudentImport() {
  state.bulkImportRows = [];
  modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal bulk-import-modal">
    <div class="eyebrow">Administrator</div>
    <h2>Bulk import students</h2>
    <p class="muted">Upload a CSV file or copy rows from Excel/Google Sheets. Required columns: <b>LRN, Full Name, Section</b>. Status is optional.</p>
    <div class="toolbar" style="margin:14px 0">
      <button type="button" class="btn secondary" onclick="downloadStudentTemplate()">Download CSV template</button>
      <label class="btn secondary" style="display:inline-flex;align-items:center">Choose CSV<input id="bulkStudentFile" type="file" accept=".csv,.txt,text/csv,text/plain" class="hidden" onchange="readBulkStudentFile(event)"></label>
    </div>
    <div class="field"><label>Or paste rows from Excel</label><textarea id="bulkStudentText" placeholder="LRN&#9;Full Name&#9;Section&#9;Status&#10;123456789012&#9;Juan Dela Cruz&#9;Grade 10-Rizal&#9;Active"></textarea></div>
    <div class="toolbar" style="margin-top:10px"><button type="button" class="btn secondary" onclick="parseBulkStudentText()">Preview pasted rows</button><label class="switchline"><input id="bulkUpdateExisting" type="checkbox" checked> Update existing students with the same LRN</label></div>
    <div id="bulkImportPreview" class="import-preview"><div class="empty">No rows loaded yet.</div></div>
    <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancel</button><button id="bulkImportButton" type="button" class="btn" onclick="submitBulkStudentImport()" disabled>Import students</button></div>
  </div></div>`;
}

function downloadStudentTemplate() {
  const csv = 'LRN,Full Name,Section,Status\r\n123456789012,Juan Dela Cruz,Grade 10-Rizal,Active\r\n';
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'SenseLearn_Student_Import_Template.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function readBulkStudentFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    document.getElementById('bulkStudentText').value = text;
    loadBulkStudentRows(text);
  } catch (error) {
    toast('The file could not be read.', true);
  }
}

function parseBulkStudentText() {
  loadBulkStudentRows(document.getElementById('bulkStudentText')?.value || '');
}

function loadBulkStudentRows(text) {
  try {
    state.bulkImportRows = parseStudentImportText(text);
    renderBulkImportPreview();
  } catch (error) {
    state.bulkImportRows = [];
    renderBulkImportPreview(error.message);
  }
}

function parseStudentImportText(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!clean) throw new Error('Paste student rows or choose a CSV file.');

  const delimiter = clean.includes('\t') ? '\t' : ',';
  const rows = parseDelimitedRows(clean, delimiter).filter(row => row.some(cell => String(cell).trim()));
  if (rows.length < 2) throw new Error('The file must contain a header row and at least one student.');

  const normalizedHeaders = rows[0].map(value => String(value).trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
  const aliases = {
    lrn:['lrn','studentid','learnerreferencenumber','idnumber'],
    fullName:['fullname','name','studentname','learnername'],
    section:['section','class','classsection'],
    status:['status','accountstatus']
  };
  const column = {};
  Object.keys(aliases).forEach(key => {
    column[key] = normalizedHeaders.findIndex(header => aliases[key].includes(header));
  });
  if (column.lrn < 0 || column.fullName < 0 || column.section < 0) {
    throw new Error('Required headers are LRN, Full Name, and Section.');
  }

  return rows.slice(1).map((row, index) => ({
    rowNumber:index + 2,
    lrn:String(row[column.lrn] ?? '').trim(),
    fullName:String(row[column.fullName] ?? '').trim(),
    section:String(row[column.section] ?? '').trim(),
    status:column.status >= 0 ? String(row[column.status] ?? 'Active').trim() : 'Active'
  })).filter(row => row.lrn || row.fullName || row.section);
}

function parseDelimitedRows(text, delimiter) {
  if (delimiter === '\t') {
    return String(text).split(/\r?\n/).map(line => line.split('\t'));
  }
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const source = String(text);
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field);
  rows.push(row);
  return rows;
}

function renderBulkImportPreview(errorMessage = '') {
  const preview = document.getElementById('bulkImportPreview');
  const button = document.getElementById('bulkImportButton');
  if (!preview || !button) return;

  if (errorMessage) {
    preview.innerHTML = `<div class="card" style="color:var(--danger);background:#fff4f3">${esc(errorMessage)}</div>`;
    button.disabled = true;
    return;
  }
  const rows = state.bulkImportRows || [];
  button.disabled = !rows.length;
  if (!rows.length) {
    preview.innerHTML = '<div class="empty">No rows loaded yet.</div>';
    return;
  }
  const sample = rows.slice(0, 8);
  preview.innerHTML = `<div class="import-summary"><b>${rows.length} student row${rows.length===1?'':'s'} ready</b><span>Showing the first ${sample.length}</span></div>
    <div class="table-wrap"><table class="data-table import-table"><thead><tr><th>LRN</th><th>Full Name</th><th>Section</th><th>Status</th></tr></thead><tbody>${sample.map(row=>`<tr><td>${esc(row.lrn)}</td><td>${esc(row.fullName)}</td><td>${esc(row.section)}</td><td>${esc(row.status||'Active')}</td></tr>`).join('')}</tbody></table></div>`;
}

async function submitBulkStudentImport() {
  const rows = state.bulkImportRows || [];
  if (!rows.length) return toast('Load student rows first.', true);
  const button = document.getElementById('bulkImportButton');
  button.disabled = true;
  button.textContent = 'Importing…';
  try {
    const result = await run('bulkImportStudents', state.token, rows, {
      updateExisting:document.getElementById('bulkUpdateExisting')?.checked !== false
    });
    const errors = Array.isArray(result.errors) ? result.errors : [];
    modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal">
      <div class="eyebrow">Import completed</div><h2>Student accounts updated</h2>
      <div class="stats-grid" style="grid-template-columns:repeat(3,1fr)"><div class="stat"><strong>${result.created||0}</strong><span>Created</span></div><div class="stat"><strong>${result.updated||0}</strong><span>Updated</span></div><div class="stat"><strong>${result.skipped||0}</strong><span>Skipped</span></div></div>
      ${errors.length?`<div class="card" style="background:#fff8ef"><b>Rows needing correction</b>${errors.slice(0,20).map(item=>`<div class="violation-detail">Row ${item.row}${item.lrn?` · ${esc(item.lrn)}`:''}: ${esc(item.message)}</div>`).join('')}</div>`:'<div class="card" style="background:#eefbf3"><b>All loaded rows were processed successfully.</b></div>'}
      <div class="modal-actions"><button type="button" class="btn" onclick="closeModal();loadAccounts(1)">Done</button></div>
    </div></div>`;
  } catch (error) {
    toast(error.message, true);
    button.disabled = false;
    button.textContent = 'Import students';
  }
}

function scheduleAccountSearch() {
  clearTimeout(state.accountSearchTimer);
  state.accountSearchTimer = setTimeout(() => loadAccounts(1), 350);
}

function goAccountsPage(page) { loadAccounts(page); }

function accountRow(user) {
  return `<div class="account-row">
    <div><h3>${esc(user.fullName)}</h3><div class="muted">${user.role==='student' ? `LRN ${esc(user.studentId)}${user.section ? ` · ${esc(user.section)}` : ''}` : `@${esc(user.username)}`}</div></div>
    <div><span class="role ${esc(user.role)}">${esc(user.role)}</span></div>
    <div><span class="status ${esc(user.status)}">${esc(user.status)}</span><div class="muted" style="font-size:11px;margin-top:6px">Last login: ${esc(user.lastLogin || 'Never')}</div></div>
    <div class="account-actions">
      <button class="btn secondary small" onclick="openAccountEditor('${attr(user.userId)}')">Edit</button>
      ${user.role!=='student'?`<button class="btn secondary small" onclick="resetAccountPassword('${attr(user.userId)}','${attr(user.fullName)}')">Reset password</button>`:''}
      <button class="btn ${user.status === 'active' ? 'danger' : 'good'} small" onclick="toggleAccountStatus('${attr(user.userId)}','${user.status === 'active' ? 'inactive' : 'active'}')">${user.status === 'active' ? 'Deactivate' : 'Activate'}</button>
    </div>
  </div>`;
}

function openAccountEditor(userId = '') {
  const user = state.users.find(u => u.userId === userId) || null;
  modalRoot.innerHTML = `<div class="modal-backdrop"><form class="modal" onsubmit="saveAccount(event,'${attr(userId)}')">
    <div class="eyebrow">Administrator</div><h2>${user ? 'Edit account' : 'Create account'}</h2>
    <div class="row2">
      <div class="field"><label>Full name</label><input id="accountFullName" value="${attr(user ? user.fullName : '')}" required></div>
      <div class="field"><label>Role</label><select id="accountRole" onchange="toggleStudentFields()"><option value="admin" ${user && user.role === 'admin' ? 'selected' : ''}>Administrator</option><option value="teacher" ${user && user.role === 'teacher' ? 'selected' : ''}>Teacher</option><option value="student" ${!user || user.role === 'student' ? 'selected' : ''}>Student</option></select></div>
    </div>
    <div class="row2" style="margin-top:13px">
      <div id="staffUsernameField" class="field"><label>Username</label><input id="accountUsername" value="${attr(user && user.role!=='student' ? user.username : '')}"></div>
      <div class="field"><label>Status</label><select id="accountStatus"><option value="active" ${!user || user.status === 'active' ? 'selected' : ''}>Active</option><option value="inactive" ${user && user.status === 'inactive' ? 'selected' : ''}>Inactive</option></select></div>
    </div>
    <div id="studentFields" class="row2" style="margin-top:13px">
      <div class="field"><label>LRN</label><input id="accountStudentId" inputmode="numeric" value="${attr(user ? user.studentId : '')}"></div>
      <div class="field"><label>Section</label><input id="accountSection" value="${attr(user ? user.section : '')}" placeholder="Example: Grade 10-Rizal"></div>
    </div>
    <div id="staffPasswordFields">
      <div class="field" style="margin-top:13px"><label>${user ? 'New password (leave blank to keep current)' : 'Temporary password'}</label><input id="accountPassword" type="password" minlength="8"></div>
      <label class="switchline" style="margin-top:13px"><input id="accountMustChange" type="checkbox" checked> Require password change at next login</label>
    </div>
    <div id="studentLoginNote" class="install-tip hidden"><b>No student password is needed.</b><br>The student will use the assessment code and LRN.</div>
    <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancel</button><button id="saveAccountButton" class="btn" type="submit">Save account</button></div>
  </form></div>`;
  toggleStudentFields();
}

function toggleStudentFields() {
  const role = document.getElementById('accountRole')?.value;
  const isStudent = role === 'student';
  document.getElementById('studentFields')?.classList.toggle('hidden', !isStudent);
  document.getElementById('staffUsernameField')?.classList.toggle('hidden', isStudent);
  document.getElementById('staffPasswordFields')?.classList.toggle('hidden', isStudent);
  document.getElementById('studentLoginNote')?.classList.toggle('hidden', !isStudent);
  const username = document.getElementById('accountUsername');
  const password = document.getElementById('accountPassword');
  if (username) username.required = !isStudent;
  if (password) password.required = !isStudent && !document.querySelector('.modal h2')?.textContent.startsWith('Edit');
}

async function saveAccount(event, userId) {
  event.preventDefault();
  const button = document.getElementById('saveAccountButton');
  button.disabled = true;
  const role = document.getElementById('accountRole').value;
  const payload = {
    userId,
    fullName: document.getElementById('accountFullName').value,
    username: role === 'student' ? '' : document.getElementById('accountUsername').value,
    role,
    status: document.getElementById('accountStatus').value,
    studentId: role === 'student' ? document.getElementById('accountStudentId').value : '',
    section: role === 'student' ? document.getElementById('accountSection').value : '',
    password: role === 'student' ? '' : document.getElementById('accountPassword').value,
    mustChangePassword: role === 'student' ? false : document.getElementById('accountMustChange').checked
  };
  try {
    await run('saveUser', state.token, payload);
    closeModal();
    toast(userId ? 'Account updated.' : 'Account created.');
    loadAccounts(state.accountsPage);
  } catch (error) {
    toast(error.message, true);
    button.disabled = false;
  }
}

async function resetAccountPassword(userId, name) {
  const password = prompt(`Enter a temporary password for ${name}:`);
  if (password === null) return;
  try {
    await run('resetUserPassword', state.token, userId, password);
    toast('Temporary password saved. The account must change it at next login.');
    loadAccounts(state.accountsPage);
  } catch (error) { toast(error.message, true); }
}

async function toggleAccountStatus(userId, status) {
  if (!confirm(`${status === 'active' ? 'Activate' : 'Deactivate'} this account?`)) return;
  try {
    await run('setUserStatus', state.token, userId, status);
    toast(`Account ${status === 'active' ? 'activated' : 'deactivated'}.`);
    loadAccounts(state.accountsPage);
  } catch (error) { toast(error.message, true); }
}

// -----------------------------------------------------------------------------
// Activity editor
// -----------------------------------------------------------------------------

async function newActivity() {
  let owners = [];
  if (state.user.role === 'admin') {
    try { owners = await run('listUsers', state.token); } catch (error) { return handleSessionError(error); }
  }
  state.users = owners.length ? owners : state.users;
  state.currentForm = {
    formId:'', title:'', description:'', subject:'General', estimatedMinutes:10,
    accent:'violet', icon:'📘', activityType:'quiz', assessmentCode:generateAssessmentCodeClient(), isQuiz:true, status:'draft', limitOneResponse:true,
    showScore:true, timeLimitMinutes:0, antiCheatEnabled:false, maxViolations:3,
    requireFullscreen:false, ownerUserId:state.user.userId, targetSections:'',
    questions:[{questionId:'',type:'multiple_choice',question:'',required:true,options:['Option 1','Option 2'],answer:'',points:1}]
  };
  renderActivityEditor();
}

async function editActivity(formId) {
  try {
    const [form, owners] = await Promise.all([
      run('getFormForEdit', state.token, formId),
      state.user.role === 'admin' ? run('listUsers', state.token) : Promise.resolve([])
    ]);
    state.currentForm = form;
    if (owners.length) state.users = owners;
    renderActivityEditor();
  } catch (error) { handleSessionError(error); }
}

function renderActivityEditor() {
  const f = state.currentForm;
  const owners = state.users.filter(u => ['admin','teacher'].includes(u.role) && u.status === 'active');
  app.innerHTML = topbar() + `<div class="page">
    <div class="section-head"><div><div class="eyebrow">Activity builder</div><h1>${f.formId ? 'Edit activity' : 'Create activity'}</h1></div><button class="btn secondary" onclick="showActivities()">Back</button></div>
    <div class="editor-grid">
      <main>
        <div class="card">
          <div class="row3"><div class="field"><label>Title</label><input id="activityTitle" value="${attr(f.title)}" placeholder="Activity title"></div><div class="field"><label>Subject</label><input id="activitySubject" value="${attr(f.subject)}"></div><div class="field"><label>Activity type</label><select id="activityType" onchange="activityTypeChanged()">${activityTypeOptions(f.activityType || (f.isQuiz?'quiz':'activity'))}</select></div></div>
          <div class="row2" style="margin-top:13px">
            <div class="field"><label>Assessment code</label><div class="code-field-row"><input id="assessmentCode" value="${attr(f.assessmentCode || generateAssessmentCodeClient())}" maxlength="20" autocapitalize="characters" placeholder="Example: MATH10-A1"><button type="button" class="btn secondary" onclick="regenerateAssessmentCode()">Generate</button></div><div class="muted" style="font-size:12px;margin-top:6px">Students will enter this code together with their LRN.</div></div>
            <div class="field"><label>Description</label><textarea id="activityDescription">${esc(f.description)}</textarea></div>
          </div>
          <div class="row4" style="margin-top:13px"><div class="field"><label>Icon</label><input id="activityIcon" value="${attr(f.icon)}"></div><div class="field"><label>Accent</label><select id="activityAccent">${['violet','blue','green','orange','pink','teal'].map(v=>`<option value="${v}" ${v===f.accent?'selected':''}>${capitalize(v)}</option>`).join('')}</select></div><div class="field"><label>Estimated minutes</label><input id="estimatedMinutes" type="number" min="1" value="${Number(f.estimatedMinutes||10)}"></div><div class="field"><label>Time limit (0 = none)</label><input id="timeLimitMinutes" type="number" min="0" value="${Number(f.timeLimitMinutes||0)}"></div></div>
          <div class="row2" style="margin-top:13px"><div class="field"><label>Assigned sections</label><input id="targetSections" value="${attr(f.targetSections||'')}" placeholder="Leave blank for all; or Grade 10-Rizal, Grade 10-Bonifacio"></div>${state.user.role === 'admin' ? `<div class="field"><label>Activity owner</label><select id="ownerUserId">${owners.map(u=>`<option value="${attr(u.userId)}" ${String(u.userId)===String(f.ownerUserId)?'selected':''}>${esc(u.fullName)} (${esc(u.role)})</option>`).join('')}</select></div>` : '<div></div>'}</div>
        </div>
        <div id="questionsArea"></div>
        <button class="btn secondary" onclick="addQuestion()">+ Add question</button>
      </main>
      <aside class="sticky-panel">
        <div class="card"><h3>Activity settings</h3>
          <label class="switchline"><input id="isQuiz" type="checkbox" ${f.isQuiz?'checked':''} onchange="refreshQuestionScoring()"> Enable answer key and automatic scoring</label>
          <label class="switchline" style="margin-top:12px"><input id="limitOne" type="checkbox" ${f.limitOneResponse?'checked':''}> One response per student</label>
          <label class="switchline" style="margin-top:12px"><input id="showScore" type="checkbox" ${f.showScore?'checked':''}> Show score after submission</label>
          <div class="divider"></div><h3>Anti-cheating</h3>
          <label class="switchline"><input id="antiCheatEnabled" type="checkbox" ${f.antiCheatEnabled?'checked':''}> Record violations</label>
          <div class="field" style="margin-top:12px"><label>Maximum violations</label><input id="maxViolations" type="number" min="1" value="${Number(f.maxViolations||3)}"></div>
          <label class="switchline" style="margin-top:12px"><input id="requireFullscreen" type="checkbox" ${f.requireFullscreen?'checked':''}> Request fullscreen</label>
          <div class="divider"></div>
          <button class="btn secondary" style="width:100%" onclick="saveCurrentActivity('draft')">Save draft</button>
          <button class="btn good" style="width:100%;margin-top:9px" onclick="saveCurrentActivity('published')">Save and publish</button>
        </div>
      </aside>
    </div>
  </div>`;
  f.questions.forEach(addQuestion);
}

function generateAssessmentCodeClient() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function regenerateAssessmentCode() {
  const input = document.getElementById('assessmentCode');
  if (input) input.value = generateAssessmentCodeClient();
}

function activityTypeOptions(selected) {
  const options = [
    ['quiz','Quiz'],
    ['assignment','Assignment'],
    ['summative','Summative'],
    ['activity','Activity'],
    ['exam','Exam']
  ];
  return options.map(([value,label])=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`).join('');
}

function activityTypeChanged() {
  const type = document.getElementById('activityType')?.value || 'activity';
  const scored = ['quiz','summative','exam'].includes(type);
  const scoring = document.getElementById('isQuiz');
  if (scoring) scoring.checked = scored;
  refreshQuestionScoring();
}

function activityTypeLabel(value) {
  const labels = {quiz:'Quiz',assignment:'Assignment',summative:'Summative',activity:'Activity',exam:'Exam'};
  return labels[value] || 'Activity';
}

function addQuestion(data = {}) {
  const q = {
    questionId:data.questionId||'', type:data.type||'multiple_choice', question:data.question||'',
    required:data.required!==false, options:data.options||['Option 1','Option 2'],
    answer:data.answer??'', points:data.points??1
  };
  const card = document.createElement('div');
  card.className = 'card question-card';
  card._qdata = q;
  card.innerHTML = `<div class="row2"><div class="field"><label>Question</label><input class="q-text" value="${attr(q.question)}" placeholder="Type the question"></div><div class="field"><label>Question type</label><select class="q-type" onchange="questionTypeChanged(this)">${questionTypeOptions(q.type)}</select></div></div><div class="options-list"></div><div class="scoring-area"></div><div class="divider"></div><div class="toolbar"><label class="switchline"><input class="q-required" type="checkbox" ${q.required?'checked':''}> Required</label><button class="btn secondary small" onclick="moveQuestion(this,-1)">↑ Up</button><button class="btn secondary small" onclick="moveQuestion(this,1)">↓ Down</button><button class="btn danger small" onclick="this.closest('.question-card').remove()">Remove</button></div>`;
  document.getElementById('questionsArea').appendChild(card);
  renderQuestionExtras(card,q);
}

function questionTypeOptions(selected) {
  return [['multiple_choice','Multiple choice'],['checkbox','Checkboxes'],['dropdown','Dropdown'],['short_answer','Short answer'],['paragraph','Paragraph']]
    .map(([v,l])=>`<option value="${v}" ${v===selected?'selected':''}>${l}</option>`).join('');
}

function questionTypeChanged(select) {
  const card = select.closest('.question-card');
  const q = readQuestionCard(card);
  q.type = select.value;
  if (['multiple_choice','checkbox','dropdown'].includes(q.type) && q.options.length < 2) q.options = ['Option 1','Option 2'];
  renderQuestionExtras(card,q);
}

function renderQuestionExtras(card,q) {
  const choice = ['multiple_choice','checkbox','dropdown'].includes(q.type);
  card.querySelector('.options-list').innerHTML = choice ? `<div class="field" style="margin-top:13px"><label>Answer choices</label>${(q.options||[]).map(o=>`<div class="option-row"><input class="q-option" value="${attr(o)}"><button class="btn danger small" onclick="removeOption(this)">×</button></div>`).join('')}<button class="btn secondary small" style="margin-top:8px" onclick="addOption(this)">+ Add choice</button></div>` : '';
  card.querySelector('.scoring-area').innerHTML = buildScoringHtml(q,choice);
}

function buildScoringHtml(q,choice) {
  if (!document.getElementById('isQuiz').checked) return '';
  let answer = '';
  if (choice) {
    if (q.type === 'checkbox') {
      answer = `<div class="field" style="margin-top:13px"><label>Correct answer(s)</label>${(q.options||[]).map(o=>`<label class="answer-choice"><input class="q-answer-check" type="checkbox" value="${attr(o)}" ${(Array.isArray(q.answer)?q.answer:[]).includes(o)?'checked':''}><span>${esc(o)}</span></label>`).join('')}</div>`;
    } else {
      answer = `<div class="field" style="margin-top:13px"><label>Correct answer</label><select class="q-answer"><option value="">Select answer</option>${(q.options||[]).map(o=>`<option value="${attr(o)}" ${String(q.answer)===String(o)?'selected':''}>${esc(o)}</option>`).join('')}</select></div>`;
    }
  } else if (q.type === 'short_answer') {
    answer = `<div class="field" style="margin-top:13px"><label>Accepted answer</label><input class="q-answer" value="${attr(q.answer||'')}" placeholder="Capitalization is ignored"></div>`;
  } else {
    answer = '<p class="muted">Paragraph responses require manual checking.</p>';
  }
  return `${answer}<div class="field" style="margin-top:13px"><label>Points</label><input class="q-points" type="number" min="0" step="1" value="${q.type==='paragraph'?0:Number(q.points||1)}"></div>`;
}

function addOption(button) {
  const card = button.closest('.question-card');
  const q = readQuestionCard(card);
  q.options.push('Option ' + (q.options.length + 1));
  renderQuestionExtras(card,q);
}

function removeOption(button) {
  const card = button.closest('.question-card');
  const q = readQuestionCard(card);
  const rows = [...card.querySelectorAll('.option-row')];
  const index = rows.indexOf(button.closest('.option-row'));
  if (q.options.length <= 2) return toast('At least two choices are required.', true);
  q.options.splice(index,1);
  renderQuestionExtras(card,q);
}

function moveQuestion(button,direction) {
  const card = button.closest('.question-card');
  const parent = card.parentNode;
  if (direction < 0 && card.previousElementSibling) parent.insertBefore(card,card.previousElementSibling);
  if (direction > 0 && card.nextElementSibling) parent.insertBefore(card.nextElementSibling,card);
}

function refreshQuestionScoring() {
  document.querySelectorAll('.question-card').forEach(card => renderQuestionExtras(card,readQuestionCard(card)));
}

function readQuestionCard(card) {
  const old = card._qdata || {};
  const type = card.querySelector('.q-type').value;
  const options = [...card.querySelectorAll('.q-option')].map(x=>x.value.trim()).filter(Boolean);
  let answer = '';
  if (type === 'checkbox') answer = [...card.querySelectorAll('.q-answer-check:checked')].map(x=>x.value);
  else if (card.querySelector('.q-answer')) answer = card.querySelector('.q-answer').value;
  const q = {
    questionId:old.questionId||'', type, question:card.querySelector('.q-text').value.trim(),
    required:card.querySelector('.q-required').checked, options, answer,
    points:Number(card.querySelector('.q-points')?.value||0)
  };
  card._qdata = q;
  return q;
}

async function saveCurrentActivity(status) {
  const questions = [...document.querySelectorAll('.question-card')].map(readQuestionCard);
  const form = {
    formId:state.currentForm.formId||'', title:document.getElementById('activityTitle').value.trim(),
    description:document.getElementById('activityDescription').value.trim(), subject:document.getElementById('activitySubject').value.trim(),
    estimatedMinutes:Number(document.getElementById('estimatedMinutes').value||10), accent:document.getElementById('activityAccent').value,
    icon:document.getElementById('activityIcon').value.trim()||'📘', activityType:document.getElementById('activityType').value,
    assessmentCode:document.getElementById('assessmentCode').value.trim().toUpperCase(), isQuiz:document.getElementById('isQuiz').checked,
    status, limitOneResponse:document.getElementById('limitOne').checked, showScore:document.getElementById('showScore').checked,
    timeLimitMinutes:Number(document.getElementById('timeLimitMinutes').value||0), antiCheatEnabled:document.getElementById('antiCheatEnabled').checked,
    maxViolations:Number(document.getElementById('maxViolations').value||3), requireFullscreen:document.getElementById('requireFullscreen').checked,
    targetSections:document.getElementById('targetSections').value, ownerUserId:document.getElementById('ownerUserId')?.value||state.user.userId,
    questions
  };
  try {
    const result = await run('saveForm', state.token, form);
    state.currentForm.formId = result.formId;
    toast(status === 'published' ? 'Activity published.' : 'Draft saved.');
    showActivities();
  } catch (error) { handleSessionError(error); }
}

async function changeActivityStatus(formId,status) {
  try { await run('setFormStatus', state.token, formId, status); toast('Activity status updated.'); loadActivities(); }
  catch (error) { handleSessionError(error); }
}

async function removeActivity(formId) {
  if (!confirm('Delete this activity? Existing response rows will remain in the Responses sheet.')) return;
  try { await run('deleteForm', state.token, formId); toast('Activity deleted.'); loadActivities(); }
  catch (error) { handleSessionError(error); }
}

async function copyAssessmentCode(code) {
  const value = String(code || '').trim();
  if (!value) return toast('This assessment has no code yet.', true);
  try {
    await navigator.clipboard.writeText(value);
    toast('Assessment code copied: ' + value);
  } catch (error) {
    prompt('Copy the assessment code:', value);
  }
}

function shareUrl(formId) { return location.href.split('?')[0] + '?form=' + encodeURIComponent(formId); }
async function copyShareLink(formId) {
  try { await navigator.clipboard.writeText(shareUrl(formId)); toast('Student link copied. Students must log in before opening it.'); }
  catch (error) { prompt('Copy this student link:', shareUrl(formId)); }
}

async function viewResults(formId, page = 1) {
  state.resultsFormId = formId;
  state.resultsPage = Math.max(1, Number(page || 1));
  const query = document.getElementById('resultsSearch')?.value || '';
  app.innerHTML = topbar() + '<div class="page"><div class="card empty">Loading results…</div></div>';
  try {
    const data = await run('getResponsesPage', state.token, formId, state.resultsPage, state.resultsPageSize, query);
    const qmap = {}; data.form.questions.forEach(q=>qmap[q.questionId]=q.question);
    const s = data.summary;
    app.innerHTML = topbar() + `<div class="page">
      <div class="section-head"><div><div class="eyebrow">Results</div><h1>${esc(data.form.title)}</h1><div class="muted">Owner: ${esc(data.form.ownerName)} · Sections: ${esc(data.form.targetSections||'All')}</div></div><button class="btn secondary" onclick="showActivities()">Back</button></div>
      <div class="stats-grid"><div class="stat"><strong>${s.responseCount}</strong><span>Responses</span></div><div class="stat"><strong>${s.averagePercentage===null?'—':s.averagePercentage+'%'}</strong><span>Class average</span></div><div class="stat"><strong>${s.highestPercentage===null?'—':s.highestPercentage+'%'}</strong><span>Highest</span></div><div class="stat"><strong>${formatDuration(s.averageDurationSeconds)}</strong><span>Average time</span></div></div>
      <form class="card toolbar" style="padding:14px" onsubmit="event.preventDefault();viewResults('${attr(formId)}',1)"><div class="field" style="flex:1;min-width:220px"><label>Search this activity</label><input id="resultsSearch" value="${attr(query)}" placeholder="Student name, ID, or section"></div><button class="btn secondary" type="submit">Search</button></form>
      <div class="card table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Student</th><th>Score</th><th>Time</th><th>Security</th><th>Answers</th></tr></thead><tbody>${data.responses.length ? data.responses.map(r=>`<tr><td>${esc(r.timestamp)}</td><td><b>${esc(r.studentName)}</b><br><span class="muted">${esc(r.studentId)} · ${esc(r.section)}</span></td><td>${data.form.isQuiz?`${r.score}/${r.totalPoints}<br><b>${r.percentage}%</b>`:'—'}${r.autoSubmitted?'<br><span class="auto-badge">AUTO-SUBMITTED</span>':''}</td><td>${formatDuration(r.durationSeconds)}${r.offlineMode?'<br><span class="auto-badge" style="background:#fff0d8;color:#995007">OFFLINE SYNC</span>':''}</td><td><b>${r.violationCount} violation${r.violationCount===1?'':'s'}</b><br><span class="muted">${esc(formatSubmissionReason(r.submissionReason))}</span>${r.violations.length?`<details style="margin-top:7px"><summary>View details</summary>${r.violations.map(v=>`<div class="violation-detail">• ${esc(v.type)}${v.detail?' ('+esc(v.detail)+')':''} — Q${esc(v.question)}</div>`).join('')}</details>`:''}</td><td>${Object.entries(r.answers).map(([id,a])=>`<div style="margin-bottom:7px"><b>${esc(qmap[id]||id)}:</b> ${esc(Array.isArray(a)?a.join(', '):a)}</div>`).join('')}</td></tr>`).join('') : '<tr><td colspan="6" class="empty">No responses matched.</td></tr>'}</tbody></table></div>
      ${paginationControls(data.page, data.totalPages, 'goResultsPage', data.total)}
    </div>`;
  } catch (error) { handleSessionError(error); }
}

function goResultsPage(page) { viewResults(state.resultsFormId, page); }

// -----------------------------------------------------------------------------
// Student dashboard and activity player
// -----------------------------------------------------------------------------

async function renderStudentHome(preloadedForms = null, options = {}) {
  resetExamSession();
  const shouldRefresh = options.refresh !== false && navigator.onLine && !state.offlineSession;
  let cachedForms = Array.isArray(preloadedForms) ? preloadedForms : await getCachedFormSummaries();

  if (Array.isArray(preloadedForms)) await cacheFormSummaries(preloadedForms);
  if (cachedForms && cachedForms.length) {
    await renderStudentDashboard(cachedForms, shouldRefresh);
  } else {
    app.innerHTML = topbar() + '<div class="page"><div class="card empty">Loading your activities…</div></div>';
  }

  if (!shouldRefresh) {
    if (!cachedForms?.length) await renderStudentDashboard(cachedForms || [], false);
    return;
  }

  try {
    const fresh = await run('listPublishedForms', state.token);
    await cacheFormSummaries(fresh);
    await renderStudentDashboard(fresh, false);
  } catch (error) {
    if (!cachedForms?.length) handleSessionError(error);
    else if (!options.quiet) toast('Could not check new activities. Showing saved data.', true);
  }
}

async function renderStudentDashboard(forms, refreshing) {
  const packages = await getOfflinePackagesForUser();
  const packageMap = Object.fromEntries(packages.filter(p=>Number(p.expiresAt||0)>Date.now()).map(p=>[p.formId,p]));
  const queued = await getPendingSubmissionsForUser();
  const pendingMap = Object.fromEntries(queued.map(q=>[q.formId,q]));
  state.pendingSyncCount = queued.length;
  const seenVersions = getSeenActivityVersions();
  state.forms = (forms || []).map(f=>({
    ...f,
    offlineReady:Boolean(packageMap[f.formId]),
    offlineExpiresAt:packageMap[f.formId]?.expiresAt||null,
    pendingSync:Boolean(pendingMap[f.formId]),
    isNew: !f.completed && Number(f.updatedAtMs || 0) > Number(seenVersions[f.formId] || 0)
  }));
  if (!refreshing && navigator.onLine && !state.offlineSession) {
    state.lastActivityRefreshAt = Date.now();
    localStorage.setItem(activityCheckKey(), String(state.lastActivityRefreshAt));
  }

  const completed = state.forms.filter(f=>f.completed||f.pendingSync).length;
  const newCount = state.forms.filter(f=>f.isNew).length;
  const offlineBanner = navigator.onLine && !state.offlineSession ? '' : `<div class="offline-banner"><b>Offline mode is active.</b> You can open only activities marked <b>Offline ready</b>. Finished work will remain on this device until it synchronizes.</div>`;
  app.innerHTML = topbar() + `<div class="page">
    ${offlineBanner}
    <div class="profile-banner"><div><div class="eyebrow" style="color:#cfc8ff">Student dashboard</div><h1>Hello, ${esc(firstName(state.user.fullName))}!</h1><p>${esc(state.user.fullName)} · ID ${esc(state.user.studentId)} · ${esc(state.user.section)}</p></div><div class="avatar">🎓</div></div>
    <div class="section-head"><div><div class="eyebrow">Assigned to your section</div><h2>Learning activities</h2><div class="last-check">${refreshing?'Updating activities…':'Last checked: '+esc(lastCheckedText())}</div></div><div class="toolbar">${newCount?`<div class="new-badge">${newCount} NEW</div>`:''}<div class="chip">${completed}/${state.forms.length} completed or queued</div>${navigator.onLine&&!state.offlineSession?'<button class="btn secondary small" onclick="checkNewActivities()">↻ Check new</button>':''}${state.pendingSyncCount&&navigator.onLine?`<button class="btn secondary small" onclick="syncPendingSubmissions(true)">Sync ${state.pendingSyncCount}</button>`:''}</div></div>
    <div class="course-grid">${state.forms.length ? state.forms.map(courseCard).join('') : '<div class="card empty" style="grid-column:1/-1">No saved or published activities are available for your section.</div>'}</div>
  </div>`;
  updateNetworkUI();
}

function courseCard(form) {
  const online = navigator.onLine && !state.offlineSession;
  const canOpen = online || form.offlineReady;
  const status = form.pendingSync
    ? '<div class="pending-sync">⏳ Waiting to sync</div>'
    : form.completed
      ? `<div class="answered">Completed${form.lastPercentage!==null?' · '+form.lastPercentage+'%':''}</div>`
      : form.offlineReady
        ? '<div class="offline-ready">✓ Offline ready</div>'
        : '';
  return `<article class="course-card"><div class="course-cover accent-${esc(form.accent)}"><div class="course-icon">${esc(form.icon)}</div><div class="toolbar">${form.isNew?'<span class="new-badge">NEW</span>':''}<div class="course-type">${esc(activityTypeLabel(form.activityType))}</div></div></div><div class="course-body"><h3>${esc(form.title)}</h3><p>${esc(trimText(form.description,120)||'Open this activity to view the instructions.')}</p><div class="meta"><span class="chip">${esc(form.subject)}</span><span class="chip">${form.questionCount} questions</span>${form.timeLimitMinutes?`<span class="chip">⏱ ${form.timeLimitMinutes} min</span>`:''}${form.antiCheatEnabled?'<span class="chip">🛡 Secured</span>':''}</div>${status}<div class="offline-actions" style="margin-top:12px"><button class="btn ${form.completed?'secondary':''}" onclick="openStudentActivity('${attr(form.formId)}')" ${canOpen?'':'disabled'}>${form.completed?'View':'Open'} activity</button>${online&&!form.completed?`<button class="btn secondary" onclick="downloadActivityOffline('${attr(form.formId)}',false,event)">${form.offlineReady?'Refresh offline':'Download offline'}</button>`:''}</div>${form.offlineReady&&form.offlineExpiresAt?`<div class="download-expiry">Offline copy valid until ${esc(new Date(form.offlineExpiresAt).toLocaleString())}</div>`:''}</div></article>`;
}

async function openStudentActivity(formId) {
  const summary = state.forms.find(f => f.formId === formId);
  if (summary) markActivitySeen(formId, summary.updatedAtMs);
  app.innerHTML = topbar() + '<div class="course-shell"><div class="card empty">Loading activity…</div></div>';
  try {
    const offlinePackage = await getOfflinePackage(formId);
    state.offlinePackage = offlinePackage && Number(offlinePackage.expiresAt||0)>Date.now() ? offlinePackage : null;
    if (navigator.onLine && !state.offlineSession) {
      try {
        state.currentForm = await run('getPublishedForm', state.token, formId);
        state.currentForm._source = 'online';
        if (state.offlinePackage) state.currentForm._offlinePackage = state.offlinePackage;
      } catch (error) {
        if (!state.offlinePackage || !isNetworkError(error)) throw error;
        state.currentForm = {...state.offlinePackage.form,_source:'offline',_offlinePackage:state.offlinePackage};
      }
    } else {
      if (!state.offlinePackage) throw new Error('This activity was not downloaded for offline use. Connect to the internet and download it first.');
      state.currentForm = {...state.offlinePackage.form,_source:'offline',_offlinePackage:state.offlinePackage};
    }
    renderCourseIntro();
  } catch (error) { toast(error.message,true); renderStudentHome(); }
}

function renderCourseIntro() {
  const f = state.currentForm;
  const sourceOffline = f._source === 'offline' || state.offlineSession || !navigator.onLine;
  app.innerHTML = topbar() + `<div class="course-shell"><div class="course-intro"><div class="intro-cover accent-${esc(f.accent)}"><div class="intro-icon">${esc(f.icon)}</div><div class="eyebrow" style="color:#fff;margin-top:14px">${esc(f.subject)}</div><h1 style="margin:7px 0 0;font-size:34px">${esc(f.title)}</h1></div><div class="intro-body"><div class="toolbar" style="justify-content:space-between"><span class="source-note ${sourceOffline?'offline':''}">${sourceOffline?'📴 Offline copy':'☁ Online copy'}</span>${state.offlinePackage?'<span class="offline-ready">✓ Downloaded</span>':''}</div><p style="line-height:1.7">${nl2br(f.description||'Read each question carefully and submit your work when finished.')}</p><div class="toolbar" style="margin:18px 0"><span class="chip">${esc(activityTypeLabel(f.activityType))}</span><span class="chip">${f.questions.length} questions</span>${f.timeLimitMinutes?`<span class="chip">⏱ ${f.timeLimitMinutes} minutes</span>`:'<span class="chip">No time limit</span>'}${f.antiCheatEnabled?`<span class="chip">🛡 Maximum ${f.maxViolations} violations</span>`:''}<span class="chip">ID: ${esc(state.user.studentId)}</span></div>${sourceOffline?'<div class="offline-banner"><b>Offline attempt:</b> your answers, timer, and violations will be saved on this device. Submit before the offline package expires.</div>':''}${f.antiCheatEnabled?'<div class="card" style="background:#fff8ef;border-color:#f3d2a5"><b>Anti-cheating is enabled.</b><br><span class="muted">Tab switching, leaving the browser, copy/paste, right-click, restricted shortcuts, and fullscreen exit may be recorded.</span></div>':''}<div class="toolbar"><button class="btn secondary" onclick="renderStudentHome()">Back</button>${navigator.onLine&&!state.offlinePackage?`<button class="btn secondary" onclick="downloadActivityOffline('${attr(f.formId)}',true,event)">Download offline</button>`:''}<button id="startButton" class="btn" onclick="beginStudentActivity()">${sourceOffline?'Start offline':(f.timeLimitMinutes||f.antiCheatEnabled?'Start secured activity':'Start activity')}</button></div></div></div></div>`;
}

async function beginStudentActivity() {
  const button = document.getElementById('startButton');
  if (button) { button.disabled=true; button.textContent='Starting…'; }
  try {
    const useOffline = state.currentForm._source === 'offline' || !navigator.onLine || state.offlineSession;
    if (useOffline) {
      const pkg = state.currentForm._offlinePackage || state.offlinePackage;
      if (!pkg) throw new Error('No offline package is available for this activity.');
      if (Date.now() > Number(pkg.expiresAt||0)) throw new Error('The offline package has expired. Connect and download it again.');
      state.offlineMode = true;
      state.offlinePermit = pkg.permit;
      state.attemptToken = pkg.attemptToken;
      const saved = loadLocalAttempt();
      state.startedAt = Number(saved?.startedAt || Date.now());
      state.deadlineAt = saved?.deadlineAt ? Number(saved.deadlineAt) : (state.currentForm.timeLimitMinutes ? state.startedAt + state.currentForm.timeLimitMinutes*60*1000 : null);
      state.answers = saved?.answers || {};
      state.currentQuestion = Math.min(saved?.currentQuestion || 0, Math.max(0,state.currentForm.questions.length-1));
      state.violations = saved?.violations || [];
      state.clientSubmissionId = saved?.clientSubmissionId || makeClientSubmissionId();
    } else {
      const attempt = await run('beginAttempt', state.token, state.currentForm.formId);
      state.offlineMode = false;
      state.offlinePermit = null;
      state.attemptToken = attempt.attemptToken;
      state.startedAt = Number(attempt.startedAt || Date.now());
      state.deadlineAt = attempt.deadlineAt ? Number(attempt.deadlineAt) : null;
      const saved = loadLocalAttempt();
      state.answers = saved?.answers || {};
      state.currentQuestion = Math.min(saved?.currentQuestion || 0, Math.max(0,state.currentForm.questions.length-1));
      state.violations = saved?.violations || [];
      state.clientSubmissionId = saved?.clientSubmissionId || makeClientSubmissionId();
    }
    state.submitting = false;
    saveLocalAttempt();
    if (state.currentForm.requireFullscreen && document.documentElement.requestFullscreen) {
      try { await document.documentElement.requestFullscreen(); } catch (error) {}
    }
    installAntiCheatListeners();
    startExamTimer();
    renderStudentQuestion();
  } catch (error) { toast(error.message,true); renderCourseIntro(); }
}

function renderStudentQuestion() {
  const f = state.currentForm;
  const q = f.questions[state.currentQuestion];
  const progress = Math.round(((state.currentQuestion+1)/f.questions.length)*100);
  app.innerHTML = topbar() + `<div class="course-shell"><div class="exam-strip"><div class="exam-status"><div><b>${esc(f.title)}</b><div class="muted" style="font-size:11px">${esc(state.user.fullName)} · ${esc(state.user.section)}${state.offlineMode?' · OFFLINE':''}</div></div><div class="toolbar"><span id="violationDisplay" class="violations">${f.antiCheatEnabled?`${state.violations.length}/${f.maxViolations} violations`:''}</span><span id="timerDisplay" class="timer">${state.deadlineAt?formatCountdown(state.deadlineAt-Date.now()):'No timer'}</span></div></div><div class="progress-meta"><span>Question ${state.currentQuestion+1} of ${f.questions.length}</span><span>${progress}%</span></div><div class="progress-track"><div class="progress-bar" style="width:${progress}%"></div></div></div><section class="question-stage"><div class="question-number">Question ${state.currentQuestion+1}</div><h2>${esc(q.question)} ${q.required?'<span class="required-note">*</span>':''}</h2>${studentAnswerField(q)}<div class="student-nav"><button class="btn secondary" onclick="previousStudentQuestion()" ${state.currentQuestion===0?'disabled':''}>Previous</button><button class="btn secondary" onclick="renderStudentReview()">Review answers</button><button class="btn" onclick="nextStudentQuestion()">${state.currentQuestion===f.questions.length-1?'Review':'Next'}</button></div></section></div>`;
  updateExamStatus();
}

function studentAnswerField(q) {
  const value = state.answers[q.questionId];
  if (q.type === 'multiple_choice') return q.options.map(o=>`<label class="answer-choice"><input type="radio" name="studentAnswer" value="${attr(o)}" ${String(value)===String(o)?'checked':''} onchange="captureStudentAnswer()"><span>${esc(o)}</span></label>`).join('');
  if (q.type === 'checkbox') return q.options.map(o=>`<label class="answer-choice"><input type="checkbox" name="studentAnswer" value="${attr(o)}" ${Array.isArray(value)&&value.includes(o)?'checked':''} onchange="captureStudentAnswer()"><span>${esc(o)}</span></label>`).join('');
  if (q.type === 'dropdown') return `<div class="field"><select id="studentTextAnswer" onchange="captureStudentAnswer()"><option value="">Select an answer</option>${q.options.map(o=>`<option value="${attr(o)}" ${String(value)===String(o)?'selected':''}>${esc(o)}</option>`).join('')}</select></div>`;
  if (q.type === 'paragraph') return `<div class="field"><textarea id="studentTextAnswer" oninput="captureStudentAnswer()">${esc(value||'')}</textarea></div>`;
  return `<div class="field"><input id="studentTextAnswer" value="${attr(value||'')}" oninput="captureStudentAnswer()"></div>`;
}

function captureStudentAnswer() {
  const q = state.currentForm.questions[state.currentQuestion];
  if (q.type === 'checkbox') state.answers[q.questionId] = [...document.querySelectorAll('input[name="studentAnswer"]:checked')].map(x=>x.value);
  else if (q.type === 'multiple_choice') state.answers[q.questionId] = document.querySelector('input[name="studentAnswer"]:checked')?.value || '';
  else state.answers[q.questionId] = document.getElementById('studentTextAnswer')?.value || '';
  saveLocalAttempt();
}

function hasAnswer(q) {
  const value = state.answers[q.questionId];
  return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && String(value).trim() !== '';
}

function nextStudentQuestion() {
  captureStudentAnswer();
  if (state.currentQuestion >= state.currentForm.questions.length-1) return renderStudentReview();
  state.currentQuestion++;
  saveLocalAttempt();
  renderStudentQuestion();
}

function previousStudentQuestion() {
  captureStudentAnswer();
  if (state.currentQuestion > 0) state.currentQuestion--;
  saveLocalAttempt();
  renderStudentQuestion();
}

function renderStudentReview() {
  captureStudentAnswer();
  const requiredMissing = state.currentForm.questions.filter(q=>q.required&&!hasAnswer(q));
  app.innerHTML = topbar() + `<div class="course-shell"><div class="exam-strip"><div class="exam-status"><b>Review your answers</b><div class="toolbar"><span id="violationDisplay" class="violations">${state.currentForm.antiCheatEnabled?`${state.violations.length}/${state.currentForm.maxViolations} violations`:''}</span><span id="timerDisplay" class="timer">${state.deadlineAt?formatCountdown(state.deadlineAt-Date.now()):'No timer'}</span></div></div></div><div class="card"><div class="section-head"><div><div class="eyebrow">Before submission</div><h2>Answer summary</h2></div></div>${state.currentForm.questions.map((q,i)=>`<div class="review-item"><div><b>${i+1}. ${esc(trimText(q.question,90))}</b><div class="muted">${esc(formatAnswer(state.answers[q.questionId]))}</div></div><button class="btn secondary small" onclick="jumpToQuestion(${i})">${hasAnswer(q)?'<span class="answered">Answered</span>':'<span class="unanswered">Missing</span>'}</button></div>`).join('')}<div class="toolbar" style="justify-content:flex-end;margin-top:18px"><button class="btn secondary" onclick="jumpToQuestion(${state.currentQuestion})">Continue editing</button><button id="submitActivityButton" class="btn good" onclick="submitStudentActivity(false,'manual')" ${requiredMissing.length?'disabled':''}>Submit activity</button></div>${requiredMissing.length?`<p class="required-note" style="text-align:right">Answer all required questions before submitting.</p>`:''}</div></div>`;
  updateExamStatus();
}

function jumpToQuestion(index) { state.currentQuestion=index; saveLocalAttempt(); renderStudentQuestion(); }

function startExamTimer() {
  if (state.timerHandle) clearInterval(state.timerHandle);
  if (!state.deadlineAt) return;
  state.timerHandle = setInterval(() => {
    updateExamStatus();
    if (Date.now() >= state.deadlineAt && !state.submitting) autoSubmitStudentActivity('time_expired');
  },1000);
}

function updateExamStatus() {
  const timer = document.getElementById('timerDisplay');
  if (timer && state.deadlineAt) {
    const remaining = state.deadlineAt-Date.now();
    timer.textContent = formatCountdown(remaining);
    timer.classList.toggle('warning', remaining<=5*60*1000 && remaining>60*1000);
    timer.classList.toggle('danger', remaining<=60*1000);
  }
  const violation = document.getElementById('violationDisplay');
  if (violation && state.currentForm?.antiCheatEnabled) violation.textContent = `${state.violations.length}/${state.currentForm.maxViolations} violations`;
}

function formatCountdown(ms) {
  const total = Math.max(0,Math.ceil(ms/1000));
  const hours = Math.floor(total/3600), minutes=Math.floor((total%3600)/60), seconds=total%60;
  return hours ? `${hours}:${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}` : `${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}`;
}

function installAntiCheatListeners() {
  if (state.antiCheatInstalled) return;
  state.antiCheatInstalled = true;
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) registerViolation('tab_switch','Page became hidden'); });
  window.addEventListener('blur',()=>registerViolation('window_blur','Browser lost focus'));
  document.addEventListener('copy',event=>{ if(examActive()){event.preventDefault();registerViolation('copy','Copy blocked');} });
  document.addEventListener('paste',event=>{ if(examActive()){event.preventDefault();registerViolation('paste','Paste blocked');} });
  document.addEventListener('cut',event=>{ if(examActive()){event.preventDefault();registerViolation('cut','Cut blocked');} });
  document.addEventListener('contextmenu',event=>{ if(examActive()){event.preventDefault();registerViolation('right_click','Context menu blocked');} });
  document.addEventListener('keydown',event=>{
    if(!examActive()) return;
    const key=event.key.toLowerCase();
    if((event.ctrlKey||event.metaKey)&&['c','v','x','p','u'].includes(key)){event.preventDefault();registerViolation('restricted_shortcut',(event.ctrlKey?'Ctrl+':'Cmd+')+key.toUpperCase());}
  });
  document.addEventListener('fullscreenchange',()=>{
    if(examActive()&&state.currentForm.requireFullscreen&&document.fullscreenEnabled&&!document.fullscreenElement) registerViolation('fullscreen_exit','Student exited fullscreen');
  });
}

function examActive() { return Boolean(state.currentForm && state.attemptToken && !state.submitting && state.user?.role==='student'); }

function registerViolation(type,detail) {
  if (!examActive() || !state.currentForm.antiCheatEnabled) return;
  const now=Date.now();
  if (state.violationCooldown[type] && now-state.violationCooldown[type]<1600) return;
  state.violationCooldown[type]=now;
  state.violations.push({type,detail,question:state.currentQuestion+1,timestamp:new Date().toISOString()});
  saveLocalAttempt(); updateExamStatus(); toast(`Violation recorded: ${type.replaceAll('_',' ')}`,true);
  if(state.violations.length>=state.currentForm.maxViolations) autoSubmitStudentActivity('violation_limit');
}

function autoSubmitStudentActivity(reason) { if(!state.submitting) submitStudentActivity(true,reason); }

async function submitStudentActivity(autoSubmitted,submissionReason) {
  if(state.submitting) return;
  captureStudentAnswer();
  state.submitting=true;
  const button=document.getElementById('submitActivityButton'); if(button){button.disabled=true;button.textContent='Submitting…';}
  const submittedAt = Date.now();
  if (!state.clientSubmissionId) state.clientSubmissionId = makeClientSubmissionId();
  const payload={
    formId:state.currentForm.formId,
    answers:state.answers,
    attemptToken:state.attemptToken,
    durationSeconds:Math.max(0,Math.round((submittedAt-state.startedAt)/1000)),
    violations:state.violations,
    autoSubmitted,
    submissionReason,
    clientSubmissionId:state.clientSubmissionId,
    offlineMode:state.offlineMode,
    offlinePermit:state.offlinePermit,
    offlineStartedAt:state.offlineMode?state.startedAt:null,
    offlineSubmittedAt:state.offlineMode?submittedAt:null,
    offlineQueuedAt:null,
    clientSubmittedAt:submittedAt
  };
  try {
    if (!navigator.onLine || state.offlineSession) {
      await queueStudentSubmission(payload);
      return renderQueuedResult(state.currentForm.title, state.violations.length);
    }
    try {
      const result=await run('submitResponse',state.token,payload);
      await finishSuccessfulSubmission();
      renderStudentResult(result);
    } catch(error) {
      if (!isNetworkError(error)) throw error;
      payload.offlineQueuedAt = Date.now();
      await queueStudentSubmission(payload);
      renderQueuedResult(state.currentForm.title, state.violations.length);
    }
  } catch(error) {
    state.submitting=false;
    toast(error.message,true);
    if(button){button.disabled=false;button.textContent='Submit activity';}
    if(/session|log in/i.test(error.message)) handleSessionError(error);
  }
}

async function finishSuccessfulSubmission() {
  clearLocalAttempt();
  if(state.timerHandle)clearInterval(state.timerHandle);
  if(document.fullscreenElement){try{await document.exitFullscreen();}catch(error){}}
  if(state.user?.userId && state.currentForm?.formId) await idbDelete('packages', packageKey(state.user.userId,state.currentForm.formId));
}

function renderStudentResult(result) {
  const angle=result.percentage===null?360:Math.round((result.percentage/100)*360);
  resetExamSession(false);
  app.innerHTML=topbar()+`<div class="course-shell"><div class="card result-card"><div class="result-ring" style="--score-angle:${angle}deg"><strong>${result.percentage===null?'✓':result.percentage+'%'}</strong></div><div class="eyebrow">Submitted</div><h1>${esc(result.title)}</h1><p class="muted">${esc(result.message)}</p>${result.score!==null?`<h2>${result.score} / ${result.totalPoints}</h2>`:''}${result.violationCount?`<p class="required-note">Recorded violations: ${result.violationCount}</p>`:''}<button class="btn" onclick="renderStudentHome()">Return to dashboard</button></div></div>`;
}

function renderQueuedResult(title, violationCount) {
  clearLocalAttempt();
  if(state.timerHandle)clearInterval(state.timerHandle);
  const count = state.pendingSyncCount;
  resetExamSession(false);
  state.pendingSyncCount = count;
  app.innerHTML=topbar()+`<div class="course-shell"><div class="card result-card"><div class="queued-icon">📥</div><div class="eyebrow">Saved on this device</div><h1>${esc(title)}</h1><p class="muted">Your submission is safely queued. Keep this browser data and reconnect to the internet so it can synchronize with your teacher's Google Sheet.</p>${violationCount?`<p class="required-note">Recorded violations: ${violationCount}</p>`:''}<div class="offline-banner"><b>Pending sync:</b> do not clear browser data or uninstall the browser before synchronization is complete.</div><button class="btn" onclick="renderStudentHome()">Return to dashboard</button></div></div>`;
}

function saveLocalAttempt() {
  if(!state.attemptToken)return;
  localStorage.setItem('senselearn_attempt_'+state.attemptToken,JSON.stringify({answers:state.answers,currentQuestion:state.currentQuestion,violations:state.violations,startedAt:state.startedAt,deadlineAt:state.deadlineAt,offlineMode:state.offlineMode,clientSubmissionId:state.clientSubmissionId}));
}
function loadLocalAttempt(){try{return JSON.parse(localStorage.getItem('senselearn_attempt_'+state.attemptToken)||'null')}catch(error){return null}}
function clearLocalAttempt(){if(state.attemptToken)localStorage.removeItem('senselearn_attempt_'+state.attemptToken)}
function resetExamSession(clearLocal=false){if(state.timerHandle)clearInterval(state.timerHandle);if(clearLocal)clearLocalAttempt();state.currentForm=null;state.currentQuestion=0;state.answers={};state.attemptToken='';state.startedAt=null;state.deadlineAt=null;state.timerHandle=null;state.violations=[];state.submitting=false;state.violationCooldown={};state.offlineMode=false;state.offlinePackage=null;state.offlinePermit=null;state.clientSubmissionId=''}

// -----------------------------------------------------------------------------
// Hybrid online/offline storage and synchronization
// -----------------------------------------------------------------------------

const OFFLINE_DB_NAME = 'senselearn_hybrid_v1';
const OFFLINE_DB_VERSION = 1;
let offlineDbPromise = null;

function openOfflineDb() {
  if (offlineDbPromise) return offlineDbPromise;
  offlineDbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('Offline storage is not supported by this browser.'));
    const request = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('packages')) db.createObjectStore('packages', {keyPath:'id'});
      if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', {keyPath:'id'});
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', {keyPath:'id'});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Offline storage could not be opened.'));
  });
  return offlineDbPromise;
}

async function idbRequest(storeName, mode, operation) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let request;
    try { request = operation(store); } catch (error) { reject(error); return; }
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Offline storage operation failed.'));
  });
}
function idbPut(store,value){return idbRequest(store,'readwrite',s=>s.put(value))}
function idbGet(store,key){return idbRequest(store,'readonly',s=>s.get(key))}
function idbGetAll(store){return idbRequest(store,'readonly',s=>s.getAll())}
function idbDelete(store,key){return idbRequest(store,'readwrite',s=>s.delete(key))}

function packageKey(userId,formId){return `${userId}:${formId}`}
function cacheIdentity(user){if(user)localStorage.setItem('senselearn_cached_user',JSON.stringify(user))}
function getCachedIdentity(){try{return JSON.parse(localStorage.getItem('senselearn_cached_user')||'null')}catch(error){return null}}
function makeClientSubmissionId(){return 'CS-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)}

async function cacheFormSummaries(forms) {
  if (!state.user?.userId) return;
  await idbPut('meta',{id:'forms:'+state.user.userId,userId:state.user.userId,forms:forms||[],savedAt:Date.now()});
}
async function getCachedFormSummaries() {
  if (!state.user?.userId) return [];
  return (await idbGet('meta','forms:'+state.user.userId))?.forms || [];
}
async function getOfflinePackagesForUser() {
  if (!state.user?.userId) return [];
  return (await idbGetAll('packages')).filter(p=>p.userId===state.user.userId);
}
async function getOfflinePackage(formId) {
  if (!state.user?.userId) return null;
  return await idbGet('packages',packageKey(state.user.userId,formId));
}
async function getPendingSubmissionsForUser() {
  if (!state.user?.userId) return [];
  return (await idbGetAll('queue')).filter(q=>q.userId===state.user.userId).sort((a,b)=>a.queuedAt-b.queuedAt);
}

async function downloadActivityOffline(formId, reopen=false, evt=null) {
  if (!navigator.onLine || state.offlineSession) return toast('Connect to the internet before downloading an activity.',true);
  const original = evt?.currentTarget || null;
  if (original) { original.disabled=true; original.textContent='Downloading…'; }
  try {
    const pkg = await run('prepareOfflineActivity',state.token,formId);
    await idbPut('packages',{
      id:packageKey(state.user.userId,formId),
      userId:state.user.userId,
      formId,
      form:pkg.form,
      attemptToken:pkg.attemptToken,
      permit:pkg.permit,
      preparedAt:pkg.preparedAt,
      expiresAt:pkg.expiresAt,
      savedAt:Date.now()
    });
    toast('Activity downloaded for offline use.');
    if (reopen) return openStudentActivity(formId);
    return renderStudentHome(state.forms.map(({offlineReady,offlineExpiresAt,pendingSync,...f})=>f));
  } catch(error) { toast(error.message,true); if(original){original.disabled=false;original.textContent='Download offline';} }
}

async function queueStudentSubmission(payload) {
  payload.offlineQueuedAt = payload.offlineQueuedAt || Date.now();
  await idbPut('queue',{
    id:payload.clientSubmissionId,
    userId:state.user.userId,
    formId:payload.formId,
    title:state.currentForm.title,
    queuedAt:payload.offlineQueuedAt,
    payload,
    lastError:''
  });
  await idbDelete('packages',packageKey(state.user.userId,payload.formId));
  state.pendingSyncCount = (await getPendingSubmissionsForUser()).length;
  if(document.fullscreenElement){try{await document.exitFullscreen();}catch(error){}}
}

async function syncPendingSubmissions(showMessages=true) {
  if (!navigator.onLine || !state.token || state.user?.role!=='student') return false;
  const queue = await getPendingSubmissionsForUser();
  state.pendingSyncCount = queue.length;
  if (!queue.length) { updateNetworkUI(); if(showMessages)toast('There are no pending submissions.'); return true; }
  let synced=0;
  for (const item of queue) {
    try {
      await run('submitResponse',state.token,item.payload);
      await idbDelete('queue',item.id);
      synced++;
    } catch(error) {
      if (/session|log in|inactive account/i.test(error.message)) break;
      if (isNetworkError(error)) break;
      item.lastError=error.message;
      item.lastTriedAt=Date.now();
      await idbPut('queue',item);
    }
  }
  state.pendingSyncCount = (await getPendingSubmissionsForUser()).length;
  updateNetworkUI();
  if (showMessages) {
    if (synced) toast(`${synced} submission${synced===1?'':'s'} synchronized.`);
    else if (state.pendingSyncCount) toast('Pending work could not be synchronized yet.',true);
  }
  return state.pendingSyncCount===0;
}

function staffFormsCacheKey() {
  return `senselearn_staff_forms_${state.user?.userId || state.user?.username || 'staff'}`;
}
function getCachedStaffForms() {
  try { return JSON.parse(localStorage.getItem(staffFormsCacheKey()) || '[]'); }
  catch (error) { return []; }
}
function cacheStaffForms(forms) {
  try { localStorage.setItem(staffFormsCacheKey(), JSON.stringify(forms || [])); }
  catch (error) {}
}
function paginationControls(page, totalPages, handler, total) {
  if (Number(totalPages || 1) <= 1) return `<div class="pagination"><span>${Number(total||0)} record${Number(total||0)===1?'':'s'}</span></div>`;
  return `<div class="pagination"><button class="btn secondary small" onclick="${handler}(${Math.max(1,page-1)})" ${page<=1?'disabled':''}>Previous</button><span>Page ${page} of ${totalPages} · ${Number(total||0)} records</span><button class="btn secondary small" onclick="${handler}(${Math.min(totalPages,page+1)})" ${page>=totalPages?'disabled':''}>Next</button></div>`;
}

function activitySeenKey() {
  return `senselearn_seen_${state.user?.userId || state.user?.username || 'student'}`;
}
function activityCheckKey() {
  return `senselearn_last_check_${state.user?.userId || state.user?.username || 'student'}`;
}
function getSeenActivityVersions() {
  try { return JSON.parse(localStorage.getItem(activitySeenKey()) || '{}'); }
  catch (error) { return {}; }
}
function markActivitySeen(formId, updatedAtMs) {
  const seen = getSeenActivityVersions();
  seen[formId] = Math.max(Number(seen[formId] || 0), Number(updatedAtMs || Date.now()));
  localStorage.setItem(activitySeenKey(), JSON.stringify(seen));
}
async function checkNewActivities() {
  if (!navigator.onLine) return toast('Connect to the internet to check for new activities.', true);
  toast('Checking for new activities…');
  await renderStudentHome();
}
function lastCheckedText() {
  const value = Number(localStorage.getItem(activityCheckKey()) || state.lastActivityRefreshAt || 0);
  return value ? new Date(value).toLocaleString() : 'Not checked yet';
}
async function initializePwa() {
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('/sw.js'); }
    catch (error) { console.warn('Service worker registration failed', error); }
  }
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}
async function installApp() {
  if (isStandalone()) return toast('SenseLearn is already installed.');
  if (state.installPrompt) {
    state.installPrompt.prompt();
    await state.installPrompt.userChoice;
    state.installPrompt = null;
    refreshInstallButtons();
    return;
  }
  if (isIosDevice()) return showInstallGuide('On iPhone or iPad, tap the Share button in Safari, then choose “Add to Home Screen.”');
  showInstallGuide('Open this site in Chrome, open the browser menu, and choose “Install app” or “Add to Home screen.”');
}
function showInstallGuide(message) {
  modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal"><div class="eyebrow">Install SenseLearn</div><h2>Add it to your phone</h2><p class="muted" style="line-height:1.7">${esc(message)}</p><div class="install-tip"><b>Before going offline:</b> log in once and download the assigned activities. The installed app itself will open without internet.</div><div class="modal-actions"><button class="btn" onclick="closeModal()">Done</button></div></div></div>`;
}
function refreshInstallButtons() {
  document.querySelectorAll('.install-button').forEach(button => button.classList.toggle('hidden', isStandalone()));
}

async function handleOnline() {
  state.online=true;
  state.offlineSession=false;
  updateNetworkUI();
  toast('Internet connection restored. Synchronizing…');
  if(state.user?.role==='student') {
    syncPendingSubmissions(true);
    if(!examActive()) renderStudentHome(null, {refresh:true, quiet:true});
  }
}
function handleOffline() {
  state.online=false;
  updateNetworkUI();
  toast('You are offline. Answers will stay on this device until sync.',true);
}
function updateNetworkUI() {
  const pill=document.getElementById('connectionPill');
  const online=navigator.onLine&&!state.offlineSession;
  if(pill){pill.classList.toggle('offline',!online);pill.innerHTML=`<i class="connection-dot"></i><span>${online?'Online':'Offline'}</span>`;}
  const sync=document.getElementById('syncPill');
  if(sync){sync.textContent=`↻ ${state.pendingSyncCount} pending`;sync.classList.toggle('hidden',!state.pendingSyncCount);}
}
function isNetworkError(error) {
  return !navigator.onLine || /offline|network|connection|timed out|server unavailable|failed to fetch|service unavailable/i.test(String(error?.message||error||''));
}

// -----------------------------------------------------------------------------
// Utilities
// -----------------------------------------------------------------------------

function handleSessionError(error) {
  if (/session|log in|inactive account/i.test(error.message)) {
    clearSession(); resetExamSession(); renderLogin(error.message);
  } else toast(error.message,true);
}
function toast(message,isError=false){const el=document.getElementById('toast');el.textContent=message;el.className='toast'+(isError?' error':'');clearTimeout(toast._timer);toast._timer=setTimeout(()=>el.classList.add('hidden'),3600)}
function formatSubmissionReason(reason){return({manual:'Submitted normally',time_expired:'Time expired',violation_limit:'Maximum violations reached',automatic:'Automatically submitted'})[reason]||String(reason||'Submitted')}
function formatDuration(seconds){const s=Number(seconds||0);if(!s)return'—';const m=Math.floor(s/60),r=s%60;return m?`${m}m ${r}s`:`${r}s`}
function formatAnswer(value){if(Array.isArray(value))return value.join(', ')||'No answer';return String(value||'No answer')}
function trimText(value,length){const s=String(value||'');return s.length>length?s.slice(0,length-1)+'…':s}
function firstName(value){return String(value||'Student').trim().split(/\s+/)[0]}
function capitalize(value){return String(value||'').charAt(0).toUpperCase()+String(value||'').slice(1)}
function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function attr(value){return esc(value).replace(/`/g,'&#96;')}
function nl2br(value){return esc(value).replace(/\n/g,'<br>')}
