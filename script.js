/* ============================================================
   FocusFlow v2 — script.js
   Full database-connected version with localStorage fallback
   ============================================================ */

'use strict';

/* ============================================================
   API LAYER
   All requests go through here. Automatically falls back to
   localStorage if the XAMPP backend is unreachable.
   ============================================================ */

// Base URL — adjust to match your XAMPP folder name
const API_BASE = './api';

// Are we using the real DB or localStorage fallback?
let USE_DB = false;
let currentUser = null;

// ---- Generic fetch wrapper ----
async function apiFetch(url, options = {}) {
  const defaults = {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
  };
  const res = await fetch(url, { ...defaults, ...options });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Network error' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

// ---- Auth API ----
const AuthAPI = {
  async login(username, password) {
    const r = await apiFetch(`${API_BASE}/auth.php?action=login`, {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    return r.data;
  },
  async register(data) {
    const r = await apiFetch(`${API_BASE}/auth.php?action=register`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return r.data;
  },
  async logout()  { await apiFetch(`${API_BASE}/auth.php?action=logout`, { method: 'POST' }); },
  async me()      { const r = await apiFetch(`${API_BASE}/auth.php?action=me`); return r.data; },
  async setPrefs(prefs) {
    await apiFetch(`${API_BASE}/auth.php?action=preferences`, {
      method: 'POST', body: JSON.stringify(prefs),
    });
  },
};

// ---- Tasks API ----
const TasksAPI = {
  async list(params = {}) {
    const qs = new URLSearchParams(params).toString();
    const r  = await apiFetch(`${API_BASE}/tasks.php${qs ? '?' + qs : ''}`);
    return r.data;
  },
  async create(task) {
    const r = await apiFetch(`${API_BASE}/tasks.php`, {
      method: 'POST', body: JSON.stringify(task),
    });
    return r.data;
  },
  async update(id, data) {
    const r = await apiFetch(`${API_BASE}/tasks.php?id=${id}`, {
      method: 'PUT', body: JSON.stringify(data),
    });
    return r.data;
  },
  async delete(id) {
    const r = await apiFetch(`${API_BASE}/tasks.php?id=${id}`, { method: 'DELETE' });
    return r.data;
  },
  async stats()  { const r = await apiFetch(`${API_BASE}/tasks.php?action=stats`);  return r.data; },
  async streak() { const r = await apiFetch(`${API_BASE}/tasks.php?action=streak`); return r.data; },
  async reorder(order) {
    await apiFetch(`${API_BASE}/tasks.php?action=reorder`, {
      method: 'POST', body: JSON.stringify({ order }),
    });
  },
};

// ---- Notes API ----
const NotesAPI = {
  async list(taskId) {
    const r = await apiFetch(`${API_BASE}/notes.php?task_id=${taskId}`);
    return r.data;
  },
  async create(taskId, content) {
    const r = await apiFetch(`${API_BASE}/notes.php`, {
      method: 'POST', body: JSON.stringify({ task_id: taskId, content }),
    });
    return r.data;
  },
  async delete(id) {
    await apiFetch(`${API_BASE}/notes.php?id=${id}`, { method: 'DELETE' });
  },
};

/* ============================================================
   LOCAL STORAGE FALLBACK
   Mirrors the same interface as the API layer.
   ============================================================ */
const LocalDB = {
  // Generate local user id
  _uid: () => 1,

  getTasks() {
    return JSON.parse(localStorage.getItem('ff_tasks') || '[]');
  },
  saveTasks(tasks) {
    localStorage.setItem('ff_tasks', JSON.stringify(tasks));
  },
  genId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  },

  async list(params = {}) {
    let tasks = this.getTasks();
    const today = new Date().toISOString().split('T')[0];
    if (params.category)   tasks = tasks.filter(t => t.category === params.category);
    if (params.time_frame) tasks = tasks.filter(t => t.time_frame === params.time_frame);
    if (params.search) {
      const q = params.search.toLowerCase();
      tasks = tasks.filter(t => t.name.toLowerCase().includes(q) ||
                                (t.description || '').toLowerCase().includes(q));
    }
    if (params.filter === 'overdue') {
      tasks = tasks.filter(t => t.due_date && t.due_date < today && !t.completed);
    }
    // Attach subtask counts
    const subs = JSON.parse(localStorage.getItem('ff_subtasks') || '[]');
    tasks = tasks.map(t => ({
      ...t,
      subtask_count: subs.filter(s => s.task_id === t.id).length,
      subtask_done:  subs.filter(s => s.task_id === t.id && s.completed).length,
    }));
    return tasks;
  },

  async create(data) {
    const tasks = this.getTasks();
    const task  = { id: this.genId(), user_id: 1, completed: 0, sort_order: tasks.length, ...data };
    if (data.subtasks?.length) {
      const subs = JSON.parse(localStorage.getItem('ff_subtasks') || '[]');
      data.subtasks.forEach((s, i) => subs.push({ id: this.genId(), task_id: task.id, name: s.name, completed: 0, sort_order: i }));
      localStorage.setItem('ff_subtasks', JSON.stringify(subs));
      delete task.subtasks;
    }
    tasks.push(task);
    this.saveTasks(tasks);
    return { ...task, subtask_count: data.subtasks?.length || 0, subtask_done: 0 };
  },

  async update(id, data) {
    const tasks = this.getTasks();
    const idx   = tasks.findIndex(t => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    tasks[idx] = { ...tasks[idx], ...data };
    if (data.subtasks) {
      let subs = JSON.parse(localStorage.getItem('ff_subtasks') || '[]');
      subs     = subs.filter(s => s.task_id !== id);
      data.subtasks.forEach((s, i) => subs.push({ id: this.genId(), task_id: id, name: s.name, completed: s.completed ? 1 : 0, sort_order: i }));
      localStorage.setItem('ff_subtasks', JSON.stringify(subs));
      delete tasks[idx].subtasks;
    }
    this.saveTasks(tasks);
    // Log completion
    if (data.completed) {
      const log = JSON.parse(localStorage.getItem('ff_activity') || '[]');
      log.push({ date: new Date().toISOString().split('T')[0], action: 'completed' });
      localStorage.setItem('ff_activity', JSON.stringify(log));
    }
    return tasks[idx];
  },

  async delete(id) {
    let tasks = this.getTasks();
    tasks     = tasks.filter(t => t.id !== id);
    this.saveTasks(tasks);
    let subs  = JSON.parse(localStorage.getItem('ff_subtasks') || '[]');
    subs      = subs.filter(s => s.task_id !== id);
    localStorage.setItem('ff_subtasks', JSON.stringify(subs));
    return { deleted: id };
  },

  async stats() {
    const tasks   = this.getTasks();
    const today   = new Date().toISOString().split('T')[0];
    const total   = tasks.length;
    const completed = tasks.filter(t => t.completed).length;
    const pending = total - completed;
    const overdue = tasks.filter(t => t.due_date && t.due_date < today && !t.completed).length;
    const byCategory = {};
    tasks.forEach(t => {
      if (!byCategory[t.category]) byCategory[t.category] = { total: 0, completed: 0 };
      byCategory[t.category].total++;
      if (t.completed) byCategory[t.category].completed++;
    });
    return { total, completed, pending, overdue, by_category: byCategory };
  },

  async streak() {
    const log   = JSON.parse(localStorage.getItem('ff_activity') || '[]');
    const map   = {};
    log.filter(e => e.action === 'completed').forEach(e => { map[e.date] = (map[e.date] || 0) + 1; });
    const days  = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const k = d.toISOString().split('T')[0];
      days.push({ date: k, count: map[k] || 0 });
    }
    let streak = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].count > 0) streak++;
      else break;
    }
    return { days, streak };
  },

  async getSubtasks(taskId) {
    const subs = JSON.parse(localStorage.getItem('ff_subtasks') || '[]');
    return subs.filter(s => s.task_id === taskId);
  },
  async getNotes(taskId) {
    const notes = JSON.parse(localStorage.getItem('ff_notes') || '[]');
    return notes.filter(n => n.task_id === taskId);
  },
  async addNote(taskId, content) {
    const notes = JSON.parse(localStorage.getItem('ff_notes') || '[]');
    const n     = { id: this.genId(), task_id: taskId, content, created_at: new Date().toISOString() };
    notes.push(n);
    localStorage.setItem('ff_notes', JSON.stringify(notes));
    return n;
  },
  async deleteNote(id) {
    let notes = JSON.parse(localStorage.getItem('ff_notes') || '[]');
    notes     = notes.filter(n => n.id !== id);
    localStorage.setItem('ff_notes', JSON.stringify(notes));
  },
};

