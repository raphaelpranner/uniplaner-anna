/**
 * UniplanerAnna V1.0 – Ansicht „Heute“
 * Heutige/überfällige Lernpakete, fällige Wiederholungen & 14-Tage-Countdowns.
 */

export async function renderTodayView(container, ctx) {
  const { state, utils, constants, db } = ctx;
  const today = utils.todayYmd();
  const activeSem = utils.getActiveSemester(state.semesters);
  const modMap = utils.getModuleMap(state.modules);

  ctx.setHeader({
    title: 'Heute',
    subtitle: `${utils.formatWeekdayDateDE(today)} · ${activeSem ? activeSem.name : 'Noch kein Semester angelegt'}`,
    actionsHtml:
      state.modules.length > 0
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-today-add-unit">+ Lernpaket</button>`
        : '',
    onBind: (headerEl) => {
      headerEl.querySelector('#btn-today-add-unit')?.addEventListener('click', () => {
        ctx.openStudyUnitModal(null, { targetDate: today });
      });
    }
  });

  // Erststart ohne Daten
  if (state.semesters.length === 0 && state.modules.length === 0) {
    container.innerHTML = `
      <div class="card empty-state" style="padding: var(--space-8) var(--space-5);">
        <h3>Willkommen bei UniplanerAnna</h3>
        <p style="max-width:460px;margin:0 auto var(--space-5);">
          Starte mit deinem ersten Semester und eigenen Modulen – oder lade zuerst die
          Psychologie-Beispieldaten, um alle Ansichten direkt auszuprobieren.
        </p>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:var(--space-3);">
          <button type="button" class="btn btn-primary" id="onboard-seed-btn">Beispiel-Daten laden</button>
          <button type="button" class="btn btn-secondary" id="onboard-start-btn">Erstes Semester anlegen</button>
        </div>
      </div>
    `;

    container.querySelector('#onboard-seed-btn')?.addEventListener('click', async () => {
      await ctx.loadSeedData({ replace: true });
      ctx.toast('Psychologie-Beispieldaten geladen.', 'success');
    });

    container.querySelector('#onboard-start-btn')?.addEventListener('click', () => {
      ctx.navigate('semester');
    });
    return;
  }

  // Daten für „Heute“ filtern
  const openDueUnits = state.studyUnits
    .filter((u) => u.status !== 'done' && u.targetDate && u.targetDate <= today)
    .sort((a, b) => (a.targetDate || '').localeCompare(b.targetDate || ''));

  const doneTodayUnits = state.studyUnits.filter(
    (u) => u.status === 'done' && u.targetDate === today
  );

  const dueMinutes = openDueUnits.reduce((sum, u) => sum + (Number(u.estMinutes) || 0), 0);

  const dueReviews = state.studyUnits
    .filter((u) => u.status === 'done' && u.nextReviewDate && u.nextReviewDate <= today)
    .sort((a, b) => (a.nextReviewDate || '').localeCompare(b.nextReviewDate || ''));

  // Anstehende Fristen + Prüfungstermine der Module (ohne Dubletten am selben Tag)
  const upcomingItems = [];
  const coveredKeys = new Set();

  state.deadlines
    .filter((d) => d.status !== 'done' && d.dueDate)
    .forEach((d) => {
      const delta = utils.diffDays(today, d.dueDate);
      if (delta !== null && delta <= 14) {
        coveredKeys.add(`${d.moduleId}|${d.dueDate}`);
        upcomingItems.push({
          id: d.id,
          kind: 'deadline',
          moduleId: d.moduleId,
          title: d.title,
          typeLabel: constants.DEADLINE_TYPES[d.type] || 'Frist',
          date: d.dueDate,
          delta
        });
      }
    });

  state.modules
    .filter((m) => m.status !== 'completed' && m.examDate)
    .forEach((m) => {
      const key = `${m.id}|${m.examDate}`;
      if (coveredKeys.has(key)) return;
      const delta = utils.diffDays(today, m.examDate);
      if (delta !== null && delta <= 14) {
        upcomingItems.push({
          id: m.id,
          kind: 'exam',
          moduleId: m.id,
          title: `${constants.EXAM_TYPES[m.examType] || 'Prüfung'}: ${m.name}`,
          typeLabel: constants.EXAM_TYPES[m.examType] || 'Prüfung',
          date: m.examDate,
          delta
        });
      }
    });

  upcomingItems.sort((a, b) => a.delta - b.delta);

  // ECTS-Kennzahl aktives Semester
  const activeModules = activeSem
    ? state.modules.filter((m) => m.semesterId === activeSem.id)
    : state.modules;
  const doneEcts = activeModules
    .filter((m) => m.status === 'completed')
    .reduce((sum, m) => sum + (Number(m.ects) || 0), 0);
  const targetEcts = activeSem ? Number(activeSem.targetEcts) || 30 : 30;

  const renderUnitRow = (u, isDoneToday = false) => {
    const mod = modMap.get(u.moduleId);
    const diff = constants.DIFFICULTIES[Number(u.difficulty)] || constants.DIFFICULTIES[2];
    const isOverdue = !isDoneToday && u.targetDate && u.targetDate < today;

    return `
      <div class="item-row" data-unit-id="${utils.escapeHtml(u.id)}">
        <button type="button" class="check-btn ${isDoneToday ? 'is-done' : ''}" data-action="toggle-unit"
          aria-label="${isDoneToday ? 'Wieder öffnen' : 'Als erledigt markieren'}">
          ${isDoneToday ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' : ''}
        </button>
        <div class="item-body" data-action="edit-unit" style="cursor:pointer;">
          <p class="item-title ${isDoneToday ? 'is-done' : ''}">${utils.escapeHtml(u.title)}</p>
          <div class="item-meta">
            ${mod ? `<span style="display:inline-flex;align-items:center;gap:5px;"><span class="module-dot" style="--module-color:${utils.escapeHtml(mod.color || '#2563eb')}"></span>${utils.escapeHtml(mod.code || mod.name)}</span>` : ''}
            <span>${utils.escapeHtml(utils.formatMinutes(u.estMinutes))}</span>
            <span class="badge ${diff.badge}">${utils.escapeHtml(diff.label)}</span>
            ${isOverdue ? `<span class="badge badge-danger">Überfällig (${utils.escapeHtml(utils.formatShortDateDE(u.targetDate))})</span>` : ''}
          </div>
        </div>
        <div class="item-actions">
          ${!isDoneToday ? `<button type="button" class="btn btn-secondary btn-sm" data-action="defer-unit">Morgen</button>` : ''}
        </div>
      </div>
    `;
  };

  const renderReviewRow = (u) => {
    const mod = modMap.get(u.moduleId);
    const stage = (Number(u.reviewStage) || 0) + 1;
    const totalStages = Array.isArray(state.settings.reviewIntervals) ? state.settings.reviewIntervals.length : 3;
    const overdue = u.nextReviewDate < today;

    return `
      <div class="item-row" data-unit-id="${utils.escapeHtml(u.id)}">
        <button type="button" class="check-btn" data-action="complete-review" title="Wiederholung erledigt" aria-label="Wiederholung abhaken"></button>
        <div class="item-body">
          <p class="item-title">${utils.escapeHtml(u.title)}</p>
          <div class="item-meta">
            ${mod ? `<span style="display:inline-flex;align-items:center;gap:5px;"><span class="module-dot" style="--module-color:${utils.escapeHtml(mod.color || '#2563eb')}"></span>${utils.escapeHtml(mod.code || mod.name)}</span>` : ''}
            <span class="badge badge-accent">Wiederholung ${stage}/${totalStages}</span>
            ${overdue ? `<span class="badge badge-warning">seit ${utils.escapeHtml(utils.formatShortDateDE(u.nextReviewDate))}</span>` : ''}
          </div>
        </div>
        <div class="item-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="defer-review">Morgen</button>
        </div>
      </div>
    `;
  };

  const renderUpcomingRow = (item) => {
    const mod = modMap.get(item.moduleId);
    const cd = utils.getCountdownInfo(item.date);

    return `
      <div class="item-row" data-deadline-id="${item.kind === 'deadline' ? utils.escapeHtml(item.id) : ''}">
        <div class="item-body">
          <p class="item-title">${utils.escapeHtml(item.title)}</p>
          <div class="item-meta">
            ${mod ? `<span style="display:inline-flex;align-items:center;gap:5px;"><span class="module-dot" style="--module-color:${utils.escapeHtml(mod.color || '#2563eb')}"></span>${utils.escapeHtml(mod.code || mod.name)}</span>` : ''}
            <span>${utils.escapeHtml(item.typeLabel)}</span>
            <span>${utils.escapeHtml(utils.formatWeekdayDateDE(item.date))}</span>
          </div>
        </div>
        <div class="item-actions">
          <span class="badge ${cd.badgeClass}">${utils.escapeHtml(cd.label)}</span>
          ${item.kind === 'deadline' ? `<button type="button" class="btn btn-ghost btn-sm" data-action="done-deadline">Fertig</button>` : ''}
        </div>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card">
        <span class="stat-label">Heute offen</span>
        <span class="stat-value">${openDueUnits.length}</span>
        <span class="stat-hint">${dueMinutes > 0 ? utils.escapeHtml(utils.formatMinutes(dueMinutes)) : 'Alles geschafft'}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Wiederholungen</span>
        <span class="stat-value">${dueReviews.length}</span>
        <span class="stat-hint">Fällig bis heute</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Fristen (14 Tage)</span>
        <span class="stat-value">${upcomingItems.length}</span>
        <span class="stat-hint">Prüfungen &amp; Abgaben</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">ECTS erledigt</span>
        <span class="stat-value">${doneEcts} / ${targetEcts}</span>
        <span class="stat-hint">${activeSem ? utils.escapeHtml(activeSem.name) : 'Gesamt'}</span>
      </div>
    </div>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Lernpakete für heute</h2>
          <p class="card-subtitle">Inklusive überfälliger offener Einheiten</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="link-to-planner">Zum Lernplan</button>
      </div>
      ${
        openDueUnits.length === 0 && doneTodayUnits.length === 0
          ? `<div class="empty-state" style="padding:var(--space-5) var(--space-2);">
               <p style="margin:0;">Für heute stehen keine Lernpakete an. Perfekt zum Durchatmen oder Vorarbeiten.</p>
             </div>`
          : `<div class="item-list">
               ${openDueUnits.map((u) => renderUnitRow(u, false)).join('')}
               ${doneTodayUnits.map((u) => renderUnitRow(u, true)).join('')}
             </div>`
      }
    </section>

    ${
      dueReviews.length > 0
        ? `
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Fällige Wiederholungen</h2>
            <p class="card-subtitle">Kurze Auffrischung (ca. 15–20 Min.) für nachhaltiges Behalten</p>
          </div>
        </div>
        <div class="item-list">
          ${dueReviews.map(renderReviewRow).join('')}
        </div>
      </section>
    `
        : ''
    }

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Anstehende Fristen &amp; Prüfungen</h2>
          <p class="card-subtitle">Nächste 14 Tage und überfällige Abgaben</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="link-to-semester">Alle Module</button>
      </div>
      ${
        upcomingItems.length === 0
          ? `<div class="empty-state" style="padding:var(--space-5) var(--space-2);">
               <p style="margin:0;">In den nächsten 14 Tagen sind keine Prüfungen oder Abgaben fällig.</p>
             </div>`
          : `<div class="item-list">${upcomingItems.map(renderUpcomingRow).join('')}</div>`
      }
    </section>
  `;

  container.querySelector('#link-to-planner')?.addEventListener('click', () => ctx.navigate('planner'));
  container.querySelector('#link-to-semester')?.addEventListener('click', () => ctx.navigate('semester'));

  // Event-Delegation für alle Zeilen-Aktionen
  container.addEventListener('click', async (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const row = actionEl.closest('.item-row');

    if (action === 'done-deadline') {
      const deadlineId = row?.dataset.deadlineId;
      const dl = state.deadlines.find((d) => d.id === deadlineId);
      if (!dl) return;
      await db.put(db.STORES.DEADLINES, { ...dl, status: 'done' });
      ctx.toast('Frist abgehakt.', 'success');
      await ctx.rerender();
      return;
    }

    const unitId = row?.dataset.unitId;
    const unit = state.studyUnits.find((u) => u.id === unitId);
    if (!unit) return;
    const mod = modMap.get(unit.moduleId);

    if (action === 'edit-unit') {
      ctx.openStudyUnitModal(unit);
    } else if (action === 'toggle-unit') {
      const nowDone = unit.status !== 'done';
      const nextReviewDate = nowDone
        ? utils.computeNextReviewDate(0, today, mod?.examDate, state.settings.reviewIntervals)
        : null;
      await db.put(db.STORES.STUDY_UNITS, {
        ...unit,
        status: nowDone ? 'done' : 'open',
        reviewStage: 0,
        nextReviewDate,
        completedAt: nowDone ? new Date().toISOString() : null
      });
      ctx.toast(
        nowDone
          ? nextReviewDate
            ? `Erledigt! Wiederholung am ${utils.formatShortDateDE(nextReviewDate)}.`
            : 'Lernpaket erledigt!'
          : 'Wieder geöffnet.',
        'success'
      );
      await ctx.rerender();
    } else if (action === 'defer-unit') {
      const tomorrow = utils.addDays(today, 1);
      await db.put(db.STORES.STUDY_UNITS, { ...unit, targetDate: tomorrow });
      ctx.toast('Auf morgen verschoben.', 'info');
      await ctx.rerender();
    } else if (action === 'complete-review') {
      const intervals = Array.isArray(state.settings.reviewIntervals)
        ? state.settings.reviewIntervals
        : [2, 7, 21];
      const nextStage = (Number(unit.reviewStage) || 0) + 1;
      const nextReviewDate =
        nextStage >= intervals.length
          ? null
          : utils.computeNextReviewDate(nextStage, today, mod?.examDate, intervals);

      await db.put(db.STORES.STUDY_UNITS, {
        ...unit,
        reviewStage: nextStage,
        nextReviewDate
      });
      ctx.toast(
        nextReviewDate
          ? `Super! Nächste Wiederholung am ${utils.formatShortDateDE(nextReviewDate)}.`
          : 'Alle Wiederholungen abgeschlossen!',
        'success'
      );
      await ctx.rerender();
    } else if (action === 'defer-review') {
      await db.put(db.STORES.STUDY_UNITS, {
        ...unit,
        nextReviewDate: utils.addDays(today, 1)
      });
      ctx.toast('Wiederholung auf morgen verschoben.', 'info');
      await ctx.rerender();
    }
  });
}
