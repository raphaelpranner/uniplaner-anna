/**
 * UniplanerAnna V1.1 – Ansicht „Einstellungen & Backup“
 * Design, Lernzeiten, JSON-Backup/-Restore, Apple-Kalender-Export (.ics), Speicherstatus & Testdaten.
 */

import { buildCalendarIcs, downloadIcsFile } from '../ics.js';

export async function renderSettingsView(container, ctx) {
  const { state, utils, constants, db } = ctx;
  const stats = await db.getStorageStats();
  const s = state.settings;
  const weekly = { ...db.DEFAULT_SETTINGS.weeklyMinutes, ...(s.weeklyMinutes || {}) };
  const intervalsText = Array.isArray(s.reviewIntervals) ? s.reviewIntervals.join(', ') : '2, 7, 21';

  const usedMb =
    stats.storage.usage != null ? (stats.storage.usage / (1024 * 1024)).toFixed(2).replace('.', ',') : null;

  ctx.setHeader({
    title: 'Einstellungen & Backup',
    subtitle: 'Alle Daten liegen lokal und privat auf diesem Gerät'
  });

  container.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Erscheinungsbild</h2>
          <p class="card-subtitle">Passt sich automatisch an iPadOS/macOS an oder bleibt fix</p>
        </div>
      </div>
      <div class="segmented-control" role="radiogroup" aria-label="Farbschema">
        <button type="button" data-theme-choice="system" class="${(s.theme || 'system') === 'system' ? 'is-active' : ''}">System</button>
        <button type="button" data-theme-choice="light" class="${s.theme === 'light' ? 'is-active' : ''}">Hell</button>
        <button type="button" data-theme-choice="dark" class="${s.theme === 'dark' ? 'is-active' : ''}">Dunkel</button>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Lernzeiten &amp; Planung</h2>
          <p class="card-subtitle">Verfügbare Minuten pro Wochentag sowie Puffer &amp; Wiederholungen</p>
        </div>
      </div>
      <form id="settings-plan-form" class="stack-md">
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:var(--space-2);">
          ${constants.WEEKDAY_LABELS.map(
            (day) => `
              <label class="field" style="gap:4px;">
                <span class="field-label" style="font-size:var(--text-xs);">${day.label}</span>
                <input class="input" type="number" min="0" max="720" step="15" name="day_${day.index}"
                  value="${Number(weekly[day.index]) || 0}" style="min-height:40px;padding:6px 8px;" />
              </label>
            `
          ).join('')}
        </div>

        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="set-buf-exam">Puffer vor Klausur (Tage)</label>
            <input class="input" id="set-buf-exam" name="bufferDaysExam" type="number" min="0" max="30"
              value="${Number(s.bufferDaysExam ?? 5)}" />
          </div>
          <div class="field">
            <label class="field-label" for="set-buf-paper">Puffer vor Hausarbeit (Tage)</label>
            <input class="input" id="set-buf-paper" name="bufferDaysPaper" type="number" min="0" max="30"
              value="${Number(s.bufferDaysPaper ?? 3)}" />
          </div>
        </div>

        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="set-intervals">Wiederholungs-Intervalle (Tage)</label>
            <input class="input" id="set-intervals" name="reviewIntervals" type="text"
              placeholder="2, 7, 21" value="${utils.escapeHtml(intervalsText)}" />
            <span class="field-hint">Zahlen mit Komma trennen, z. B. 2, 7, 21</span>
          </div>
          <div class="field">
            <label class="field-label" for="set-max-mod">Max. Module pro Tag</label>
            <input class="input" id="set-max-mod" name="maxModulesPerDay" type="number" min="1" max="8"
              value="${Number(s.maxModulesPerDay ?? 2)}" />
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">Planung speichern</button>
        </div>
      </form>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Apple-Kalender-Export (.ics)</h2>
          <p class="card-subtitle">Prüfungen &amp; Abgaben mit Erinnerung in die Kalender-App übernehmen</p>
        </div>
        <span class="badge badge-accent" id="ics-count-badge">0 Termine</span>
      </div>

      <div class="stack-md">
        <div class="field">
          <label class="field-label" for="ics-reminder-select">Erinnerung</label>
          <select class="select" id="ics-reminder-select">
            <option value="7,1" selected>7 Tage &amp; 1 Tag vorher</option>
            <option value="3,1">3 Tage &amp; 1 Tag vorher</option>
            <option value="1">Nur 1 Tag vorher</option>
            <option value="">Ohne Erinnerung</option>
          </select>
        </div>

        <div class="stack-sm">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:var(--text-sm);">
            <input type="checkbox" id="ics-only-future" checked style="width:20px;height:20px;accent-color:var(--accent);" />
            <span>Nur offene &amp; zukünftige Termine exportieren</span>
          </label>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:var(--text-sm);">
            <input type="checkbox" id="ics-include-units" style="width:20px;height:20px;accent-color:var(--accent);" />
            <span>Geplante Lernpakete ebenfalls exportieren</span>
          </label>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
          <button type="button" class="btn btn-primary" id="btn-export-ics">Kalenderdatei (.ics) herunterladen</button>
        </div>
        <span class="field-hint">
          Tipp fürs iPad: Tippe nach dem Download auf die `.ics`-Datei (oder öffne sie in der Dateien-App), um alle Termine samt Erinnerungen in die Apple-Kalender-App zu übernehmen. Bei erneutem Export werden bestehende Termine aktualisiert statt verdoppelt.
        </span>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Backup &amp; Wiederherstellung</h2>
          <p class="card-subtitle">
            Letztes Backup: <strong>${utils.escapeHtml(utils.formatDateTimeDE(s.lastBackupAt))}</strong>
          </p>
        </div>
        ${!s.lastBackupAt ? '<span class="badge badge-warning">Noch kein Backup</span>' : '<span class="badge badge-success">Gesichert</span>'}
      </div>

      <div class="stack-md">
        <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
          <button type="button" class="btn btn-primary" id="btn-export-backup">Backup herunterladen (.json)</button>
        </div>

        <div style="padding-top:var(--space-3);border-top:1px solid var(--border-subtle);" class="stack-sm">
          <span class="field-label">Backup importieren</span>
          <div class="filter-bar">
            <div class="segmented-control" id="import-mode-group">
              <button type="button" data-mode="replace" class="is-active">Alle ersetzen</button>
              <button type="button" data-mode="merge">Zusammenführen</button>
            </div>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              JSON-Datei wählen
              <input type="file" id="input-import-file" accept=".json,application/json" hidden />
            </label>
          </div>
          <span class="field-hint">
            Tipp: Am besten regelmäßig in iCloud Drive speichern – so lassen sich Daten jederzeit auch auf ein neues Gerät übernehmen.
          </span>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Speicherstatus &amp; App-Info</h2>
          <p class="card-subtitle">UniplanerAnna V1.1 · Zero-Build Offline PWA</p>
        </div>
        <span class="badge ${stats.storage.persisted ? 'badge-success' : ''}">
          ${stats.storage.persisted ? 'Dauerhaft geschützt' : 'Standard-Speicher'}
        </span>
      </div>

      <div class="stat-grid">
        <div class="stat-card" style="box-shadow:none;background:var(--bg-subtle);">
          <span class="stat-label">Semester</span>
          <span class="stat-value">${stats.counts.semesters || 0}</span>
        </div>
        <div class="stat-card" style="box-shadow:none;background:var(--bg-subtle);">
          <span class="stat-label">Module</span>
          <span class="stat-value">${stats.counts.modules || 0}</span>
        </div>
        <div class="stat-card" style="box-shadow:none;background:var(--bg-subtle);">
          <span class="stat-label">Lernpakete</span>
          <span class="stat-value">${stats.counts.studyUnits || 0}</span>
        </div>
        <div class="stat-card" style="box-shadow:none;background:var(--bg-subtle);">
          <span class="stat-label">Unterlagen</span>
          <span class="stat-value">${stats.counts.materials || 0}</span>
        </div>
      </div>

      ${usedMb ? `<p class="muted" style="margin:var(--space-3) 0 0;font-size:var(--text-xs);">Belegter lokaler Speicher: ca. ${usedMb} MB</p>` : ''}
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Testdaten &amp; Zurücksetzen</h2>
          <p class="card-subtitle">Praktisch zum Ausprobieren vor dem ersten Semesterstart</p>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);">
        <button type="button" class="btn btn-secondary" id="btn-load-seed">Beispiel-Daten laden</button>
        <button type="button" class="btn btn-danger" id="btn-reset-all">Alle Daten löschen</button>
      </div>
    </section>
  `;

  // Theme sofort umschalten
  container.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const choice = btn.dataset.themeChoice;
      await db.setSetting('theme', choice);
      state.settings.theme = choice;
      ctx.applyTheme(choice);
      container.querySelectorAll('[data-theme-choice]').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
      ctx.toast('Erscheinungsbild gespeichert.', 'success');
    });
  });

  // Planungs-Parameter speichern
  container.querySelector('#settings-plan-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);

    const nextWeekly = {};
    [0, 1, 2, 3, 4, 5, 6].forEach((idx) => {
      nextWeekly[idx] = Math.max(0, Math.min(720, Number(fd.get(`day_${idx}`)) || 0));
    });

    const parsedIntervals = String(fd.get('reviewIntervals') || '')
      .split(',')
      .map((n) => Math.round(Number(n.trim())))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= 365);

    const intervals = parsedIntervals.length > 0 ? parsedIntervals : [2, 7, 21];

    await Promise.all([
      db.setSetting('weeklyMinutes', nextWeekly),
      db.setSetting('bufferDaysExam', Math.max(0, Math.min(30, Number(fd.get('bufferDaysExam')) || 0))),
      db.setSetting('bufferDaysPaper', Math.max(0, Math.min(30, Number(fd.get('bufferDaysPaper')) || 0))),
      db.setSetting('reviewIntervals', intervals),
      db.setSetting('maxModulesPerDay', Math.max(1, Math.min(8, Number(fd.get('maxModulesPerDay')) || 2)))
    ]);

    ctx.toast('Lernzeiten und Regeln gespeichert.', 'success');
    await ctx.rerender();
  });

  // Apple-Kalender-Export (.ics)
  const buildCurrentIcs = () => {
    const reminderRaw = container.querySelector('#ics-reminder-select')?.value || '';
    const reminderDays = reminderRaw
      ? reminderRaw
          .split(',')
          .map((n) => Number(n.trim()))
          .filter((n) => Number.isFinite(n) && n > 0)
      : [];
    const onlyOpenAndFuture = Boolean(container.querySelector('#ics-only-future')?.checked);
    const includeStudyUnits = Boolean(container.querySelector('#ics-include-units')?.checked);

    return buildCalendarIcs({
      modules: state.modules,
      deadlines: state.deadlines,
      studyUnits: state.studyUnits,
      todayYmd: utils.todayYmd(),
      onlyOpenAndFuture,
      includeStudyUnits,
      reminderDays,
      examTypes: constants.EXAM_TYPES,
      deadlineTypes: constants.DEADLINE_TYPES
    });
  };

  const refreshIcsCount = () => {
    const badge = container.querySelector('#ics-count-badge');
    if (!badge) return;
    const { eventCount } = buildCurrentIcs();
    badge.textContent = eventCount === 1 ? '1 Termin' : `${eventCount} Termine`;
  };

  refreshIcsCount();
  container.querySelector('#ics-only-future')?.addEventListener('change', refreshIcsCount);
  container.querySelector('#ics-include-units')?.addEventListener('change', refreshIcsCount);
  container.querySelector('#ics-reminder-select')?.addEventListener('change', refreshIcsCount);

  container.querySelector('#btn-export-ics')?.addEventListener('click', () => {
    const { icsContent, eventCount, filename } = buildCurrentIcs();
    if (eventCount === 0) {
      ctx.toast('Keine passenden Termine für den Export gefunden.', 'info');
      return;
    }
    downloadIcsFile(icsContent, filename);
    ctx.toast(`${eventCount} ${eventCount === 1 ? 'Termin' : 'Termine'} als .ics exportiert.`, 'success');
  });

  // JSON-Export
  container.querySelector('#btn-export-backup')?.addEventListener('click', async () => {
    try {
      const data = await db.exportBackup();
      const filename = `uniplaner-anna-backup-${utils.todayYmd()}.json`;
      utils.downloadJsonFile(data, filename);
      ctx.toast('Backup-Datei erstellt.', 'success');
      await ctx.rerender();
    } catch (err) {
      console.error(err);
      ctx.toast('Export fehlgeschlagen.', 'error');
    }
  });

  // JSON-Import
  let importMode = 'replace';
  container.querySelectorAll('#import-mode-group [data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      importMode = btn.dataset.mode;
      container.querySelectorAll('#import-mode-group [data-mode]').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
    });
  });

  container.querySelector('#input-import-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawText = await file.text();
      const payload = JSON.parse(rawText);
      const check = db.validateBackup(payload);
      if (!check.valid) {
        ctx.toast(check.errors.join(' '), 'error');
        return;
      }

      const semCount = Array.isArray(payload.semesters) ? payload.semesters.length : 0;
      const modCount = Array.isArray(payload.modules) ? payload.modules.length : 0;
      const unitCount = Array.isArray(payload.studyUnits) ? payload.studyUnits.length : 0;
      const matCount = Array.isArray(payload.materials) ? payload.materials.length : 0;

      const modeText =
        importMode === 'replace'
          ? 'Bestehende Daten werden vollständig durch dieses Backup ersetzt.'
          : 'Einträge aus dem Backup werden ergänzt/aktualisiert.';

      const ok = await ctx.confirm({
        title: 'Backup importieren?',
        message: `Gefunden: ${semCount} Semester, ${modCount} Module, ${unitCount} Lernpakete, ${matCount} Unterlagen. ${modeText}`,
        confirmLabel: 'Jetzt importieren',
        danger: importMode === 'replace'
      });
      if (!ok) return;

      const res = await db.importBackup(payload, { mode: importMode });
      state.selectedSemesterId = null;
      ctx.toast(`${res.importedCount} Einträge importiert.`, 'success');
      await ctx.rerender();
    } catch (err) {
      console.error(err);
      ctx.toast('Datei konnte nicht gelesen werden (ungültiges JSON).', 'error');
    }
  });

  // Beispiel-Daten laden
  container.querySelector('#btn-load-seed')?.addEventListener('click', async () => {
    const hasData = state.semesters.length > 0 || state.modules.length > 0;
    if (hasData) {
      const ok = await ctx.confirm({
        title: 'Beispiel-Daten laden?',
        message: 'Achtung: Vorhandene Semester und Module werden durch die Psychologie-Beispieldaten ersetzt. Erstelle bei Bedarf vorher ein Backup.',
        confirmLabel: 'Ersetzen & laden',
        danger: true
      });
      if (!ok) return;
    }
    await ctx.loadSeedData({ replace: true });
    ctx.toast('Beispiel-Daten geladen.', 'success');
  });

  // Komplett zurücksetzen
  container.querySelector('#btn-reset-all')?.addEventListener('click', async () => {
    const ok = await ctx.confirm({
      title: 'Wirklich alle Daten löschen?',
      message: 'Alle Semester, Module, Lernpakete, Unterlagen und Einstellungen auf diesem Gerät werden unwiderruflich entfernt.',
      confirmLabel: 'Endgültig löschen',
      danger: true
    });
    if (!ok) return;
    await db.resetAllData();
    state.selectedSemesterId = null;
    ctx.toast('Alle lokalen Daten gelöscht.', 'info');
    await ctx.rerender();
  });
}
