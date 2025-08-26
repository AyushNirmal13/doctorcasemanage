// =============================
// Doctor Case Management - app.js (Supabase)
// =============================

// ===== AUTH GUARD (top of file) =====
(function authGuard() {
  const isLoginPage = /\/login\.html?$/i.test(window.location.pathname);
  const role = localStorage.getItem('authRole');
  if (!isLoginPage) {
    if (role !== 'admin' && role !== 'doctor') {
      window.location.replace('login.html');
    }
  } else {
    if (role === 'admin' || role === 'doctor') {
      window.location.replace('index.html');
    }
  }
})();

// ====== STATE ======
let allCases = [];
let currentCaseId = null;

// ====== BOOT ======
document.addEventListener('DOMContentLoaded', () => {
  setupSessionUI();
  ensureCasesUI();     // ensure the Cases section exists in DOM
  setTimeout(initializeApp, 200);
});

// --- Session UI (header, right side) ---
function setupSessionUI() {
  const area = document.getElementById('sessionArea');
  if (!area) return;
  const role = localStorage.getItem('authRole');
  if (role === 'admin' || role === 'doctor') {
    area.innerHTML = `
      <span class="summary-value" style="color:#fff; opacity:.9;">Signed in as <strong>${escapeHtml(role)}</strong></span>
      <button class="btn btn-secondary btn-sm" id="logoutBtn" type="button" title="Logout">Logout</button>
    `;
    const btn = document.getElementById('logoutBtn');
    if (btn) btn.addEventListener('click', logout);
  } else {
    area.innerHTML = `<a class="btn btn-primary btn-sm" href="login.html" title="Sign in">Sign in</a>`;
  }
}

function logout() {
  localStorage.removeItem('authRole');
  localStorage.removeItem('authAt');
  window.location.replace('login.html');
}

// =============================
// Ensure Cases UI exists (works with your current index.html)
// =============================
function ensureCasesUI() {
  let grid = document.getElementById('casesGrid');
  let loading = document.getElementById('loadingState');
  let empty = document.getElementById('emptyState');
  if (grid && loading && empty) return;

  const section = document.createElement('section');
  section.className = 'cases-section';
  section.innerHTML = `
    <h2>Cases</h2>
    <div id="loadingState" class="loading-state" hidden>
      <div class="spinner"></div>
      <p>Loading cases...</p>
    </div>
    <div id="emptyState" class="empty-state" hidden>
      <div class="empty-icon">📋</div>
      <h3>No cases yet</h3>
      <p>Click “New Case” to add your first patient case.</p>
    </div>
    <div id="casesGrid" class="cases-grid"></div>
  `;

  const container = document.querySelector('.container') || document.body;
  const searchSection = document.querySelector('.search-section');
  if (searchSection && searchSection.parentNode) {
    searchSection.parentNode.insertBefore(section, searchSection.nextSibling);
  } else {
    container.appendChild(section);
  }
}

// Small helper to grab refs safely
function getCasesRefs() {
  return {
    grid: document.getElementById('casesGrid'),
    loading: document.getElementById('loadingState'),
    empty: document.getElementById('emptyState'),
  };
}

// =============================
// Init
// =============================
async function initializeApp() {
  console.log('Initializing Doctor Case Management App (Supabase)…');

  if (!window.supabase) {
    console.error('Supabase not loaded. Check the <script type="module"> in index.html.');
    showToast('Supabase configuration error', 'error');
    return;
  }

  const today = new Date().toISOString().split('T')[0];
  const newVisitDateEl = document.getElementById('visitDate');
  if (newVisitDateEl) newVisitDateEl.value = today;

  setupEventListeners();
  await loadCases();
  enableRealtime();

  console.log('App initialized.');
}