// ---- Unified data interface (switches between DB and LocalDB) ----
const DB = {
  async list(p)        { return USE_DB ? TasksAPI.list(p)        : LocalDB.list(p);        },
  async create(d)      { return USE_DB ? TasksAPI.create(d)      : LocalDB.create(d);      },
  async update(id, d)  { return USE_DB ? TasksAPI.update(id, d)  : LocalDB.update(id, d);  },
  async delete(id)     { return USE_DB ? TasksAPI.delete(id)     : LocalDB.delete(id);     },
  async stats()        { return USE_DB ? TasksAPI.stats()        : LocalDB.stats();        },
  async streak()       { return USE_DB ? TasksAPI.streak()       : LocalDB.streak();       },
  async getSubtasks(tid) { return USE_DB ? (await apiFetch(`${API_BASE}/tasks.php?id=${tid}`)).data.subtasks : LocalDB.getSubtasks(tid); },
  async getNotes(tid)  { return USE_DB ? NotesAPI.list(tid)      : LocalDB.getNotes(tid);  },
  async addNote(tid,c) { return USE_DB ? NotesAPI.create(tid,c)  : LocalDB.addNote(tid,c); },
  async delNote(id)    { return USE_DB ? NotesAPI.delete(id)     : LocalDB.deleteNote(id); },
};

/* ============================================================
   APP STATE
   ============================================================ */
let allTasks     = [];          // in-memory cache
let currentTab   = 'dashboard';
let editTaskId   = null;
let deleteTaskId = null;
let drawerTaskId = null;
let searchQuery  = '';
const tabFilters = { dashboard: 'all', studies: 'all', health: 'all', skills: 'all' };

/* ============================================================
   INIT — check connection then show auth or app
   ============================================================ */
