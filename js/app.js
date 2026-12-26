/**
 * UniplanerAnna V1.0 – Hauptsteuerung (App-Shell, Routing, Modals, Utilities)
 */

import * as db from './db.js';
import { buildSeedData } from './seed.js';
import { renderTodayView } from './views/today.js';
import { renderSemesterView } from './views/semester.js';
import { renderPlannerView } from './views/planner.js';
import { renderMaterialsView } from './views/materials.js';
import { renderSettingsView } from './views/settings.js';

const VIEWS = {
  today: renderTodayView,
  semester: renderSemesterView,
  planner: renderPlannerView,
  materials: renderMaterialsView,
  settings: renderSettingsView
};

export const CONSTANTS = Object.freeze({
  MODULE_COLORS: [
    { label: 'Blau', value: '#2563eb' },
    { label: 'Petrol', value: '#0d9488' },
    { label: 'Indigo', value: '#4f46e5' },
    { label: 'Himmelblau', value: '#0284c7' },
    { label: 'Smaragd', value: '#059669' },
    { label: 'Bernstein', value: '#d97706' },
    { label: 'Rosé', value: '#e11d48' },
    { label: 'Schiefer', value: '#475569' }
  ],
  EXAM_TYPES: {
    exam: 'Klausur',
    paper: 'Hausarbeit',
    presentation: 'Referat',
    portfolio: 'Portfolio',
    oral: 'Mündliche Prüfung'
  },
  MODULE_STATUSES: {
    planned: 'Offen',
    active: 'Läuft',
    completed: 'Abgeschlossen'
  },
  DEADLINE_TYPES: {
    exam: 'Klausur',
    paper: 'Hausarbeit',
    assignment: 'Abgabe / Übung',
    presentation: 'Referat',
    portfolio: 'Portfolio'
  },
  UNIT_CATEGORIES: [
    'Studienbrief',
    'Vorlesung / Video',
    'Skript / Kapitel',
    'Übung',
    'Zusammenfassung',
    'Probeklausur',
    'Hausarbeit'
  ],
  DIFFICULTIES: {
    1: { label: 'Leicht', factor: 1.0, badge: 'badge-success' },
    2: { label: 'Mittel', factor: 1.2, badge: 'badge-warning' },
    3: { label: 'Schwer', factor: 1.4, badge: 'badge-danger' }
  },
  MATERIAL_TYPES: {
    brief: 'Studienbrief',
    script: 'Skript',
    slides: 'Folien',
    paper: 'Paper / Literatur',
    exercise: 'Übung',
    summary: 'Zusammenfassung',
    link: 'Link / Video'
  },
  MATERIAL_STATUSES: {
    open: { label: 'Offen', badge: '' },
    read: { label: 'Gelesen', badge: 'badge-accent' },
    summarized: { label: 'Zusammengefasst', badge: 'badge-success' }
  },
  WEEKDAY_LABELS: [
    { index: 1, short: 'Mo', label: 'Montag' },
    { index: 2, short: 'Di', label: 'Dienstag' },
    { index: 3, short: 'Mi', label: 'Mittwoch' },
    { index: 4, short: 'Do', label: 'Donnerstag' },
    { index: 5, short: 'Fr', label: 'Freitag' },
    { index: 6, short: 'Sa', label: 'Samstag' },
    { index: 0, short: 'So', label: 'Sonntag' }
  ]
});

/* ---------- Hilfsfunktionen (XSS-sicher & zeitzonenstabil) ---------- */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

function safeUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function todayYmd() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function parseYmdToUtcMs(ymd) {
  if (!ymd || typeof ymd !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

function formatUtcMsToYmd(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function addDays(ymd, days) {
  const ms = parseYmdToUtcMs(ymd);
  if (ms === null) return '';
  return formatUtcMsToYmd(ms + days * 86400000);
}

function diffDays(fromYmd, toYmd) {
  const a = parseYmdToUtcMs(fromYmd);
  const b = parseYmdToUtcMs(toYmd);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86400000);
}

function formatDateDE(ymd) {
  const ms = parseYmdToUtcMs(ymd);
  if (ms === null) return '—';
  const d = new Date(ms);
  return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

function formatShortDateDE(ymd) {
  const ms = parseYmdToUtcMs(ymd);
  if (ms === null) return '—';
  const d = new Date(ms);
  return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.`;
}

function formatWeekdayDateDE(ymd) {
  const ms = parseYmdToUtcMs(ymd);
  if (ms === null) return '—';
  return new Intl.DateTimeFormat('de-AT', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC'
  }).format(new Date(ms));
}

function formatDateTimeDE(isoString) {
  if (!isoString) return 'Noch nie';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('de-AT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(d);
}

function formatMinutes(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins === 0) return '0 min';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

function getActiveSemester(semesters) {
  if (!Array.isArray(semesters) || semesters.length === 0) return null;
  const active = semesters.find((s) => s.isActive);
  if (active) return active;
  return [...semesters].sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))[0];
}

function getModuleMap(modules) {
  const map = new Map();
  (modules || []).forEach((m) => map.set(m.id, m));
  return map;
}

function getCountdownInfo(targetYmd) {
  const delta = diffDays(todayYmd(), targetYmd);
  if (delta === null) return { delta: null, label: 'Ohne Datum', badgeClass: '' };
  if (delta < 0) {
    const abs = Math.abs(delta);
    return {
      delta,
      label: abs === 1 ? '1 Tag überfällig' : `${abs} Tage überfällig`,
      badgeClass: 'badge-danger'
    };
  }
  if (delta === 0) return { delta, label: 'Heute', badgeClass: 'badge-danger' };
  if (delta === 1) return { delta, label: 'Morgen', badgeClass: 'badge-warning' };
  if (delta <= 7) return { delta, label: `in ${delta} Tagen`, badgeClass: 'badge-warning' };
  if (delta <= 14) return { delta, label: `in ${delta} Tagen`, badgeClass: 'badge-accent' };
  return { delta, label: `in ${delta} Tagen`, badgeClass: '' };
}

function computeNextReviewDate(stageIndex, baseYmd, examDate, intervals) {
  const list = Array.isArray(intervals) && intervals.length > 0 ? intervals : [2, 7, 21];
  const stepDays = Number(list[stageIndex]);
  if (!Number.isFinite(stepDays) || stepDays <= 0) return null;
  const nextDate = addDays(baseYmd, stepDays);
  if (!nextDate) return null;
  if (examDate && parseYmdToUtcMs(examDate) !== null && nextDate >= examDate) {
    return null;
  }
  return nextDate;
}

function downloadJsonFile(data, filename) {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const utils = Object.freeze({
  escapeHtml,
  safeUrl,
  todayYmd,
  addDays,
  diffDays,
  formatDateDE,
  formatShortDateDE,
  formatWeekdayDateDE,
  formatDateTimeDE,
  formatMinutes,
  getActiveSemester,
  getModuleMap,
  getCountdownInfo,
  computeNextReviewDate,
  downloadJsonFile
});

/* ---------- App-Zustand & DOM-Referenzen ---------- */

const state = {
  semesters: [],
  modules: [],
  deadlines: [],
  studyUnits: [],
  materials: [],
  settings: { ...db.DEFAULT_SETTINGS },
  selectedSemesterId: null
};

let currentView = 'today';
let activeModalCloseCb = null;
let waitingWorker = null;
let swRefreshing = false;

const els = {
  viewContainer: document.getElementById('app-view'),
  pageTitle: document.getElementById('page-title'),
  pageSubtitle: document.getElementById('page-subtitle'),
  headerActions: document.getElementById('header-actions'),
  navSemesterLabel: document.getElementById('nav-semester-label'),
  navItems: Array.from(document.querySelectorAll('.nav-item[data-view]')),
  modalRoot: document.getElementById('modal-root'),
  toastContainer: document.getElementById('toast-container'),
  connectionStatus: document.getElementById('connection-status'),
  connectionLabel: document.getElementById('connection-label'),
  updateBanner: document.getElementById('update-banner'),
  updateApplyBtn: document.getElementById('update-apply-btn')
};

/* ---------- Theme & Status ---------- */

function applyTheme(theme = 'system') {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') {
    root.setAttribute('data-theme', theme);
  } else {
    root.removeAttribute('data-theme');
  }

  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  const bgColor = isDark ? '#0e141f' : '#f4f7fb';
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', bgColor);
  });
}

function updateConnectionStatus() {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (els.connectionStatus) {
    els.connectionStatus.classList.toggle('is-offline', offline);
  }
  if (els.connectionLabel) {
    els.connectionLabel.textContent = offline ? 'Offline – lokal aktiv' : 'Lokal gespeichert';
  }
}

/* ---------- Toasts ---------- */

function toast(message, type = 'info') {
  if (!els.toastContainer) return;
  const node = document.createElement('div');
  node.className = `toast${type === 'success' ? ' is-success' : ''}${type === 'error' ? ' is-error' : ''}`;
  node.textContent = message;
  els.toastContainer.appendChild(node);

  window.setTimeout(() => {
    node.style.opacity = '0';
    node.style.transition = 'opacity 180ms ease';
    window.setTimeout(() => node.remove(), 220);
  }, type === 'error' ? 4200 : 2800);
}

/* ---------- Modal / Bottom Sheet ---------- */

function closeModal(reason = 'dismiss') {
  if (!els.modalRoot.classList.contains('is-open')) return;
  els.modalRoot.classList.remove('is-open');
  els.modalRoot.setAttribute('aria-hidden', 'true');
  const cb = activeModalCloseCb;
  activeModalCloseCb = null;
  if (typeof cb === 'function') cb(reason);
  window.setTimeout(() => {
    if (!els.modalRoot.classList.contains('is-open')) {
      els.modalRoot.innerHTML = '';
    }
  }, 240);
}

function openModal({ title, bodyHtml, footerHtml = '', onMount, onClose }) {
  if (activeModalCloseCb) {
    const prev = activeModalCloseCb;
    activeModalCloseCb = null;
    prev('replaced');
  }

  activeModalCloseCb = onClose || null;
  els.modalRoot.innerHTML = `
    <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
      <div class="modal-header">
        <h2 class="modal-title" id="modal-heading">${escapeHtml(title)}</h2>
        <button type="button" class="btn btn-ghost btn-icon" data-modal-close aria-label="Schließen">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  els.modalRoot.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal('cancel'));
  });

  els.modalRoot.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => {
    els.modalRoot.classList.add('is-open');
  });

  if (typeof onMount === 'function') {
    onMount(els.modalRoot);
  }
}