// =============================
// Event listeners
// =============================
function setupEventListeners() {
  const newBtn = document.getElementById('newCaseBtn');
  if (newBtn) newBtn.addEventListener('click', () => openModal('newCaseModal'));

  const newForm = document.getElementById('newCaseForm');
  if (newForm) newForm.addEventListener('submit', handleNewCaseSubmit);

  const visitForm = document.getElementById('addVisitForm');
  if (visitForm) visitForm.addEventListener('submit', handleAddVisitSubmit);

  const searchInput = document.getElementById('searchInput');
  const departmentFilter = document.getElementById('departmentFilter');
  if (searchInput) searchInput.addEventListener('input', debounce(filterCases, 300));
  if (departmentFilter) departmentFilter.addEventListener('change', filterCases);

  document.querySelectorAll('.dashboard-card').forEach((card) => {
    card.addEventListener('click', () => {
      const dept = card.dataset.department || '';
      const select = document.getElementById('departmentFilter');
      if (select) select.value = dept;
      filterCases();
    });
  });

  const confirm1 = document.getElementById('confirmDeleteBtn');
  if (confirm1) confirm1.addEventListener('click', showFinalDeleteConfirm);

  const confirm2 = document.getElementById('finalConfirmDeleteBtn');
  if (confirm2) confirm2.addEventListener('click', deleteCase);

  // Case file input UX
  const fileInput = document.getElementById('fileUpload');
  if (fileInput) {
    fileInput.addEventListener('change', () => {
      const fileCount = document.getElementById('fileCount');
      const progress = document.getElementById('uploadProgress');
      const n = fileInput.files?.length || 0;
      if (fileCount) fileCount.textContent = n ? `${n} file${n > 1 ? 's' : ''} selected` : '';
      if (progress) { progress.value = 0; progress.style.display = n ? 'block' : 'none'; }
    });
  }

  // Visit file input UX (count/progress if present)
  const visitFiles = document.getElementById('visitFiles');
  if (visitFiles) {
    visitFiles.addEventListener('change', () => {
      const cnt = document.getElementById('visitFileCount');
      const prog = document.getElementById('visitUploadProgress');
      const n = visitFiles.files?.length || 0;
      if (cnt) cnt.textContent = n ? `${n} file${n > 1 ? 's' : ''} selected` : '';
      if (prog) { prog.value = 0; prog.style.display = n ? 'block' : 'none'; }
    });
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const open = Array.from(document.querySelectorAll('.modal.show')).pop();
      if (open) closeModal(open.id);
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      openModal('newCaseModal');
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      const si = document.getElementById('searchInput');
      if (si) si.focus();
    }
  });

  // Backdrop close
  document.querySelectorAll('.modal').forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal.id);
    });
  });
}

// =============================
// DB <-> UI mapping (camelCase in UI, lowercase in DB)
// =============================
function dbToUi(row) {
  if (!row) return row;
  return {
    id: row.id,
    patientName: row.patientname,
    age: row.age,
    gender: row.gender,
    phone: row.phone,
    department: row.department,
    disease: row.disease,
    visitDate: row.visitdate,
    visits: row.visits,
    attachments: row.attachments,
    deleted: row.deleted,
    createdAt: row.createdat,
    deletedAt: row.deletedat,
  };
}
function uiToDb(obj) {
  return {
    patientname: obj.patientName,
    age: obj.age,
    gender: obj.gender,
    phone: obj.phone,
    department: obj.department,
    disease: obj.disease,
    visitdate: obj.visitDate,
    visits: obj.visits ?? [],
    attachments: obj.attachments ?? [],
    deleted: !!obj.deleted,
    createdat: obj.createdAt ?? new Date().toISOString(),
    deletedat: obj.deletedAt ?? null,
  };
}

// =============================
// Supabase: load cases
// =============================
async function loadCases() {
  try {
    showLoading(true);
    const { data, error } = await supabase
      .from('cases')
      .select('*')
      .eq('deleted', false)
      .order('visitdate', { ascending: false });

    if (error) throw error;

    allCases = (data || []).map(dbToUi);
    displayCases(allCases);
    updateDashboardCounts();
  } catch (err) {
    console.error('loadCases error:', err);
    showToast('Error loading cases', 'error');
  } finally {
    showLoading(false);
  }
}