async function init() {
  initDarkMode();
  loadRandomQuote();
  showConnBanner('connecting');

  // Try to reach the backend
  try {
    const user = await AuthAPI.me();
    USE_DB     = true;
    currentUser = user;
    showConnBanner('ok');
    showApp(user);
  } catch (e) {
    // Backend unreachable — use localStorage
    USE_DB = false;
    showConnBanner('fail');
    // Check if we have a local "session"
    const localUser = JSON.parse(localStorage.getItem('ff_user') || 'null');
    if (localUser) {
      currentUser = localUser;
      showApp(localUser);
    } else {
      showAuth();
    }
  }
}

function showConnBanner(state) {
  const banner = document.getElementById('connBanner');
  const icon   = document.getElementById('connIcon');
  const text   = document.getElementById('connText');
  banner.className = 'conn-banner';
  if (state === 'connecting') {
    banner.classList.add('visible');
    icon.textContent = '🟡'; text.textContent = 'Connecting to database…';
  } else if (state === 'ok') {
    banner.classList.add('visible', 'db-ok');
    icon.textContent = '🟢'; text.textContent = 'Connected to MySQL database';
    setTimeout(() => banner.classList.remove('visible'), 3000);
  } else {
    banner.classList.add('visible', 'db-fail');
    icon.textContent = '🔴'; text.textContent = 'Using local storage (XAMPP offline)';
    setTimeout(() => banner.classList.remove('visible'), 5000);
  }
}

function showAuth() {
  document.getElementById('authScreen').style.display = 'flex';
  document.getElementById('appScreen').classList.add('hidden');
}

function showApp(user) {
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('appScreen').classList.remove('hidden');

  // Set user info
  document.getElementById('userAvatarDisplay').textContent = user.avatar || '🎓';
  document.getElementById('userNameDisplay').textContent   = user.username;

  // Apply stored dark mode preference
  if (user.dark_mode) {
    document.documentElement.dataset.theme = 'dark';
    document.getElementById('darkModeToggle').checked = true;
  }

  setupEventListeners();
  loadAll();
}

/* ============================================================
   LOAD ALL DATA
   ============================================================ */
async function loadAll() {
  try {
    allTasks = await DB.list();
    render();
    loadStreak();
  } catch (e) {
    showToast('Failed to load tasks: ' + e.message, 'error');
  }
}

async function loadStreak() {
  try {
    const data = await DB.streak();
    document.getElementById('streakNumber').textContent = data.streak;
    document.getElementById('userStreak').textContent   = `🔥 ${data.streak} day streak`;
    renderHeatmap(data.days);
  } catch (e) { /* silent */ }
}

/* ============================================================
   RENDER
   ============================================================ */
function render() {
  ['dashboard', 'studies', 'health', 'skills'].forEach(renderTab);
  updateCounters();
  updateProgressBars();
}

function renderTab(tab) {
  const listEl  = document.getElementById('list-' + tab);
  const emptyEl = document.getElementById('empty-' + tab);
  const filter  = tabFilters[tab];
  const today   = new Date().toISOString().split('T')[0];

  let filtered = allTasks.filter(t => {
    const matchCat  = tab === 'dashboard' ? true : t.category === tab;
    const matchTime = filter === 'all' || filter === 'overdue' ? true : t.time_frame === filter;
    const matchOver = filter === 'overdue' ? (t.due_date && t.due_date < today && !t.completed) : true;
    const matchSrch = searchQuery
      ? (t.name.toLowerCase().includes(searchQuery) || (t.description || '').toLowerCase().includes(searchQuery))
      : true;
    return matchCat && matchTime && matchOver && matchSrch;
  });

  // Sort: incomplete first → priority → due date
  const priW = { high: 0, medium: 1, low: 2 };
  filtered.sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if ((priW[a.priority] ?? 3) !== (priW[b.priority] ?? 3))
      return (priW[a.priority] ?? 3) - (priW[b.priority] ?? 3);
    if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date);
    if (a.due_date) return -1;
    if (b.due_date) return 1;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  });

  listEl.innerHTML = '';

  if (!filtered.length) { emptyEl.classList.add('visible'); return; }
  emptyEl.classList.remove('visible');

  filtered.forEach(t => listEl.appendChild(buildCard(t, tab)));

  // Drag-and-drop for category lists
  if (tab !== 'dashboard') {
    Sortable.create(listEl, {
      animation: 180,
      handle: '.drag-handle',
      ghostClass: 'sortable-ghost',
      onEnd(evt) {
        const catTasks  = filtered.filter(t => t.category === tab);
        const moved     = catTasks.splice(evt.oldIndex, 1)[0];
        catTasks.splice(evt.newIndex, 0, moved);
        // Persist new order
        const order = catTasks.map(t => t.id);
        DB.list().then(tasks => {
          // Update sort_order locally
          order.forEach((id, i) => {
            const t = allTasks.find(x => x.id === id);
            if (t) t.sort_order = i;
          });
          if (USE_DB) {
            TasksAPI.reorder(order).catch(() => {});
          } else {
            LocalDB.saveTasks(allTasks);
          }
        });
      },
    });
  }
}

