/**
 * UniplanerAnna V1.0 – Ansicht „Semester & Module“
 * Semester-Umschalter, ECTS-Fortschritt, gewichteter Notenschnitt, Module & Fristen.
 */

export async function renderSemesterView(container, ctx) {
  const { state, utils, constants, db } = ctx;

  const selectedSem =
    state.semesters.find((s) => s.id === state.selectedSemesterId) ||
    utils.getActiveSemester(state.semesters);
  if (selectedSem) {
    state.selectedSemesterId = selectedSem.id;
  }

  ctx.setHeader({
    title: 'Semester & Module',
    subtitle: selectedSem ? selectedSem.name : 'Struktur für dein Studium anlegen',
    actionsHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="btn-add-semester">+ Semester</button>
      ${selectedSem ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-module">+ Modul</button>` : ''}
    `,
    onBind: (headerEl) => {
      headerEl.querySelector('#btn-add-semester')?.addEventListener('click', () => openSemesterModal(ctx, null));
      headerEl.querySelector('#btn-add-module')?.addEventListener('click', () =>
        openModuleModal(ctx, null, selectedSem?.id)
      );
    }
  });

  if (!selectedSem) {
    container.innerHTML = `
      <div class="card empty-state">
        <h3>Noch kein Semester angelegt</h3>
        <p>Lege dein aktuelles Semester an, um Module, ECTS und Prüfungstermine zu verwalten.</p>
        <div style="display:flex;justify-content:center;gap:var(--space-3);margin-top:var(--space-4);">
          <button type="button" class="btn btn-primary" id="sem-empty-create">+ Erstes Semester</button>
        </div>
      </div>
    `;
    container.querySelector('#sem-empty-create')?.addEventListener('click', () => openSemesterModal(ctx, null));
    return;
  }

  const semModules = state.modules
    .filter((m) => m.semesterId === selectedSem.id)
    .sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name));

  const modMap = utils.getModuleMap(state.modules);
  const semModuleIds = new Set(semModules.map((m) => m.id));

  const semDeadlines = state.deadlines
    .filter((d) => semModuleIds.has(d.moduleId))
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));

  // Kennzahlen berechnen
  const targetEcts = Number(selectedSem.targetEcts) || 30;
  const plannedEcts = semModules.reduce((s, m) => s + (Number(m.ects) || 0), 0);
  const doneEcts = semModules
    .filter((m) => m.status === 'completed')
    .reduce((s, m) => s + (Number(m.ects) || 0), 0);
  const ectsPct = targetEcts > 0 ? Math.min(100, Math.round((doneEcts / targetEcts) * 100)) : 0;

  let gradeWeight = 0;
  let gradeSum = 0;
  semModules.forEach((m) => {
    const g = Number(m.grade);
    const e = Number(m.ects) || 0;
    if (m.status === 'completed' && Number.isFinite(g) && g >= 1 && g <= 5 && e > 0) {
      gradeSum += g * e;
      gradeWeight += e;
    }
  });
  const avgGrade = gradeWeight > 0 ? (gradeSum / gradeWeight).toFixed(2).replace('.', ',') : '—';

  const statusBadge = (status) => {
    if (status === 'completed') return 'badge-success';
    if (status === 'active') return 'badge-accent';
    return '';
  };

  container.innerHTML = `
    <div class="card">
      <div class="row-between" style="flex-wrap:wrap;margin-bottom:var(--space-4);">
        <div style="display:flex;align-items:center;gap:var(--space-2);flex-wrap:wrap;">
          <select class="select" id="semester-switcher" style="width:auto;min-width:200px;">
            ${state.semesters
              .map(
                (s) =>
                  `<option value="${utils.escapeHtml(s.id)}" ${s.id === selectedSem.id ? 'selected' : ''}>${utils.escapeHtml(
                    s.name + (s.isActive ? ' (Aktiv)' : '')
                  )}</option>`
              )
              .join('')}
          </select>
          <span class="muted" style="font-size:var(--text-xs);">
            ${utils.escapeHtml(utils.formatDateDE(selectedSem.startDate))} – ${utils.escapeHtml(utils.formatDateDE(selectedSem.endDate))}
          </span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-edit-semester">Semester bearbeiten</button>
      </div>

      <div class="row-between" style="margin-bottom:var(--space-2);font-size:var(--text-sm);">
        <strong>ECTS-Fortschritt</strong>
        <span style="font-variant-numeric:tabular-nums;"><strong>${doneEcts}</strong> / ${targetEcts} ECTS (${ectsPct}%)</span>
      </div>
      <div class="progress" aria-label="ECTS-Fortschritt ${ectsPct}%">
        <div class="progress-fill" style="width:${ectsPct}%;"></div>
      </div>

      <div class="stat-grid" style="margin-top:var(--space-4);">
        <div class="stat-card" style="box-shadow:none;background:var(--bg-subtle);">
          <span class="stat-label">Module</span>
          <span class="stat-value">${semModules.length}</span>
          <span class="stat-hint">${plannedEcts} ECTS eingetragen</span>
        </div>
        <div class="stat-card" style="box-shadow:none;background:var(--bg-subtle);">
          <span class="stat-label">Notenschnitt</span>
          <span class="stat-value">${avgGrade}</span>
          <span class="stat-hint">ECTS-gewichtet</span>
        </div>
        <div class="stat-card" style="box-shadow:none;background:var(--bg-subtle);">
          <span class="stat-label">Offene Fristen</span>
          <span class="stat-value">${semDeadlines.filter((d) => d.status !== 'done').length}</span>
          <span class="stat-hint">Im Semester</span>
        </div>
      </div>
    </div>

    ${
      semModules.length === 0
        ? `<div class="card empty-state">
             <h3>Noch keine Module in diesem Semester</h3>
             <p>Füge deine Psychologie-Module mit ECTS, Prüfungsform und Termin hinzu.</p>
             <button type="button" class="btn btn-primary" id="mod-empty-create" style="margin-top:var(--space-3);">+ Erstes Modul</button>
           </div>`
        : `<div class="module-grid">
             ${semModules
               .map((mod) => {
                 const modUnits = state.studyUnits.filter((u) => u.moduleId === mod.id);
                 const modDone = modUnits.filter((u) => u.status === 'done').length;
                 const modPct = modUnits.length > 0 ? Math.round((modDone / modUnits.length) * 100) : 0;
                 const modMats = state.materials.filter((m) => m.moduleId === mod.id).length;
                 const cd = mod.examDate && mod.status !== 'completed' ? utils.getCountdownInfo(mod.examDate) : null;

                 return `
                   <article class="module-card" style="--module-color:${utils.escapeHtml(mod.color || '#2563eb')};" data-module-id="${utils.escapeHtml(mod.id)}">
                     <div class="row-between" style="align-items:flex-start;">
                       <div style="min-width:0;">
                         <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                           ${mod.code ? `<span class="badge">${utils.escapeHtml(mod.code)}</span>` : ''}
                           <span class="badge ${statusBadge(mod.status)}">${utils.escapeHtml(constants.MODULE_STATUSES[mod.status] || 'Offen')}</span>
                         </div>
                         <h3 style="margin:0;font-size:var(--text-base);font-weight:700;line-height:1.3;">${utils.escapeHtml(mod.name)}</h3>
                       </div>
                       <span style="font-size:var(--text-sm);font-weight:700;color:var(--text-secondary);white-space:nowrap;">${Number(mod.ects) || 0} ECTS</span>
                     </div>

                     <div class="item-meta" style="margin-top:0;">
                       <span>${utils.escapeHtml(constants.EXAM_TYPES[mod.examType] || 'Prüfung')}</span>
                       ${mod.examDate ? `<span>· ${utils.escapeHtml(utils.formatDateDE(mod.examDate))}</span>` : ''}
                       ${cd ? `<span class="badge ${cd.badgeClass}">${utils.escapeHtml(cd.label)}</span>` : ''}
                       ${mod.status === 'completed' && mod.grade != null ? `<span class="badge badge-success">Note: ${String(mod.grade).replace('.', ',')}</span>` : ''}
                     </div>

                     <div>
                       <div class="row-between" style="font-size:var(--text-xs);color:var(--text-muted);margin-bottom:5px;">
                         <span>Lernpakete: ${modDone}/${modUnits.length}</span>
                         <span>Unterlagen: ${modMats}</span>
                       </div>
                       <div class="progress">
                         <div class="progress-fill" style="width:${modPct}%;--progress-color:${utils.escapeHtml(mod.color || '#2563eb')};"></div>
                       </div>
                     </div>

                     <div style="display:flex;gap:var(--space-2);margin-top:auto;padding-top:var(--space-1);">
                       <button type="button" class="btn btn-secondary btn-sm" data-action="edit-module" style="flex:1;">Bearbeiten</button>
                       <button type="button" class="btn btn-ghost btn-sm" data-action="add-deadline-mod">+ Frist</button>
                     </div>
                   </article>
                 `;
               })
               .join('')}
           </div>`
    }

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Abgaben &amp; Prüfungstermine</h2>
          <p class="card-subtitle">Alle Fristen im gewählten Semester</p>
        </div>
        ${semModules.length > 0 ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-add-deadline">+ Frist</button>` : ''}
      </div>
      ${
        semDeadlines.length === 0
          ? `<div class="empty-state" style="padding:var(--space-5) var(--space-2);">
               <p style="margin:0;">Noch keine separaten Abgaben oder Klausurtermine eingetragen.</p>
             </div>`
          : `<div class="item-list">
               ${semDeadlines
                 .map((dl) => {
                   const mod = modMap.get(dl.moduleId);
                   const isDone = dl.status === 'done';
                   const cd = !isDone ? utils.getCountdownInfo(dl.dueDate) : null;
                   return `
                     <div class="item-row" data-deadline-id="${utils.escapeHtml(dl.id)}">
                       <button type="button" class="check-btn ${isDone ? 'is-done' : ''}" data-action="toggle-deadline" aria-label="Status umschalten">
                         ${isDone ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' : ''}
                       </button>
                       <div class="item-body" data-action="edit-deadline" style="cursor:pointer;">
                         <p class="item-title ${isDone ? 'is-done' : ''}">${utils.escapeHtml(dl.title)}</p>
                         <div class="item-meta">
                           ${mod ? `<span style="display:inline-flex;align-items:center;gap:5px;"><span class="module-dot" style="--module-color:${utils.escapeHtml(mod.color || '#2563eb')}"></span>${utils.escapeHtml(mod.code || mod.name)}</span>` : ''}
                           <span>${utils.escapeHtml(constants.DEADLINE_TYPES[dl.type] || 'Frist')}</span>
                           <span>${utils.escapeHtml(utils.formatDateDE(dl.dueDate))}</span>
                           ${dl.weightPercent > 0 ? `<span>${dl.weightPercent} %</span>` : ''}
                         </div>
                       </div>
                       <div class="item-actions">
                         ${cd ? `<span class="badge ${cd.badgeClass}">${utils.escapeHtml(cd.label)}</span>` : '<span class="badge badge-success">Erledigt</span>'}
                       </div>
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </section>
  `;

  container.querySelector('#semester-switcher')?.addEventListener('change', async (e) => {
    state.selectedSemesterId = e.target.value;
    await renderSemesterView(container, ctx);
  });

  container.querySelector('#btn-edit-semester')?.addEventListener('click', () => openSemesterModal(ctx, selectedSem));
  container.querySelector('#mod-empty-create')?.addEventListener('click', () => openModuleModal(ctx, null, selectedSem.id));
  container.querySelector('#btn-add-deadline')?.addEventListener('click', () =>
    openDeadlineModal(ctx, null, semModules[0]?.id, semModules)
  );

  container.addEventListener('click', async (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'edit-module') {
      const id = actionEl.closest('[data-module-id]')?.dataset.moduleId;
      const mod = state.modules.find((m) => m.id === id);
      if (mod) openModuleModal(ctx, mod, selectedSem.id);
    } else if (action === 'add-deadline-mod') {
      const id = actionEl.closest('[data-module-id]')?.dataset.moduleId;
      openDeadlineModal(ctx, null, id, semModules);
    } else if (action === 'toggle-deadline') {
      const id = actionEl.closest('[data-deadline-id]')?.dataset.deadlineId;
      const dl = state.deadlines.find((d) => d.id === id);
      if (!dl) return;
      await db.put(db.STORES.DEADLINES, { ...dl, status: dl.status === 'done' ? 'open' : 'done' });
      await ctx.rerender();
    } else if (action === 'edit-deadline') {
      const id = actionEl.closest('[data-deadline-id]')?.dataset.deadlineId;
      const dl = state.deadlines.find((d) => d.id === id);
      if (dl) openDeadlineModal(ctx, dl, dl.moduleId, semModules);
    }
  });
}

function openSemesterModal(ctx, existing) {
  const { db, utils, state } = ctx;
  const isEdit = Boolean(existing);
  const today = utils.todayYmd();
  const sem = existing || {
    name: '',
    startDate: today,
    endDate: utils.addDays(today, 150),
    targetEcts: 30,
    isActive: state.semesters.length === 0
  };

  ctx.openModal({
    title: isEdit ? 'Semester bearbeiten' : 'Neues Semester',
    bodyHtml: `
      <form id="semester-form" class="stack-md">
        <div class="field">
          <label class="field-label" for="sem-name">Bezeichnung</label>
          <input class="input" id="sem-name" name="name" type="text" required maxlength="80"
            placeholder="z. B. WS 2026/27 oder Semester 2" value="${utils.escapeHtml(sem.name)}" />
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="sem-start">Startdatum</label>
            <input class="input" id="sem-start" name="startDate" type="date" value="${utils.escapeHtml(sem.startDate || '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="sem-end">Enddatum</label>
            <input class="input" id="sem-end" name="endDate" type="date" value="${utils.escapeHtml(sem.endDate || '')}" />
          </div>
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="sem-ects">Ziel-ECTS</label>
            <input class="input" id="sem-ects" name="targetEcts" type="number" min="1" max="90" step="1"
              value="${utils.escapeHtml(sem.targetEcts ?? 30)}" />
          </div>
          <div class="field" style="justify-content:flex-end;">
            <label style="display:flex;align-items:center;gap:10px;min-height:var(--tap-min);cursor:pointer;">
              <input type="checkbox" name="isActive" style="width:20px;height:20px;accent-color:var(--accent);" ${sem.isActive ? 'checked' : ''} />
              <span style="font-size:var(--text-sm);font-weight:600;">Als aktives Semester nutzen</span>
            </label>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      ${isEdit ? '<button type="button" class="btn btn-danger" id="sem-delete-btn" style="margin-right:auto;">Löschen</button>' : ''}
      <button type="button" class="btn btn-secondary" data-modal-close>Abbrechen</button>
      <button type="submit" form="semester-form" class="btn btn-primary">Speichern</button>
    `,
    onMount: (root) => {
      root.querySelector('#semester-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const name = String(fd.get('name') || '').trim();
        if (!name) {
          ctx.toast('Bitte einen Namen eingeben.', 'error');
          return;
        }
        const isActive = fd.get('isActive') === 'on';
        const record = {
          id: isEdit ? sem.id : db.generateId('sem'),
          name,
          startDate: String(fd.get('startDate') || '') || null,
          endDate: String(fd.get('endDate') || '') || null,
          targetEcts: Math.max(1, Number(fd.get('targetEcts')) || 30),
          isActive
        };

        if (isActive) {
          const others = state.semesters
            .filter((s) => s.id !== record.id && s.isActive)
            .map((s) => ({ ...s, isActive: false }));
          if (others.length > 0) await db.putMany(db.STORES.SEMESTERS, others);
        }

        await db.put(db.STORES.SEMESTERS, record);
        state.selectedSemesterId = record.id;
        ctx.closeModal('saved');
        ctx.toast(isEdit ? 'Semester aktualisiert.' : 'Semester erstellt.', 'success');
        await ctx.rerender();
      });

      root.querySelector('#sem-delete-btn')?.addEventListener('click', async () => {
        const ok = await ctx.confirm({
          title: 'Semester löschen?',
          message: `Alle Module, Fristen, Lernpakete und Unterlagen in „${sem.name}“ werden unwiderruflich entfernt.`,
          confirmLabel: 'Komplett löschen',
          danger: true
        });
        if (!ok) return;
        await db.deleteSemesterCascade(sem.id);
        state.selectedSemesterId = null;
        ctx.toast('Semester gelöscht.', 'info');
        await ctx.rerender();
      });
    }
  });
}

function openModuleModal(ctx, existing, semesterId) {
  const { db, utils, constants } = ctx;
  const isEdit = Boolean(existing);
  const mod = existing || {
    semesterId,
    code: '',
    name: '',
    ects: 6,
    examType: 'exam',
    examDate: '',
    grade: null,
    color: constants.MODULE_COLORS[0].value,
    status: 'active'
  };

  const swatches = constants.MODULE_COLORS.map(
    (c) => `
      <button type="button" data-color="${c.value}" aria-label="${c.label}"
        style="width:34px;height:34px;border-radius:50%;border:3px solid ${
          mod.color === c.value ? 'var(--text-primary)' : 'transparent'
        };background:${c.value};padding:0;outline:2px solid var(--bg-surface);outline-offset:-4px;"></button>
    `
  ).join('');

  ctx.openModal({
    title: isEdit ? 'Modul bearbeiten' : 'Neues Modul',
    bodyHtml: `
      <form id="module-form" class="stack-md">
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="mod-code">Kürzel (optional)</label>
            <input class="input" id="mod-code" name="code" type="text" maxlength="16" placeholder="z. B. M02" value="${utils.escapeHtml(mod.code || '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="mod-ects">ECTS</label>
            <input class="input" id="mod-ects" name="ects" type="number" min="0" max="30" step="0.5" value="${utils.escapeHtml(mod.ects ?? 6)}" />
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="mod-name">Modulname</label>
          <input class="input" id="mod-name" name="name" type="text" required maxlength="120"
            placeholder="z. B. Sozialpsychologie" value="${utils.escapeHtml(mod.name)}" />
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="mod-exam-type">Prüfungsform</label>
            <select class="select" id="mod-exam-type" name="examType">
              ${Object.entries(constants.EXAM_TYPES)
                .map(([k, lbl]) => `<option value="${k}" ${mod.examType === k ? 'selected' : ''}>${utils.escapeHtml(lbl)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="mod-exam-date">Prüfung / Abgabe</label>
            <input class="input" id="mod-exam-date" name="examDate" type="date" value="${utils.escapeHtml(mod.examDate || '')}" />
          </div>
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="mod-status">Status</label>
            <select class="select" id="mod-status" name="status">
              ${Object.entries(constants.MODULE_STATUSES)
                .map(([k, lbl]) => `<option value="${k}" ${mod.status === k ? 'selected' : ''}>${utils.escapeHtml(lbl)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="mod-grade">Note (optional, 1,0–5,0)</label>
            <input class="input" id="mod-grade" name="grade" type="number" min="1" max="5" step="0.1"
              placeholder="z. B. 1.7" value="${mod.grade != null ? utils.escapeHtml(mod.grade) : ''}" />
          </div>
        </div>
        <div class="field">
          <span class="field-label">Farbe</span>
          <input type="hidden" id="mod-color" name="color" value="${utils.escapeHtml(mod.color || '#2563eb')}" />
          <div id="color-swatches" style="display:flex;flex-wrap:wrap;gap:10px;">${swatches}</div>
        </div>
      </form>
    `,
    footerHtml: `
      ${isEdit ? '<button type="button" class="btn btn-danger" id="mod-delete-btn" style="margin-right:auto;">Löschen</button>' : ''}
      <button type="button" class="btn btn-secondary" data-modal-close>Abbrechen</button>
      <button type="submit" form="module-form" class="btn btn-primary">Speichern</button>
    `,
    onMount: (root) => {
      const colorInput = root.querySelector('#mod-color');
      const swatchesWrap = root.querySelector('#color-swatches');
      swatchesWrap?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-color]');
        if (!btn) return;
        colorInput.value = btn.dataset.color;
        swatchesWrap.querySelectorAll('[data-color]').forEach((b) => {
          b.style.borderColor = b === btn ? 'var(--text-primary)' : 'transparent';
        });
      });

      root.querySelector('#module-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const name = String(fd.get('name') || '').trim();
        if (!name) {
          ctx.toast('Bitte einen Modulnamen eingeben.', 'error');
          return;
        }
        const gradeRaw = String(fd.get('grade') || '').trim();
        const gradeVal = gradeRaw === '' ? null : Number(gradeRaw.replace(',', '.'));

        const record = {
          id: isEdit ? mod.id : db.generateId('mod'),
          semesterId: isEdit ? mod.semesterId : semesterId,
          code: String(fd.get('code') || '').trim(),
          name,
          ects: Math.max(0, Number(fd.get('ects')) || 0),
          examType: String(fd.get('examType') || 'exam'),
          examDate: String(fd.get('examDate') || '') || null,
          grade: Number.isFinite(gradeVal) ? gradeVal : null,
          color: String(fd.get('color') || '#2563eb'),
          status: String(fd.get('status') || 'active')
        };

        await db.put(db.STORES.MODULES, record);
        ctx.closeModal('saved');
        ctx.toast(isEdit ? 'Modul aktualisiert.' : 'Modul angelegt.', 'success');
        await ctx.rerender();
      });

      root.querySelector('#mod-delete-btn')?.addEventListener('click', async () => {
        const ok = await ctx.confirm({
          title: 'Modul löschen?',
          message: `Soll „${mod.name}“ inklusive zugehöriger Fristen, Lernpakete und Unterlagen gelöscht werden?`,
          confirmLabel: 'Löschen',
          danger: true
        });
        if (!ok) return;
        await db.deleteModuleCascade(mod.id);
        ctx.toast('Modul gelöscht.', 'info');
        await ctx.rerender();
      });
    }
  });
}

function openDeadlineModal(ctx, existing, defaultModuleId, availableModules) {
  const { db, utils, constants } = ctx;
  if (!availableModules || availableModules.length === 0) {
    ctx.toast('Lege zuerst ein Modul an.', 'error');
    return;
  }
  const isEdit = Boolean(existing);
  const dl = existing || {
    moduleId: defaultModuleId || availableModules[0].id,
    title: '',
    type: 'exam',
    dueDate: utils.addDays(utils.todayYmd(), 14),
    weightPercent: 100,
    status: 'open',
    checklist: []
  };

  ctx.openModal({
    title: isEdit ? 'Frist bearbeiten' : 'Neue Frist / Prüfung',
    bodyHtml: `
      <form id="deadline-form" class="stack-md">
        <div class="field">
          <label class="field-label" for="dl-title">Titel</label>
          <input class="input" id="dl-title" name="title" type="text" required maxlength="140"
            placeholder="z. B. Hausarbeit Bindungstheorie" value="${utils.escapeHtml(dl.title)}" />
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="dl-module">Modul</label>
            <select class="select" id="dl-module" name="moduleId">
              ${availableModules
                .map(
                  (m) =>
                    `<option value="${utils.escapeHtml(m.id)}" ${dl.moduleId === m.id ? 'selected' : ''}>${utils.escapeHtml(
                      m.code ? `${m.code} – ${m.name}` : m.name
                    )}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="dl-type">Typ</label>
            <select class="select" id="dl-type" name="type">
              ${Object.entries(constants.DEADLINE_TYPES)
                .map(([k, lbl]) => `<option value="${k}" ${dl.type === k ? 'selected' : ''}>${utils.escapeHtml(lbl)}</option>`)
                .join('')}
            </select>
          </div>
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="dl-date">Fällig am</label>
            <input class="input" id="dl-date" name="dueDate" type="date" required value="${utils.escapeHtml(dl.dueDate || '')}" />
          </div>
          <div class="field">
            <label class="field-label" for="dl-weight">Gewichtung (%)</label>
            <input class="input" id="dl-weight" name="weightPercent" type="number" min="0" max="100" step="5"
              value="${utils.escapeHtml(dl.weightPercent ?? 0)}" />
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      ${isEdit ? '<button type="button" class="btn btn-danger" id="dl-delete-btn" style="margin-right:auto;">Löschen</button>' : ''}
      <button type="button" class="btn btn-secondary" data-modal-close>Abbrechen</button>
      <button type="submit" form="deadline-form" class="btn btn-primary">Speichern</button>
    `,
    onMount: (root) => {
      root.querySelector('#deadline-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('title') || '').trim();
        const dueDate = String(fd.get('dueDate') || '').trim();
        if (!title || !dueDate) {
          ctx.toast('Bitte Titel und Datum angeben.', 'error');
          return;
        }
        const record = {
          id: isEdit ? dl.id : db.generateId('dl'),
          moduleId: String(fd.get('moduleId')),
          title,
          type: String(fd.get('type') || 'assignment'),
          dueDate,
          weightPercent: Math.max(0, Math.min(100, Number(fd.get('weightPercent')) || 0)),
          status: isEdit ? dl.status : 'open',
          checklist: Array.isArray(dl.checklist) ? dl.checklist : []
        };
        await db.put(db.STORES.DEADLINES, record);
        ctx.closeModal('saved');
        ctx.toast(isEdit ? 'Frist aktualisiert.' : 'Frist hinzugefügt.', 'success');
        await ctx.rerender();
      });

      root.querySelector('#dl-delete-btn')?.addEventListener('click', async () => {
        const ok = await ctx.confirm({
          title: 'Frist löschen?',
          message: `Soll „${dl.title}“ gelöscht werden?`,
          confirmLabel: 'Löschen',
          danger: true
        });
        if (!ok) return;
        await db.remove(db.STORES.DEADLINES, dl.id);
        ctx.toast('Frist gelöscht.', 'info');
        await ctx.rerender();
      });
    }
  });
}