function confirmDialog({ title, message, confirmLabel = 'Bestätigen', cancelLabel = 'Abbrechen', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    openModal({
      title,
      bodyHtml: `<p style="margin:0;color:var(--text-secondary);line-height:1.55;">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>${escapeHtml(cancelLabel)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="modal-confirm-btn">${escapeHtml(confirmLabel)}</button>
      `,
      onMount: (root) => {
        const btn = root.querySelector('#modal-confirm-btn');
        btn?.addEventListener('click', () => {
          finish(true);
          closeModal('confirm');
        });
      },
      onClose: () => finish(false)
    });
  });
}

/* ---------- Gemeinsames Modal für Lernpakete (Heute & Lernplan) ---------- */

function openStudyUnitModal(existing = null, preset = {}) {
  const modules = [...state.modules].sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name));
  if (modules.length === 0) {
    toast('Bitte lege zuerst mindestens ein Modul an.', 'error');
    navigate('semester');
    return;
  }

  const isEdit = Boolean(existing);
  const unit = existing || {
    moduleId: preset.moduleId || modules[0].id,
    title: '',
    category: 'Studienbrief',
    estMinutes: 90,
    difficulty: 2,
    targetDate: preset.targetDate !== undefined ? preset.targetDate : todayYmd(),
    status: 'open',
    reviewStage: 0,
    nextReviewDate: null,
    completedAt: null
  };

  const categoryOptions = CONSTANTS.UNIT_CATEGORIES.map(
    (cat) => `<option value="${escapeHtml(cat)}" ${unit.category === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`
  ).join('');

  const moduleOptions = modules
    .map(
      (mod) =>
        `<option value="${escapeHtml(mod.id)}" ${unit.moduleId === mod.id ? 'selected' : ''}>${escapeHtml(
          mod.code ? `${mod.code} – ${mod.name}` : mod.name
        )}</option>`
    )
    .join('');

  openModal({
    title: isEdit ? 'Lernpaket bearbeiten' : 'Neues Lernpaket',
    bodyHtml: `
      <form id="study-unit-form" class="stack-md">
        <div class="field">
          <label class="field-label" for="unit-title">Titel / Thema</label>
          <input class="input" id="unit-title" name="title" type="text" required maxlength="140"
            placeholder="z. B. Hypothesentests &amp; Fehler 1./2. Art" value="${escapeHtml(unit.title)}" />
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="unit-module">Modul</label>
            <select class="select" id="unit-module" name="moduleId" required>${moduleOptions}</select>
          </div>
          <div class="field">
            <label class="field-label" for="unit-category">Kategorie</label>
            <select class="select" id="unit-category" name="category">${categoryOptions}</select>
          </div>
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="unit-minutes">Dauer (Minuten)</label>
            <input class="input" id="unit-minutes" name="estMinutes" type="number" min="10" max="600" step="5"
              required value="${escapeHtml(unit.estMinutes)}" />
          </div>
          <div class="field">
            <label class="field-label" for="unit-difficulty">Schwierigkeit</label>
            <select class="select" id="unit-difficulty" name="difficulty">
              <option value="1" ${Number(unit.difficulty) === 1 ? 'selected' : ''}>Leicht (× 1,0)</option>
              <option value="2" ${Number(unit.difficulty) === 2 ? 'selected' : ''}>Mittel (× 1,2)</option>
              <option value="3" ${Number(unit.difficulty) === 3 ? 'selected' : ''}>Schwer (× 1,4)</option>
            </select>
          </div>
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="unit-date">Zieldatum (optional)</label>
            <input class="input" id="unit-date" name="targetDate" type="date" value="${escapeHtml(unit.targetDate || '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="unit-status">Status</label>
            <select class="select" id="unit-status" name="status">
              <option value="open" ${unit.status !== 'done' ? 'selected' : ''}>Offen</option>
              <option value="done" ${unit.status === 'done' ? 'selected' : ''}>Erledigt</option>
            </select>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      ${isEdit ? '<button type="button" class="btn btn-danger" id="unit-delete-btn" style="margin-right:auto;">Löschen</button>' : ''}
      <button type="button" class="btn btn-secondary" data-modal-close>Abbrechen</button>
      <button type="submit" form="study-unit-form" class="btn btn-primary">Speichern</button>
    `,
    onMount: (root) => {
      const form = root.querySelector('#study-unit-form');
      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const title = String(fd.get('title') || '').trim();
        if (!title) {
          toast('Bitte einen Titel eingeben.', 'error');
          return;
        }
        const status = String(fd.get('status') || 'open');
        const moduleId = String(fd.get('moduleId') || '');
        const mod = state.modules.find((m) => m.id === moduleId);
        const wasDone = isEdit && unit.status === 'done';

        let completedAt = unit.completedAt || null;
        let reviewStage = Number(unit.reviewStage) || 0;
        let nextReviewDate = unit.nextReviewDate || null;

        if (status === 'done' && !wasDone) {
          completedAt = new Date().toISOString();
          reviewStage = 0;
          nextReviewDate = computeNextReviewDate(0, todayYmd(), mod?.examDate, state.settings.reviewIntervals);
        } else if (status !== 'done') {
          completedAt = null;
          reviewStage = 0;
          nextReviewDate = null;
        }

        const record = {
          id: isEdit ? unit.id : db.generateId('unit'),
          moduleId,
          title,
          category: String(fd.get('category') || 'Studienbrief'),
          estMinutes: Math.max(10, Math.min(600, Number(fd.get('estMinutes')) || 60)),
          difficulty: Math.min(3, Math.max(1, Number(fd.get('difficulty')) || 2)),
          targetDate: String(fd.get('targetDate') || '').trim() || null,
          status,
          reviewStage,
          nextReviewDate,
          completedAt
        };

        try {
          await db.put(db.STORES.STUDY_UNITS, record);
          closeModal('saved');
          toast(isEdit ? 'Lernpaket aktualisiert.' : 'Lernpaket gespeichert.', 'success');
          await rerender();
        } catch (err) {
          console.error(err);
          toast('Speichern fehlgeschlagen.', 'error');
        }
      });

      root.querySelector('#unit-delete-btn')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Lernpaket löschen?',
          message: `Soll „${unit.title}“ wirklich dauerhaft gelöscht werden?`,
          confirmLabel: 'Löschen',
          danger: true
        });
        if (!ok) return;
        await db.remove(db.STORES.STUDY_UNITS, unit.id);
        toast('Lernpaket gelöscht.', 'info');
        await rerender();
      });
    }
  });
}

