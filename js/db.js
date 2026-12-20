/**
 * UniPlaner Anna V1.0 – IndexedDB-Speicherschicht
 * 6 normalisierte Object-Stores inkl. Schema-Migration und JSON-Backup.
 */

export const DB_NAME = 'uniplaner-anna-db';
export const SCHEMA_VERSION = 1;

export const STORES = Object.freeze({
  SEMESTERS: 'semesters',
  MODULES: 'modules',
  DEADLINES: 'deadlines',
  STUDY_UNITS: 'studyUnits',
  MATERIALS: 'materials',
  SETTINGS: 'settings'
});

const ALL_STORES = Object.values(STORES);

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system', // 'system' | 'light' | 'dark'
  // Verfügbare Lernminuten je Wochentag (0 = So, 1 = Mo ... 6 = Sa)
  weeklyMinutes: {
    0: 0,
    1: 90,
    2: 90,
    3: 90,
    4: 90,
    5: 90,
    6: 240
  },
  bufferDaysExam: 5,
  bufferDaysPaper: 3,
  reviewIntervals: [2, 7, 21],
  maxModulesPerDay: 2,
  lastBackupAt: null
});

let dbPromise = null;

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB-Anfrage fehlgeschlagen'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('IndexedDB-Transaktion abgebrochen'));
    tx.onerror = () => reject(tx.error || new Error('IndexedDB-Transaktionsfehler'));
  });
}

export function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

/**
 * Öffnet die Datenbank (Singleton) und legt Stores/Indizes an.
 */
export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, SCHEMA_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      const oldVersion = event.oldVersion;

      if (oldVersion < 1) {
        // Keine Boolean-Indizes (Safari/IDB-Kompatibilität)
        const semesters = db.createObjectStore(STORES.SEMESTERS, { keyPath: 'id' });
        semesters.createIndex('startDate', 'startDate', { unique: false });

        const modules = db.createObjectStore(STORES.MODULES, { keyPath: 'id' });
        modules.createIndex('semesterId', 'semesterId', { unique: false });
        modules.createIndex('status', 'status', { unique: false });
        modules.createIndex('examDate', 'examDate', { unique: false });

        const deadlines = db.createObjectStore(STORES.DEADLINES, { keyPath: 'id' });
        deadlines.createIndex('moduleId', 'moduleId', { unique: false });
        deadlines.createIndex('dueDate', 'dueDate', { unique: false });
        deadlines.createIndex('status', 'status', { unique: false });

        const studyUnits = db.createObjectStore(STORES.STUDY_UNITS, { keyPath: 'id' });
        studyUnits.createIndex('moduleId', 'moduleId', { unique: false });
        studyUnits.createIndex('targetDate', 'targetDate', { unique: false });
        studyUnits.createIndex('status', 'status', { unique: false });
        studyUnits.createIndex('nextReviewDate', 'nextReviewDate', { unique: false });

        const materials = db.createObjectStore(STORES.MATERIALS, { keyPath: 'id' });
        materials.createIndex('moduleId', 'moduleId', { unique: false });
        materials.createIndex('unitId', 'unitId', { unique: false });
        materials.createIndex('type', 'type', { unique: false });
        materials.createIndex('status', 'status', { unique: false });

        db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Datenbank konnte nicht geöffnet werden'));
    };

    request.onblocked = () => {
      console.warn('[DB] Upgrade blockiert – bitte andere Tabs der App schließen.');
    };
  });

  return dbPromise;
}

/**
 * Fordert dauerhafte Browser-Speicherung an (wichtig für iPadOS).
 */
export async function requestPersistentStorage() {
  if (!navigator.storage) {
    return { supported: false, persisted: false, usage: null, quota: null };
  }

  let persisted = false;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && typeof navigator.storage.persist === 'function') {
      persisted = await navigator.storage.persist();
    }
  } catch {
    persisted = false;
  }

  let usage = null;
  let quota = null;
  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      usage = typeof est.usage === 'number' ? est.usage : null;
      quota = typeof est.quota === 'number' ? est.quota : null;
    }
  } catch {
    // Schätzung optional
  }

  return { supported: true, persisted, usage, quota };
}

/* ---------- Basis-CRUD ---------- */

export async function getAll(storeName) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  const data = await reqToPromise(tx.objectStore(storeName).getAll());
  return Array.isArray(data) ? data : [];
}

export async function getById(storeName, id) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  const record = await reqToPromise(tx.objectStore(storeName).get(id));
  return record ?? null;
}

export async function getByIndex(storeName, indexName, value) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  const index = tx.objectStore(storeName).index(indexName);
  const data = await reqToPromise(index.getAll(value));
  return Array.isArray(data) ? data : [];
}

export async function put(storeName, record) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  const payload =
    storeName === STORES.SETTINGS
      ? record
      : { ...record, updatedAt: new Date().toISOString() };
  await reqToPromise(tx.objectStore(storeName).put(payload));
  await txDone(tx);
  return payload;
}

export async function putMany(storeName, records) {
  if (!Array.isArray(records) || records.length === 0) return [];
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  const now = new Date().toISOString();

  const saved = records.map((rec) =>
    storeName === STORES.SETTINGS ? rec : { ...rec, updatedAt: rec.updatedAt || now }
  );
  saved.forEach((rec) => store.put(rec));

  await txDone(tx);
  return saved;
}

export async function remove(storeName, id) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  await reqToPromise(tx.objectStore(storeName).delete(id));
  await txDone(tx);
}

export async function clearStore(storeName) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  await reqToPromise(tx.objectStore(storeName).clear());
  await txDone(tx);
}

/* ---------- Domain-Helper ---------- */