function buildCard(task, tab) {
  const card  = document.createElement('div');
  const today = new Date().toISOString().split('T')[0];
  const isOverdue = task.due_date && task.due_date < today && !task.completed;
  card.className = `task-card cat-${task.category}${task.completed ? ' completed' : ''}`;
  card.dataset.id = task.id;

  const catTag  = tab === 'dashboard'
    ? `<span class="tag tag-${task.category}">${cap(task.category)}</span>` : '';
  const timeTag = `<span class="tag tag-time">${cap(task.time_frame)}</span>`;
  const priTag  = task.priority ? `<span class="tag tag-${task.priority}">${cap(task.priority)}</span>` : '';
  const dueHtml = task.due_date
    ? `<span class="task-due${isOverdue ? ' overdue' : ''}">${isOverdue ? '⚠️' : '📅'} ${fmtDate(task.due_date)}</span>` : '';

  // Subtask mini bar
  const sc = parseInt(task.subtask_count) || 0;
  const sd = parseInt(task.subtask_done)  || 0;
  const subHtml = sc > 0
    ? `<div class="task-subtask-bar">
         <div class="tsb-track"><div class="tsb-fill" style="width:${Math.round(sd/sc*100)}%"></div></div>
         <span class="tsb-label">${sd}/${sc} subtasks</span>
       </div>` : '';

  const notesBadge = (task.note_count > 0)
    ? `<span class="tag tag-time">📝 ${task.note_count}</span>` : '';

  card.innerHTML = `
    <span class="drag-handle" title="Drag to reorder">⠿</span>
    <button class="task-check" data-id="${task.id}">✓</button>
    <div class="task-body">
      <div class="task-top">
        <span class="task-name detail-open" data-id="${task.id}">${escHtml(task.name)}</span>
        <div class="task-actions">
          <button class="task-act-btn edit-btn"  data-id="${task.id}" title="Edit">✏️</button>
          <button class="task-act-btn del-btn"   data-id="${task.id}" title="Delete">🗑</button>
        </div>
      </div>
      ${task.description ? `<p class="task-desc">${escHtml(task.description)}</p>` : ''}
      <div class="task-meta">${catTag}${timeTag}${priTag}${dueHtml}${notesBadge}</div>
      ${subHtml}
    </div>`;
  return card;
}

/* ============================================================
   COUNTERS & PROGRESS BARS
   ============================================================ */
function updateCounters() {
  document.getElementById('count-dashboard').textContent = allTasks.length;
  ['studies','health','skills'].forEach(cat => {
    document.getElementById('count-' + cat).textContent =
      allTasks.filter(t => t.category === cat).length;
  });
}

function updateProgressBars() {
  const today = new Date().toISOString().split('T')[0];
  let total = 0, done = 0, overdue = 0;

  ['studies','health','skills'].forEach(cat => {
    const all  = allTasks.filter(t => t.category === cat);
    const comp = all.filter(t => t.completed).length;
    const pct  = all.length ? Math.round(comp / all.length * 100) : 0;
    total += all.length; done += comp;

    // Sidebar
    el('prog-' + cat).style.width = pct + '%';
    el('pct-'  + cat).textContent = pct + '%';

    // Category page bar
    const cpb  = el('cpb-'  + cat); if (cpb)  cpb.style.width = pct + '%';
    const cpbl = el('cpbl-' + cat); if (cpbl) cpbl.textContent = `${comp} / ${all.length} done`;

    // Dashboard summary cards
    const csbar = el('csbar-' + cat); if (csbar) csbar.style.width = pct + '%';
    const cspct = el('cspct-' + cat); if (cspct) cspct.textContent = pct + '%';
  });

  overdue = allTasks.filter(t => t.due_date && t.due_date < today && !t.completed).length;
  const pct = total ? Math.round(done / total * 100) : 0;

  el('stat-total').textContent   = total;
  el('stat-done').textContent    = done;
  el('stat-pending').textContent = total - done;
  el('stat-overdue').textContent = overdue;
  el('overallPct').textContent   = pct + '%';

  // Ring chart (circumference ≈ 314)
  el('ringFill').style.strokeDashoffset = 314 - (pct / 100 * 314);
}

/* ============================================================
   HEATMAP
   ============================================================ */
function renderHeatmap(days) {
  const grid = el('heatmapGrid');
  grid.innerHTML = '';
  days.forEach(d => {
    const cell = document.createElement('div');
    cell.className  = 'hm-cell';
    const c = Math.min(d.count, 4);
    cell.dataset.count = c;
    cell.title = `${d.date}: ${d.count} task${d.count !== 1 ? 's' : ''} completed`;
    grid.appendChild(cell);
  });
}

/* ============================================================
   ADD / EDIT MODAL
   ============================================================ */
function openModal(mode, task = null) {
  el('taskName').value = '';
  el('taskDesc').value = '';
  el('taskDue').value  = '';
  el('subtasksContainer').innerHTML = '';
  clearGroup('catGroup');
  clearGroup('timeGroup');
  clearGroup('priGroup');

  if (mode === 'edit' && task) {
    el('modalTitle').textContent = 'Edit Task';
    editTaskId = task.id;
    el('taskName').value = task.name;
    el('taskDesc').value = task.description || '';
    el('taskDue').value  = task.due_date    || '';
    selectOpt('catGroup',  task.category);
    selectOpt('timeGroup', task.time_frame);
    selectOpt('priGroup',  task.priority);
    // Load existing subtasks
    DB.getSubtasks(task.id).then(subs => subs.forEach(s => addSubtaskRow(s.name)));
  } else {
    el('modalTitle').textContent = 'New Task';
    editTaskId = null;
    if (currentTab !== 'dashboard') selectOpt('catGroup', currentTab);
  }

  el('modalOverlay').classList.add('open');
  el('taskName').focus();
}

