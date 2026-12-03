import type { DeliveryChallan } from '../types/challan';
import type {
  ChecklistItem,
  ClientSite,
  DiagnosticReadings,
  EquipmentCategory,
  PartItem,
  ReportPhotoDraft,
  ReportStatus,
  ReportVoiceMemoDraft,
  ServiceReport,
  ServiceReportDraft,
  ServiceType,
} from '../types/hvac';

const DB_NAME = 'gromos-india-offline-db';
const DB_VERSION = 3;

const STORE_PENDING_QUEUE = 'pending_sync_queue';
const STORE_ACTIVE_DRAFT = 'active_draft';
const STORE_CACHED_REPORTS = 'cached_reports';
const STORE_CACHED_CLIENTS = 'cached_clients';
const STORE_CACHED_CHALLANS = 'cached_challans';
const STORE_REPORT_PHOTOS = 'report_photos';
const STORE_REPORT_VOICE_MEMOS = 'report_voice_memos';
const STORE_UNIT_LOCATIONS = 'unit_location_profiles';

export interface UnitLocationProfile {
  /** Normalized lowercase key derived from unitLocation */
  key: string;
  unitLocation: string;
  clientId: string;
  clientName: string;
  siteAddress: string;
  contactPerson: string;
  contactPhone: string;
  equipmentCategory: EquipmentCategory;
  equipmentBrand: string;
  equipmentModel: string;
  serialNumber: string;
  capacity: string;
  refrigerantType: string;
  serviceType: ServiceType;
  readings: DiagnosticReadings;
  checklist: ChecklistItem[];
  faultSummary: string;
  workPerformed: string;
  recommendations: string;
  partsUsed: PartItem[];
  lastReportNumber: string;
  lastServiceDate: string;
  updatedAt: string;
}

export interface PendingReportSyncItem {
  /** Local unique identifier for legacy offline-queued report saves */
  localId: string;
  /** Existing report ID if editing an existing report, else null */
  editingId: string | null;
  draft: ServiceReportDraft;
  targetStatus: ReportStatus;
  photos: ReportPhotoDraft[];
  voiceMemos?: ReportVoiceMemoDraft[];
  queuedAt: string;
  updatedAt: string;
  lastError?: string;
}

export interface ActiveBuilderDraftRecord {
  key: 'current';
  editingId: string | null;
  draft: ServiceReportDraft;
  photos: ReportPhotoDraft[];
  voiceMemos?: ReportVoiceMemoDraft[];
  savedAt: string;
}

interface StoredReportPhotosRecord {
  reportId: string;
  photos: ReportPhotoDraft[];
  updatedAt: string;
}

interface StoredReportVoiceMemosRecord {
  reportId: string;
  memos: ReportVoiceMemoDraft[];
  updatedAt: string;
}

export interface DeviceStorageEstimate {
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PENDING_QUEUE)) {
        db.createObjectStore(STORE_PENDING_QUEUE, { keyPath: 'localId' });
      }
      if (!db.objectStoreNames.contains(STORE_ACTIVE_DRAFT)) {
        db.createObjectStore(STORE_ACTIVE_DRAFT, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHED_REPORTS)) {
        db.createObjectStore(STORE_CACHED_REPORTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHED_CLIENTS)) {
        db.createObjectStore(STORE_CACHED_CLIENTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHED_CHALLANS)) {
        db.createObjectStore(STORE_CACHED_CHALLANS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_REPORT_PHOTOS)) {
        db.createObjectStore(STORE_REPORT_PHOTOS, { keyPath: 'reportId' });
      }
      if (!db.objectStoreNames.contains(STORE_REPORT_VOICE_MEMOS)) {
        db.createObjectStore(STORE_REPORT_VOICE_MEMOS, { keyPath: 'reportId' });
      }
      if (!db.objectStoreNames.contains(STORE_UNIT_LOCATIONS)) {
        db.createObjectStore(STORE_UNIT_LOCATIONS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function stripFirestoreTimestamps<T extends Record<string, unknown>>(obj: T): T {
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'createdAt' || k === 'updatedAt') continue;
    clone[k] = v;
  }
  return clone as T;
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('deadline-exceeded')
  );
}

