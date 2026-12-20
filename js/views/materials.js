/**
 * UniplanerAnna V1.0 – Ansicht „Unterlagen & Wissen“
 * Cloud-Direktlinks (iCloud/OneDrive/Drive/DOI), Tags, Lesestatus & Kurznotizen.
 */

let searchTerm = '';
let filterModuleId = '';
let filterType = '';
let filterStatus = '';

export async function renderMaterialsView(container, ctx) {
  const { state, utils, constants, db } = ctx;
  const modMap = utils.getModuleMap(state.modules);

  ctx.setHeader({
    title: 'Unterlagen & Wissen',
    subtitle: `${state.materials.length} ${state.materials.length === 1 ? 'Eintrag' : 'Einträge'} verknüpft`,
    actionsHtml:
      state.modules.length > 0
        ? `<button type="button" class="btn btn-primary btn-sm" id="btn-add-material">+ Unterlage</button>`
        : '',
    onBind: (headerEl) => {
      headerEl.querySelector('#btn-add-material')?.addEventListener('click', () =>
        openMaterialModal(ctx, null)
      );
    }
  });

  if (state.modules.length === 0) {
    container.innerHTML = `
      <div class="card empty-state">
        <h3>Zuerst ein Modul anlegen</h3>
        <p>Sobald dein erstes Semester und ein Modul existieren, kannst du hier Skripte, Cloud-Links und Notizen sortieren.</p>
        <button type="button" class="btn btn-primary" id="mat-go-sem" style="margin-top:var(--space-3);">Zu Semester &amp; Module</button>
      </div>
    `;
    container.querySelector('#mat-go-sem')?.addEventListener('click', () => ctx.navigate('semester'));
    return;
  }

  const query = searchTerm.trim().toLowerCase();
  const filtered = state.materials
    .filter((mat) => {
      if (filterModuleId && mat.moduleId !== filterModuleId) return false;
      if (filterType && mat.type !== filterType) return false;
      if (filterStatus && mat.status !== filterStatus) return false;
      if (query) {
        const mod = modMap.get(mat.moduleId);
        const haystack = [
          mat.title,
          mat.summary,
          ...(Array.isArray(mat.tags) ? mat.tags : []),
          mod?.name,
          mod?.code
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const unitMap = new Map();
  state.studyUnits.forEach((u) => unitMap.set(u.id, u));

  container.innerHTML = `
    <div class="card" style="padding:var(--space-4);">
      <div class="form-grid" style="gap:var(--space-3);">
        <input class="input" id="mat-search" type="search" placeholder="Suche nach Titel, Schlagwort oder Notiz …"
          value="${utils.escapeHtml(searchTerm)}" />
        <div class="filter-bar">
          <select class="select" id="mat-filter-mod" style="width:auto;min-width:160px;min-height:40px;font-size:var(--text-sm);">
            <option value="">Alle Module</option>
            ${state.modules
              .map(
                (m) =>
                  `<option value="${utils.escapeHtml(m.id)}" ${filterModuleId === m.id ? 'selected' : ''}>${utils.escapeHtml(
                    m.code ? `${m.code} – ${m.name}` : m.name
                  )}</option>`
              )
              .join('')}
          </select>
          <select class="select" id="mat-filter-type" style="width:auto;min-width:140px;min-height:40px;font-size:var(--text-sm);">
            <option value="">Alle Typen</option>
            ${Object.entries(constants.MATERIAL_TYPES)
              .map(([k, lbl]) => `<option value="${k}" ${filterType === k ? 'selected' : ''}>${utils.escapeHtml(lbl)}</option>`)
              .join('')}
          </select>
          <select class="select" id="mat-filter-status" style="width:auto;min-width:150px;min-height:40px;font-size:var(--text-sm);">
            <option value="">Alle Status</option>
            ${Object.entries(constants.MATERIAL_STATUSES)
              .map(([k, obj]) => `<option value="${k}" ${filterStatus === k ? 'selected' : ''}>${utils.escapeHtml(obj.label)}</option>`)
              .join('')}
          </select>
        </div>
      </div>
    </div>

    ${
      filtered.length === 0
        ? `<div class="card empty-state">
             <h3>Keine passenden Unterlagen</h3>
             <p>Verknüpfe PDFs aus iCloud Drive, OneDrive oder Google Drive – inklusive eigener Kurznotiz.</p>
           </div>`
        : `<div class="stack-md">
             ${filtered
               .map((mat) => {
                 const mod = modMap.get(mat.moduleId);
                 const unit = mat.unitId ? unitMap.get(mat.unitId) : null;
                 const st = constants.MATERIAL_STATUSES[mat.status] || constants.MATERIAL_STATUSES.open;
                 const validLink = utils.safeUrl(mat.url);
                 const tags = Array.isArray(mat.tags) ? mat.tags.filter(Boolean) : [];

                 return `
                   <article class="card" style="padding:var(--space-4);" data-mat-id="${utils.escapeHtml(mat.id)}">
                     <div class="row-between" style="align-items:flex-start;gap:var(--space-3);">
                       <div style="min-width:0;">
                         <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                           ${mod ? `<span class="badge"><span class="module-dot" style="--module-color:${utils.escapeHtml(mod.color || '#2563eb')}"></span>${utils.escapeHtml(mod.code || mod.name)}</span>` : ''}
                           <span class="badge">${utils.escapeHtml(constants.MATERIAL_TYPES[mat.type] || 'Unterlage')}</span>
                           <button type="button" class="badge ${st.badge}" data-action="cycle-status" style="border:0;cursor:pointer;" title="Status weiterschalten">
                             ${utils.escapeHtml(st.label)}
                           </button>
                         </div>
                         <h3 style="margin:0;font-size:var(--text-base);font-weight:700;">
                           ${
                             validLink
                               ? `<a href="${utils.escapeHtml(validLink)}" target="_blank" rel="noopener noreferrer">${utils.escapeHtml(mat.title)} ↗</a>`
                               : utils.escapeHtml(mat.title)
                           }
                         </h3>
                         ${unit ? `<p class="muted" style="margin:4px 0 0;font-size:var(--text-xs);">Lernpaket: ${utils.escapeHtml(unit.title)}</p>` : ''}
                       </div>
                       <div style="display:flex;gap:var(--space-1);flex-shrink:0;">
                         ${
                           validLink
                             ? `<a class="btn btn-secondary btn-sm" href="${utils.escapeHtml(validLink)}" target="_blank" rel="noopener noreferrer">Öffnen</a>`
                             : ''
                         }
                         <button type="button" class="btn btn-ghost btn-sm" data-action="edit-mat">Ändern</button>
                       </div>
                     </div>

                     ${
                       mat.summary
                         ? `<p style="margin:var(--space-3) 0 0;font-size:var(--text-sm);color:var(--text-secondary);white-space:pre-line;">${utils.escapeHtml(mat.summary)}</p>`
                         : ''
                     }

                     ${
                       tags.length > 0
                         ? `<div class="tag-list" style="margin-top:var(--space-3);">
                              ${tags.map((t) => `<span class="tag">#${utils.escapeHtml(t)}</span>`).join('')}
                            </div>`
                         : ''
                     }
                   </article>
                 `;
               })
               .join('')}
           </div>`
    }
  `;

  // Suche mit direkter Aktualisierung ohne Fokusverlust am Ende
  const searchInput = container.querySelector('#mat-search');
  searchInput?.addEventListener('input', (e) => {
    searchTerm = e.target.value;
    const pos = e.target.selectionStart;
    renderMaterialsView(container, ctx).then(() => {
      const next = container.querySelector('#mat-search');
      if (next) {
        next.focus();
        try {
          next.setSelectionRange(pos, pos);
        } catch {
          // optional
        }
      }
    });
  });

  container.querySelector('#mat-filter-mod')?.addEventListener('change', (e) => {
    filterModuleId = e.target.value;
    renderMaterialsView(container, ctx);
  });
  container.querySelector('#mat-filter-type')?.addEventListener('change', (e) => {
    filterType = e.target.value;
    renderMaterialsView(container, ctx);
  });
  container.querySelector('#mat-filter-status')?.addEventListener('change', (e) => {
    filterStatus = e.target.value;
    renderMaterialsView(container, ctx);
  });

  container.addEventListener('click', async (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const matId = actionEl.closest('[data-mat-id]')?.dataset.matId;
    const mat = state.materials.find((m) => m.id === matId);
    if (!mat) return;

    if (actionEl.dataset.action === 'edit-mat') {
      openMaterialModal(ctx, mat);
    } else if (actionEl.dataset.action === 'cycle-status') {
      const order = ['open', 'read', 'summarized'];
      const next = order[(order.indexOf(mat.status) + 1) % order.length];
      await db.put(db.STORES.MATERIALS, { ...mat, status: next });
      ctx.toast(`Status: ${constants.MATERIAL_STATUSES[next].label}`, 'info');
      await ctx.rerender();
    }
  });
}

function openMaterialModal(ctx, existing) {
  const { state, utils, constants, db } = ctx;
  const isEdit = Boolean(existing);
  const modules = [...state.modules].sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name));
  const mat = existing || {
    moduleId: filterModuleId || modules[0].id,
    unitId: '',
    title: '',
    type: 'script',
    url: '',
    tags: [],
    summary: '',
    status: 'open'
  };

  const buildUnitOptions = (modId, selectedUnitId) => {
    const units = state.studyUnits.filter((u) => u.moduleId === modId);
    return (
      `<option value="">— Nicht verknüpft —</option>` +
      units
        .map(
          (u) =>
            `<option value="${utils.escapeHtml(u.id)}" ${u.id === selectedUnitId ? 'selected' : ''}>${utils.escapeHtml(u.title)}</option>`
        )
        .join('')
    );
  };

  ctx.openModal({
    title: isEdit ? 'Unterlage bearbeiten' : 'Neue Unterlage / Link',
    bodyHtml: `
      <form id="material-form" class="stack-md">
        <div class="field">
          <label class="field-label" for="mat-title">Titel</label>
          <input class="input" id="mat-title" name="title" type="text" required maxlength="140"
            placeholder="z. B. Formelsammlung Statistik I" value="${utils.escapeHtml(mat.title)}" />
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="mat-module">Modul</label>
            <select class="select" id="mat-module" name="moduleId">
              ${modules
                .map(
                  (m) =>
                    `<option value="${utils.escapeHtml(m.id)}" ${mat.moduleId === m.id ? 'selected' : ''}>${utils.escapeHtml(
                      m.code ? `${m.code} – ${m.name}` : m.name
                    )}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="mat-type">Typ</label>
            <select class="select" id="mat-type" name="type">
              ${Object.entries(constants.MATERIAL_TYPES)
                .map(([k, lbl]) => `<option value="${k}" ${mat.type === k ? 'selected' : ''}>${utils.escapeHtml(lbl)}</option>`)
                .join('')}
            </select>
          </div>
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label class="field-label" for="mat-unit">Lernpaket (optional)</label>
            <select class="select" id="mat-unit" name="unitId">${buildUnitOptions(mat.moduleId, mat.unitId)}</select>
          </div>
          <div class="field">
            <label class="field-label" for="mat-status">Bearbeitungsstatus</label>
            <select class="select" id="mat-status" name="status">
              ${Object.entries(constants.MATERIAL_STATUSES)
                .map(([k, obj]) => `<option value="${k}" ${mat.status === k ? 'selected' : ''}>${utils.escapeHtml(obj.label)}</option>`)
                .join('')}
            </select>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="mat-url">Cloud-Link oder Web-URL (optional)</label>
          <input class="input" id="mat-url" name="url" type="url" inputmode="url"
            placeholder="https://www.icloud.com/iclouddrive/..." value="${utils.escapeHtml(mat.url || '')}" />
          <span class="field-hint">Tipp: Link aus iCloud Drive, OneDrive, Google Drive oder DOI einfügen.</span>
        </div>
        <div class="field">
          <label class="field-label" for="mat-tags">Schlagworte (mit Komma trennen)</label>
          <input class="input" id="mat-tags" name="tags" type="text"
            placeholder="z. B. klausurrelevant, apa7, formeln"
            value="${utils.escapeHtml(Array.isArray(mat.tags) ? mat.tags.join(', ') : '')}" />
        </div>
        <div class="field">
          <label class="field-label" for="mat-summary">Eigene Kurznotiz / Zusammenfassung</label>
          <textarea class="textarea" id="mat-summary" name="summary" placeholder="Wichtige Merksätze, Seitenzahlen oder offene Fragen …">${utils.escapeHtml(mat.summary || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `
      ${isEdit ? '<button type="button" class="btn btn-danger" id="mat-delete-btn" style="margin-right:auto;">Löschen</button>' : ''}
      <button type="button" class="btn btn-secondary" data-modal-close>Abbrechen</button>
      <button type="submit" form="material-form" class="btn btn-primary">Speichern</button>
    `,
    onMount: (root) => {
      const modSelect = root.querySelector('#mat-module');
      const unitSelect = root.querySelector('#mat-unit');
      modSelect?.addEventListener('change', () => {
        unitSelect.innerHTML = buildUnitOptions(modSelect.value, '');
      });

      root.querySelector('#material-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('title') || '').trim();
        if (!title) {
          ctx.toast('Bitte einen Titel eingeben.', 'error');
          return;
        }
        const rawUrl = String(fd.get('url') || '').trim();
        if (rawUrl && !utils.safeUrl(rawUrl)) {
          ctx.toast('Bitte eine gültige http(s)-Adresse eingeben.', 'error');
          return;
        }
        const tags = String(fd.get('tags') || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

        const record = {
          id: isEdit ? mat.id : db.generateId('mat'),
          moduleId: String(fd.get('moduleId')),
          unitId: String(fd.get('unitId') || '') || null,
          title,
          type: String(fd.get('type') || 'script'),
          url: rawUrl,
          tags,
          summary: String(fd.get('summary') || '').trim(),
          status: String(fd.get('status') || 'open')
        };

        await db.put(db.STORES.MATERIALS, record);
        ctx.closeModal('saved');
        ctx.toast(isEdit ? 'Unterlage aktualisiert.' : 'Unterlage gespeichert.', 'success');
        await ctx.rerender();
      });

      root.querySelector('#mat-delete-btn')?.addEventListener('click', async () => {
        const ok = await ctx.confirm({
          title: 'Unterlage löschen?',
          message: `Soll „${mat.title}“ wirklich entfernt werden?`,
          confirmLabel: 'Löschen',
          danger: true
        });
        if (!ok) return;
        await db.remove(db.STORES.MATERIALS, mat.id);
        ctx.toast('Unterlage gelöscht.', 'info');
        await ctx.rerender();
      });
    }
  });
}
