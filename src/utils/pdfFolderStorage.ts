import {
  buildReportPdfFileName,
  buildServiceReportPdfBlob,
} from './exportReportPdf';
import type { DeliveryChallan } from '../types/challan';
import type {
  ClientSite,
  ReportPhotoDraft,
  ReportStatus,
  ReportVoiceMemoDraft,
  ServiceReport,
  ServiceReportDraft,
} from '../types/hvac';
import type { PdfExportSettings } from './pdfExportSettings';

export type FolderGroupingMode = 'company' | 'client' | 'company-and-client';

export interface SavedPdfResult {
  method: 'folder' | 'download';
  displayPath: string;
  folderName: string;
}

export interface ArchivedPdfEntry {
  reportId: string;
  reportNumber: string;
  clientName: string;
  serviceDate: string;
  serviceType: string;
  status: ReportStatus;
  fileName: string;
  folderPath: string;
  sizeBytes: number;
  savedAt: string;
  blob: Blob;
}

export interface DeviceFolderFileEntry {
  subfolder: 'Draft' | 'Drafts' | 'Finalized';
  fileName: string;
  kind: 'pdf' | 'json';
  sizeBytes: number;
  lastModified: number;
}

export interface PortableReportRecord {
  version: 1;
  exportedAt: string;
  report: ServiceReport;
  photos: ReportPhotoDraft[];
}

export interface PortableWorkspaceBackup {
  version: 1;
  app: 'GROMOS INDIA';
  exportedAt: string;
  reports: ServiceReport[];
  clients: ClientSite[];
  challans: DeliveryChallan[];
  photosByReportId: Record<string, ReportPhotoDraft[]>;
}

interface WritableFileStreamLike {
  write: (data: Blob | string) => Promise<void>;
  close: () => Promise<void>;
}

interface FileHandleLike {
  kind?: 'file';
  name: string;
  createWritable: () => Promise<WritableFileStreamLike>;
  getFile?: () => Promise<File>;
}

export interface DirectoryHandleLike {
  kind?: 'directory';
  name: string;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<DirectoryHandleLike>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FileHandleLike>;
  removeEntry?: (name: string, options?: { recursive?: boolean }) => Promise<void>;
  values?: () => AsyncIterable<FileHandleLike | DirectoryHandleLike>;
  queryPermission?: (descriptor: {
    mode: 'read' | 'readwrite';
  }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor: {
    mode: 'read' | 'readwrite';
  }) => Promise<'granted' | 'denied' | 'prompt'>;
}

const DB_NAME = 'gromos-india-local-folders';
const DB_VERSION = 2;
const STORE_HANDLES = 'handles';
const STORE_ARCHIVED_PDFS = 'archived_pdfs';
const HANDLE_KEY = 'report-export-root';
const MODE_STORAGE_KEY = 'gromos-india-folder-grouping-mode';

export const COMPANY_FOLDER_NAME = 'GROMOS INDIA';
export const DRAFTS_SUBFOLDER = 'Draft';
const LEGACY_DRAFTS_SUBFOLDER = 'Drafts';
export const FINALIZED_SUBFOLDER = 'Finalized';