function closeModal() { el('modalOverlay').classList.remove('open'); }

async function saveTask() {
  const name      = el('taskName').value.trim();
  const desc      = el('taskDesc').value.trim();
  const dueDate   = el('taskDue').value;
  const category  = getOpt('catGroup');
  const timeFrame = getOpt('timeGroup');
  const priority  = getOpt('priGroup');

  if (!name)      { shake('taskName');  return; }
  if (!category)  { shake('catGroup');  return; }
  if (!timeFrame) { shake('timeGroup'); return; }
  if (!priority)  { shake('priGroup');  return; }

  // Collect subtasks from UI
  const subtaskInputs = el('subtasksContainer').querySelectorAll('.subtask-row input');
  const subtasks = [...subtaskInputs]
    .map(i => ({ name: i.value.trim(), completed: false }))
    .filter(s => s.name);

  const payload = {
    name,
    description: desc,
    category,
    time_frame: timeFrame,
    priority,
    due_date:   dueDate || null,
    subtasks,
  };

  const saveBtn = el('saveTaskBtn');
  const spinner = el('saveTaskSpinner');
  saveBtn.disabled = true;
  spinner.classList.remove('hidden');

  try {
    if (editTaskId) {
      const updated = await DB.update(editTaskId, payload);
      const idx = allTasks.findIndex(t => t.id === editTaskId);
      if (idx !== -1) allTasks[idx] = { ...allTasks[idx], ...updated };
      showToast('Task updated ✓', 'success');
    } else {
      const created = await DB.create(payload);
      allTasks.push(created);
      showToast('Task added ✓', 'success');
    }
    closeModal();
    render();
    loadStreak();
  } catch (e) {
    showToast('Error: ' + e.message, 'error');
  } finally {
    saveBtn.disabled = false;
    spinner.classList.add('hidden');
  }
}

/* Subtask rows in modal */
function addSubtaskRow(value = '') {
  const wrap = el('subtasksContainer');
  const row  = document.createElement('div');
  row.className = 'subtask-row';
  row.innerHTML = `
    <input type="text" placeholder="Subtask…" value="${escHtml(value)}" maxlength="100"/>
    <button class="subtask-remove" title="Remove">✕</button>`;
  row.querySelector('.subtask-remove').addEventListener('click', () => row.remove());
  wrap.appendChild(row);
  row.querySelector('input').focus();
}

/* ============================================================
   TASK DETAIL DRAWER
   ============================================================ */
