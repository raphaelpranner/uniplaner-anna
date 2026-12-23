/**
 * UniplanerAnna V1.1 – Ansicht „Lernplan“
 * Wochenbudget, Filter, „Auf nächste Woche aufteilen“ (fixe Termine bleiben) & Auto-Planung.
 */

import {
  planOverdueSpread,
  planBackwardSchedule,
  buildUpdatedUnitRecords,
  getEffectiveMinutes
} from '../scheduler.js';

let plannerFilter = 'open'; // 'open' | 'week' | 'undated' | 'done'
let plannerModuleId = '';

export async function renderPlannerView(container, ctx) {
  const { state, utils, constants, db } = ctx;
  const today = utils.todayYmd();
  const modMap = utils.getModuleMap(state.modules);

  // Aktuelle Kalenderwoche (Mo–So)
  const nowObj = new Date();
  const jsDay = nowObj.getDay();
  const offsetToMon = jsDay === 0 ? -6 : 1 - jsDay;
  const weekStart = utils.addDays(today, offsetToMon);
  const weekEnd = utils.addDays(weekStart, 6);

  ctx.setHeader({
    title: 'Lernplan',
    subtitle: `Woche ${utils.formatShortDateDE(weekStart)} – ${utils.formatShortDateDE(weekEnd)}`,
    actionsHtml:
      state.modules.length > 0
        ? `
          <button type="button" class="btn btn-secondary btn-sm" id="btn-auto-plan">Auto-Plan</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-planner-add">+ Lernpaket</button>
        `
        : '',
    onBind: (headerEl) => {
      headerEl.querySelector('#btn-auto-plan')?.addEventListener('click', () => {
        openBackwardPlanModal(ctx);
      });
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
               <button type="button" class="btn btn-secondary btn-sm" id="btn-spread-overdue">Auf nächste Woche aufteilen</button>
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

  container.querySelector('#btn-spread-overdue')?.addEventListener('click', () => {
    openSpreadPreviewModal(ctx);
  });

  // Direkte Bindung an die neuen Zeilen-Elemente verhindert doppelte Listener beim Filtern
  container.querySelectorAll('[data-action]').forEach((actionEl) => {
    actionEl.addEventListener('click', async () => {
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
  });
}

function renderDayPreviewList(days, modMap, utils) {
  return days
    .map((day) => {
      const totalEff = day.fixedMinutes + day.reviewMinutes + day.assignedMinutes;
      const hasWork = day.assignedUnits.length > 0 || day.fixedUnits.length > 0 || day.reviewCount > 0;
      const overCap = day.capacity > 0 ? totalEff > day.capacity : totalEff > 0;
      const pct = day.capacity > 0 ? Math.min(100, Math.round((totalEff / day.capacity) * 100)) : 0;

      return `
        <div style="padding:var(--space-3);border:1px solid var(--border-subtle);border-radius:var(--radius-md);background:var(--bg-app);">
          <div class="row-between" style="margin-bottom:${hasWork ? 'var(--space-2)' : '0'};flex-wrap:wrap;">
            <strong style="font-size:var(--text-sm);">${utils.escapeHtml(utils.formatWeekdayDateDE(day.date))}</strong>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              ${
                day.capacity === 0 && totalEff === 0
                  ? '<span class="badge">Freier Tag</span>'
                  : `<span class="badge ${overCap ? 'badge-danger' : 'badge-success'}">
                       ~${utils.escapeHtml(utils.formatMinutes(totalEff))} / ${utils.escapeHtml(utils.formatMinutes(day.capacity))}
                     </span>`
              }
            </div>
          </div>
          ${
            day.capacity > 0 && hasWork
              ? `<div class="progress" style="height:5px;margin-bottom:var(--space-2);">
                   <div class="progress-fill" style="width:${pct}%;--progress-color:${overCap ? 'var(--danger)' : 'var(--accent)'};"></div>
                 </div>`
              : ''
          }
          ${
            !hasWork
              ? `<p class="muted" style="margin:0;font-size:var(--text-xs);">Keine Aufgaben geplant</p>`
              : `<div class="stack-sm">
                   ${day.fixedUnits
                     .map((u) => {
                       const mod = modMap.get(u.moduleId);
                       return `
                         <div class="row-between" style="font-size:var(--text-xs);color:var(--text-secondary);">
                           <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;">
                             <span class="module-dot" style="--module-color:${utils.escapeHtml(mod?.color || '#2563eb')}"></span>
                             <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${utils.escapeHtml(u.title)}</span>
                           </span>
                           <span style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                             <span>${utils.escapeHtml(utils.formatMinutes(u.estMinutes))}</span>
                             <span class="badge">fix</span>
                           </span>
                         </div>
                       `;
                     })
                     .join('')}
                   ${
                     day.reviewCount > 0
                       ? `<div class="row-between" style="font-size:var(--text-xs);color:var(--text-muted);">
                            <span>${day.reviewCount} fällige ${day.reviewCount === 1 ? 'Wiederholung' : 'Wiederholungen'}</span>
                            <span>ca. ${day.reviewMinutes} min</span>
                          </div>`
                       : ''
                   }
                   ${day.assignedUnits
                     .map((entry) => {
                       const u = entry.unit;
                       const mod = modMap.get(u.moduleId);
                       return `
                         <div class="row-between" style="font-size:var(--text-xs);">
                           <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;font-weight:600;">
                             <span class="module-dot" style="--module-color:${utils.escapeHtml(mod?.color || '#2563eb')}"></span>
                             <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${utils.escapeHtml(u.title)}</span>
                           </span>
                           <span style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                             <span>${utils.escapeHtml(utils.formatMinutes(u.estMinutes))}</span>
                             ${
                               entry.deadlinePast
                                 ? '<span class="badge badge-danger">Frist vorbei</span>'
                                 : entry.deadlineTight
                                   ? '<span class="badge badge-warning">knapp</span>'
                                   : '<span class="badge badge-accent">neu</span>'
                             }
                           </span>
                         </div>
                       `;
                     })
                     .join('')}
                 </div>`
          }
        </div>
      `;
    })
    .join('');
}

/**
 * Vorschau-Modal für „Auf nächste Woche aufteilen“.
 */
function openSpreadPreviewModal(ctx) {
  const { state, utils, db } = ctx;
  const today = utils.todayYmd();
  const modMap = utils.getModuleMap(state.modules);
  let startOffsetDays = 0; // 0 = ab heute, 1 = ab morgen
  let currentPlan = null;

  const computeAndRender = (root) => {
    currentPlan = planOverdueSpread({
      studyUnits: state.studyUnits,
      modules: state.modules,
      deadlines: state.deadlines,
      settings: state.settings,
      todayYmd: today,
      startOffsetDays,
      windowDays: 7
    });

    const contentEl = root.querySelector('#spread-preview-content');
    if (!contentEl) return;

    const freeMin = currentPlan.totalWindowFreeAfterFixed;
    const reqEff = currentPlan.totalOverdueEffMinutes;
    const shortfall = Math.max(0, reqEff - freeMin);

    contentEl.innerHTML = `
      <p class="muted" style="margin:0;font-size:var(--text-xs);">
        Zeitraum: <strong>${utils.escapeHtml(utils.formatShortDateDE(currentPlan.startDate))} – ${utils.escapeHtml(utils.formatShortDateDE(currentPlan.endDate))}</strong>
        · ${currentPlan.fixedCount} bereits geplante ${currentPlan.fixedCount === 1 ? 'Aufgabe bleibt' : 'Aufgaben bleiben'} unverändert (fix).
        Tageswerte rechnen den Schwierigkeitsfaktor (×1,0 / ×1,2 / ×1,4) ein.
      </p>

      <div style="padding:var(--space-3);border-radius:var(--radius-md);background:${
        shortfall > 0 ? 'var(--warning-soft)' : 'var(--success-soft)'
      };color:${shortfall > 0 ? 'var(--warning)' : 'var(--success)'};font-size:var(--text-sm);font-weight:600;">
        ${
          shortfall > 0
            ? `Knappe Woche: ~${utils.escapeHtml(utils.formatMinutes(shortfall))} mehr als freies Budget (${currentPlan.overBudgetDays} ${currentPlan.overBudgetDays === 1 ? 'Tag' : 'Tage'} über Soll).`
            : `Passt gut: ${currentPlan.totalOverdueCount} Pakete (~${utils.escapeHtml(utils.formatMinutes(reqEff))} gewichtet) passen in ${utils.escapeHtml(utils.formatMinutes(freeMin))} freie Zeit.`
        }
      </div>

      <div class="stack-sm">
        ${renderDayPreviewList(currentPlan.days, modMap, utils)}
      </div>
    `;
  };

  ctx.openModal({
    title: 'Auf nächste Woche aufteilen',
    bodyHtml: `
      <div class="stack-md">
        <div class="segmented-control" id="spread-start-toggle" role="tablist">
          <button type="button" data-offset="0" class="is-active">Ab heute (7 Tage)</button>
          <button type="button" data-offset="1">Ab morgen (7 Tage)</button>
        </div>
        <div id="spread-preview-content" class="stack-md"></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Abbrechen</button>
      <button type="button" class="btn btn-primary" id="btn-apply-spread">Aufteilung übernehmen</button>
    `,
    onMount: (root) => {
      computeAndRender(root);

      root.querySelectorAll('#spread-start-toggle [data-offset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          startOffsetDays = Number(btn.dataset.offset) || 0;
          root.querySelectorAll('#spread-start-toggle [data-offset]').forEach((b) => {
            b.classList.toggle('is-active', b === btn);
          });
          computeAndRender(root);
        });
      });

      root.querySelector('#btn-apply-spread')?.addEventListener('click', async () => {
        if (!currentPlan || currentPlan.assignments.length === 0) {
          ctx.closeModal('empty');
          return;
        }
        const updates = buildUpdatedUnitRecords(state.studyUnits, currentPlan.assignments);
        if (updates.length > 0) {
          await db.putMany(db.STORES.STUDY_UNITS, updates);
        }
        ctx.closeModal('saved');
        ctx.toast(`${updates.length} überfällige Pakete ausgewogen verteilt.`, 'success');
        await ctx.rerender();
      });
    }
  });
}

/**
 * Vorschau-Modal für die automatische Rückwärtsplanung (V1.2).
 */
function openBackwardPlanModal(ctx) {
  const { state, utils, db } = ctx;
  const today = utils.todayYmd();
  const modMap = utils.getModuleMap(state.modules);
  let scope = 'unplanned'; // 'unplanned' | 'all'
  let currentPlan = null;

  const computeAndRender = (root) => {
    currentPlan = planBackwardSchedule({
      studyUnits: state.studyUnits,
      modules: state.modules,
      deadlines: state.deadlines,
      settings: state.settings,
      todayYmd: today,
      scope
    });

    const contentEl = root.querySelector('#auto-plan-content');
    const applyBtn = root.querySelector('#btn-apply-auto-plan');
    if (!contentEl) return;

    if (applyBtn) {
      applyBtn.disabled = currentPlan.changedCount === 0;
    }

    if (currentPlan.assignments.length === 0) {
      contentEl.innerHTML = `
        <div class="empty-state" style="padding:var(--space-5) var(--space-2);">
          <p style="margin:0;">Alle offenen Lernpakete haben bereits einen Termin ab heute. Wechsle auf „Alle offenen neu planen“, um komplett neu zu verteilen.</p>
        </div>
      `;
      return;
    }

    const f = currentPlan.feasibility;
    const feasibilityHtml =
      f.totalRequiredEff > 0
        ? `<div style="padding:var(--space-3);border-radius:var(--radius-md);background:${
            f.shortfallMinutes > 0 ? 'var(--warning-soft)' : 'var(--success-soft)'
          };color:${f.shortfallMinutes > 0 ? 'var(--warning)' : 'var(--success)'};font-size:var(--text-sm);">
             <strong>${
               f.shortfallMinutes > 0
                 ? `Achtung: ~${utils.escapeHtml(utils.formatMinutes(f.shortfallMinutes))} zu wenig Netto-Lernzeit vor deinen Fristen.`
                 : `Machbar! ~${utils.escapeHtml(utils.formatMinutes(f.totalRequiredEff))} Aufwand passen in ${utils.escapeHtml(utils.formatMinutes(f.totalAvailableEff))} verfügbare Netto-Zeit.`
             }</strong>
             ${
               f.items
                 .filter((it) => it.deficitMinutes > 0)
                 .map(
                   (it) => `<div style="margin-top:4px;font-size:var(--text-xs);">
                     • ${utils.escapeHtml(modMap.get(it.moduleId)?.code || modMap.get(it.moduleId)?.name || 'Modul')} (Frist ${utils.escapeHtml(utils.formatShortDateDE(it.deadlineDate))}, Puffer ${it.bufferDays} T.): ca. +${it.extraMinutesPerDay} min/Tag nötig
                   </div>`
                 )
                 .join('')
             }
           </div>`
        : '';

    const shownDays = currentPlan.days.slice(0, 14);
    const hiddenDays = currentPlan.days.length - shownDays.length;

    contentEl.innerHTML = `
      ${feasibilityHtml}
      <p class="muted" style="margin:0;font-size:var(--text-xs);">
        <strong>${currentPlan.changedCount}</strong> ${currentPlan.changedCount === 1 ? 'Paket wird' : 'Pakete werden'} neu datiert
        ${scope === 'unplanned' ? `· ${currentPlan.unchangedCount} bereits geplante Pakete bleiben fix.` : '· vollständige Rückwärtsplanung ab heute.'}
      </p>
      <div class="stack-sm">
        ${renderDayPreviewList(shownDays, modMap, utils)}
        ${
          hiddenDays > 0
            ? `<p class="muted" style="margin:0;font-size:var(--text-xs);text-align:center;">+ ${hiddenDays} weitere geplante Tage (alle im Lernplan sichtbar)</p>`
            : ''
        }
      </div>
    `;
  };

  ctx.openModal({
    title: 'Automatische Rückwärtsplanung',
    bodyHtml: `
      <div class="stack-md">
        <div class="segmented-control" id="auto-scope-toggle" role="tablist">
          <button type="button" data-scope="unplanned" class="is-active">Nur ohne Termin &amp; überfällig</button>
          <button type="button" data-scope="all">Alle offenen neu planen</button>
        </div>
        <div id="auto-plan-content" class="stack-md"></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Abbrechen</button>
      <button type="button" class="btn btn-primary" id="btn-apply-auto-plan">Lernplan übernehmen</button>
    `,
    onMount: (root) => {
      computeAndRender(root);

      root.querySelectorAll('#auto-scope-toggle [data-scope]').forEach((btn) => {
        btn.addEventListener('click', () => {
          scope = btn.dataset.scope;
          root.querySelectorAll('#auto-scope-toggle [data-scope]').forEach((b) => {
            b.classList.toggle('is-active', b === btn);
          });
          computeAndRender(root);
        });
      });

      root.querySelector('#btn-apply-auto-plan')?.addEventListener('click', async () => {
        if (!currentPlan || currentPlan.assignments.length === 0) return;
        const updates = buildUpdatedUnitRecords(state.studyUnits, currentPlan.assignments);
        if (updates.length > 0) {
          await db.putMany(db.STORES.STUDY_UNITS, updates);
        }
        ctx.closeModal('saved');
        ctx.toast(`${updates.length} Lernpakete automatisch eingeplant.`, 'success');
        await ctx.rerender();
      });
    }
  });
}