/* ---------- Laden & Navigation ---------- */

async function reload() {
  const [semesters, modules, deadlines, studyUnits, materials, settings] = await Promise.all([
    db.getAll(db.STORES.SEMESTERS),
    db.getAll(db.STORES.MODULES),
    db.getAll(db.STORES.DEADLINES),
    db.getAll(db.STORES.STUDY_UNITS),
    db.getAll(db.STORES.MATERIALS),
    db.getAllSettings()
  ]);

  state.semesters = semesters.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  state.modules = modules;
  state.deadlines = deadlines;
  state.studyUnits = studyUnits;
  state.materials = materials;
  state.settings = settings;

  const hasSelected = state.selectedSemesterId && state.semesters.some((s) => s.id === state.selectedSemesterId);
  if (!hasSelected) {
    const active = getActiveSemester(state.semesters);
    state.selectedSemesterId = active ? active.id : null;
  }

  applyTheme(state.settings.theme || 'system');

  const activeSem = getActiveSemester(state.semesters);
  if (els.navSemesterLabel) {
    els.navSemesterLabel.textContent = activeSem ? `${activeSem.name} · V1.1` : 'V1.1 · Offline-bereit';
  }

  return state;
}

function setHeader({ title, subtitle = '', actionsHtml = '', onBind }) {
  els.pageTitle.textContent = title;
  els.pageSubtitle.textContent = subtitle;
  els.headerActions.innerHTML = actionsHtml;
  if (typeof onBind === 'function') {
    onBind(els.headerActions);
  }
}

