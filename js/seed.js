/**
 * UniplanerAnna V1.0 – Optionale Psychologie-Beispieldaten
 * Termine liegen dynamisch rund um das jeweilige Tagesdatum.
 */

import { DEFAULT_SETTINGS, SCHEMA_VERSION } from './db.js';

function addDaysUtc(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function buildSeedData(todayYmd) {
  const semId = 'sem_demo_1';
  const nowIso = new Date().toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso,
    semesters: [
      {
        id: semId,
        name: 'WS 2026/27 (Beispiel)',
        startDate: addDaysUtc(todayYmd, -60),
        endDate: addDaysUtc(todayYmd, 90),
        targetEcts: 30,
        isActive: true
      }
    ],
    modules: [
      {
        id: 'mod_demo_stat1',
        semesterId: semId,
        code: 'M02',
        name: 'Statistik & Forschungsmethoden I',
        ects: 6,
        examType: 'exam',
        examDate: addDaysUtc(todayYmd, 12),
        grade: null,
        color: '#0d9488',
        status: 'active'
      },
      {
        id: 'mod_demo_allg1',
        semesterId: semId,
        code: 'M01',
        name: 'Allgemeine Psychologie I',
        ects: 6,
        examType: 'exam',
        examDate: addDaysUtc(todayYmd, 28),
        grade: null,
        color: '#2563eb',
        status: 'active'
      },
      {
        id: 'mod_demo_entw',
        semesterId: semId,
        code: 'M04',
        name: 'Entwicklungspsychologie',
        ects: 6,
        examType: 'paper',
        examDate: addDaysUtc(todayYmd, 19),
        grade: null,
        color: '#d97706',
        status: 'active'
      },
      {
        id: 'mod_demo_bio',
        semesterId: semId,
        code: 'M03',
        name: 'Biologische Psychologie',
        ects: 6,
        examType: 'exam',
        examDate: addDaysUtc(todayYmd, 44),
        grade: null,
        color: '#4f46e5',
        status: 'planned'
      },
      {
        id: 'mod_demo_einf',
        semesterId: semId,
        code: 'M05',
        name: 'Wissenschaftliches Arbeiten (APA 7)',
        ects: 6,
        examType: 'portfolio',
        examDate: addDaysUtc(todayYmd, -10),
        grade: 1.3,
        color: '#059669',
        status: 'completed'
      }
    ],
    deadlines: [
      {
        id: 'dl_demo_1',
        moduleId: 'mod_demo_stat1',
        title: 'Übungsblatt 4 – Deskriptive & Inferenzstatistik',
        type: 'assignment',
        dueDate: addDaysUtc(todayYmd, 4),
        weightPercent: 0,
        status: 'open',
        checklist: []
      },
      {
        id: 'dl_demo_2',
        moduleId: 'mod_demo_stat1',
        title: 'Online-Klausur Statistik I',
        type: 'exam',
        dueDate: addDaysUtc(todayYmd, 12),
        weightPercent: 100,
        status: 'open',
        checklist: []
      },
      {
        id: 'dl_demo_3',
        moduleId: 'mod_demo_entw',
        title: 'Hausarbeit: Bindungstheorie nach Bowlby & Ainsworth',
        type: 'paper',
        dueDate: addDaysUtc(todayYmd, 19),
        weightPercent: 100,
        status: 'open',
        checklist: []
      },
      {
        id: 'dl_demo_4',
        moduleId: 'mod_demo_einf',
        title: 'Abgabe Reflexions-Portfolio',
        type: 'portfolio',
        dueDate: addDaysUtc(todayYmd, -10),
        weightPercent: 100,
        status: 'done',
        checklist: []
      }
    ],
    studyUnits: [
      {
        id: 'unit_demo_1',
        moduleId: 'mod_demo_stat1',
        title: 'Hypothesentests & Fehler 1./2. Art',
        category: 'Studienbrief',
        estMinutes: 90,
        difficulty: 3,
        targetDate: todayYmd,
        status: 'open',
        reviewStage: 0,
        nextReviewDate: null,
        completedAt: null
      },
      {
        id: 'unit_demo_2',
        moduleId: 'mod_demo_allg1',
        title: 'Arbeitsgedächtnis (Baddeley-Modell)',
        category: 'Zusammenfassung',
        estMinutes: 45,
        difficulty: 2,
        targetDate: todayYmd,
        status: 'open',
        reviewStage: 0,
        nextReviewDate: null,
        completedAt: null
      },
      {
        id: 'unit_demo_3',
        moduleId: 'mod_demo_entw',
        title: 'Gliederung & APA-7-Literaturverzeichnis prüfen',
        category: 'Hausarbeit',
        estMinutes: 60,
        difficulty: 2,
        targetDate: addDaysUtc(todayYmd, -1),
        status: 'open',
        reviewStage: 0,
        nextReviewDate: null,
        completedAt: null
      },
      {
        id: 'unit_demo_4',
        moduleId: 'mod_demo_stat1',
        title: 'z-Verteilung & Konfidenzintervalle',
        category: 'Übung',
        estMinutes: 75,
        difficulty: 3,
        targetDate: addDaysUtc(todayYmd, -2),
        status: 'done',
        reviewStage: 0,
        nextReviewDate: todayYmd,
        completedAt: nowIso
      },
      {
        id: 'unit_demo_5',
        moduleId: 'mod_demo_stat1',
        title: 'Probeklausur unter Zeitdruck lösen',
        category: 'Probeklausur',
        estMinutes: 90,
        difficulty: 3,
        targetDate: addDaysUtc(todayYmd, 3),
        status: 'open',
        reviewStage: 0,
        nextReviewDate: null,
        completedAt: null
      },
      {
        id: 'unit_demo_6',
        moduleId: 'mod_demo_allg1',
        title: 'Wahrnehmung & Gestaltgesetze',
        category: 'Vorlesung / Video',
        estMinutes: 60,
        difficulty: 1,
        targetDate: addDaysUtc(todayYmd, 2),
        status: 'open',
        reviewStage: 0,
        nextReviewDate: null,
        completedAt: null
      },
      {
        id: 'unit_demo_7',
        moduleId: 'mod_demo_bio',
        title: 'Aufbau & Funktion des Neurons',
        category: 'Studienbrief',
        estMinutes: 90,
        difficulty: 2,
        targetDate: addDaysUtc(todayYmd, 9),
        status: 'open',
        reviewStage: 0,
        nextReviewDate: null,
        completedAt: null
      }
    ],
    materials: [
      {
        id: 'mat_demo_1',
        moduleId: 'mod_demo_stat1',
        unitId: 'unit_demo_1',
        title: 'Formelsammlung Statistik I (Beispiel-Link)',
        type: 'summary',
        url: 'https://www.icloud.com/iclouddrive/',
        tags: ['klausurrelevant', 'formeln'],
        summary: 'Einseitig vs. zweiseitig testen; Übersichtstabelle t-Test vs. z-Test auf Seite 2.',
        status: 'summarized',
        updatedAt: nowIso
      },
      {
        id: 'mat_demo_2',
        moduleId: 'mod_demo_entw',
        unitId: 'unit_demo_3',
        title: 'Studienbrief 3 – Bindung & frühe Kindheit',
        type: 'brief',
        url: 'https://www.icloud.com/iclouddrive/',
        tags: ['hausarbeit', 'apa7'],
        summary: 'Fremde-Situations-Test (Ainsworth) für Kapitel 2 der Hausarbeit zitieren.',
        status: 'read',
        updatedAt: nowIso
      },
      {
        id: 'mat_demo_3',
        moduleId: 'mod_demo_allg1',
        unitId: 'unit_demo_2',
        title: 'Vorlesungsfolien Gedächtnismodelle',
        type: 'slides',
        url: '',
        tags: ['gedächtnis', 'wiederholung'],
        summary: 'Unterschied phonologische Schleife vs. räumlich-visueller Notizblock merken.',
        status: 'open',
        updatedAt: nowIso
      }
    ],
    settings: [
      { key: 'theme', value: DEFAULT_SETTINGS.theme, updatedAt: nowIso },
      { key: 'weeklyMinutes', value: { ...DEFAULT_SETTINGS.weeklyMinutes }, updatedAt: nowIso },
      { key: 'bufferDaysExam', value: DEFAULT_SETTINGS.bufferDaysExam, updatedAt: nowIso },
      { key: 'bufferDaysPaper', value: DEFAULT_SETTINGS.bufferDaysPaper, updatedAt: nowIso },
      { key: 'reviewIntervals', value: [...DEFAULT_SETTINGS.reviewIntervals], updatedAt: nowIso },
      { key: 'maxModulesPerDay', value: DEFAULT_SETTINGS.maxModulesPerDay, updatedAt: nowIso },
      { key: 'lastBackupAt', value: null, updatedAt: nowIso }
    ]
  };
}