async function openDrawer(taskId) {
  drawerTaskId = taskId;
  const task   = allTasks.find(t => t.id === taskId);
  if (!task) return;

  el('drawerTitle').textContent = task.name;
  el('drawerOverlay').classList.add('open');

  const body = el('drawerBody');
  body.innerHTML = '<p style="color:var(--text-muted);font-size:.85rem">Loading…</p>';

  try {
    const [subtasks, notes] = await Promise.all([
      DB.getSubtasks(taskId),
      DB.getNotes(taskId),
    ]);

    const today    = new Date().toISOString().split('T')[0];
    const isOverdue= task.due_date && task.due_date < today && !task.completed;

    body.innerHTML = `
      <!-- Meta info -->
      <div>
        <div class="drawer-section-title">Details</div>
        <div class="task-meta" style="margin-bottom:8px">
          <span class="tag tag-${task.category}">${cap(task.category)}</span>
          <span class="tag tag-time">${cap(task.time_frame)}</span>
          <span class="tag tag-${task.priority}">${cap(task.priority)}</span>
          ${task.due_date ? `<span class="task-due${isOverdue?' overdue':''}">${isOverdue?'⚠️':'📅'} ${fmtDate(task.due_date)}</span>` : ''}
        </div>
        ${task.description ? `<p style="font-size:.87rem;color:var(--text-sub);line-height:1.5">${escHtml(task.description)}</p>` : ''}
      </div>

      <!-- Subtasks -->
      ${subtasks.length ? `
        <div>
          <div class="drawer-section-title">Subtasks (${subtasks.filter(s=>s.completed).length}/${subtasks.length})</div>
          <div class="drawer-subtasks" id="drawerSubtasks">
            ${subtasks.map(s => `
              <div class="dsub-row">
                <button class="dsub-check${s.completed?' done':''}" data-sub-id="${s.id}" data-task-id="${taskId}">✓</button>
                <span class="dsub-name${s.completed?' done-text':''}">${escHtml(s.name)}</span>
              </div>`).join('')}
          </div>
        </div>` : ''}

      <!-- Notes -->
      <div>
        <div class="drawer-section-title">Notes</div>
        <div class="notes-list" id="notesList">
          ${notes.length ? notes.map(n => `
            <div class="note-item" data-note-id="${n.id}">
              <p>${escHtml(n.content)}</p>
              <div class="note-time">${fmtDateTime(n.created_at)}</div>
              <button class="note-del" data-note-id="${n.id}">✕</button>
            </div>`).join('') : '<p style="font-size:.82rem;color:var(--text-muted)">No notes yet.</p>'}
        </div>
        <div class="note-add-row" style="margin-top:10px">
          <input type="text" id="noteInput" placeholder="Add a note…" maxlength="500"/>
          <button id="noteAddBtn">Add</button>
        </div>
      </div>

      <!-- Actions -->
      <div style="display:flex;gap:8px;padding-top:8px">
        <button class="btn-save" onclick="openModal('edit', allTasks.find(t=>t.id==='${taskId}') || allTasks.find(t=>t.id==${isNaN(taskId)?`'${taskId}'`:taskId})); closeDrawer();">✏️ Edit Task</button>
        <button class="btn-cancel" onclick="openDeleteModal('${taskId}'); closeDrawer();">🗑 Delete</button>
      </div>`;

    // Note add
    el('noteAddBtn').addEventListener('click', async () => {
      const val = el('noteInput').value.trim();
      if (!val) return;
      try {
        const note = await DB.addNote(taskId, val);
        el('noteInput').value = '';
        // Refresh drawer notes section
        const notesList = el('notesList');
        const item = document.createElement('div');
        item.className = 'note-item';
        item.dataset.noteId = note.id;
        item.innerHTML = `<p>${escHtml(note.content)}</p><div class="note-time">Just now</div><button class="note-del" data-note-id="${note.id}">✕</button>`;
        if (notesList.querySelector('p')) notesList.innerHTML = '';
        notesList.prepend(item);
        // Update note_count on task card
        const t = allTasks.find(x => x.id === taskId);
        if (t) { t.note_count = (parseInt(t.note_count) || 0) + 1; render(); }
        showToast('Note added', 'success');
      } catch (e) { showToast('Error: ' + e.message, 'error'); }
    });

    el('noteInput').addEventListener('keydown', e => { if (e.key === 'Enter') el('noteAddBtn').click(); });

    // Note delete (delegated)
    el('notesList').addEventListener('click', async e => {
      const btn = e.target.closest('.note-del');
      if (!btn) return;
      const nid = btn.dataset.noteId;
      await DB.delNote(nid);
      btn.closest('.note-item').remove();
      const t = allTasks.find(x => x.id === taskId);
      if (t && t.note_count > 0) { t.note_count--; render(); }
      showToast('Note deleted');
    });

    // Subtask toggle (delegated)
    const dSubs = el('drawerSubtasks');
    if (dSubs) {
      dSubs.addEventListener('click', async e => {
        const btn = e.target.closest('.dsub-check');
        if (!btn) return;
        const subId  = btn.dataset.subId;
        const tId    = btn.dataset.taskId;
        const isDone = btn.classList.contains('done');
        const task_  = allTasks.find(x => x.id == tId);
        if (!task_) return;
        // Find subtask in local/db
        const subs = await DB.getSubtasks(tId);
        const sub  = subs.find(s => s.id == subId);
        if (!sub) return;
        sub.completed = !isDone;
        await DB.update(tId, { subtasks: subs });
        btn.classList.toggle('done', !isDone);
        btn.nextElementSibling.classList.toggle('done-text', !isDone);
        // Update allTasks subtask counts
        const done = subs.filter(s => s.completed).length;
        task_.subtask_done  = done;
        task_.subtask_count = subs.length;
        render();
      });
    }
  } catch (e) {
    body.innerHTML = `<p style="color:var(--pri-high)">Error loading: ${e.message}</p>`;
  }
}

function closeDrawer() {
  el('drawerOverlay').classList.remove('open');
  drawerTaskId = null;
}

/* ============================================================
   DELETE
   ============================================================ */
function openDeleteModal(id) {
  deleteTaskId = id;
  el('deleteOverlay').classList.add('open');
}

function closeDeleteModal() {
  deleteTaskId = null;
  el('deleteOverlay').classList.remove('open');
}

async function confirmDelete() {
  if (!deleteTaskId) return;
  const card = document.querySelector(`.task-card[data-id="${deleteTaskId}"]`);
  if (card) card.classList.add('removing');
  try {
    await DB.delete(deleteTaskId);
    allTasks = allTasks.filter(t => t.id != deleteTaskId);
    showToast('Task deleted');
    closeDeleteModal();
    setTimeout(() => render(), 260);
    loadStreak();
  } catch (e) {
    showToast('Error: ' + e.message, 'error');
  }
}

/* ============================================================
   TOGGLE COMPLETE
   ============================================================ */
async function toggleComplete(id) {
  const task = allTasks.find(t => t.id == id);
  if (!task) return;
  const newVal = !task.completed;
  try {
    await DB.update(id, { completed: newVal });
    task.completed = newVal;
    render();
    loadStreak();
    showToast(newVal ? '✅ Task completed!' : 'Task re-opened', newVal ? 'success' : '');
  } catch (e) {
    showToast('Error: ' + e.message, 'error');
  }
}

/* ============================================================
   AUTH HANDLERS
   ============================================================ */
async function handleLogin() {
  const username = el('loginUser').value.trim();
  const password = el('loginPass').value;
  const errEl    = el('loginError');
  errEl.classList.remove('visible');

  if (!username || !password) {
    errEl.textContent = 'Please enter username and password.';
    errEl.classList.add('visible');
    return;
  }

  const btn = el('loginBtn');
  btn.disabled = true; btn.textContent = 'Signing in…';

  try {
    if (USE_DB) {
      const user = await AuthAPI.login(username, password);
      currentUser = user;
      showApp(user);
    } else {
      // Local auth (just save name)
      const user = { username, avatar: '🎓', dark_mode: false };
      localStorage.setItem('ff_user', JSON.stringify(user));
      currentUser = user;
      showApp(user);
    }
  } catch (e) {
    errEl.textContent = e.message || 'Login failed.';
    errEl.classList.add('visible');
  } finally {
    btn.disabled = false; btn.textContent = 'Sign In →';
  }
}