export async function requestPersistentDeviceStorage(): Promise<DeviceStorageEstimate> {
  let persisted = false;
  let usageBytes = 0;
  let quotaBytes = 0;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
      if (!persisted && typeof navigator.storage.persist === 'function') {
        persisted = await navigator.storage.persist();
      }
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        usageBytes = est.usage ?? 0;
        quotaBytes = est.quota ?? 0;
      }
    }
  } catch {
    // Non-fatal in restricted browser contexts
  }
  return { persisted, usageBytes, quotaBytes };
}

// =========================================================================
// 1. LEGACY PENDING SYNC QUEUE (Used for seamless migration on startup)
// =========================================================================

export async function loadPendingSyncQueue(): Promise<PendingReportSyncItem[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<PendingReportSyncItem[]>((resolve) => {
      const tx = db.transaction(STORE_PENDING_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_PENDING_QUEUE).getAll();
      req.onsuccess = () => {
        const items = (req.result as PendingReportSyncItem[]) ?? [];
        items.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function upsertPendingSyncItem(item: PendingReportSyncItem): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PENDING_QUEUE, 'readwrite');
    tx.objectStore(STORE_PENDING_QUEUE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removePendingSyncItem(localId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_PENDING_QUEUE, 'readwrite');
      tx.objectStore(STORE_PENDING_QUEUE).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}

// =========================================================================
// 2. AUTO-SAVED IN-PROGRESS REPORT BUILDER DRAFT
// =========================================================================

export async function saveActiveBuilderDraft(
  editingId: string | null,
  draft: ServiceReportDraft,
  photos: ReportPhotoDraft[],
  voiceMemos: ReportVoiceMemoDraft[] = []
): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    const record: ActiveBuilderDraftRecord = {
      key: 'current',
      editingId,
      draft,
      photos,
      voiceMemos,
      savedAt: new Date().toISOString(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_ACTIVE_DRAFT, 'readwrite');
      tx.objectStore(STORE_ACTIVE_DRAFT).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal autosave failure
  }
}

export async function loadActiveBuilderDraft(): Promise<ActiveBuilderDraftRecord | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openOfflineDb();
    return await new Promise<ActiveBuilderDraftRecord | null>((resolve) => {
      const tx = db.transaction(STORE_ACTIVE_DRAFT, 'readonly');
      const req = tx.objectStore(STORE_ACTIVE_DRAFT).get('current');
      req.onsuccess = () => resolve((req.result as ActiveBuilderDraftRecord) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearActiveBuilderDraft(): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_ACTIVE_DRAFT, 'readwrite');
      tx.objectStore(STORE_ACTIVE_DRAFT).delete('current');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}

// =========================================================================
// 3. LOCAL DEVICE REPORTS STORE (DRAFTS, FOLLOW-UPS & FINALIZED HISTORY)
// =========================================================================

export async function upsertLocalReport(report: ServiceReport): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHED_REPORTS, 'readwrite');
    tx.objectStore(STORE_CACHED_REPORTS).put(
      stripFirestoreTimestamps(report as unknown as Record<string, unknown>)
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalReport(reportId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(
      [STORE_CACHED_REPORTS, STORE_REPORT_PHOTOS, STORE_REPORT_VOICE_MEMOS],
      'readwrite'
    );
    tx.objectStore(STORE_CACHED_REPORTS).delete(reportId);
    tx.objectStore(STORE_REPORT_PHOTOS).delete(reportId);
    tx.objectStore(STORE_REPORT_VOICE_MEMOS).delete(reportId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function cacheReportsOffline(reports: ServiceReport[]): Promise<void> {
  if (!hasIndexedDb() || reports.length === 0) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CACHED_REPORTS, 'readwrite');
      const store = tx.objectStore(STORE_CACHED_REPORTS);
      for (const rep of reports) {
        store.put(stripFirestoreTimestamps(rep as unknown as Record<string, unknown>));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cache write errors
  }
}

export async function loadCachedReportsOffline(): Promise<ServiceReport[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<ServiceReport[]>((resolve) => {
      const tx = db.transaction(STORE_CACHED_REPORTS, 'readonly');
      const req = tx.objectStore(STORE_CACHED_REPORTS).getAll();
      req.onsuccess = () => resolve((req.result as ServiceReport[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

// =========================================================================
// 4. LOCAL REPORT SITE PHOTOS & VOICE MEMOS
// =========================================================================

export async function saveLocalReportPhotos(
  reportId: string,
  photos: ReportPhotoDraft[]
): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const record: StoredReportPhotosRecord = {
    reportId,
    photos: photos.map((p) => ({ ...p, persisted: true })),
    updatedAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_REPORT_PHOTOS, 'readwrite');
    tx.objectStore(STORE_REPORT_PHOTOS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLocalReportPhotos(reportId: string): Promise<ReportPhotoDraft[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<ReportPhotoDraft[]>((resolve) => {
      const tx = db.transaction(STORE_REPORT_PHOTOS, 'readonly');
      const req = tx.objectStore(STORE_REPORT_PHOTOS).get(reportId);
      req.onsuccess = () => {
        const rec = req.result as StoredReportPhotosRecord | undefined;
        resolve(rec?.photos ?? []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveLocalReportVoiceMemos(
  reportId: string,
  memos: ReportVoiceMemoDraft[]
): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  const record: StoredReportVoiceMemosRecord = {
    reportId,
    memos: memos.map((m) => ({ ...m, persisted: true })),
    updatedAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_REPORT_VOICE_MEMOS, 'readwrite');
    tx.objectStore(STORE_REPORT_VOICE_MEMOS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLocalReportVoiceMemos(reportId: string): Promise<ReportVoiceMemoDraft[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<ReportVoiceMemoDraft[]>((resolve) => {
      const tx = db.transaction(STORE_REPORT_VOICE_MEMOS, 'readonly');
      const req = tx.objectStore(STORE_REPORT_VOICE_MEMOS).get(reportId);
      req.onsuccess = () => {
        const rec = req.result as StoredReportVoiceMemosRecord | undefined;
        resolve(rec?.memos ?? []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

// =========================================================================
// 5. LOCAL DEVICE CLIENTS STORE
// =========================================================================

export async function upsertLocalClient(client: ClientSite): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHED_CLIENTS, 'readwrite');
    tx.objectStore(STORE_CACHED_CLIENTS).put(
      stripFirestoreTimestamps(client as unknown as Record<string, unknown>)
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalClient(clientId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_CACHED_CLIENTS, 'readwrite');
    tx.objectStore(STORE_CACHED_CLIENTS).delete(clientId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function cacheClientsOffline(clients: ClientSite[]): Promise<void> {
  if (!hasIndexedDb() || clients.length === 0) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CACHED_CLIENTS, 'readwrite');
      const store = tx.objectStore(STORE_CACHED_CLIENTS);
      for (const c of clients) {
        store.put(stripFirestoreTimestamps(c as unknown as Record<string, unknown>));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cache write errors
  }
}

export async function loadCachedClientsOffline(): Promise<ClientSite[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<ClientSite[]>((resolve) => {
      const tx = db.transaction(STORE_CACHED_CLIENTS, 'readonly');
      const req = tx.objectStore(STORE_CACHED_CLIENTS).getAll();
      req.onsuccess = () => resolve((req.result as ClientSite[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

// =========================================================================
// 6. LOCAL DEVICE DELIVERY CHALLANS STORE
// =========================================================================

export async function upsertLocalChallan(challan: DeliveryChallan): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHED_CHALLANS, 'readwrite');
    tx.objectStore(STORE_CACHED_CHALLANS).put(
      stripFirestoreTimestamps(challan as unknown as Record<string, unknown>)
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalChallan(challanId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_CACHED_CHALLANS, 'readwrite');
    tx.objectStore(STORE_CACHED_CHALLANS).delete(challanId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function cacheChallansOffline(challans: DeliveryChallan[]): Promise<void> {
  if (!hasIndexedDb() || challans.length === 0) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CACHED_CHALLANS, 'readwrite');
      const store = tx.objectStore(STORE_CACHED_CHALLANS);
      for (const ch of challans) {
        store.put(stripFirestoreTimestamps(ch as unknown as Record<string, unknown>));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cache write errors
  }
}

export async function loadCachedChallansOffline(): Promise<DeliveryChallan[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<DeliveryChallan[]>((resolve) => {
      const tx = db.transaction(STORE_CACHED_CHALLANS, 'readonly');
      const req = tx.objectStore(STORE_CACHED_CHALLANS).getAll();
      req.onsuccess = () => resolve((req.result as DeliveryChallan[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

// =========================================================================
// 7. UNIT LOCATION EQUIPMENT MEMORY (AUTO-FILL BY UNIT LOCATION / ZONE TAG)
// =========================================================================

export function normalizeUnitLocationKey(unitLocation: string): string {
  return unitLocation.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function buildUnitLocationProfileFromReport(
  report: ServiceReport | ServiceReportDraft
): UnitLocationProfile | null {
  const cleanLocation = (report.unitLocation || '').trim().slice(0, 160);
  if (!cleanLocation) return null;

  return {
    key: normalizeUnitLocationKey(cleanLocation),
    unitLocation: cleanLocation,
    clientId: report.clientId || '',
    clientName: report.clientName || '',
    siteAddress: report.siteAddress || '',
    contactPerson: report.contactPerson || '',
    contactPhone: report.contactPhone || '',
    equipmentCategory: report.equipmentCategory,
    equipmentBrand: report.equipmentBrand || '',
    equipmentModel: report.equipmentModel || '',
    serialNumber: report.serialNumber || '',
    capacity: report.capacity || '',
    refrigerantType: report.refrigerantType || '',
    serviceType: report.serviceType,
    readings: { ...report.readings },
    checklist: Array.isArray(report.checklist)
      ? report.checklist.map((item) => ({ ...item }))
      : [],
    faultSummary: report.faultSummary || '',
    workPerformed: report.workPerformed || '',
    recommendations: report.recommendations || '',
    partsUsed: Array.isArray(report.partsUsed)
      ? report.partsUsed.map((part) => ({ ...part }))
      : [],
    lastReportNumber: report.reportNumber || '',
    lastServiceDate: report.serviceDate || '',
    updatedAt: new Date().toISOString(),
  };
}

export async function upsertUnitLocationProfile(
  profile: UnitLocationProfile
): Promise<void> {
  if (!hasIndexedDb() || !profile.key) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_UNIT_LOCATIONS, 'readwrite');
      tx.objectStore(STORE_UNIT_LOCATIONS).put(profile);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal equipment memory write failure
  }
}

export async function loadUnitLocationProfiles(): Promise<UnitLocationProfile[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openOfflineDb();
    return await new Promise<UnitLocationProfile[]>((resolve) => {
      const tx = db.transaction(STORE_UNIT_LOCATIONS, 'readonly');
      const req = tx.objectStore(STORE_UNIT_LOCATIONS).getAll();
      req.onsuccess = () => {
        const list = (req.result as UnitLocationProfile[]) ?? [];
        list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteUnitLocationProfile(key: string): Promise<void> {
  if (!hasIndexedDb() || !key) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_UNIT_LOCATIONS, 'readwrite');
      tx.objectStore(STORE_UNIT_LOCATIONS).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore delete errors
  }
}