// =============================
// Supabase Realtime (optional)
// =============================
function enableRealtime() {
  try {
    supabase
      .channel('public:cases')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cases' },
        async () => {
          await loadCases();
          if (currentCaseId) setTimeout(() => viewCaseDetails(currentCaseId), 250);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') console.log('Realtime subscribed to cases.');
      });
  } catch (e) {
    console.warn('Realtime not enabled or failed to subscribe.', e);
  }
}

// =============================
// Render cases
// =============================
function displayCases(cases) {
  const { grid, empty } = getCasesRefs();
  if (!grid) return;

  if (!cases || cases.length === 0) {
    grid.innerHTML = '';
    if (empty) empty.hidden = false;
    return;
  }
  if (empty) empty.hidden = true;

  grid.innerHTML = cases
    .map((c) => {
      const visitDate = c.visitDate ? new Date(c.visitDate).toLocaleDateString() : '—';
      const deptClass = (c.department || '').toLowerCase().replace(/\s+/g, '');
      const phone = c.phone ? ` | Phone: ${escapeHtml(c.phone)}` : '';
      return `
        <article class="case-card fade-in">
          <div class="case-header">
            <div class="patient-info">
              <h4>${escapeHtml(c.patientName || '—')}</h4>
              <div class="patient-details">
                Age: ${Number.isFinite(c.age) ? c.age : '—'} | Gender: ${escapeHtml(c.gender || '—')}${phone}
              </div>
              <small>Visit Date: ${visitDate}</small>
            </div>
            <span class="department-badge ${deptClass}">${escapeHtml(c.department || '—')}</span>
          </div>

          <div class="disease-info">
            <strong>Disease:</strong> <span>${escapeHtml(c.disease || '—')}</span>
          </div>

          <div class="case-actions">
            <button class="btn btn-success btn-sm" onclick="viewCaseDetails('${c.id}')">👁️ View</button>
            <button class="btn btn-danger btn-sm" onclick="confirmDelete('${c.id}', '${escapeAttr(c.patientName || '')}')">🗑️ Delete</button>
          </div>
        </article>
      `;
    })
    .join('');
}

// =============================
// Dashboard counts
// =============================
function updateDashboardCounts() {
  const counts = { OPD: 0, IPD: 0, Emergency: 0, ICU: 0 };
  for (const c of allCases) {
    if (counts.hasOwnProperty(c.department)) counts[c.department]++;
  }
  setText('opdCount', counts.OPD);
  setText('ipdCount', counts.IPD);
  setText('emergencyCount', counts.Emergency);
  setText('icuCount', counts.ICU);
}

// =============================
// Filtering
// =============================
function filterCases() {
  const q = (document.getElementById('searchInput')?.value || '')
    .toLowerCase().trim();
  const dept = document.getElementById('departmentFilter')?.value || '';
  let list = allCases;

  if (q) {
    list = list.filter(
      (c) =>
        (c.patientName && c.patientName.toLowerCase().includes(q)) ||
        (c.disease && c.disease.toLowerCase().includes(q))
    );
  }
  if (dept) list = list.filter((c) => c.department === dept);

  displayCases(list);
}