async function handleRegister() {
  const username = el('regUser').value.trim();
  const email    = el('regEmail').value.trim();
  const password = el('regPass').value;
  const avatar   = document.querySelector('.av-btn.selected')?.dataset.av || '🎓';
  const errEl    = el('registerError');
  errEl.classList.remove('visible');

  if (username.length < 3)     { errEl.textContent = 'Username must be 3+ characters.'; errEl.classList.add('visible'); return; }
  if (!email.includes('@'))    { errEl.textContent = 'Enter a valid email.';             errEl.classList.add('visible'); return; }
  if (password.length < 6)     { errEl.textContent = 'Password must be 6+ characters.'; errEl.classList.add('visible'); return; }

  const btn = el('registerBtn');
  btn.disabled = true; btn.textContent = 'Creating account…';

  try {
    if (USE_DB) {
      const user = await AuthAPI.register({ username, email, password, avatar });
      currentUser = user;
      showApp(user);
    } else {
      const user = { username, email, avatar, dark_mode: false };
      localStorage.setItem('ff_user', JSON.stringify(user));
      currentUser = user;
      showApp(user);
    }
  } catch (e) {
    errEl.textContent = e.message || 'Registration failed.';
    errEl.classList.add('visible');
  } finally {
    btn.disabled = false; btn.textContent = 'Create Account →';
  }
}

async function handleLogout() {
  try { if (USE_DB) await AuthAPI.logout(); } catch (e) {}
  localStorage.removeItem('ff_user');
  allTasks    = [];
  currentUser = null;
  showAuth();
  showToast('Logged out');
}

/* ============================================================
   DARK MODE
   ============================================================ */
function initDarkMode() {
  const saved = localStorage.getItem('ff_dark');
  const tog   = el('darkModeToggle');
  if (!tog) return;
  if (saved === 'true') {
    document.documentElement.dataset.theme = 'dark';
    if (tog) tog.checked = true;
  }
}

async function onDarkToggle(e) {
  const dark = e.target.checked;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  localStorage.setItem('ff_dark', dark);
  if (USE_DB && currentUser) {
    try { await AuthAPI.setPrefs({ dark_mode: dark }); } catch {}
  }
}

/* ============================================================
   QUOTES
   ============================================================ */
const QUOTES = [
  "Small steps every day lead to big changes.",
  "Discipline is choosing what you want most over what you want now.",
  "Progress, not perfection.",
  "Your future self is watching — make them proud.",
  "The secret of getting ahead is getting started.",
  "One task at a time. You've got this.",
  "Hard work beats talent when talent doesn't work hard.",
  "Every expert was once a beginner.",
  "Stay consistent. Results will follow.",
  "Don't wait for motivation — build the habit.",
  "The pain of discipline is far less than the pain of regret.",
  "You don't have to be great to start, but you have to start to be great.",
];

function loadRandomQuote() {
  const q = el('quoteText');
  if (q) q.textContent = QUOTES[Math.floor(Math.random() * QUOTES.length)];
}

/* ============================================================
   TOAST NOTIFICATIONS
   ============================================================ */
function showToast(msg, type = '') {
  const cont  = el('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${msg}</span>`;
  cont.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 320);
  }, 2800);
}

/* ============================================================
   UTILITY HELPERS
   ============================================================ */
function el(id)   { return document.getElementById(id); }
function cap(s)   { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
function escHtml(s) {
  const d = document.createElement('div');
  d.textContent = String(s || '');
  return d.innerHTML;
}
function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[+m - 1]} ${+d}, ${y}`;
}
function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    + ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}
function clearGroup(id) {
  document.querySelectorAll(`#${id} .opt-btn`).forEach(b => b.classList.remove('selected'));
}
function selectOpt(id, val) {
  const b = document.querySelector(`#${id} .opt-btn[data-val="${val}"]`);
  if (b) b.classList.add('selected');
}
function getOpt(id) {
  const b = document.querySelector(`#${id} .opt-btn.selected`);
  return b ? b.dataset.val : null;
}
function shake(id) {
  const e = el(id);
  if (!e) return;
  e.style.animation = 'none';
  void e.offsetHeight;
  e.style.animation = 'shake 0.35s ease';
  setTimeout(() => e.style.animation = '', 400);
}

// Add shake keyframes
const shakeStyle = document.createElement('style');
shakeStyle.textContent = `
  @keyframes shake {
    0%,100%{ transform: translateX(0); }
    20%{ transform: translateX(-6px); }
    40%{ transform: translateX(6px); }
    60%{ transform: translateX(-4px); }
    80%{ transform: translateX(4px); }
  }`;
document.head.appendChild(shakeStyle);

/* ============================================================
   EVENT LISTENERS (set up after app is shown)
   ============================================================ */