export async function getAllSettings() {
  const rows = await getAll(STORES.SETTINGS);
  const merged = { ...DEFAULT_SETTINGS };
  rows.forEach((row) => {
    if (row && typeof row.key === 'string') {
      merged[row.key] = row.value;
    }
  });
  return merged;
}

export async function getSetting(key, fallback = undefined) {
  const row = await getById(STORES.SETTINGS, key);
  if (row) return row.value;
  if (fallback !== undefined) return fallback;
  return DEFAULT_SETTINGS[key];
}

export async function setSetting(key, value) {
  return put(STORES.SETTINGS, {
    key,
    value,
    updatedAt: new Date().toISOString()
  });
}

/**
 * Löscht ein Modul samt zugehöriger Abgaben, Lernpakete und Unterlagen atomar.
 */
export async function deleteModuleCascade(moduleId) {
  const db = await openDB();
  const tx = db.transaction(
    [STORES.MODULES, STORES.DEADLINES, STORES.STUDY_UNITS, STORES.MATERIALS],
    'readwrite'
  );

  const deleteByModule = async (storeName) => {
    const index = tx.objectStore(storeName).index('moduleId');
    const keys = await reqToPromise(index.getAllKeys(moduleId));
    keys.forEach((key) => tx.objectStore(storeName).delete(key));
  };

  tx.objectStore(STORES.MODULES).delete(moduleId);
  await Promise.all([
    deleteByModule(STORES.DEADLINES),
    deleteByModule(STORES.STUDY_UNITS),
    deleteByModule(STORES.MATERIALS)
  ]);

  await txDone(tx);
}

/**
 * Löscht ein Semester samt aller enthaltenen Module und verknüpften Einträge atomar.
 */
export async function deleteSemesterCascade(semesterId) {
  const db = await openDB();
  const tx = db.transaction(
    [STORES.SEMESTERS, STORES.MODULES, STORES.DEADLINES, STORES.STUDY_UNITS, STORES.MATERIALS],
    'readwrite'
  );

  const modIndex = tx.objectStore(STORES.MODULES).index('semesterId');
  const moduleIds = await reqToPromise(modIndex.getAllKeys(semesterId));

  for (const moduleId of moduleIds) {
    tx.objectStore(STORES.MODULES).delete(moduleId);
    for (const childStore of [STORES.DEADLINES, STORES.STUDY_UNITS, STORES.MATERIALS]) {
      const idx = tx.objectStore(childStore).index('moduleId');
      const keys = await reqToPromise(idx.getAllKeys(moduleId));
      keys.forEach((key) => tx.objectStore(childStore).delete(key));
    }
  }

  tx.objectStore(STORES.SEMESTERS).delete(semesterId);
  await txDone(tx);
}

/* ---------- Backup & Restore (JSON) ---------- */

export async function exportBackup() {
  const [semesters, modules, deadlines, studyUnits, materials, settings] =
    await Promise.all(ALL_STORES.map((name) => getAll(name)));

  const exportedAt = new Date().toISOString();
  await setSetting('lastBackupAt', exportedAt);

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    semesters,
    modules,
    deadlines,
    studyUnits,
    materials,
    settings
  };
}

export function validateBackup(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Datei enthält kein gültiges JSON-Objekt.'] };
  }

  if (typeof payload.schemaVersion !== 'number' || payload.schemaVersion < 1) {
    errors.push('Fehlende oder ungültige schemaVersion.');
  } else if (payload.schemaVersion > SCHEMA_VERSION) {
    errors.push(`Backup benötigt neuere App-Version (Schema ${payload.schemaVersion}).`);
  }

  for (const storeName of ALL_STORES) {
    if (!(storeName in payload)) continue;
    const list = payload[storeName];
    if (!Array.isArray(list)) {
      errors.push(`Bereich „${storeName}“ muss ein Array sein.`);
      continue;
    }
    const keyField = storeName === STORES.SETTINGS ? 'key' : 'id';
    const hasInvalidKey = list.some(
      (item) => !item || typeof item !== 'object' || typeof item[keyField] !== 'string' || !item[keyField]
    );
    if (hasInvalidKey) {
      errors.push(`Mindestens ein Eintrag in „${storeName}“ hat keinen gültigen Schlüssel („${keyField}“).`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Importiert ein JSON-Backup in einer einzigen atomaren Transaktion.
 * mode: 'replace' überschreibt alle Stores, 'merge' ergänzt/aktualisiert nach ID.
 */
export async function importBackup(payload, { mode = 'replace' } = {}) {
  const check = validateBackup(payload);
  if (!check.valid) {
    throw new Error(check.errors.join(' '));
  }

  const db = await openDB();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  let importedCount = 0;

  for (const storeName of ALL_STORES) {
    const store = tx.objectStore(storeName);
    if (mode === 'replace') {
      store.clear();
    }
    const list = Array.isArray(payload[storeName]) ? payload[storeName] : [];
    list.forEach((record) => {
      store.put(record);
      importedCount += 1;
    });
  }

  tx.objectStore(STORES.SETTINGS).put({
    key: 'lastBackupAt',
    value: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  await txDone(tx);
  return { importedCount, mode };
}

export async function resetAllData() {
  const db = await openDB();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  ALL_STORES.forEach((name) => tx.objectStore(name).clear());
  await txDone(tx);
}

export async function getStorageStats() {
  const counts = {};
  const results = await Promise.all(
    ALL_STORES.map(async (name) => [name, (await getAll(name)).length])
  );
  results.forEach(([name, count]) => {
    counts[name] = count;
  });

  const storage = await requestPersistentStorage();
  return { counts, storage };
}
