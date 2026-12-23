/**
 * UniplanerAnna V1.1 – Planungs- & Verteilungslogik (Scheduler)
 * Reine Logik ohne DOM-Abhängigkeit, vollständig zeitzonenstabil (UTC-Datumsrechnung).
 */

export const DIFFICULTY_FACTORS = Object.freeze({
  1: 1.0,
  2: 1.2,
  3: 1.4
});

const REVIEW_EST_MINUTES = 15;
const MAX_HORIZON_DAYS = 365;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseYmd(ymd) {
  if (!ymd || typeof ymd !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatYmd(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function addDays(ymd, days) {
  const ms = parseYmd(ymd);
  if (ms === null) return '';
  return formatYmd(ms + days * 86400000);
}

function diffDays(fromYmd, toYmd) {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86400000);
}

function getWeekday(ymd) {
  const ms = parseYmd(ymd);
  if (ms === null) return 1;
  return new Date(ms).getUTCDay(); // 0 = So .. 6 = Sa
}

/**
 * Gewichtete Minuten inkl. Schwierigkeitsfaktor (für realistische Tageslast).
 */
export function getEffectiveMinutes(unit) {
  const base = Math.max(10, Number(unit?.estMinutes) || 60);
  const factor = DIFFICULTY_FACTORS[Number(unit?.difficulty)] ?? 1.2;
  return Math.round(base * factor);
}

function getBufferForType(type, settings) {
  const examBuf = Math.max(0, Number(settings?.bufferDaysExam ?? 5));
  const paperBuf = Math.max(0, Number(settings?.bufferDaysPaper ?? 3));
  if (type === 'paper' || type === 'presentation' || type === 'portfolio') return paperBuf;
  if (type === 'assignment') return Math.min(1, paperBuf);
  return examBuf;
}

/**
 * Ermittelt je Modul die wichtigste Frist (offene Abgabe oder Modul-Prüfungstermin).
 * Bevorzugt anstehende Fristen ab heute; bereits vergangene Fristen werden markiert.
 */
export function getModuleDeadlineMap(modules, deadlines, todayYmd) {
  const map = new Map();
  const candidatesByMod = new Map();

  const pushCandidate = (moduleId, date, type, label, isCompletedMod = false) => {
    if (!moduleId || !parseYmd(date)) return;
    if (!candidatesByMod.has(moduleId)) candidatesByMod.set(moduleId, []);
    candidatesByMod.get(moduleId).push({ date, type: type || 'exam', label: label || '', isCompletedMod });
  };

  (modules || []).forEach((mod) => {
    if (mod.examDate && mod.status !== 'completed') {
      pushCandidate(mod.id, mod.examDate, mod.examType || 'exam', mod.name, false);
    }
  });

  (deadlines || []).forEach((dl) => {
    if (dl.status !== 'done' && dl.dueDate) {
      pushCandidate(dl.moduleId, dl.dueDate, dl.type || 'assignment', dl.title, false);
    }
  });

  (modules || []).forEach((mod) => {
    const list = candidatesByMod.get(mod.id) || [];
    if (list.length === 0) {
      map.set(mod.id, {
        date: null,
        type: mod.examType || 'exam',
        label: '',
        isPast: false,
        isCompleted: mod.status === 'completed'
      });
      return;
    }

    const upcoming = list.filter((c) => c.date >= todayYmd).sort((a, b) => a.date.localeCompare(b.date));
    if (upcoming.length > 0) {
      map.set(mod.id, { ...upcoming[0], isPast: false, isCompleted: mod.status === 'completed' });
    } else {
      const past = [...list].sort((a, b) => b.date.localeCompare(a.date));
      map.set(mod.id, { ...past[0], isPast: true, isCompleted: mod.status === 'completed' });
    }
  });

  return map;
}

function buildDaySlots(startDate, endDate, settings, fixedUnits, reviewUnits) {
  const weekly = settings?.weeklyMinutes || {};
  const totalDays = Math.max(0, diffDays(startDate, endDate) ?? 0);
  const clampedDays = Math.min(totalDays, MAX_HORIZON_DAYS);

  const slots = [];
  const slotMap = new Map();

  for (let i = 0; i <= clampedDays; i += 1) {
    const date = addDays(startDate, i);
    const weekday = getWeekday(date);
    const capacity = Math.max(0, Number(weekly[weekday]) || 0);
    const slot = {
      date,
      index: i,
      weekday,
      capacity,
      fixedUnits: [],
      fixedMinutes: 0,
      fixedRawMinutes: 0,
      reviewCount: 0,
      reviewMinutes: 0,
      assignedUnits: [],
      assignedMinutes: 0,
      assignedRawMinutes: 0,
      moduleIds: new Set()
    };
    slots.push(slot);
    slotMap.set(date, slot);
  }

  (fixedUnits || []).forEach((u) => {
    const slot = u.targetDate ? slotMap.get(u.targetDate) : null;
    if (!slot) return;
    const eff = getEffectiveMinutes(u);
    const raw = Math.max(10, Number(u.estMinutes) || 60);
    slot.fixedUnits.push(u);
    slot.fixedMinutes += eff;
    slot.fixedRawMinutes += raw;
    if (u.moduleId) slot.moduleIds.add(u.moduleId);
  });

  (reviewUnits || []).forEach((u) => {
    const slot = u.nextReviewDate ? slotMap.get(u.nextReviewDate) : null;
    if (!slot) return;
    slot.reviewCount += 1;
    slot.reviewMinutes += REVIEW_EST_MINUTES;
    if (u.moduleId) slot.moduleIds.add(u.moduleId);
  });

  return { slots, slotMap };
}

function getSlotUsedMinutes(slot) {
  return slot.fixedMinutes + slot.reviewMinutes + slot.assignedMinutes;
}

/**
 * Wählt den ausgewogensten Tag aus `eligibleSlots` ohne einen Tag zu überladen.
 */
function pickBestSlot(eligibleSlots, unit, maxModulesPerDay) {
  const effMin = getEffectiveMinutes(unit);
  const workingSlots = eligibleSlots.filter((s) => s.capacity > 0);
  const pool = workingSlots.length > 0 ? workingSlots : eligibleSlots;

  const fitting = pool.filter((s) => s.capacity > 0 && getSlotUsedMinutes(s) + effMin <= s.capacity);

  const scoreSlot = (slot, isFit) => {
    const usedAfter = getSlotUsedMinutes(slot) + effMin;
    const ratioAfter = slot.capacity > 0 ? usedAfter / slot.capacity : usedAfter / 60;
    const hasSameMod = unit.moduleId && slot.moduleIds.has(unit.moduleId);
    const distinctAfter = slot.moduleIds.size + (hasSameMod ? 0 : 1);
    const exceedsModCap = distinctAfter > maxModulesPerDay;

    let score = ratioAfter;
    if (exceedsModCap) score += isFit ? 0.28 : 0.18;
    // Leichtes Vorziehen früherer Tage bei gleicher Auslastung, ohne Tag 1 vollzustopfen
    score += slot.index * 0.025;
    if (hasSameMod && !exceedsModCap) score -= 0.04;
    return score;
  };

  const candidates = fitting.length > 0 ? fitting : pool;
  let best = candidates[0];
  let bestScore = scoreSlot(best, fitting.length > 0);

  for (let i = 1; i < candidates.length; i += 1) {
    const sc = scoreSlot(candidates[i], fitting.length > 0);
    if (sc < bestScore) {
      best = candidates[i];
      bestScore = sc;
    }
  }

  return best;
}

function commitToSlot(slot, unit, meta = {}) {
  const eff = getEffectiveMinutes(unit);
  const raw = Math.max(10, Number(unit.estMinutes) || 60);
  slot.assignedUnits.push({ unit, effMinutes: eff, rawMinutes: raw, ...meta });
  slot.assignedMinutes += eff;
  slot.assignedRawMinutes += raw;
  if (unit.moduleId) slot.moduleIds.add(unit.moduleId);
}

function compareUnitsByUrgency(a, b, deadlineMap) {
  const dlA = deadlineMap.get(a.moduleId);
  const dlB = deadlineMap.get(b.moduleId);

  const tier = (dl) => {
    if (!dl || dl.isCompleted) return 3;
    if (dl.date && !dl.isPast) return 0; // Aktive zukünftige Frist zuerst
    if (dl.date && dl.isPast) return 1;  // Überschrittene Frist bei aktivem Modul
    return 2;                            // Aktives Modul ohne Frist
  };

  const tA = tier(dlA);
  const tB = tier(dlB);
  if (tA !== tB) return tA - tB;

  if (dlA?.date && dlB?.date && dlA.date !== dlB.date) {
    return dlA.date.localeCompare(dlB.date);
  }

  const diffDiff = (Number(b.difficulty) || 2) - (Number(a.difficulty) || 2);
  if (diffDiff !== 0) return diffDiff;

  const minDiff = getEffectiveMinutes(b) - getEffectiveMinutes(a);
  if (minDiff !== 0) return minDiff;

  return (a.targetDate || '9999').localeCompare(b.targetDate || '9999');
}

/**
 * Teilt ALLE überfälligen offenen Lernpakete auf die kommenden 7 Tage auf.
 * Bereits geplante Aufgaben in diesen 7 Tagen bleiben unverändert (fix).
 */
export function planOverdueSpread({
  studyUnits,
  modules,
  deadlines,
  settings,
  todayYmd,
  startOffsetDays = 0,
  windowDays = 7
}) {
  const startDate = addDays(todayYmd, startOffsetDays);
  const endDate = addDays(startDate, windowDays - 1);
  const maxModulesPerDay = Math.max(1, Number(settings?.maxModulesPerDay ?? 2));
  const deadlineMap = getModuleDeadlineMap(modules, deadlines, todayYmd);

  const overdueUnits = (studyUnits || []).filter(
    (u) => u.status !== 'done' && u.targetDate && u.targetDate < todayYmd
  );

  // Bereits geplante Pakete im Zielzeitraum bleiben strikt unverändert
  const fixedUnits = (studyUnits || []).filter(
    (u) => u.status !== 'done' && u.targetDate && u.targetDate >= startDate && u.targetDate <= endDate
  );

  const reviewUnits = (studyUnits || []).filter(
    (u) => u.status === 'done' && u.nextReviewDate && u.nextReviewDate >= startDate && u.nextReviewDate <= endDate
  );

  const { slots } = buildDaySlots(startDate, endDate, settings, fixedUnits, reviewUnits);
  const sortedOverdue = [...overdueUnits].sort((a, b) => compareUnitsByUrgency(a, b, deadlineMap));

  const assignments = [];
  let deadlineWarnings = 0;

  sortedOverdue.forEach((unit) => {
    const dl = deadlineMap.get(unit.moduleId);
    let eligible = slots;
    let deadlinePast = Boolean(dl?.isPast && !dl?.isCompleted);
    let deadlineTight = false;

    if (dl?.date && !dl.isPast && !dl.isCompleted) {
      const buffer = getBufferForType(dl.type, settings);
      const preferredEnd = addDays(dl.date, -buffer);
      const beforeBuffer = slots.filter((s) => s.date <= preferredEnd);
      const beforeDeadline = slots.filter((s) => s.date <= dl.date);

      if (beforeBuffer.length > 0 && beforeBuffer.some((s) => s.capacity > 0)) {
        // Nur vor Puffer bleiben, wenn noch Kapazität frei ist; sonst bis zur Frist ausdehnen
        const fitsBeforeBuffer = beforeBuffer.some(
          (s) => s.capacity > 0 && getSlotUsedMinutes(s) + getEffectiveMinutes(unit) <= s.capacity
        );
        eligible = fitsBeforeBuffer ? beforeBuffer : beforeDeadline.length > 0 ? beforeDeadline : slots;
        if (!fitsBeforeBuffer && beforeDeadline.length > 0) deadlineTight = true;
      } else if (beforeDeadline.length > 0) {
        eligible = beforeDeadline;
        deadlineTight = true;
      } else if (dl.date < startDate) {
        deadlinePast = true;
      }
    }

    if (deadlinePast || deadlineTight) deadlineWarnings += 1;

    const chosen = pickBestSlot(eligible, unit, maxModulesPerDay);
    commitToSlot(chosen, unit, { deadlineDate: dl?.date || null, deadlinePast, deadlineTight });
    assignments.push({
      unitId: unit.id,
      oldDate: unit.targetDate,
      newDate: chosen.date,
      deadlinePast,
      deadlineTight
    });
  });

  const overBudgetDays = slots.filter(
    (s) => s.assignedUnits.length > 0 && (s.capacity === 0 || getSlotUsedMinutes(s) > s.capacity)
  ).length;

  return {
    startDate,
    endDate,
    days: slots,
    assignments,
    fixedCount: fixedUnits.length,
    totalOverdueCount: overdueUnits.length,
    totalOverdueRawMinutes: overdueUnits.reduce((sum, u) => sum + (Number(u.estMinutes) || 0), 0),
    totalOverdueEffMinutes: overdueUnits.reduce((sum, u) => sum + getEffectiveMinutes(u), 0),
    totalWindowCapacity: slots.reduce((sum, s) => sum + s.capacity, 0),
    totalWindowFreeAfterFixed: slots.reduce(
      (sum, s) => sum + Math.max(0, s.capacity - s.fixedMinutes - s.reviewMinutes),
      0
    ),
    overBudgetDays,
    deadlineWarnings
  };
}

/**
 * Automatische Rückwärtsplanung für offene Lernpakete gegen Modul-Fristen minus Puffer.
 * scope: 'unplanned' (nur ohne Termin & überfällig) | 'all' (alle offenen neu planen)
 */
export function planBackwardSchedule({
  studyUnits,
  modules,
  deadlines,
  settings,
  todayYmd,
  scope = 'unplanned'
}) {
  const maxModulesPerDay = Math.max(1, Number(settings?.maxModulesPerDay ?? 2));
  const deadlineMap = getModuleDeadlineMap(modules, deadlines, todayYmd);

  const openUnits = (studyUnits || []).filter((u) => u.status !== 'done');
  const toSchedule =
    scope === 'all'
      ? openUnits
      : openUnits.filter((u) => !u.targetDate || u.targetDate < todayYmd);
  const fixedUnits =
    scope === 'all'
      ? []
      : openUnits.filter((u) => Boolean(u.targetDate && u.targetDate >= todayYmd));

  // Sinnvollen Planungshorizont bestimmen
  let maxEndDate = addDays(todayYmd, 27);
  toSchedule.forEach((u) => {
    const dl = deadlineMap.get(u.moduleId);
    if (dl?.date && !dl.isPast && dl.date > maxEndDate) {
      maxEndDate = dl.date;
    }
  });
  fixedUnits.forEach((u) => {
    if (u.targetDate && u.targetDate > maxEndDate) {
      maxEndDate = u.targetDate;
    }
  });
  const hardMax = addDays(todayYmd, MAX_HORIZON_DAYS);
  if (maxEndDate > hardMax) maxEndDate = hardMax;

  const reviewUnits = (studyUnits || []).filter(
    (u) => u.status === 'done' && u.nextReviewDate && u.nextReviewDate >= todayYmd && u.nextReviewDate <= maxEndDate
  );

  const { slots } = buildDaySlots(todayYmd, maxEndDate, settings, fixedUnits, reviewUnits);
  const sorted = [...toSchedule].sort((a, b) => compareUnitsByUrgency(a, b, deadlineMap));

  const assignments = [];
  let deadlineWarnings = 0;

  sorted.forEach((unit) => {
    const dl = deadlineMap.get(unit.moduleId);
    let eligible = slots.filter((s) => s.date <= addDays(todayYmd, 27));
    if (eligible.length === 0) eligible = slots;

    let deadlinePast = Boolean(dl?.isPast && !dl?.isCompleted);
    let deadlineTight = false;

    if (dl?.date && !dl.isPast && !dl.isCompleted) {
      const buffer = getBufferForType(dl.type, settings);
      const latestBeforeBuffer = addDays(dl.date, -buffer);
      const bufferWindow = slots.filter((s) => s.date <= latestBeforeBuffer);
      const deadlineWindow = slots.filter((s) => s.date <= dl.date);

      if (bufferWindow.length > 0) {
        const fitsInBuffer = bufferWindow.some(
          (s) => s.capacity > 0 && getSlotUsedMinutes(s) + getEffectiveMinutes(unit) <= s.capacity
        );
        if (fitsInBuffer) {
          eligible = bufferWindow;
        } else {
          eligible = deadlineWindow.length > 0 ? deadlineWindow : bufferWindow;
          deadlineTight = true;
        }
      } else if (deadlineWindow.length > 0) {
        eligible = deadlineWindow;
        deadlineTight = true;
      } else {
        eligible = slots.slice(0, Math.min(7, slots.length));
        deadlinePast = true;
      }
    }

    if (deadlinePast || deadlineTight) deadlineWarnings += 1;

    const chosen = pickBestSlot(eligible, unit, maxModulesPerDay);
    commitToSlot(chosen, unit, { deadlineDate: dl?.date || null, deadlinePast, deadlineTight });
    assignments.push({
      unitId: unit.id,
      oldDate: unit.targetDate || null,
      newDate: chosen.date,
      deadlinePast,
      deadlineTight
    });
  });

  // Ehrliche Machbarkeits-Prüfung (Netto-Kapazität bis zur letzten aktiven Frist)
  const activeDeadlines = Array.from(deadlineMap.entries())
    .filter(([, dl]) => dl.date && !dl.isPast && !dl.isCompleted)
    .map(([moduleId, dl]) => {
      const buffer = getBufferForType(dl.type, settings);
      const cutoff = addDays(dl.date, -buffer);
      return {
        moduleId,
        deadlineDate: dl.date,
        cutoffDate: cutoff >= todayYmd ? cutoff : dl.date,
        type: dl.type,
        label: dl.label,
        bufferDays: buffer
      };
    })
    .sort((a, b) => a.cutoffDate.localeCompare(b.cutoffDate));

  let totalRequiredEff = 0;
  let totalAvailableEff = 0;
  const feasibilityItems = [];

  if (activeDeadlines.length > 0) {
    const furthestCutoff = activeDeadlines[activeDeadlines.length - 1].cutoffDate;
    const windowSlots = slots.filter((s) => s.date <= furthestCutoff);
    totalAvailableEff = windowSlots.reduce(
      (sum, s) => sum + Math.max(0, s.capacity - s.reviewMinutes),
      0
    );

    const openWithActiveDl = openUnits.filter((u) => {
      const dl = deadlineMap.get(u.moduleId);
      return dl?.date && !dl.isPast && !dl.isCompleted;
    });
    totalRequiredEff = openWithActiveDl.reduce((sum, u) => sum + getEffectiveMinutes(u), 0);

    activeDeadlines.forEach((entry) => {
      const modUnits = openUnits.filter((u) => u.moduleId === entry.moduleId);
      const modEff = modUnits.reduce((sum, u) => sum + getEffectiveMinutes(u), 0);
      const cumulativeReq = openWithActiveDl
        .filter((u) => {
          const dl = deadlineMap.get(u.moduleId);
          const buf = getBufferForType(dl.type, settings);
          const cut = addDays(dl.date, -buf);
          return (cut >= todayYmd ? cut : dl.date) <= entry.cutoffDate;
        })
        .reduce((sum, u) => sum + getEffectiveMinutes(u), 0);
      const cumulativeCap = slots
        .filter((s) => s.date <= entry.cutoffDate)
        .reduce((sum, s) => sum + Math.max(0, s.capacity - s.reviewMinutes), 0);
      const daysUntilCutoff = Math.max(1, (diffDays(todayYmd, entry.cutoffDate) ?? 0) + 1);
      const deficit = Math.max(0, cumulativeReq - cumulativeCap);

      if (modUnits.length > 0) {
        feasibilityItems.push({
          ...entry,
          unitCount: modUnits.length,
          requiredEffMinutes: modEff,
          deficitMinutes: deficit,
          extraMinutesPerDay: deficit > 0 ? Math.ceil(deficit / daysUntilCutoff / 5) * 5 : 0
        });
      }
    });
  }

  const shortfallMinutes = Math.max(0, totalRequiredEff - totalAvailableEff);
  const activeDays = slots.filter((s) => s.assignedUnits.length > 0 || s.fixedUnits.length > 0);
  const overBudgetDays = slots.filter(
    (s) => s.assignedUnits.length > 0 && (s.capacity === 0 || getSlotUsedMinutes(s) > s.capacity)
  ).length;

  return {
    scope,
    days: activeDays,
    assignments,
    changedCount: assignments.filter((a) => a.oldDate !== a.newDate).length,
    unchangedCount: fixedUnits.length,
    deadlineWarnings,
    overBudgetDays,
    feasibility: {
      totalRequiredEff,
      totalAvailableEff,
      shortfallMinutes,
      items: feasibilityItems
    }
  };
}

/**
 * Überträgt Zuweisungen auf die Original-Datensätze (nur wirklich geänderte Einträge).
 */
export function buildUpdatedUnitRecords(allUnits, assignments) {
  const byId = new Map((allUnits || []).map((u) => [u.id, u]));
  const nowIso = new Date().toISOString();
  const updated = [];

  (assignments || []).forEach((a) => {
    const orig = byId.get(a.unitId);
    if (!orig) return;
    if ((orig.targetDate || null) === (a.newDate || null)) return;
    updated.push({
      ...orig,
      targetDate: a.newDate || null,
      updatedAt: nowIso
    });
  });

  return updated;
}