// =============================
// New Case submit (multi-file upload to Supabase Storage)
// =============================
async function handleNewCaseSubmit(e) {
  e.preventDefault();

  const submitBtn = document.getElementById('submitBtn');
  const progress = document.getElementById('uploadProgress');
  const original = submitBtn ? submitBtn.textContent : '';

  try {
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating…';
    }

    const patientName = document.getElementById('patientName').value.trim();
    const age = parseInt(document.getElementById('age').value, 10);
    const gender = document.getElementById('gender').value;
    const phone = document.getElementById('phone').value.trim();
    const department = document.getElementById('department').value;
    const disease = document.getElementById('disease').value.trim();
    const visitDate = document.getElementById('visitDate').value;

    if (!patientName || !Number.isFinite(age) || !gender || !department || !visitDate || !disease) {
      throw new Error('Please complete all required fields.');
    }

    // Upload files (if any) to Supabase Storage (bucket: 'cases')
    const fileInput = document.getElementById('fileUpload');
    const files = Array.from(fileInput?.files || []);
    const attachments = [];

    if (files.length) {
      if (progress) { progress.style.display = 'block'; progress.value = 0; }

      const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/jpg'];

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (!allowed.includes(f.type)) throw new Error(`Invalid file type: ${f.name}`);
        if (f.size > 10 * 1024 * 1024) throw new Error(`File too large (max 10MB): ${f.name}`);

        const safeName = f.name.replace(/[^\w.\-]+/g, '_');
        const path = `uploads/${Date.now()}_${Math.random().toString(36).slice(2)}_${safeName}`;

        const { error: uploadErr } = await supabase.storage.from('cases').upload(path, f, { upsert: false });
        if (uploadErr) throw uploadErr;

        const { data: pub } = supabase.storage.from('cases').getPublicUrl(path);
        attachments.push({ name: f.name, url: pub?.publicUrl || '', type: f.type, size: f.size });

        if (progress) progress.value = Math.round(((i + 1) / files.length) * 100);
      }

      if (progress) setTimeout(() => { progress.value = 0; progress.style.display = 'none'; }, 300);
    }

    // Build a UI-shaped object
    const newCase = {
      patientName, age, gender, phone, department, disease,
      visitDate, visits: [], attachments, deleted: false,
      createdAt: new Date().toISOString(),
    };

    // Insert DB-shaped row (lowercase keys)
    const { error: insertErr } = await supabase.from('cases').insert([ uiToDb(newCase) ]);
    if (insertErr) throw insertErr;

    showToast('Case created successfully!', 'success');
    closeModal('newCaseModal');
    document.getElementById('newCaseForm').reset();

    const today = new Date().toISOString().split('T')[0];
    const newVisitDateEl = document.getElementById('visitDate');
    if (newVisitDateEl) newVisitDateEl.value = today;

    await loadCases();
  } catch (err) {
    console.error('Create case error:', err);
    showToast(err.message || 'Error creating case', 'error');
  } finally {
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = original; }
  }
}

// =============================
// View case details
// =============================
function viewCaseDetails(caseId) {
  const c = allCases.find((x) => String(x.id) === String(caseId));
  if (!c) { showToast('Case not found', 'error'); return; }

  currentCaseId = caseId;
  setText('patientNameTitle', `${c.patientName || 'Case'} - Case Details`);

  const firstVisit = c.visitDate ? new Date(c.visitDate).toLocaleDateString() : '—';
  const visits = Array.isArray(c.visits) ? c.visits : [];

  const attachmentsHtml = (c.attachments || [])
    .map((a, idx) => `
      <a href="${a.url}" target="_blank" class="btn btn-sm btn-secondary" style="margin-right:.5rem">
        📎 ${escapeHtml(a.name || `File ${idx + 1}`)}
      </a>`).join('');

  const visitsTimelineHtml = visits.length === 0
    ? `
      <div class="empty-state">
        <div class="empty-icon">📋</div>
        <h4>No visits recorded</h4>
        <p>Add the first visit to start tracking patient progress</p>
      </div>
    `
    : visits.map((v) => {
        const files = Array.isArray(v.attachments) ? v.attachments : [];
        const filesHtml = files.length
          ? `<p><strong>Attachments:</strong> ${
              files.map((a, i) =>
                `<a href="${a.url}" target="_blank" class="btn btn-sm btn-secondary" style="margin:.25rem .25rem 0 0;">
                   📎 ${escapeHtml(a.name || `File ${i + 1}`)}
                 </a>`
              ).join('')
            }</p>`
          : '';

        return `
          <div class="visit-card">
            <div class="visit-header">
              <span class="visit-tag">${escapeHtml(v.tag || 'visit')}</span>
              <span class="visit-date">${v.date ? new Date(v.date).toLocaleDateString() : '—'}</span>
            </div>
            <div class="visit-content">
              ${v.symptoms ? `<p><strong>Symptoms:</strong> ${escapeHtml(v.symptoms)}</p>` : ''}
              ${v.diagnosis ? `<p><strong>Diagnosis:</strong> ${escapeHtml(v.diagnosis)}</p>` : ''}
              ${v.treatment ? `<p><strong>Treatment:</strong> ${escapeHtml(v.treatment)}</p>` : ''}
              ${v.notes ? `<p><strong>Notes:</strong> ${escapeHtml(v.notes)}</p>` : ''}
              ${filesHtml}
            </div>
          </div>
        `;
      }).join('');

  const detailsHTML = `
    <div class="case-details">
      <section class="patient-summary">
        <div class="summary-grid">
          <div class="summary-item">
            <span class="summary-label">Patient Name</span>
            <span class="summary-value">${escapeHtml(c.patientName || '—')}</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Age</span>
            <span class="summary-value">${Number.isFinite(c.age) ? c.age : '—'} years</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Gender</span>
            <span class="summary-value">${escapeHtml(c.gender || '—')}</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Phone</span>
            <span class="summary-value">${escapeHtml(c.phone || 'N/A')}</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Department</span>
            <span class="summary-value">${escapeHtml(c.department || '—')}</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">Disease</span>
            <span class="summary-value">${escapeHtml(c.disease || '—')}</span>
          </div>
          <div class="summary-item">
            <span class="summary-label">First Visit</span>
            <span class="summary-value">${firstVisit}</span>
          </div>
          ${attachmentsHtml ? `
            <div class="summary-item">
              <span class="summary-label">Attachments</span>
              <span class="summary-value">${attachmentsHtml}</span>
            </div>` : ''
          }
        </div>
      </section>

      <section class="visits-section">
        <div class="visits-header">
          <h3>Visits Timeline (${visits.length})</h3>
          <button class="btn btn-primary" onclick="openAddVisitModal()">+ Add Visit</button>
        </div>
        <div class="visits-timeline">
          ${visitsTimelineHtml}
        </div>
      </section>
    </div>
  `;

  const container = document.getElementById('caseDetailsContent');
  if (container) container.innerHTML = detailsHTML;
  openModal('caseDetailsModal');
}