async function renderCurrentView() {
  const renderFn = VIEWS[currentView] || VIEWS.today;

  els.navItems.forEach((btn) => {
    const active = btn.dataset.view === currentView;
    btn.classList.toggle('is-active', active);
    if (active) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  try {
    await renderFn(els.viewContainer, ctx);
  } catch (err) {
    console.error('[View-Fehler]', err);
    els.viewContainer.innerHTML = `
      <div class="card empty-state">
        <h3>Ansicht konnte nicht geladen werden</h3>
        <p>${escapeHtml(err?.message || 'Unbekannter Fehler')}</p>
      </div>
    `;
  }
}

async function rerender() {
  await reload();
  await renderCurrentView();
}

async function navigate(viewName) {
  const target = VIEWS[viewName] ? viewName : 'today';
  currentView = target;
  if (window.location.hash !== `#${target}`) {
    window.history.replaceState(null, '', `#${target}`);
  }
  await renderCurrentView();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function loadSeedData({ replace = false } = {}) {
  const seed = buildSeedData(todayYmd());
  if (replace) {
    await db.importBackup(seed, { mode: 'replace' });
  } else {
    await db.importBackup(seed, { mode: 'merge' });
  }
  state.selectedSemesterId = seed.semesters[0]?.id || null;
  await rerender();
}

const ctx = {
  state,
  db,
  utils,
  constants: CONSTANTS,
  reload,
  rerender,
  navigate,
  setHeader,
  openModal,
  closeModal,
  confirm: confirmDialog,
  toast,
  applyTheme,
  openStudyUnitModal,
  loadSeedData
};

/* ---------- Service Worker & Update-Banner ---------- */

function showUpdateBanner(worker) {
  waitingWorker = worker;
  if (els.updateBanner) {
    els.updateBanner.hidden = false;
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (location.protocol !== 'https:' && !isLocal) return;

const setupSW = async () => {
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });

    if (reg.waiting) {
      showUpdateBanner(reg.waiting);
    }

    reg.addEventListener('updatefound', () => {
      const nextWorker = reg.installing;
      if (!nextWorker) return;
      nextWorker.addEventListener('statechange', () => {
        if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner(nextWorker);
        }
      });
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swRefreshing) return;
      swRefreshing = true;
      window.location.reload();
    });
  } catch (err) {
    console.warn('[SW] Registrierung übersprungen:', err);
  }
};

if (document.readyState === 'complete') {
  setupSW();
} else {
  window.addEventListener('load', setupSW);
}


  els.updateApplyBtn?.addEventListener('click', () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  });
}

/* ---------- Initialisierung ---------- */

function bindGlobalEvents() {
  els.navItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate(btn.dataset.view);
    });
  });

  els.modalRoot.addEventListener('click', (e) => {
    if (e.target === els.modalRoot) {
      closeModal('backdrop');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && els.modalRoot.classList.contains('is-open')) {
      closeModal('escape');
    }
  });

  window.addEventListener('hashchange', () => {
    const hashView = window.location.hash.replace(/^#/, '');
    if (VIEWS[hashView] && hashView !== currentView) {
      currentView = hashView;
      renderCurrentView();
    }
  });

  window.addEventListener('online', updateConnectionStatus);
  window.addEventListener('offline', updateConnectionStatus);

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', () => {
      if ((state.settings.theme || 'system') === 'system') {
        applyTheme('system');
      }
    });
  }
}

async function init() {
  bindGlobalEvents();
  updateConnectionStatus();

  const hashView = window.location.hash.replace(/^#/, '');
  if (VIEWS[hashView]) {
    currentView = hashView;
  }

  try {
    await db.openDB();
    db.requestPersistentStorage().catch(() => {});
    await reload();
    await renderCurrentView();
    registerServiceWorker();
  } catch (err) {
    console.error('[Init-Fehler]', err);
    els.viewContainer.innerHTML = `
      <div class="card empty-state">
        <h3>Lokaler Speicher nicht verfügbar</h3>
        <p>Bitte prüfe, ob privates Surfen deaktiviert ist, und öffne die App über HTTPS (z. B. GitHub Pages).</p>
      </div>
    `;
  }
}

init();