let listenersReady = false;
function setupEventListeners() {
  if (listenersReady) return;
  listenersReady = true;

  // ── Auth screen ──
  document.querySelectorAll('.auth-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
      btn.classList.add('active');
      el(btn.dataset.auth + 'Form').classList.add('active');
    });
  });

  el('loginBtn')?.addEventListener('click', handleLogin);
  el('registerBtn')?.addEventListener('click', handleRegister);
  el('loginPass')?.addEventListener('keydown', e => { if (e.key === 'Enter') handleLogin(); });

  document.querySelectorAll('.pw-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = el(btn.dataset.target);
      inp.type  = inp.type === 'password' ? 'text' : 'password';
    });
  });

  document.querySelectorAll('.av-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.av-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  // ── App nav ──
  el('logoutBtn')?.addEventListener('click', handleLogout);
  el('darkModeToggle')?.addEventListener('change', onDarkToggle);

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentTab = btn.dataset.tab;
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      el('tab-' + currentTab).classList.add('active');
      if (currentTab === 'heatmap') loadStreak();
      else renderTab(currentTab);
      // Close mobile sidebar
      el('sidebar').classList.remove('open');
      el('sidebarOverlay')?.classList.remove('open');
    });
  });

  // ── Filter buttons ──
  ['dashboard','studies','health','skills'].forEach(tab => {
    const filterRow = el('filter-' + tab);
    if (!filterRow) return;
    filterRow.addEventListener('click', e => {
      const btn = e.target.closest('.filter-btn');
      if (!btn) return;
      filterRow.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      tabFilters[tab] = btn.dataset.filter;
      renderTab(tab);
    });
  });

  // ── Category summary card clicks ──
  document.querySelectorAll('.cat-sum-card').forEach(card => {
    card.addEventListener('click', () => {
      const target = card.dataset.goto;
      document.querySelector(`.nav-btn[data-tab="${target}"]`)?.click();
    });
  });

  // ── Add task modal ──
  el('openModalBtn')?.addEventListener('click', () => openModal('add'));
  el('closeModalBtn')?.addEventListener('click', closeModal);
  el('cancelModalBtn')?.addEventListener('click', closeModal);
  el('modalOverlay')?.addEventListener('click', e => { if (e.target === el('modalOverlay')) closeModal(); });
  el('saveTaskBtn')?.addEventListener('click', saveTask);
  el('taskName')?.addEventListener('keydown', e => { if (e.key === 'Enter') saveTask(); });

  // Option button groups
  document.querySelectorAll('.btn-group').forEach(group => {
    group.addEventListener('click', e => {
      const btn = e.target.closest('.opt-btn');
      if (!btn) return;
      group.querySelectorAll('.opt-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  // Subtask add
  el('addSubtaskBtn')?.addEventListener('click', () => addSubtaskRow());

  // ── Delete modal ──
  el('confirmDeleteBtn')?.addEventListener('click', confirmDelete);
  el('cancelDeleteBtn')?.addEventListener('click',  closeDeleteModal);
  el('cancelDeleteBtn2')?.addEventListener('click', closeDeleteModal);
  el('deleteOverlay')?.addEventListener('click', e => { if (e.target === el('deleteOverlay')) closeDeleteModal(); });

  // ── Drawer ──
  el('closeDrawerBtn')?.addEventListener('click', closeDrawer);
  el('drawerOverlay')?.addEventListener('click', e => { if (e.target === el('drawerOverlay')) closeDrawer(); });

  // ── Task list delegation ──
  document.querySelectorAll('.task-list').forEach(list => {
    list.addEventListener('click', e => {
      const checkBtn  = e.target.closest('.task-check');
      const editBtn   = e.target.closest('.edit-btn');
      const delBtn    = e.target.closest('.del-btn');
      const detailBtn = e.target.closest('.detail-open');

      if (checkBtn)  toggleComplete(checkBtn.dataset.id);
      else if (editBtn) { const t = allTasks.find(x => x.id == editBtn.dataset.id); if (t) openModal('edit', t); }
      else if (delBtn)  openDeleteModal(delBtn.dataset.id);
      else if (detailBtn) openDrawer(detailBtn.dataset.id);
    });
  });

  // ── Search ──
  el('searchInput')?.addEventListener('input', e => {
    searchQuery = e.target.value.toLowerCase().trim();
    el('clearSearch').classList.toggle('visible', searchQuery.length > 0);
    render();
  });
  el('clearSearch')?.addEventListener('click', () => {
    el('searchInput').value = '';
    searchQuery = '';
    el('clearSearch').classList.remove('visible');
    render();
  });

  // ── Mobile sidebar ──
  el('hamburgerBtn')?.addEventListener('click', () => {
    el('sidebar').classList.toggle('open');
    el('sidebarOverlay')?.classList.toggle('open');
  });
  el('sidebarOverlay')?.addEventListener('click', () => {
    el('sidebar').classList.remove('open');
    el('sidebarOverlay').classList.remove('open');
  });
}

/* ============================================================
   Also wire auth screen listeners immediately (before app shows)
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  // Auth tab listeners (auth screen is visible before login)
  document.querySelectorAll('.auth-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
      btn.classList.add('active');
      el(btn.dataset.auth + 'Form').classList.add('active');
    });
  });

  el('loginBtn')?.addEventListener('click', handleLogin);
  el('registerBtn')?.addEventListener('click', handleRegister);
  el('loginPass')?.addEventListener('keydown', e => { if (e.key === 'Enter') handleLogin(); });

  document.querySelectorAll('.pw-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = el(btn.dataset.target);
      inp.type  = inp.type === 'password' ? 'text' : 'password';
    });
  });

  document.querySelectorAll('.av-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.av-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  init();
});