// =============================
// Add Visit flow (Supabase update + visit attachments)
// =============================
function openAddVisitModal() {
  const vf = document.getElementById('addVisitForm');
  if (vf) {
    const d = vf.querySelector('#visitDate');
    if (d) d.value = new Date().toISOString().split('T')[0];
  }
  const cnt = document.getElementById('visitFileCount');
  const prog = document.getElementById('visitUploadProgress');
  if (cnt) cnt.textContent = '';
  if (prog) { prog.value = 0; prog.style.display = 'none'; }
  openModal('addVisitModal');
}

async function handleAddVisitSubmit(e) {
  e.preventDefault();

  if (!currentCaseId) { showToast('No case selected', 'error'); return; }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  const original = submitBtn ? submitBtn.textContent : '';
  if (submitBtn) { submitBtn.textContent = 'Adding…'; submitBtn.disabled = true; }

  const prog = document.getElementById('visitUploadProgress');

  try {
    // 1) Base visit data
    const visitData = {
      tag: document.getElementById('visitTag').value,
      date: document.getElementById('addVisitForm').querySelector('#visitDate').value,
      symptoms: document.getElementById('symptoms').value.trim(),
      diagnosis: document.getElementById('diagnosis').value.trim(),
      treatment: document.getElementById('treatment').value.trim(),
      notes: document.getElementById('visitNotes').value.trim(),
      addedAt: new Date().toISOString(),
    };

    // 2) Optional visit attachments
    const input = document.getElementById('visitFiles');
    const files = Array.from(input?.files || []);
    const attachments = [];

    if (files.length) {
      if (prog) { prog.style.display = 'block'; prog.value = 0; }

      const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/jpg'];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (!allowed.includes(f.type)) throw new Error(`Invalid file type: ${f.name}`);
        if (f.size > 10 * 1024 * 1024) throw new Error(`File too large (max 10MB): ${f.name}`);

        const safeName = f.name.replace(/[^\w.\-]+/g, '_');
        const path = `uploads/visits/${currentCaseId}/${Date.now()}_${Math.random().toString(36).slice(2)}_${safeName}`;

        const { error: upErr } = await supabase.storage.from('cases').upload(path, f, { upsert: false });
        if (upErr) throw upErr;

        const { data: pub } = supabase.storage.from('cases').getPublicUrl(path);
        attachments.push({ name: f.name, url: pub?.publicUrl || '', type: f.type, size: f.size });

        if (prog) prog.value = Math.round(((i + 1) / files.length) * 100);
      }

      visitData.attachments = attachments;
      if (prog) setTimeout(() => { prog.value = 0; prog.style.display = 'none'; }, 250);
    }

    // 3) Write visit back to the case
    const current = allCases.find((c) => String(c.id) === String(currentCaseId));
    if (!current) throw new Error('Case not found');

    const updatedVisits = [...(current.visits || []), visitData];

    const { error } = await supabase
      .from('cases')
      .update({ visits: updatedVisits })
      .eq('id', currentCaseId);

    if (error) throw error;

    showToast('Visit added successfully!', 'success');
    closeModal('addVisitModal');
    document.getElementById('addVisitForm').reset();

    setTimeout(() => viewCaseDetails(currentCaseId), 250);
  } catch (err) {
    console.error('Add visit error:', err);
    showToast(err.message || 'Error adding visit', 'error');
  } finally {
    if (submitBtn) { submitBtn.textContent = original; submitBtn.disabled = false; }
  }
}

