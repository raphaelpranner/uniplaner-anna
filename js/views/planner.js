/**
 * UniplanerAnna V1.0 – Ansicht „Lernplan“
 * Wochenbudget, Filterung nach Zeitraum/Modul, Rückstand aufholen & Lernpakete verwalten.
 */

let plannerFilter = 'open'; // 'open' | 'week' | 'undated' | 'done'
let plannerModuleId = '';

export async function renderPlannerView(container, ctx) {
  const { state, utils, constants, db } = ctx;
  const today = utils.todayYmd();
  const modMap = utils.getModuleMap(state.modules);

  // Aktuelle Kalenderwoche (Mo–So) bestimmen
  const nowObj = new Date();
  const jsDay = nowObj.getDay(); // 0=So..6=Sa
  const offsetToMon = jsDay === 0 ? -6 : 1 - jsDay;
  const weekStart = utils.addDays(today, offsetToMon);
  const weekEnd = utils.addDays(weekStart, 6);

  ctx.setHeader({
    title: 'Lernplan',
    subtitle: `Woche ${utils.formatShortDateDE(weekStart)} – ${utils.formatShortDateDE(weekEnd)}`,
    actionsHtml:
      state.modules.length > 0
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-planner-add">+ Lernpaket</button>`
        : '',
    onBind: (headerEl) => {
      headerEl.querySelector('#btn-planner-add')?.addEventListener('click', () => {
        ctx.openStudyUnitModal(null, { targetDate: today });
      });
    }
  });

  if (state.modules.length === 0) {
    container.innerHTML = `
      <div class="card empty-state">
        <h3>Noch keine Module vorhanden</h3>
        <p>Lege im Bereich „Semester“ zuerst mindestens ein Modul an, um Lernpakete zu planen.</p>
        <button type="button" class="btn btn-primary" id="planner-go-sem" style="margin-top:var(--space-3);">Zu Semester &amp; Module</button>
      </div>
    `;
    container.querySelector('#planner-go-sem')?.addEventListener('click', () => ctx.navigate('semester'));
    return;
  }

  // Kennzahlen berechnen
  const weeklyBudget = Object.values(state.settings.weeklyMinutes || {}).reduce(
    (sum, m) => sum + (Number(m) || 0),
    0
  );

  const weekUnits = state.studyUnits.filter(
    (u) => u.status !== 'done' && u.targetDate && u.targetDate >= weekStart && u.targetDate <= weekEnd
  );
  const weekPlannedMinutes = weekUnits.reduce((sum, u) => sum + (Number(u.estMinutes) || 0), 0);

  const overdueUnits = state.studyUnits.filter(
    (u) => u.status !== 'done' && u.targetDate && u.targetDate < today
  );
  const overdueMinutes = overdueUnits.reduce((sum, u) => sum + (Number(u.estMinutes) || 0), 0);

  const allOpenMinutes = state.studyUnits
    .filter((u) => u.status !== 'done')
    .reduce((sum, u) => sum + (Number(u.estMinutes) || 0), 0);

  // Gefilterte Pakete
  let filtered = state.studyUnits.filter((u) => {
    if (plannerModuleId && u.moduleId !== plannerModuleId) return false;
    if (plannerFilter === 'done') return u.status === 'done';
    if (u.status === 'done') return false;
    if (plannerFilter === 'week') {
      return Boolean(u.targetDate && u.targetDate >= weekStart && u.targetDate <= weekEnd);
    }
    if (plannerFilter === 'undated') return !u.targetDate;
    return true;
  });

  filtered.sort((a, b) => {
    if (plannerFilter === 'done') {
      return (b.completedAt || '').localeCompare(a.completedAt || '');
    }
    const da = a.targetDate || '9999-12-31';
    const dbDate = b.targetDate || '9999-12-31';
    if (da !== dbDate) return da.localeCompare(dbDate);
    return (a.title || '').localeCompare(b.title || '');
  });

  // Gruppierung nach Datum
  const groups = new Map();
  filtered.forEach((u) => {
    let key = 'Ohne Termin';
    if (plannerFilter === 'done') {
      key = 'Erledigte Lernpakete';
    } else if (u.targetDate) {
      if (u.targetDate < today) key = 'Überfällig';
      else if (u.targetDate === today) key = `Heute · ${utils.formatShortDateDE(today)}`;
      else if (u.targetDate === utils.addDays(today, 1)) key = `Morgen · ${utils.formatShortDateDE(u.targetDate)}`;
      else key = utils.formatWeekdayDateDE(u.targetDate);
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(u);
  });

  const budgetPct = weeklyBudget > 0 ? Math.min(100, Math.round((weekPlannedMinutes / weeklyBudget) * 100)) : 0;
  const overBudget = weeklyBudget > 0 && weekPlannedMinutes > weeklyBudget;

  container.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card">
        <span class="stat-label">Wochenbudget</span>
        <span class="stat-value">${utils.escapeHtml(utils.formatMinutes(weeklyBudget))}</span>
        <span class="stat-hint">Einstellbar unter „Backup“</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Diese Woche</span>
        <span class="stat-value">${utils.escapeHtml(utils.formatMinutes(weekPlannedMinutes))}</span>
        <span class="stat-hint" style="${overBudget ? 'color:var(--danger);font-weight:600;' : ''}">
          ${overBudget ? 'Über Wochenbudget' : `${budgetPct} % ausgelastet`}
        </span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Rückstand</span>
        <span class="stat-value" style="${overdueUnits.length > 0 ? 'color:var(--danger);' : ''}">${overdueUnits.length}</span>
        <span class="stat-hint">${utils.escapeHtml(utils.formatMinutes(overdueMinutes))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Offen gesamt</span>
        <span class="stat-value">${utils.escapeHtml(utils.formatMinutes(allOpenMinutes))}</span>
        <span class="stat-hint">${state.studyUnits.filter((u) => u.status !== 'done').length} Pakete</span>
      </div>
    </div>

    <div class="card" style="padding:var(--space-4);">
      <div class="filter-bar" style="justify-content:space-between;">
        <div class="segmented-control" role="tablist" aria-label="Zeitraum filtern">
          <button type="button" data-filter="open" class="${plannerFilter === 'open' ? 'is-active' : ''}">Alle offenen</button>
          <button type="button" data-filter="week" class="${plannerFilter === 'week' ? 'is-active' : ''}">Diese Woche</button>
          <button type="button" data-filter="undated" class="${plannerFilter === 'undated' ? 'is-active' : ''}">Ohne Termin</button>
          <button type="button" data-filter="done" class="${plannerFilter === 'done' ? 'is-active' : ''}">Erledigt</button>
        </div>
        <select class="select" id="planner-mod-filter" style="width:auto;min-width:170px;min-height:40px;font-size:var(--text-sm);">
          <option value="">Alle Module</option>
          ${state.modules
            .map(
              (m) =>
                `<option value="${utils.escapeHtml(m.id)}" ${plannerModuleId === m.id ? 'selected' : ''}>${utils.escapeHtml(
                  m.code ? `${m.code} – ${m.name}` : m.name
                )}</option>`
            )
            .join('')}
        </select>
      </div>
      ${
        overdueUnits.length > 0 && plannerFilter !== 'done'
          ? `<div style="margin-top:var(--space-3);display:flex;align-items:center;justify-content:space-between;gap:var(--space-2);flex-wrap:wrap;padding:var(--space-3);border-radius:var(--radius-md);background:var(--warning-soft);">
               <span style="font-size:var(--text-sm);color:var(--warning);font-weight:600;">
                 ${overdueUnits.length} ${overdueUnits.length === 1 ? 'Paket ist' : 'Pakete sind'} überfällig.
               </span>
               <button type="button" class="btn btn-secondary btn-sm" id="btn-pull-overdue">Alle auf heute setzen</button>
             </div>`
          : ''
      }
    </div>

    ${
      filtered.length === 0
        ? `<div class="card empty-state">
             <h3>Keine Lernpakete in dieser Ansicht</h3>
             <p>Passe den Filter an oder erstelle ein neues Lernpaket für eines deiner Module.</p>
           </div>`
        : Array.from(groups.entries())
            .map(
              ([heading, items]) => `
            <section class="card">
              <div class="card-header" style="margin-bottom:var(--space-3);">
                <h2 class="card-title" style="font-size:var(--text-base);${heading === 'Überfällig' ? 'color:var(--danger);' : ''}">
                  ${utils.escapeHtml(heading)}
                </h2>
                <span class="muted" style="font-size:var(--text-xs);">
                  ${items.length} · ${utils.escapeHtml(utils.formatMinutes(items.reduce((s, u) => s + (Number(u.estMinutes) || 0), 0)))}
                </span>
              </div>
              <div class="item-list">
                ${items
                  .map((u) => {
                    const mod = modMap.get(u.moduleId);
                    const isDone = u.status === 'done';
                    const diff = constants.DIFFICULTIES[Number(u.difficulty)] || constants.DIFFICULTIES[2];
                    return `
                      <div class="item-row" data-unit-id="${utils.escapeHtml(u.id)}">
                        <button type="button" class="check-btn ${isDone ? 'is-done' : ''}" data-action="toggle" aria-label="Status umschalten">
                          ${isDone ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' : ''}
                        </button>
                        <div class="item-body" data-action="edit" style="cursor:pointer;">
                          <p class="item-title ${isDone ? 'is-done' : ''}">${utils.escapeHtml(u.title)}</p>
                          <div class="item-meta">
                            ${mod ? `<span style="display:inline-flex;align-items:center;gap:5px;"><span class="module-dot" style="--module-color:${utils.escapeHtml(mod.color || '#2563eb')}"></span>${utils.escapeHtml(mod.code || mod.name)}</span>` : ''}
                            <span>${utils.escapeHtml(u.category || 'Lernpaket')}</span>
                            <span>${utils.escapeHtml(utils.formatMinutes(u.estMinutes))}</span>
                            <span class="badge ${diff.badge}">${utils.escapeHtml(diff.label)}</span>
                            ${isDone && u.nextReviewDate ? `<span class="badge badge-accent">Wdh. ${utils.escapeHtml(utils.formatShortDateDE(u.nextReviewDate))}</span>` : ''}
                          </div>
                        </div>
                        <div class="item-actions">
                          ${!isDone && u.targetDate !== today ? `<button type="button" class="btn btn-ghost btn-sm" data-action="set-today">Heute</button>` : ''}
                          <button type="button" class="btn btn-secondary btn-sm" data-action="edit">Ändern</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>
          `
            )
            .join('')
    }
  `;

  container.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      plannerFilter = btn.dataset.filter;
      renderPlannerView(container, ctx);
    });
  });

  container.querySelector('#planner-mod-filter')?.addEventListener('change', (e) => {
    plannerModuleId = e.target.value;
    renderPlannerView(container, ctx);
  });

  container.querySelector('#btn-pull-overdue')?.addEventListener('click', async () => {
    const updates = overdueUnits.map((u) => ({ ...u, targetDate: today }));
    await db.putMany(db.STORES.STUDY_UNITS, updates);
    ctx.toast(`${updates.length} überfällige Pakete auf heute gesetzt.`, 'success');
    await ctx.rerender();
  });

  container.addEventListener('click', async (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const unitId = actionEl.closest('[data-unit-id]')?.dataset.unitId;
    const unit = state.studyUnits.find((u) => u.id === unitId);
    if (!unit) return;
    const mod = modMap.get(unit.moduleId);

    if (action === 'edit') {
      ctx.openStudyUnitModal(unit);
    } else if (action === 'set-today') {
      await db.put(db.STORES.STUDY_UNITS, { ...unit, targetDate: today });
      ctx.toast('Auf heute eingeplant.', 'info');
      await ctx.rerender();
    } else if (action === 'toggle') {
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
      ctx.toast(nowDone ? 'Lernpaket erledigt!' : 'Wieder geöffnet.', 'success');
      await ctx.rerender();
    }
  });
}
