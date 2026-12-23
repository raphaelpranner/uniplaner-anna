/**
 * UniplanerAnna V1.1 – Apple-Kalender-Export (.ics / RFC 5545)
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseYmd(ymd) {
  if (!ymd || typeof ymd !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function toIcsDate(ymd) {
  return String(ymd).replace(/-/g, '');
}

function nextIcsDate(ymd) {
  const ms = parseYmd(ymd);
  if (ms === null) return '';
  const d = new Date(ms + 86400000);
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
}

function toIcsTimestamp(date = new Date()) {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Zeilen gemäß RFC 5545 byte-sicher auf max. 75 UTF-8-Oktette falten.
 */
function foldLine(line) {
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  if (!encoder) {
    const out = [];
    for (let i = 0; i < line.length; i += 70) {
      out.push(i === 0 ? line.slice(i, i + 70) : ` ${line.slice(i, i + 70)}`);
    }
    return out.join('\r\n');
  }

  const maxBytes = 75;
  if (encoder.encode(line).length <= maxBytes) return line;

  const parts = [];
  let current = '';
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    const limit = parts.length === 0 ? maxBytes : maxBytes - 1;
    if (currentBytes + chBytes > limit && current.length > 0) {
      parts.push(parts.length === 0 ? current : ` ${current}`);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  if (current.length > 0) {
    parts.push(parts.length === 0 ? current : ` ${current}`);
  }

  return parts.join('\r\n');
}

function buildAlarmLines(daysBefore, summaryText) {
  const days = Math.max(0, Math.round(Number(daysBefore) || 0));
  if (days === 0) return [];
  return [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summaryText)}`,
    `TRIGGER:-P${days}D`,
    'END:VALARM'
  ];
}

function pushAllDayEvent(lines, { uid, dtstamp, dateYmd, summary, description, category, reminderDays }) {
  const start = toIcsDate(dateYmd);
  const end = nextIcsDate(dateYmd);
  if (!start || !end) return;

  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${uid}`);
  lines.push(`DTSTAMP:${dtstamp}`);
  lines.push(`DTSTART;VALUE=DATE:${start}`);
  lines.push(`DTEND;VALUE=DATE:${end}`);
  lines.push(`SUMMARY:${escapeIcsText(summary)}`);
  if (description) {
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  }
  if (category) {
    lines.push(`CATEGORIES:${escapeIcsText(category)}`);
  }
  lines.push('TRANSP:TRANSPARENT');

  (reminderDays || []).forEach((d) => {
    lines.push(...buildAlarmLines(d, summary));
  });

  lines.push('END:VEVENT');
}

/**
 * Erzeugt die komplette .ics-Datei aus Fristen, Prüfungen und optional Lernpaketen.
 */
export function buildCalendarIcs({
  modules = [],
  deadlines = [],
  studyUnits = [],
  todayYmd,
  onlyOpenAndFuture = true,
  includeStudyUnits = false,
  reminderDays = [7, 1],
  examTypes = {},
  deadlineTypes = {}
}) {
  const modMap = new Map(modules.map((m) => [m.id, m]));
  const dtstamp = toIcsTimestamp();
  const coveredKeys = new Set();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//UniplanerAnna//Studienplaner 1.1//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:UniplanerAnna'
  ];

  let eventCount = 0;

  // 1) Abgaben & Prüfungstermine aus deadlines
  deadlines.forEach((dl) => {
    if (!dl.dueDate || parseYmd(dl.dueDate) === null) return;
    if (onlyOpenAndFuture && (dl.status === 'done' || (todayYmd && dl.dueDate < todayYmd))) return;

    const mod = modMap.get(dl.moduleId);
    const modTag = mod?.code ? `[${mod.code}] ` : '';
    const typeLabel = deadlineTypes[dl.type] || 'Frist';
    const descParts = [];
    if (mod) descParts.push(`Modul: ${mod.code ? `${mod.code} – ` : ''}${mod.name}`);
    descParts.push(`Typ: ${typeLabel}`);
    if (Number(dl.weightPercent) > 0) descParts.push(`Gewichtung: ${dl.weightPercent} %`);
    descParts.push('Erstellt mit UniplanerAnna');

    coveredKeys.add(`${dl.moduleId}|${dl.dueDate}`);
    pushAllDayEvent(lines, {
      uid: `uniplaner-anna-dl-${dl.id}@local`,
      dtstamp,
      dateYmd: dl.dueDate,
      summary: `${modTag}${dl.title}`,
      description: descParts.join('\n'),
      category: typeLabel,
      reminderDays
    });
    eventCount += 1;
  });

  // 2) Prüfungstermine direkt auf den Modulen (ohne Dubletten zu deadlines)
  modules.forEach((mod) => {
    if (!mod.examDate || parseYmd(mod.examDate) === null) return;
    if (onlyOpenAndFuture && (mod.status === 'completed' || (todayYmd && mod.examDate < todayYmd))) return;
    const key = `${mod.id}|${mod.examDate}`;
    if (coveredKeys.has(key)) return;

    const typeLabel = examTypes[mod.examType] || 'Prüfung';
    const modTag = mod.code ? `[${mod.code}] ` : '';
    const descParts = [
      `Modul: ${mod.code ? `${mod.code} – ` : ''}${mod.name}`,
      `Prüfungsform: ${typeLabel}`
    ];
    if (mod.ects) descParts.push(`ECTS: ${mod.ects}`);
    descParts.push('Erstellt mit UniplanerAnna');

    pushAllDayEvent(lines, {
      uid: `uniplaner-anna-mod-${mod.id}@local`,
      dtstamp,
      dateYmd: mod.examDate,
      summary: `${modTag}${typeLabel}: ${mod.name}`,
      description: descParts.join('\n'),
      category: typeLabel,
      reminderDays
    });
    eventCount += 1;
  });

  // 3) Optional: geplante Lernpakete (mit kompakter 1-Tag-Erinnerung falls Erinnerungen aktiv)
  if (includeStudyUnits) {
    const unitReminder = reminderDays.length > 0 ? [Math.min(...reminderDays)] : [];
    studyUnits.forEach((u) => {
      if (!u.targetDate || parseYmd(u.targetDate) === null) return;
      if (onlyOpenAndFuture && (u.status === 'done' || (todayYmd && u.targetDate < todayYmd))) return;

      const mod = modMap.get(u.moduleId);
      const modTag = mod?.code ? `[${mod.code}] ` : '';
      const descParts = [];
      if (mod) descParts.push(`Modul: ${mod.code ? `${mod.code} – ` : ''}${mod.name}`);
      descParts.push(`Kategorie: ${u.category || 'Lernpaket'}`);
      descParts.push(`Dauer: ca. ${u.estMinutes || 60} min`);
      descParts.push('Erstellt mit UniplanerAnna');

      pushAllDayEvent(lines, {
        uid: `uniplaner-anna-unit-${u.id}@local`,
        dtstamp,
        dateYmd: u.targetDate,
        summary: `${modTag}Lernen: ${u.title}`,
        description: descParts.join('\n'),
        category: 'Lernpaket',
        reminderDays: unitReminder
      });
      eventCount += 1;
    });
  }

  lines.push('END:VCALENDAR');

  const icsContent = lines.map(foldLine).join('\r\n') + '\r\n';
  const filename = `uniplaner-anna-termine-${todayYmd || 'export'}.ics`;

  return { icsContent, eventCount, filename };
}

export function downloadIcsFile(icsContent, filename = 'uniplaner-anna-termine.ics') {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Großzügiges Zeitfenster für iPadOS Safari
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