// =============================
// Delete flow (soft delete in Supabase)
// =============================
function confirmDelete(caseId, patientName) {
  currentCaseId = caseId;
  setText('deletePatientName', patientName);
  openModal('deleteConfirmModal');
}
function showFinalDeleteConfirm() {
  const name = document.getElementById('deletePatientName')?.textContent || '';
  setText('finalDeletePatientName', name);
  closeModal('deleteConfirmModal');
  openModal('finalDeleteModal');
}
async function deleteCase() {
  if (!currentCaseId) { showToast('No case selected', 'error'); return; }

  const btn = document.getElementById('finalConfirmDeleteBtn');
  const original = btn ? btn.textContent : '';
  if (btn) { btn.textContent = 'Deleting…'; btn.disabled = true; }

  try {
    const { error } = await supabase
      .from('cases')
      .update({ deleted: true, deletedat: new Date().toISOString() })
      .eq('id', currentCaseId);

    if (error) throw error;

    showToast('Case deleted successfully', 'success');
    closeModal('finalDeleteModal');
    currentCaseId = null;

    await loadCases();
  } catch (err) {
    console.error('Delete case error:', err);
    showToast('Error deleting case', 'error');
  } finally {
    if (btn) { btn.textContent = original; btn.disabled = false; }
  }
}

// =============================
// UI helpers
// =============================
function showLoading(show) {
  const { loading, grid } = getCasesRefs();
  if (!loading || !grid) return;
  if (show) { loading.hidden = false; grid.style.display = 'none'; }
  else { loading.hidden = true; grid.style.display = 'grid'; }
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('show');
  document.body.style.overflow = 'hidden';
  const first = modal.querySelector('input, select, textarea, button:not(.close-btn)');
  if (first) setTimeout(() => first.focus(), 80);
}
function closeModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.remove('show');
  const openAny = document.querySelector('.modal.show');
  if (!openAny) document.body.style.overflow = 'auto';
  if (id === 'caseDetailsModal') currentCaseId = null;
}
function showToast(message, type = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast ${type}`;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 3000);
}

// =============================
// Utilities
// =============================
function setText(id, txt) {
  const el = document.getElementById(id);
  if (el) el.textContent = txt;
}
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;')
                  .replace(/"/g, '&quot;')
                  .replace(/'/g, '&#39;');
}
function escapeAttr(s) {
  return String(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function debounce(fn, wait) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn.apply(null, args), wait); };
}

// Export for inline onclick usage
window.viewCaseDetails = viewCaseDetails;
window.confirmDelete = confirmDelete;
window.openModal = openModal;
window.closeModal = closeModal;
window.openAddVisitModal = openAddVisitModal;