export function sanitizeFolderSegment(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

export function buildReportJsonFileName(
  report: Pick<ServiceReportDraft, 'clientName' | 'reportNumber' | 'status'>
): string {
  const client = sanitizeFolderSegment(report.clientName, 'Client').replace(/\s+/g, '_');
  const repNo = sanitizeFolderSegment(report.reportNumber, 'Report').replace(/\s+/g, '_');
  const tag = report.status === 'Completed' ? 'Finalized' : 'Draft';
  return `GROMOS_INDIA_${tag}_${client}_${repNo}.json`;
}

export function getFolderGroupingMode(): FolderGroupingMode {
  try {
    const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === 'company' || saved === 'client' || saved === 'company-and-client') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'company';
}

export function setFolderGroupingMode(mode: FolderGroupingMode): void {
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function supportsDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

function openFolderDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
      if (!db.objectStoreNames.contains(STORE_ARCHIVED_PDFS)) {
        db.createObjectStore(STORE_ARCHIVED_PDFS, { keyPath: 'reportId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getSavedDirectoryHandle(): Promise<DirectoryHandleLike | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openFolderDb();
    return await new Promise<DirectoryHandleLike | null>((resolve) => {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      const store = tx.objectStore(STORE_HANDLES);
      const req = store.get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as DirectoryHandleLike) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function persistDirectoryHandle(handle: DirectoryHandleLike): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openFolderDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_HANDLES, 'readwrite');
    tx.objectStore(STORE_HANDLES).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearSavedDirectoryHandle(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openFolderDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_HANDLES, 'readwrite');
      tx.objectStore(STORE_HANDLES).delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore errors
  }
}

export async function ensureDirectoryPermission(
  handle: DirectoryHandleLike,
  interactive = false
): Promise<boolean> {
  try {
    if (typeof handle.queryPermission === 'function') {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
      if (!interactive) return false;
      if (typeof handle.requestPermission === 'function') {
        const requested = await handle.requestPermission({ mode: 'readwrite' });
        return requested === 'granted';
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function getGromosRootDirectory(
  baseHandle: DirectoryHandleLike,
  create = true
): Promise<DirectoryHandleLike> {
  if (baseHandle.name.trim().toUpperCase() === COMPANY_FOLDER_NAME) {
    return baseHandle;
  }
  return baseHandle.getDirectoryHandle(COMPANY_FOLDER_NAME, { create });
}

export async function ensureGromosSubfolders(
  baseHandle: DirectoryHandleLike
): Promise<{
  root: DirectoryHandleLike;
  draftsDir: DirectoryHandleLike;
  finalizedDir: DirectoryHandleLike;
}> {
  const root = await getGromosRootDirectory(baseHandle, true);
  const draftsDir = await root.getDirectoryHandle(DRAFTS_SUBFOLDER, { create: true });
  const finalizedDir = await root.getDirectoryHandle(FINALIZED_SUBFOLDER, { create: true });
  return { root, draftsDir, finalizedDir };
}

export async function pickAndSaveDirectoryHandle(): Promise<{
  handle: DirectoryHandleLike | null;
  error?: string;
}> {
  if (!supportsDirectoryPicker()) {
    return {
      handle: null,
      error:
        'Direct folder picker is not exposed by this mobile/browser engine. All drafts and finalized reports are still saved safely in Device Storage inside the app, and PDFs/backups download directly to your Downloads folder.',
    };
  }

  try {
    const picker = (
      window as unknown as {
        showDirectoryPicker: (options?: {
          mode?: 'read' | 'readwrite';
          id?: string;
          startIn?: 'downloads' | 'documents' | 'desktop';
        }) => Promise<DirectoryHandleLike>;
      }
    ).showDirectoryPicker;

    const handle = await picker({
      mode: 'readwrite',
      id: 'gromos-india-storage',
      startIn: 'downloads',
    });

    await ensureGromosSubfolders(handle);
    await persistDirectoryHandle(handle);
    return { handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { handle: null };
    }
    if (err instanceof DOMException && err.name === 'SecurityError') {
      return {
        handle: null,
        error:
          'Direct folder picker is restricted inside an embedded preview frame. Open the installed app or full browser tab to link your Downloads folder, or use the built-in Device Storage archive and Downloads export.',
      };
    }
    return {
      handle: null,
      error:
        err instanceof Error
          ? err.message
          : 'Unable to access the selected folder. Reports will continue saving to on-device storage and Downloads.',
    };
  }
}

export function resolveSubfolderSegments(
  report: Pick<ServiceReportDraft, 'clientName'>,
  mode: FolderGroupingMode
): string[] {
  const clientFolder = sanitizeFolderSegment(report.clientName, '');
  if (mode === 'company') {
    return [COMPANY_FOLDER_NAME];
  }
  if (mode === 'client') {
    return [clientFolder || COMPANY_FOLDER_NAME];
  }
  return clientFolder ? [COMPANY_FOLDER_NAME, clientFolder] : [COMPANY_FOLDER_NAME];
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 250);
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// =========================================================================
// IN-APP ARCHIVED PDF STORE (Works on 100% of devices including Android/iOS)
// =========================================================================

export async function archiveReportPdfLocally(entry: ArchivedPdfEntry): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openFolderDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_ARCHIVED_PDFS, 'readwrite');
      tx.objectStore(STORE_ARCHIVED_PDFS).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal archive failure
  }
}

export async function loadArchivedPdfs(): Promise<ArchivedPdfEntry[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openFolderDb();
    return await new Promise<ArchivedPdfEntry[]>((resolve) => {
      const tx = db.transaction(STORE_ARCHIVED_PDFS, 'readonly');
      const req = tx.objectStore(STORE_ARCHIVED_PDFS).getAll();
      req.onsuccess = () => {
        const list = (req.result as ArchivedPdfEntry[]) ?? [];
        list.sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function deleteArchivedPdf(reportId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openFolderDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_ARCHIVED_PDFS, 'readwrite');
      tx.objectStore(STORE_ARCHIVED_PDFS).delete(reportId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

// =========================================================================
// WRITING DRAFTS & FINALIZED REPORTS TO LINKED DEVICE STORAGE FOLDER
// =========================================================================

async function writeBlobToDirectory(
  dir: DirectoryHandleLike,
  fileName: string,
  data: Blob | string
): Promise<void> {
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

/**
 * Saves a Draft (or Requires Follow-up) report JSON snapshot directly into the linked
 * device folder `GROMOS INDIA/Drafts/` when connected. Returns null if no folder is linked.
 */
export async function saveDraftToDeviceFolder(
  report: ServiceReport,
  photos: ReportPhotoDraft[] = [],
  interactive = false
): Promise<SavedPdfResult | null> {
  const baseHandle = await getSavedDirectoryHandle();
  if (!baseHandle) return null;

  const granted = await ensureDirectoryPermission(baseHandle, interactive);
  if (!granted) return null;

  try {
    const { draftsDir } = await ensureGromosSubfolders(baseHandle);
    const jsonFileName = buildReportJsonFileName(report);
    const payload: PortableReportRecord = {
      version: 1,
      exportedAt: new Date().toISOString(),
      report,
      photos,
    };
    await writeBlobToDirectory(
      draftsDir,
      jsonFileName,
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    );
    return {
      method: 'folder',
      displayPath: `${COMPANY_FOLDER_NAME}/${DRAFTS_SUBFOLDER}/${jsonFileName}`,
      folderName: `${baseHandle.name}/${COMPANY_FOLDER_NAME}/${DRAFTS_SUBFOLDER}`,
    };
  } catch {
    return null;
  }
}

/**
 * Downloads a portable JSON copy of any Draft or Finalized report directly to device Downloads.
 */
export function downloadReportJsonToDevice(
  report: ServiceReport,
  photos: ReportPhotoDraft[] = []
): string {
  const fileName = buildReportJsonFileName(report);
  const payload: PortableReportRecord = {
    version: 1,
    exportedAt: new Date().toISOString(),
    report,
    photos,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, fileName);
  return fileName;
}

/**
 * Saves a finalized (or draft) A4 PDF report into:
 * 1. In-app IndexedDB PDF archive (always available offline on every device)
 * 2. Linked device folder `GROMOS INDIA/Finalized/` (or `GROMOS INDIA/Drafts/`) when connected
 * 3. Browser Downloads folder fallback when no device folder is connected
 */
export async function saveFinalizedPdfToFolderOrDownload(
  report: ServiceReport | ServiceReportDraft,
  photos: ReportPhotoDraft[] = [],
  voiceMemos: ReportVoiceMemoDraft[] = [],
  settings?: Partial<PdfExportSettings>,
  options?: { skipBrowserDownload?: boolean; interactivePermission?: boolean }
): Promise<SavedPdfResult> {
  const pdfBlob = await buildServiceReportPdfBlob(report, photos, voiceMemos, settings);
  const downloadFileName = buildReportPdfFileName(report, true);
  const isFinalized = report.status === 'Completed';
  const targetSubfolder = isFinalized ? FINALIZED_SUBFOLDER : DRAFTS_SUBFOLDER;
  const reportId =
    'id' in report && report.id ? report.id : `rep-${report.reportNumber || Date.now()}`;

  // Always save into the in-app Device Storage PDF archive
  await archiveReportPdfLocally({
    reportId,
    reportNumber: report.reportNumber,
    clientName: report.clientName,
    serviceDate: report.serviceDate,
    serviceType: report.serviceType,
    status: report.status,
    fileName: downloadFileName,
    folderPath: `${COMPANY_FOLDER_NAME}/${targetSubfolder}/${downloadFileName}`,
    sizeBytes: pdfBlob.size,
    savedAt: new Date().toISOString(),
    blob: pdfBlob,
  });

  // Write directly to the linked device storage folder if connected & permitted
  const baseHandle = await getSavedDirectoryHandle();
  if (baseHandle) {
    const granted = await ensureDirectoryPermission(
      baseHandle,
      options?.interactivePermission ?? false
    );
    if (granted) {
      try {
        const { draftsDir, finalizedDir } = await ensureGromosSubfolders(baseHandle);
        const targetDir = isFinalized ? finalizedDir : draftsDir;
        await writeBlobToDirectory(targetDir, downloadFileName, pdfBlob);

        // Also save portable JSON backup alongside the PDF so reports can always be re-opened
        if ('id' in report && report.id) {
          const jsonFileName = buildReportJsonFileName(report);
          const payload: PortableReportRecord = {
            version: 1,
            exportedAt: new Date().toISOString(),
            report,
            photos,
          };
          await writeBlobToDirectory(
            targetDir,
            jsonFileName,
            new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
          );

          // If finalized, clean up any old draft JSON file with matching report number
          if (isFinalized && typeof draftsDir.removeEntry === 'function') {
            const oldDraftName = buildReportJsonFileName({
              clientName: report.clientName,
              reportNumber: report.reportNumber,
              status: 'Draft',
            });
            await draftsDir.removeEntry(oldDraftName).catch(() => {});
            try {
              const rootDir = await getGromosRootDirectory(baseHandle, false);
              const legacyDir = await rootDir.getDirectoryHandle(LEGACY_DRAFTS_SUBFOLDER, {
                create: false,
              });
              if (typeof legacyDir.removeEntry === 'function') {
                await legacyDir.removeEntry(oldDraftName).catch(() => {});
              }
            } catch {
              // Legacy Drafts folder not present
            }
          }
        }

        return {
          method: 'folder',
          displayPath: `${COMPANY_FOLDER_NAME}/${targetSubfolder}/${downloadFileName}`,
          folderName: `${baseHandle.name}/${COMPANY_FOLDER_NAME}/${targetSubfolder}`,
        };
      } catch {
        // Fall through to standard browser download
      }
    }
  }

  if (!options?.skipBrowserDownload) {
    triggerBlobDownload(pdfBlob, downloadFileName);
  }
  return {
    method: 'download',
    displayPath: downloadFileName,
    folderName: 'Downloads',
  };
}

// =========================================================================
// BROWSING & READING FILES FROM LINKED DEVICE FOLDER
// =========================================================================

export async function listDeviceFolderFiles(
  interactive = false
): Promise<{
  folderName: string | null;
  permissionGranted: boolean;
  files: DeviceFolderFileEntry[];
}> {
  const baseHandle = await getSavedDirectoryHandle();
  if (!baseHandle) {
    return { folderName: null, permissionGranted: false, files: [] };
  }

  const granted = await ensureDirectoryPermission(baseHandle, interactive);
  if (!granted) {
    return { folderName: baseHandle.name, permissionGranted: false, files: [] };
  }

  const files: DeviceFolderFileEntry[] = [];
  try {
    const { root, draftsDir, finalizedDir } = await ensureGromosSubfolders(baseHandle);
    const pairs: [DirectoryHandleLike, 'Draft' | 'Drafts' | 'Finalized'][] = [
      [finalizedDir, 'Finalized'],
      [draftsDir, 'Draft'],
    ];

    // Also include any files from legacy GROMOS INDIA/Drafts folder if it exists on disk
    try {
      const legacyDraftsDir = await root.getDirectoryHandle(LEGACY_DRAFTS_SUBFOLDER, {
        create: false,
      });
      pairs.push([legacyDraftsDir, 'Drafts']);
    } catch {
      // Legacy folder does not exist
    }

    for (const [dir, subfolder] of pairs) {
      if (typeof dir.values !== 'function') continue;
      for await (const entry of dir.values()) {
        if (entry.kind === 'directory') continue;
        const lower = entry.name.toLowerCase();
        if (!lower.endsWith('.pdf') && !lower.endsWith('.json')) continue;
        let sizeBytes = 0;
        let lastModified = 0;
        if ('getFile' in entry && typeof entry.getFile === 'function') {
          try {
            const file = await entry.getFile();
            sizeBytes = file.size;
            lastModified = file.lastModified;
          } catch {
            // Ignore metadata read errors
          }
        }
        files.push({
          subfolder,
          fileName: entry.name,
          kind: lower.endsWith('.pdf') ? 'pdf' : 'json',
          sizeBytes,
          lastModified,
        });
      }
    }
    files.sort((a, b) => b.lastModified - a.lastModified || a.fileName.localeCompare(b.fileName));
  } catch {
    // Return partial list if directory iteration fails
  }

  return { folderName: baseHandle.name, permissionGranted: true, files };
}

export async function readDeviceFolderFile(
  subfolder: 'Draft' | 'Drafts' | 'Finalized',
  fileName: string
): Promise<File | null> {
  const baseHandle = await getSavedDirectoryHandle();
  if (!baseHandle) return null;
  const granted = await ensureDirectoryPermission(baseHandle, true);
  if (!granted) return null;
  try {
    const { root, draftsDir, finalizedDir } = await ensureGromosSubfolders(baseHandle);
    let dir: DirectoryHandleLike;
    if (subfolder === 'Draft') {
      dir = draftsDir;
    } else if (subfolder === 'Drafts') {
      dir = await root.getDirectoryHandle(LEGACY_DRAFTS_SUBFOLDER, { create: false });
    } else {
      dir = finalizedDir;
    }
    const fh = await dir.getFileHandle(fileName, { create: false });
    if (typeof fh.getFile === 'function') {
      return await fh.getFile();
    }
  } catch {
    // File not found or permission denied
  }
  return null;
}

// =========================================================================
// FULL DEVICE BACKUP EXPORT & REPORT/BACKUP IMPORT (WORKS ON ALL DEVICES)
// =========================================================================

export async function exportFullWorkspaceBackupToDevice(
  reports: ServiceReport[],
  clients: ClientSite[],
  challans: DeliveryChallan[],
  fetchPhotos: (reportId: string) => Promise<ReportPhotoDraft[]>
): Promise<SavedPdfResult> {
  const photosByReportId: Record<string, ReportPhotoDraft[]> = {};
  for (const rep of reports) {
    const p = await fetchPhotos(rep.id);
    if (p.length > 0) {
      photosByReportId[rep.id] = p;
    }
  }

  const backup: PortableWorkspaceBackup = {
    version: 1,
    app: 'GROMOS INDIA',
    exportedAt: new Date().toISOString(),
    reports,
    clients,
    challans,
    photosByReportId,
  };

  const fileName = `GROMOS_INDIA_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });

  const baseHandle = await getSavedDirectoryHandle();
  if (baseHandle) {
    const granted = await ensureDirectoryPermission(baseHandle, true);
    if (granted) {
      try {
        const root = await getGromosRootDirectory(baseHandle, true);
        await writeBlobToDirectory(root, fileName, blob);
        return {
          method: 'folder',
          displayPath: `${COMPANY_FOLDER_NAME}/${fileName}`,
          folderName: `${baseHandle.name}/${COMPANY_FOLDER_NAME}`,
        };
      } catch {
        // Fallback to browser download
      }
    }
  }

  triggerBlobDownload(blob, fileName);
  return {
    method: 'download',
    displayPath: fileName,
    folderName: 'Downloads',
  };
}

export function parseImportedJsonFile(rawText: string): {
  reports: ServiceReport[];
  clients: ClientSite[];
  challans: DeliveryChallan[];
  photosByReportId: Record<string, ReportPhotoDraft[]>;
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON file format.');
  }

  // Case 1: Full workspace backup
  if (Array.isArray(parsed.reports)) {
    return {
      reports: (parsed.reports as ServiceReport[]).filter(
        (r) => r && typeof r === 'object' && typeof r.reportNumber === 'string'
      ),
      clients: Array.isArray(parsed.clients) ? (parsed.clients as ClientSite[]) : [],
      challans: Array.isArray(parsed.challans) ? (parsed.challans as DeliveryChallan[]) : [],
      photosByReportId:
        parsed.photosByReportId && typeof parsed.photosByReportId === 'object'
          ? (parsed.photosByReportId as Record<string, ReportPhotoDraft[]>)
          : {},
    };
  }

  // Case 2: Portable single report record ({ version: 1, report, photos })
  if (parsed.report && typeof parsed.report === 'object') {
    const rep = parsed.report as ServiceReport;
    const photos = Array.isArray(parsed.photos) ? (parsed.photos as ReportPhotoDraft[]) : [];
    const id = rep.id || `rep-import-${Date.now().toString(36)}`;
    const normalizedReport: ServiceReport = { ...rep, id };
    return {
      reports: [normalizedReport],
      clients: [],
      challans: [],
      photosByReportId: photos.length > 0 ? { [id]: photos } : {},
    };
  }

  // Case 3: Raw ServiceReport JSON (exported via "Export JSON")
  if (typeof parsed.reportNumber === 'string' && typeof parsed.clientName === 'string') {
    const rep = parsed as unknown as ServiceReport;
    const id = rep.id || `rep-import-${Date.now().toString(36)}`;
    return {
      reports: [{ ...rep, id }],
      clients: [],
      challans: [],
      photosByReportId: {},
    };
  }

  throw new Error('This file is not a valid GROMOS INDIA report or backup JSON file.');
}
