/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  Files,
  FolderCheck,
  Gauge,
  HardDrive,
  HardHat,
  Link2,
  Menu,
  PenTool,
  PieChart,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  UserCog,
  Wrench,
  X,
} from 'lucide-react';
import { db, WORKSPACE_OWNER_ID } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrandEmblem } from './components/BrandMark';
import { ReportBuilder } from './components/ReportBuilder';
import { ReportDocumentView } from './components/ReportDocumentView';
import { A4PreviewModal } from './components/A4PreviewModal';
import { FinalizedReportsDownloadModal } from './components/FinalizedReportsDownloadModal';
import {
  BulkSignDraftsModal,
  type BulkFinalizePayload,
  type BulkFinalizeResult,
} from './components/BulkSignDraftsModal';
import { ClientsDirectory } from './components/ClientsDirectory';
import { ClientAnalyticsView } from './components/ClientAnalyticsView';
import { ServiceTemplatesView } from './components/ServiceTemplatesView';
import { DeliveryChallansPage } from './components/DeliveryChallansPage';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  buildUnitLocationProfileFromReport,
  cacheChallansOffline,
  cacheClientsOffline,
  cacheReportsOffline,
  clearActiveBuilderDraft,
  deleteLocalChallan,
  deleteLocalClient,
  deleteLocalReport,
  loadActiveBuilderDraft,
  loadCachedChallansOffline,
  loadCachedClientsOffline,
  loadCachedReportsOffline,
  loadLocalReportPhotos,
  loadLocalReportVoiceMemos,
  loadPendingSyncQueue,
  loadUnitLocationProfiles,
  removePendingSyncItem,
  requestPersistentDeviceStorage,
  saveLocalReportPhotos,
  saveLocalReportVoiceMemos,
  upsertLocalChallan,
  upsertLocalClient,
  upsertLocalReport,
  upsertUnitLocationProfile,
  type ActiveBuilderDraftRecord,
  type UnitLocationProfile,
} from './utils/offlineSyncStore';
import {
  COMPANY_FOLDER_NAME,
  deleteArchivedPdf,
  getSavedDirectoryHandle,
  saveDraftToDeviceFolder,
  saveFinalizedPdfToFolderOrDownload,
  type SavedPdfResult,
} from './utils/pdfFolderStorage';
import { downloadServiceReportPdf } from './utils/exportReportPdf';
import {
  loadPdfExportSettings,
  savePdfExportSettings,
  type PdfExportSettings,
} from './utils/pdfExportSettings';
import { buildFinalizedReportUrl } from './utils/reportQr';
import {
  formatMonthKeyDisplay,
  MonthlyPerformanceChart,
} from './components/MonthlyPerformanceChart';
import {
  calculateDeltaT,
  createEmptyReportDraft,
  formatRybBlowerAmps,
  formatRybCompressorAmps,
  formatRybVoltage,
  getNextSequentialReportNumber,
  hasLowDeltaTCoolingIssue,
  sanitizeClientPayload,
  sanitizeReportPayload,
  SERVICE_TEMPLATES,
  SERVICE_TYPES,
  type ClientSite,
  type ClientSiteDraft,
  type ReportPhotoDraft,
  type ReportStatus,
  type ReportVoiceMemoDraft,
  type ServiceReport,
  type ServiceReportDraft,
  type ServiceTemplate,
  type ServiceType,
  type UserProfile,
} from './types/hvac';
import {
  getNextSequentialChallanNumber,
  sanitizeChallanPayload,
  type DeliveryChallan,
  type DeliveryChallanDraft,
  type DeliveryChallanStatus,
} from './types/challan';

type ActiveSection =
  | 'reports'
  | 'analytics'
  | 'builder'
  | 'view-report'
  | 'challans'
  | 'clients'
  | 'templates';

function formatStatusColor(status: ReportStatus): string {
  switch (status) {
    case 'Completed':
      return 'text-emerald-700 font-medium';
    case 'Requires Follow-up':
      return 'text-amber-700 font-medium';
    default:
      return 'text-slate-600 font-medium';
  }
}

function makeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function sortReportsDesc(rows: ServiceReport[]): ServiceReport[] {
  return [...rows].sort((a, b) => {
    const dateDiff = (b.serviceDate || '').localeCompare(a.serviceDate || '');
    if (dateDiff !== 0) return dateDiff;
    const matchA = /(?:^|-)(\d+)$/.exec((a.reportNumber || '').trim());
    const matchB = /(?:^|-)(\d+)$/.exec((b.reportNumber || '').trim());
    const numA = matchA ? Number(matchA[1]) : -1;
    const numB = matchB ? Number(matchB[1]) : -1;
    if (numA !== -1 && numB !== -1 && numA !== numB) return numB - numA;
    return (b.reportNumber || '').localeCompare(a.reportNumber || '');
  });
}

function sortChallansDesc(rows: DeliveryChallan[]): DeliveryChallan[] {
  return [...rows].sort((a, b) => {
    const dateDiff = (b.challanDate || '').localeCompare(a.challanDate || '');
    if (dateDiff !== 0) return dateDiff;
    return (b.challanNumber || '').localeCompare(a.challanNumber || '');
  });
}

const ENGINEER_PROFILE_STORAGE_KEY = 'gromos-india-engineer-profile';
const HIDDEN_CLIENT_OPTIONS_STORAGE_KEY = 'gromos-india-hidden-client-options';
const CLOUD_IMPORT_DONE_KEY = 'gromos-india-offline-cloud-import-v1';

function normalizeClientText(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, ' ');
}

function makeClientOptionDedupeKey(companyName: string, siteAddress: string): string {
  return `${normalizeClientText(companyName)}||${normalizeClientText(siteAddress)}`;
}

function loadHiddenClientOptionKeys(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_CLIENT_OPTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveHiddenClientOptionKeys(keys: string[]): void {
  try {
    window.localStorage.setItem(HIDDEN_CLIENT_OPTIONS_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Ignore storage errors
  }
}

function loadStoredEngineerProfile(): UserProfile {
  const fallback: UserProfile = {
    uid: WORKSPACE_OWNER_ID,
    displayName: 'Service Engineer',
    email: 'service@gromosindia.local',
    designation: 'HVAC Service Engineer',
    employeeCode: 'GI-01',
  };
  try {
    const raw = window.localStorage.getItem(ENGINEER_PROFILE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      uid: WORKSPACE_OWNER_ID,
      displayName: (parsed.displayName || fallback.displayName).trim().slice(0, 120),
      email: fallback.email,
      designation: (parsed.designation ?? fallback.designation).trim().slice(0, 100),
      employeeCode: (parsed.employeeCode ?? fallback.employeeCode).trim().slice(0, 40),
    };
  } catch {
    return fallback;
  }
}

function saveStoredEngineerProfile(profile: UserProfile): void {
  try {
    window.localStorage.setItem(
      ENGINEER_PROFILE_STORAGE_KEY,
      JSON.stringify({
        displayName: profile.displayName,
        designation: profile.designation,
        employeeCode: profile.employeeCode,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

function parseInitialReportDeepLink(): { id?: string; reportNumber?: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('report')?.trim();
    const reportNumber = params.get('reportNo')?.trim();
    if (id) return { id };
    if (reportNumber) return { reportNumber };
  } catch {
    // Ignore malformed URLs
  }
  return null;
}

function WorkspaceApp() {
  const [profile, setProfile] = useState<UserProfile>(() => loadStoredEngineerProfile());
  const [pendingDeepLink, setPendingDeepLink] = useState<{
    id?: string;
    reportNumber?: string;
  } | null>(() => parseInitialReportDeepLink());

  const [reports, setReports] = useState<ServiceReport[]>([]);
  const [clients, setClients] = useState<ClientSite[]>([]);
  const [challans, setChallans] = useState<DeliveryChallan[]>([]);
  const [unitLocationProfiles, setUnitLocationProfiles] = useState<UnitLocationProfile[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [loadingClients, setLoadingClients] = useState(true);
  const [loadingChallans, setLoadingChallans] = useState(true);

  const [recoverableDraft, setRecoverableDraft] = useState<ActiveBuilderDraftRecord | null>(null);
  const [builderInitialPhotos, setBuilderInitialPhotos] = useState<ReportPhotoDraft[] | null>(null);
  const [builderInitialVoiceMemos, setBuilderInitialVoiceMemos] = useState<
    ReportVoiceMemoDraft[] | null
  >(null);

  const [section, setSection] = useState<ActiveSection>(() =>
    parseInitialReportDeepLink() ? 'view-report' : 'reports'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Builder & Viewer states
  const [builderDraft, setBuilderDraft] = useState<ServiceReportDraft | null>(null);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(
    () => parseInitialReportDeepLink()?.id ?? null
  );
  const [activeReportPhotos, setActiveReportPhotos] = useState<ReportPhotoDraft[]>([]);
  const [activeReportVoiceMemos, setActiveReportVoiceMemos] = useState<ReportVoiceMemoDraft[]>([]);
  const [a4PreviewOpen, setA4PreviewOpen] = useState(false);
  const [justFinalizedReportId, setJustFinalizedReportId] = useState<string | null>(null);
  const [lastSavedPdfInfo, setLastSavedPdfInfo] = useState<{
    reportId: string;
    result: SavedPdfResult;
  } | null>(null);
  const [deviceStorageModalOpen, setDeviceStorageModalOpen] = useState(false);
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);

  // Multi-draft selection & bulk sign-all modal
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [bulkSignDraftIds, setBulkSignDraftIds] = useState<string[] | null>(null);

  const [hiddenClientKeys, setHiddenClientKeys] = useState<string[]>(() =>
    loadHiddenClientOptionKeys()
  );
  const [pdfExportSettings, setPdfExportSettings] = useState<PdfExportSettings>(() =>
    loadPdfExportSettings()
  );

  const handleChangePdfExportSettings = useCallback((next: PdfExportSettings) => {
    setPdfExportSettings(next);
    savePdfExportSettings(next);
  }, []);

  // Ledger filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ReportStatus>('All');
  const [serviceTypeFilter, setServiceTypeFilter] = useState<'All' | ServiceType>('All');
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [coolingIssueOnly, setCoolingIssueOnly] = useState(false);
  const [confirmDeleteReportId, setConfirmDeleteReportId] = useState<string | null>(null);

  // Profile editor state
  const [profName, setProfName] = useState(profile.displayName);
  const [profDesignation, setProfDesignation] = useState(profile.designation);
  const [profCode, setProfCode] = useState(profile.employeeCode);
  const [savingProfile, setSavingProfile] = useState(false);

  const reportsRef = useRef<ServiceReport[]>(reports);
  const clientsRef = useRef<ClientSite[]>(clients);
  reportsRef.current = reports;
  clientsRef.current = clients;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 3800);
  }, []);

  // Hydrate 100% offline device storage on startup (migrating any legacy queued drafts/reports seamlessly)
  useEffect(() => {
    let cancelled = false;

    const hydrateDeviceStorage = async () => {
      void requestPersistentDeviceStorage();

      const [
        cachedReps,
        cachedClis,
        cachedChals,
        cachedUnitProfiles,
        legacyQueue,
        activeDraft,
        savedDirHandle,
      ] = await Promise.all([
        loadCachedReportsOffline(),
        loadCachedClientsOffline(),
        loadCachedChallansOffline(),
        loadUnitLocationProfiles(),
        loadPendingSyncQueue(),
        loadActiveBuilderDraft(),
        getSavedDirectoryHandle(),
      ]);

      if (cancelled) return;
      setLinkedFolderName(savedDirHandle?.name ?? null);

      // Migrate any legacy pending_sync_queue items directly into persistent local reports
      const mergedReportsMap = new Map<string, ServiceReport>();
      for (const rep of cachedReps) {
        mergedReportsMap.set(rep.id, rep);
      }
      if (legacyQueue.length > 0) {
        for (const qItem of legacyQueue) {
          const targetId = qItem.editingId ?? qItem.localId;
          const sanitized = sanitizeReportPayload(
            { ...qItem.draft, status: qItem.targetStatus },
            WORKSPACE_OWNER_ID
          );
          const migrated: ServiceReport = { id: targetId, ...sanitized };
          mergedReportsMap.set(targetId, migrated);
          await upsertLocalReport(migrated);
          if (qItem.photos && qItem.photos.length > 0) {
            await saveLocalReportPhotos(targetId, qItem.photos);
          }
          if (qItem.voiceMemos && qItem.voiceMemos.length > 0) {
            await saveLocalReportVoiceMemos(targetId, qItem.voiceMemos);
          }
          await removePendingSyncItem(qItem.localId);
        }
      }

      let finalReports = sortReportsDesc(Array.from(mergedReportsMap.values()));
      let finalClients = [...cachedClis].sort((a, b) => a.companyName.localeCompare(b.companyName));
      let finalChallans = sortChallansDesc(cachedChals);

      setReports(finalReports);
      setClients(finalClients);
      setChallans(finalChallans);
      setUnitLocationProfiles(cachedUnitProfiles);
      setRecoverableDraft(activeDraft);
      setLoadingReports(false);
      setLoadingClients(false);
      setLoadingChallans(false);

      // Silent, non-blocking one-time import of any previously saved cloud records if online
      let alreadyImported = false;
      try {
        alreadyImported = window.localStorage.getItem(CLOUD_IMPORT_DONE_KEY) === '1';
      } catch {
        alreadyImported = true;
      }

      if (!alreadyImported && typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const [repSnap, cliSnap, chalSnap] = await Promise.all([
            getDocs(query(collection(db, 'reports'), where('ownerId', '>=', ''))),
            getDocs(query(collection(db, 'clients'), where('ownerId', '>=', ''))),
            getDocs(query(collection(db, 'deliveryChallans'), where('ownerId', '>=', ''))),
          ]);

          if (cancelled) return;

          const cloudReps: ServiceReport[] = repSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ServiceReport, 'id'>),
          }));
          const cloudClis: ClientSite[] = cliSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ClientSite, 'id'>),
          }));
          const cloudChals: DeliveryChallan[] = chalSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DeliveryChallan, 'id'>),
          }));

          if (cloudReps.length > 0) {
            const repMap = new Map(finalReports.map((r) => [r.id, r]));
            for (const cr of cloudReps) {
              if (!repMap.has(cr.id)) repMap.set(cr.id, cr);
            }
            finalReports = sortReportsDesc(Array.from(repMap.values()));
            setReports(finalReports);
            void cacheReportsOffline(finalReports);
          }

          if (cloudClis.length > 0) {
            const cliMap = new Map(finalClients.map((c) => [c.id, c]));
            for (const cc of cloudClis) {
              if (!cliMap.has(cc.id)) cliMap.set(cc.id, cc);
            }
            finalClients = Array.from(cliMap.values()).sort((a, b) =>
              a.companyName.localeCompare(b.companyName)
            );
            setClients(finalClients);
            void cacheClientsOffline(finalClients);
          }

          if (cloudChals.length > 0) {
            const chalMap = new Map(finalChallans.map((c) => [c.id, c]));
            for (const ch of cloudChals) {
              if (!chalMap.has(ch.id)) chalMap.set(ch.id, ch);
            }
            finalChallans = sortChallansDesc(Array.from(chalMap.values()));
            setChallans(finalChallans);
            void cacheChallansOffline(finalChallans);
          }

          try {
            window.localStorage.setItem(CLOUD_IMPORT_DONE_KEY, '1');
          } catch {
            // Ignore storage errors
          }
        } catch {
          // Silently ignore any offline/network/cloud error — app is 100% offline-first
        }
      }
    };

    void hydrateDeviceStorage();
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh recoverable draft indicator if technician navigates away from builder mid-draft
  useEffect(() => {
    if (section === 'builder') return;
    let cancelled = false;
    void loadActiveBuilderDraft().then((draft) => {
      if (!cancelled) {
        setRecoverableDraft(draft);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [section]);

  // Load locally stored photos & voice memos for the currently opened or edited report
  const activeMediaReportId =
    section === 'view-report'
      ? selectedReportId
      : section === 'builder'
        ? editingReportId
        : null;

  useEffect(() => {
    if (!activeMediaReportId) {
      setActiveReportPhotos([]);
      setActiveReportVoiceMemos([]);
      return;
    }

    let cancelled = false;
    void Promise.all([
      loadLocalReportPhotos(activeMediaReportId),
      loadLocalReportVoiceMemos(activeMediaReportId),
    ]).then(([localPhotos, localMemos]) => {
      if (cancelled) return;
      setActiveReportPhotos(localPhotos);
      setActiveReportVoiceMemos(localMemos);
    });

    return () => {
      cancelled = true;
    };
  }, [activeMediaReportId]);

  // Derived metrics & filtered reports
  const metrics = useMemo(() => {
    const total = reports.length;
    const completed = reports.filter((r) => r.status === 'Completed').length;
    const followUp = reports.filter((r) => r.status === 'Requires Follow-up').length;
    const coolingAlerts = reports.filter((r) => hasLowDeltaTCoolingIssue(r.readings)).length;
    const activeAmc = clients.filter((c) => c.amcStatus === 'Active AMC').length;
    return { total, completed, followUp, coolingAlerts, activeAmc };
  }, [reports, clients]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (selectedMonth && !r.serviceDate.startsWith(selectedMonth)) return false;
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (serviceTypeFilter !== 'All' && r.serviceType !== serviceTypeFilter) return false;
      if (coolingIssueOnly && !hasLowDeltaTCoolingIssue(r.readings)) return false;
      if (!q) return true;
      return (
        r.reportNumber.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.siteAddress.toLowerCase().includes(q) ||
        r.equipmentModel.toLowerCase().includes(q) ||
        r.equipmentBrand.toLowerCase().includes(q) ||
        r.technicianName.toLowerCase().includes(q)
      );
    });
  }, [reports, searchQuery, statusFilter, serviceTypeFilter, selectedMonth, coolingIssueOnly]);

  const selectedReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) ?? null,
    [reports, selectedReportId]
  );

  const visibleDraftReports = useMemo(
    () => filteredReports.filter((r) => r.status !== 'Completed'),
    [filteredReports]
  );

  const bulkSignDraftsList = useMemo(() => {
    if (!bulkSignDraftIds || bulkSignDraftIds.length === 0) return [];
    const idSet = new Set(bulkSignDraftIds);
    return reports.filter((r) => idSet.has(r.id) && r.status !== 'Completed');
  }, [bulkSignDraftIds, reports]);

  const persistUnitLocationMemory = useCallback(async (report: ServiceReport) => {
    const unitProfile = buildUnitLocationProfileFromReport(report);
    if (!unitProfile) return;
    await upsertUnitLocationProfile(unitProfile);
    setUnitLocationProfiles((prev) => {
      const filtered = prev.filter((p) => p.key !== unitProfile.key);
      return [unitProfile, ...filtered];
    });
  }, []);

  // Resolve scanned QR deep-link (?report=<id> or ?reportNo=<number>) once reports hydrate
  useEffect(() => {
    if (!pendingDeepLink || reports.length === 0) return;
    if (pendingDeepLink.id) {
      const match = reports.find((r) => r.id === pendingDeepLink.id);
      if (match) {
        setSelectedReportId(match.id);
        setSection('view-report');
        setPendingDeepLink(null);
      }
      return;
    }
    if (pendingDeepLink.reportNumber) {
      const targetNo = pendingDeepLink.reportNumber.toLowerCase();
      const match = reports.find((r) => r.reportNumber.trim().toLowerCase() === targetNo);
      if (match) {
        setSelectedReportId(match.id);
        setSection('view-report');
        setPendingDeepLink(null);
      }
    }
  }, [pendingDeepLink, reports]);

  // Keep browser URL query cleanly synced when viewing or leaving a report
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    try {
      const url = new URL(window.location.href);
      if (section === 'view-report' && selectedReport) {
        url.searchParams.set('report', selectedReport.id);
        url.searchParams.delete('reportNo');
      } else if (section !== 'view-report') {
        if (url.searchParams.has('report') || url.searchParams.has('reportNo')) {
          url.searchParams.delete('report');
          url.searchParams.delete('reportNo');
        } else {
          return;
        }
      } else {
        return;
      }
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history API restrictions in embedded frames
    }
  }, [section, selectedReport]);

  // Actions
  const openNewReport = (template?: ServiceTemplate, client?: ClientSite) => {
    const profileName = (profile.displayName || '').trim();
    const isGenericProfileName =
      !profileName ||
      profileName.toLowerCase() === 'service engineer' ||
      profileName.toLowerCase() === 'field service engineer';
    const lastUsedEngineer = reports.find((r) => {
      const n = (r.technicianName || '').trim();
      return (
        n.length > 0 &&
        n.toLowerCase() !== 'service engineer' &&
        n.toLowerCase() !== 'field service engineer'
      );
    })?.technicianName;
    const techName =
      !isGenericProfileName ? profileName : lastUsedEngineer || profileName || 'Service Engineer';
    const reportsForSeries = recoverableDraft?.draft?.reportNumber
      ? [
          ...reports,
          { reportNumber: recoverableDraft.draft.reportNumber, status: 'Draft' as ReportStatus },
        ]
      : reports;
    const nextSeriesNumber = getNextSequentialReportNumber(reportsForSeries, techName);
    setEditingReportId(null);
    setBuilderInitialPhotos(null);
    setBuilderInitialVoiceMemos(null);
    setBuilderDraft(
      createEmptyReportDraft(techName, template ?? SERVICE_TEMPLATES[0], client, nextSeriesNumber)
    );
    setSection('builder');
    setMobileMenuOpen(false);
  };

  const openEditReport = (report: ServiceReport) => {
    const { id: _id, ownerId: _ownerId, createdAt: _c, updatedAt: _u, ...rest } = report;
    setEditingReportId(report.id);
    setBuilderInitialPhotos(null);
    setBuilderInitialVoiceMemos(null);
    setBuilderDraft(rest);
    setSection('builder');
  };

  const openDuplicateReport = (report: ServiceReport) => {
    const { id: _id, ownerId: _ownerId, createdAt: _c, updatedAt: _u, ...rest } = report;
    const dupTechName = rest.technicianName || profile.displayName || 'Service Engineer';
    const nextSeriesNumber = getNextSequentialReportNumber(reports, dupTechName);
    setEditingReportId(null);
    setBuilderInitialPhotos(null);
    setBuilderInitialVoiceMemos(null);
    setBuilderDraft({
      ...rest,
      reportNumber: nextSeriesNumber,
      status: 'Draft',
      equipmentModel: '',
      technicianSignature: '',
      clientSignature: '',
    });
    setSection('builder');
    showToast(`Duplicated into new draft report #${nextSeriesNumber}.`);
  };

  const handleResumeRecoverableDraft = () => {
    if (!recoverableDraft) return;
    setEditingReportId(recoverableDraft.editingId);
    setBuilderDraft(recoverableDraft.draft);
    setBuilderInitialPhotos(recoverableDraft.photos ?? []);
    setBuilderInitialVoiceMemos(recoverableDraft.voiceMemos ?? []);
    setRecoverableDraft(null);
    setSection('builder');
    showToast('Resumed auto-saved offline draft.');
  };

  const handleDiscardRecoverableDraft = () => {
    void clearActiveBuilderDraft();
    setRecoverableDraft(null);
    showToast('Unsaved offline draft discarded.');
  };

  const ensureClientSavedLocally = useCallback(
    async (draft: ServiceReportDraft): Promise<string> => {
      const companyName = draft.clientName.trim();
      const siteAddress = draft.siteAddress.trim();
      if (!companyName) return '';

      const knownClients = clientsRef.current;
      const shouldBeActiveAmc = draft.serviceType === 'Preventive Maintenance';
      const norm = (val: string) => val.trim().toLowerCase().replace(/\s+/g, ' ');
      const targetCompany = norm(companyName);
      const targetAddress = norm(siteAddress);

      // 1. Exact company + address match
      const exactMatch = knownClients.find((c) => {
        if (norm(c.companyName) !== targetCompany) return false;
        const combined = norm([c.siteName, c.address].filter(Boolean).join(' — '));
        const rawAddr = norm(c.address);
        return combined === targetAddress || rawAddr === targetAddress;
      });
      if (exactMatch) {
        if (shouldBeActiveAmc && exactMatch.amcStatus !== 'Active AMC') {
          const updated: ClientSite = {
            id: exactMatch.id,
            ...sanitizeClientPayload(
              {
                companyName: exactMatch.companyName,
                siteName: exactMatch.siteName,
                address: exactMatch.address || siteAddress,
                contactPerson: exactMatch.contactPerson || draft.contactPerson.trim(),
                contactPhone: exactMatch.contactPhone || draft.contactPhone.trim(),
                contactEmail: exactMatch.contactEmail,
                amcStatus: 'Active AMC',
                primaryEquipment:
                  exactMatch.primaryEquipment ||
                  [draft.equipmentCategory, draft.equipmentBrand, draft.equipmentModel]
                    .filter(Boolean)
                    .join(' '),
              },
              exactMatch.ownerId || WORKSPACE_OWNER_ID
            ),
          };
          await upsertLocalClient(updated);
          setClients((prev) =>
            prev
              .map((c) => (c.id === updated.id ? updated : c))
              .sort((a, b) => a.companyName.localeCompare(b.companyName))
          );
        }
        return exactMatch.id;
      }

      // 2. Existing company with empty address
      if (targetAddress) {
        const blankAddrMatch = knownClients.find(
          (c) => norm(c.companyName) === targetCompany && !norm(c.address) && !norm(c.siteName)
        );
        if (blankAddrMatch) {
          const updated: ClientSite = {
            id: blankAddrMatch.id,
            ...sanitizeClientPayload(
              {
                companyName: blankAddrMatch.companyName,
                siteName: blankAddrMatch.siteName,
                address: siteAddress,
                contactPerson: blankAddrMatch.contactPerson || draft.contactPerson.trim(),
                contactPhone: blankAddrMatch.contactPhone || draft.contactPhone.trim(),
                contactEmail: blankAddrMatch.contactEmail,
                amcStatus: shouldBeActiveAmc ? 'Active AMC' : blankAddrMatch.amcStatus,
                primaryEquipment:
                  blankAddrMatch.primaryEquipment ||
                  [draft.equipmentCategory, draft.equipmentBrand, draft.equipmentModel]
                    .filter(Boolean)
                    .join(' '),
              },
              blankAddrMatch.ownerId || WORKSPACE_OWNER_ID
            ),
          };
          await upsertLocalClient(updated);
          setClients((prev) =>
            prev
              .map((c) => (c.id === updated.id ? updated : c))
              .sort((a, b) => a.companyName.localeCompare(b.companyName))
          );
          return blankAddrMatch.id;
        }
      }

      // 3. Auto-create client site locally on device
      const newClientId = makeDocId('cli');
      const newClient: ClientSite = {
        id: newClientId,
        ...sanitizeClientPayload(
          {
            companyName,
            siteName: '',
            address: siteAddress,
            contactPerson: draft.contactPerson.trim(),
            contactPhone: draft.contactPhone.trim(),
            contactEmail: '',
            amcStatus: shouldBeActiveAmc ? 'Active AMC' : 'On-Call',
            primaryEquipment: [
              draft.equipmentCategory,
              draft.equipmentBrand,
              draft.equipmentModel,
            ]
              .filter(Boolean)
              .join(' '),
          },
          WORKSPACE_OWNER_ID
        ),
      };
      await upsertLocalClient(newClient);
      setClients((prev) =>
        [...prev, newClient].sort((a, b) => a.companyName.localeCompare(b.companyName))
      );
      return newClientId;
    },
    []
  );

  // 100% Offline-First Report Save (Draft, Requires Follow-up, or Completed)
  const handleSaveReport = async (
    draft: ServiceReportDraft,
    targetStatus: ReportStatus,
    photos: ReportPhotoDraft[],
    voiceMemos: ReportVoiceMemoDraft[]
  ) => {
    void clearActiveBuilderDraft();
    setRecoverableDraft(null);
    setBuilderInitialPhotos(null);
    setBuilderInitialVoiceMemos(null);

    const savedId = editingReportId ?? makeDocId('rep');
    const knownReports = reportsRef.current;

    let resolvedReportNumber = draft.reportNumber.trim();
    const numTaken = knownReports.some(
      (r) =>
        r.id !== editingReportId &&
        r.reportNumber.trim().toLowerCase() === resolvedReportNumber.toLowerCase()
    );
    if (!resolvedReportNumber || numTaken) {
      resolvedReportNumber = getNextSequentialReportNumber(knownReports, draft.technicianName);
    }

    const resolvedClientId = await ensureClientSavedLocally(draft);

    const sanitized = sanitizeReportPayload(
      {
        ...draft,
        reportNumber: resolvedReportNumber,
        clientId: resolvedClientId,
        status: targetStatus,
      },
      WORKSPACE_OWNER_ID
    );
    const savedReport: ServiceReport = {
      id: savedId,
      ...sanitized,
    };

    // Persist report, photos, voice memos & unit location equipment memory to on-device IndexedDB
    await Promise.all([
      upsertLocalReport(savedReport),
      saveLocalReportPhotos(savedId, photos),
      saveLocalReportVoiceMemos(savedId, voiceMemos),
      persistUnitLocationMemory(savedReport),
    ]);

    setReports((prev) => {
      const idx = prev.findIndex((r) => r.id === savedId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = savedReport;
        return sortReportsDesc(copy);
      }
      return sortReportsDesc([savedReport, ...prev]);
    });

    if (targetStatus === 'Completed') {
      setSelectedDraftIds((prev) => prev.filter((id) => id !== savedId));
    }

    setActiveReportPhotos(photos.map((p) => ({ ...p, persisted: true })));
    setActiveReportVoiceMemos(voiceMemos.map((m) => ({ ...m, persisted: true })));
    setSelectedReportId(savedId);
    setJustFinalizedReportId(targetStatus === 'Completed' ? savedId : null);
    setEditingReportId(null);
    setSection('view-report');

    if (targetStatus === 'Completed') {
      try {
        const pdfResult = await saveFinalizedPdfToFolderOrDownload(
          savedReport,
          photos,
          voiceMemos,
          pdfExportSettings,
          { skipBrowserDownload: true }
        );
        setLastSavedPdfInfo({ reportId: savedId, result: pdfResult });
        showToast(
          pdfResult.method === 'folder'
            ? `Finalized & saved to ${pdfResult.displayPath}. Download PDF anytime below.`
            : `Report ${resolvedReportNumber} finalized & signed. Click Download PDF to save.`
        );
      } catch {
        setLastSavedPdfInfo(null);
        showToast(`Report ${resolvedReportNumber} finalized and saved on device.`);
      }
    } else {
      setLastSavedPdfInfo(null);
      const folderDraftResult = await saveDraftToDeviceFolder(savedReport, photos);
      if (folderDraftResult) {
        showToast(
          `Saved ${targetStatus.toLowerCase()} ${resolvedReportNumber} to ${folderDraftResult.displayPath}.`
        );
      } else {
        showToast(
          editingReportId
            ? `Report ${resolvedReportNumber} updated in device storage.`
            : `Report ${resolvedReportNumber} saved as ${targetStatus} in device storage.`
        );
      }
    }
  };

  const handleBulkFinalizeDrafts = async (
    payload: BulkFinalizePayload
  ): Promise<BulkFinalizeResult> => {
    const targetIdSet = new Set(payload.reportIds);
    const targets = reportsRef.current.filter((r) => targetIdSet.has(r.id) && r.status !== 'Completed');
    const finalizedReports: ServiceReport[] = [];
    const savedResults: Record<string, SavedPdfResult> = {};
    const updatedMap = new Map<string, ServiceReport>();

    for (let i = 0; i < targets.length; i += 1) {
      const draftRep = targets[i];
      const nextTechSig = payload.overrideExistingSignatures
        ? payload.technicianSignature || draftRep.technicianSignature
        : draftRep.technicianSignature || payload.technicianSignature;
      const nextClientSig = payload.overrideExistingSignatures
        ? payload.clientSignature || draftRep.clientSignature
        : draftRep.clientSignature || payload.clientSignature;
      const nextClientSignerName =
        payload.clientSignerName || draftRep.clientSignerName || draftRep.contactPerson;

      const sanitized = sanitizeReportPayload(
        {
          ...draftRep,
          technicianName: payload.technicianName || draftRep.technicianName,
          technicianSignature: nextTechSig,
          clientSignerName: nextClientSignerName,
          clientSignature: nextClientSig,
          status: 'Completed',
        },
        draftRep.ownerId || WORKSPACE_OWNER_ID
      );
      const finalizedRep: ServiceReport = {
        id: draftRep.id,
        ...sanitized,
      };

      await Promise.all([
        upsertLocalReport(finalizedRep),
        persistUnitLocationMemory(finalizedRep),
      ]);

      const [repPhotos, repVoiceMemos] = await Promise.all([
        loadLocalReportPhotos(finalizedRep.id),
        loadLocalReportVoiceMemos(finalizedRep.id),
      ]);

      try {
        const res = await saveFinalizedPdfToFolderOrDownload(
          finalizedRep,
          repPhotos,
          repVoiceMemos,
          pdfExportSettings,
          { skipBrowserDownload: true, interactivePermission: i === 0 }
        );
        savedResults[finalizedRep.id] = res;
      } catch {
        // Non-fatal PDF archive failure during batch finalization
      }

      finalizedReports.push(finalizedRep);
      updatedMap.set(finalizedRep.id, finalizedRep);
    }

    if (finalizedReports.length > 0) {
      setReports((prev) =>
        sortReportsDesc(prev.map((r) => updatedMap.get(r.id) ?? r))
      );
      setSelectedDraftIds((prev) => prev.filter((id) => !targetIdSet.has(id)));
      showToast(
        `Finalized & signed ${finalizedReports.length} report${
          finalizedReports.length === 1 ? '' : 's'
        } together.`
      );
    }

    return { finalizedReports, savedResults };
  };

  const handleDownloadRowPdf = async (rep: ServiceReport) => {
    try {
      const [rowPhotos, rowVoiceMemos] = await Promise.all([
        loadLocalReportPhotos(rep.id),
        loadLocalReportVoiceMemos(rep.id),
      ]);
      await downloadServiceReportPdf(rep, rowPhotos, rowVoiceMemos, pdfExportSettings);
      showToast(`Downloaded PDF for report ${rep.reportNumber}.`);
    } catch {
      showToast('Unable to download PDF for this report.');
    }
  };

  const handleDownloadBulkPdfs = async (reps: ServiceReport[]) => {
    let count = 0;
    for (let i = 0; i < reps.length; i += 1) {
      const rep = reps[i];
      const [rowPhotos, rowVoiceMemos] = await Promise.all([
        loadLocalReportPhotos(rep.id),
        loadLocalReportVoiceMemos(rep.id),
      ]);
      await downloadServiceReportPdf(rep, rowPhotos, rowVoiceMemos, pdfExportSettings);
      count += 1;
      if (i < reps.length - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 280));
      }
    }
    if (count > 0) {
      showToast(`Downloaded ${count} finalized PDF report${count === 1 ? '' : 's'}.`);
    }
  };

  const handleCopyReportDirectLink = async (rep: ServiceReport) => {
    try {
      const url = buildFinalizedReportUrl(rep);
      await navigator.clipboard.writeText(url);
      showToast(`Direct link copied for report ${rep.reportNumber}.`);
    } catch {
      showToast('Unable to copy direct link.');
    }
  };

  // Direct Site Photo handlers on View Report (100% local device storage)
  const handleAddPhotoDirect = async (photo: ReportPhotoDraft) => {
    if (!selectedReport) return;
    const nextPhotos = [...activeReportPhotos, { ...photo, persisted: true }];
    await saveLocalReportPhotos(selectedReport.id, nextPhotos);
    setActiveReportPhotos(nextPhotos);
    if (selectedReport.status !== 'Completed') {
      void saveDraftToDeviceFolder(selectedReport, nextPhotos);
    }
    showToast('Site photo saved to device storage.');
  };

  const handleUpdatePhotoCaptionDirect = async (photoId: string, caption: string) => {
    if (!selectedReport) return;
    const nextPhotos = activeReportPhotos.map((p) =>
      p.id === photoId ? { ...p, caption: caption.trim().slice(0, 200) } : p
    );
    await saveLocalReportPhotos(selectedReport.id, nextPhotos);
    setActiveReportPhotos(nextPhotos);
  };

  const handleDeletePhotoDirect = async (photoId: string) => {
    if (!selectedReport) return;
    const nextPhotos = activeReportPhotos.filter((p) => p.id !== photoId);
    await saveLocalReportPhotos(selectedReport.id, nextPhotos);
    setActiveReportPhotos(nextPhotos);
    showToast('Site photo removed.');
  };

  // Direct Voice Memo handlers on View Report (100% local device storage)
  const handleAddVoiceMemoDirect = async (memo: ReportVoiceMemoDraft) => {
    if (!selectedReport) return;
    const nextMemos = [...activeReportVoiceMemos, { ...memo, persisted: true }];
    await saveLocalReportVoiceMemos(selectedReport.id, nextMemos);
    setActiveReportVoiceMemos(nextMemos);
    showToast('Voice memo saved to device storage.');
  };

  const handleUpdateVoiceMemoTitleDirect = async (memoId: string, title: string) => {
    if (!selectedReport) return;
    const nextMemos = activeReportVoiceMemos.map((m) =>
      m.id === memoId ? { ...m, title: title.trim().slice(0, 160) } : m
    );
    await saveLocalReportVoiceMemos(selectedReport.id, nextMemos);
    setActiveReportVoiceMemos(nextMemos);
  };

  const handleDeleteVoiceMemoDirect = async (memoId: string) => {
    if (!selectedReport) return;
    const nextMemos = activeReportVoiceMemos.filter((m) => m.id !== memoId);
    await saveLocalReportVoiceMemos(selectedReport.id, nextMemos);
    setActiveReportVoiceMemos(nextMemos);
    showToast('Voice memo removed.');
  };

  const handleDeleteReport = async (reportId: string) => {
    await Promise.all([deleteLocalReport(reportId), deleteArchivedPdf(reportId)]);
    setReports((prev) => prev.filter((r) => r.id !== reportId));
    if (selectedReportId === reportId) {
      setSelectedReportId(null);
      setSection('reports');
    }
    showToast('Service report deleted from device storage.');
  };

  const unhideClientKeys = useCallback((companyName: string, siteAddress: string) => {
    const exactKey = makeClientOptionDedupeKey(companyName, siteAddress);
    const companyOnlyKey = `${normalizeClientText(companyName)}||*`;
    setHiddenClientKeys((prev) => {
      const next = prev.filter((k) => k !== exactKey && k !== companyOnlyKey);
      if (next.length !== prev.length) {
        saveHiddenClientOptionKeys(next);
      }
      return next;
    });
  }, []);

  const hideClientKeys = useCallback((keysToAdd: string[]) => {
    setHiddenClientKeys((prev) => {
      const set = new Set(prev);
      for (const k of keysToAdd) {
        if (k) set.add(k);
      }
      const next = Array.from(set);
      saveHiddenClientOptionKeys(next);
      return next;
    });
  }, []);

  const handleCreateClient = async (draft: ClientSiteDraft) => {
    const newId = makeDocId('cli');
    const newClient: ClientSite = {
      id: newId,
      ...sanitizeClientPayload(draft, WORKSPACE_OWNER_ID),
    };
    await upsertLocalClient(newClient);
    setClients((prev) =>
      [...prev, newClient].sort((a, b) => a.companyName.localeCompare(b.companyName))
    );
    const fullAddr = [draft.siteName, draft.address].filter(Boolean).join(' — ');
    unhideClientKeys(draft.companyName, fullAddr);
    showToast(`Client site "${newClient.companyName}" saved to device storage.`);
  };

  const handleSaveChallan = async (
    draft: DeliveryChallanDraft,
    targetStatus: DeliveryChallanStatus,
    targetEditingId: string | null
  ): Promise<DeliveryChallan> => {
    let resolvedChallanNum = draft.challanNumber.trim();
    const numConflict = challans.some(
      (c) =>
        c.id !== targetEditingId &&
        c.challanNumber.trim().toLowerCase() === resolvedChallanNum.toLowerCase()
    );
    if (!resolvedChallanNum || numConflict) {
      resolvedChallanNum = getNextSequentialChallanNumber(challans);
    }

    const sanitized = sanitizeChallanPayload(
      { ...draft, challanNumber: resolvedChallanNum, status: targetStatus },
      WORKSPACE_OWNER_ID
    );
    const savedId = targetEditingId ?? makeDocId('dc');
    const savedChallan: DeliveryChallan = { id: savedId, ...sanitized };

    await upsertLocalChallan(savedChallan);
    setChallans((prev) => {
      const idx = prev.findIndex((c) => c.id === savedId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = savedChallan;
        return sortChallansDesc(copy);
      }
      return sortChallansDesc([savedChallan, ...prev]);
    });

    return savedChallan;
  };

  const handleDeleteChallan = async (challanId: string) => {
    await deleteLocalChallan(challanId);
    setChallans((prev) => prev.filter((c) => c.id !== challanId));
    showToast('Delivery challan deleted.');
  };

  const handleUpdateClient = async (
    id: string,
    draft: ClientSiteDraft,
    syncRenameToReports = true
  ) => {
    const existingClient = clients.find((c) => c.id === id);
    const updatedClient: ClientSite = {
      id,
      ...sanitizeClientPayload(draft, existingClient?.ownerId || WORKSPACE_OWNER_ID),
    };
    await upsertLocalClient(updatedClient);
    setClients((prev) =>
      prev
        .map((c) => (c.id === id ? updatedClient : c))
        .sort((a, b) => a.companyName.localeCompare(b.companyName))
    );

    const oldName = existingClient?.companyName.trim() || '';
    const newName = updatedClient.companyName;
    const newFullAddr = [draft.siteName, draft.address].filter(Boolean).join(' — ');
    unhideClientKeys(newName, newFullAddr);

    let syncedReportsCount = 0;
    if (
      syncRenameToReports &&
      oldName &&
      newName &&
      normalizeClientText(oldName) !== normalizeClientText(newName)
    ) {
      const oldNorm = normalizeClientText(oldName);
      const updatedReports: ServiceReport[] = [];
      for (const rep of reports) {
        if (rep.clientId === id || normalizeClientText(rep.clientName) === oldNorm) {
          const nextRep: ServiceReport = { ...rep, clientName: newName };
          await upsertLocalReport(nextRep);
          updatedReports.push(nextRep);
          syncedReportsCount += 1;
        } else {
          updatedReports.push(rep);
        }
      }
      if (syncedReportsCount > 0) {
        setReports(sortReportsDesc(updatedReports));
      }
    }

    showToast(
      syncedReportsCount > 0
        ? `Client renamed to "${newName}" & updated across ${syncedReportsCount} report${syncedReportsCount === 1 ? '' : 's'}.`
        : `Client site "${newName}" updated.`
    );
  };

  const handleRenameHistoricalClient = async (
    oldCompanyName: string,
    newCompanyName: string,
    oldSiteAddress: string,
    newSiteAddress: string
  ) => {
    const cleanNewName = newCompanyName.trim().slice(0, 160).toUpperCase();
    const cleanNewAddr = newSiteAddress.trim().slice(0, 400);
    if (!cleanNewName) return;

    const oldNameNorm = normalizeClientText(oldCompanyName);
    const oldAddrNorm = normalizeClientText(oldSiteAddress);
    let updatedCount = 0;
    const nextReports: ServiceReport[] = [];

    for (const rep of reports) {
      if (
        normalizeClientText(rep.clientName) === oldNameNorm &&
        (!oldAddrNorm || normalizeClientText(rep.siteAddress) === oldAddrNorm)
      ) {
        const updatedRep: ServiceReport = {
          ...rep,
          clientName: cleanNewName,
          siteAddress: cleanNewAddr,
        };
        await upsertLocalReport(updatedRep);
        nextReports.push(updatedRep);
        updatedCount += 1;
      } else {
        nextReports.push(rep);
      }
    }

    if (updatedCount > 0) {
      setReports(sortReportsDesc(nextReports));
    }

    unhideClientKeys(cleanNewName, cleanNewAddr);
    showToast(
      updatedCount > 0
        ? `Client name updated to "${cleanNewName}" across ${updatedCount} report${updatedCount === 1 ? '' : 's'}.`
        : `Client name updated to "${cleanNewName}".`
    );
  };

  const handleDeleteClient = async (id: string) => {
    const existingClient = clients.find((c) => c.id === id);
    await deleteLocalClient(id);
    setClients((prev) => prev.filter((c) => c.id !== id));

    const linkedReports = reports.filter((r) => r.clientId === id);
    if (linkedReports.length > 0) {
      const nextReports = reports.map((r) => (r.clientId === id ? { ...r, clientId: '' } : r));
      for (const rep of linkedReports) {
        await upsertLocalReport({ ...rep, clientId: '' });
      }
      setReports(nextReports);
    }

    if (existingClient) {
      const fullAddr = [existingClient.siteName, existingClient.address]
        .filter(Boolean)
        .join(' — ');
      hideClientKeys([
        makeClientOptionDedupeKey(existingClient.companyName, fullAddr),
        `${normalizeClientText(existingClient.companyName)}||*`,
      ]);
    }

    showToast(
      existingClient ? `Client "${existingClient.companyName}" deleted.` : 'Client site deleted.'
    );
  };

  const handleRemoveHistoricalClientOption = (companyName: string, siteAddress: string) => {
    hideClientKeys([makeClientOptionDedupeKey(companyName, siteAddress)]);
    showToast(`Removed "${companyName}" from saved client list.`);
  };

  const fetchReportPhotosForDownload = useCallback(
    async (reportId: string): Promise<ReportPhotoDraft[]> => loadLocalReportPhotos(reportId),
    []
  );

  const fetchReportVoiceMemosForDownload = useCallback(
    async (reportId: string): Promise<ReportVoiceMemoDraft[]> =>
      loadLocalReportVoiceMemos(reportId),
    []
  );

  const handleImportWorkspaceData = useCallback(
    async (data: {
      reports: ServiceReport[];
      clients: ClientSite[];
      challans: DeliveryChallan[];
      photosByReportId: Record<string, ReportPhotoDraft[]>;
    }) => {
      let reportsImported = 0;
      let clientsImported = 0;
      let challansImported = 0;

      const repMap = new Map(reportsRef.current.map((r) => [r.id, r]));
      for (const rawRep of data.reports) {
        const id = rawRep.id || makeDocId('rep');
        const sanitized = sanitizeReportPayload(rawRep, WORKSPACE_OWNER_ID);
        const normalized: ServiceReport = { id, ...sanitized };
        await Promise.all([
          upsertLocalReport(normalized),
          persistUnitLocationMemory(normalized),
        ]);
        repMap.set(id, normalized);
        const importedPhotos = data.photosByReportId[rawRep.id] ?? data.photosByReportId[id];
        if (importedPhotos && importedPhotos.length > 0) {
          await saveLocalReportPhotos(id, importedPhotos);
        }
        reportsImported += 1;
      }
      if (reportsImported > 0) {
        setReports(sortReportsDesc(Array.from(repMap.values())));
      }

      const cliMap = new Map(clientsRef.current.map((c) => [c.id, c]));
      for (const rawCli of data.clients) {
        const id = rawCli.id || makeDocId('cli');
        const normalized: ClientSite = {
          id,
          ...sanitizeClientPayload(rawCli, WORKSPACE_OWNER_ID),
        };
        await upsertLocalClient(normalized);
        cliMap.set(id, normalized);
        clientsImported += 1;
      }
      if (clientsImported > 0) {
        setClients(
          Array.from(cliMap.values()).sort((a, b) => a.companyName.localeCompare(b.companyName))
        );
      }

      if (data.challans.length > 0) {
        const chalMap = new Map(challans.map((c) => [c.id, c]));
        for (const rawCh of data.challans) {
          const id = rawCh.id || makeDocId('dc');
          const normalized: DeliveryChallan = {
            id,
            ...sanitizeChallanPayload(rawCh, WORKSPACE_OWNER_ID),
          };
          await upsertLocalChallan(normalized);
          chalMap.set(id, normalized);
          challansImported += 1;
        }
        setChallans(sortChallansDesc(Array.from(chalMap.values())));
      }

      return { reportsImported, clientsImported, challansImported };
    },
    [challans]
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profName.trim()) return;
    setSavingProfile(true);
    try {
      const updated: UserProfile = {
        ...profile,
        displayName: profName.trim().slice(0, 120),
        designation: profDesignation.trim().slice(0, 100),
        employeeCode: profCode.trim().slice(0, 40),
      };
      saveStoredEngineerProfile(updated);
      setProfile(updated);
      setProfileModalOpen(false);
      showToast('Technician profile updated.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredReports.length === 0) return;
    const headers = [
      'Report Number',
      'Service Date',
      'Status',
      'Service Type',
      'Client Name',
      'Site Address',
      'Technician',
      'Equipment Category',
      'Brand',
      'Model',
      'Setpoint C',
      'Supply Temp C',
      'Return Temp C',
      'Delta-T C',
      'Ambient Temp C',
      'Inlet Water Temp C',
      'Outlet Water Temp C',
      'Suction PSI',
      'Discharge PSI',
      'Supply Voltage RY/YB/RB (V)',
      'Compressor Amps RYB (A)',
      'Blower Motor Amps RYB (A)',
    ];

    const escapeCsv = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;

    const rows = filteredReports.map((r) => {
      const dt = calculateDeltaT(r.readings);
      return [
        r.reportNumber,
        r.serviceDate,
        r.status,
        r.serviceType,
        r.clientName,
        r.siteAddress,
        r.technicianName,
        r.equipmentCategory,
        r.equipmentBrand,
        r.equipmentModel,
        r.readings.setpointTemp || '',
        r.readings.supplyAirTemp,
        r.readings.returnAirTemp,
        dt.value !== null ? dt.value.toFixed(1) : '',
        r.readings.ambientTemp,
        r.readings.inletWaterTemp || '',
        r.readings.outletWaterTemp || '',
        r.readings.suctionPressure,
        r.readings.dischargePressure,
        formatRybVoltage(r.readings),
        formatRybCompressorAmps(r.readings),
        formatRybBlowerAmps(r.readings),
      ]
        .map(escapeCsv)
        .join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gromos-india-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const navItems: {
    id: ActiveSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'reports', label: 'Service Reports', icon: FileText },
    { id: 'analytics', label: 'Client Analytics', icon: PieChart },
    { id: 'builder', label: 'New Report', icon: FilePlus2 },
    { id: 'challans', label: 'Delivery Challans', icon: Truck },
    { id: 'clients', label: 'Clients & Sites', icon: Building2 },
    { id: 'templates', label: 'Service Templates', icon: ClipboardList },
  ];

  const breadcrumbLabel =
    section === 'reports'
      ? ''
      : section === 'analytics'
        ? 'Client Analytics'
        : section === 'builder'
          ? editingReportId
            ? `Edit Report / ${builderDraft?.reportNumber ?? ''}`
            : 'New Service Report'
          : section === 'view-report'
            ? `${selectedReport?.reportNumber ?? 'Document'}`
            : section === 'challans'
              ? 'Delivery Challans'
              : section === 'clients'
                ? 'Clients & Facility Sites'
                : 'Service Templates';

  return (
    <div className="min-h-screen bg-[#F7F9FC] flex">
      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <BrandEmblem className="w-7 h-7 shrink-0" />
          <div className="min-w-0 leading-tight">
            <span className="block text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
              GROMOS INDIA
            </span>
            <span className="block text-[10.5px] font-medium text-slate-500 whitespace-nowrap truncate">
              Enhanced Air Conditioning
            </span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              section === item.id || (section === 'view-report' && item.id === 'reports');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'builder') {
                    openNewReport();
                  } else {
                    setSection(item.id);
                  }
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0B5CAD]/10 text-[#0B5CAD]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-slate-100 space-y-1.5">
            <button
              type="button"
              onClick={() => setDeviceStorageModalOpen(true)}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left rounded-lg border transition-colors cursor-pointer ${
                linkedFolderName
                  ? 'text-emerald-800 bg-emerald-50/70 border-emerald-200 hover:bg-emerald-50'
                  : 'text-[#0B5CAD] bg-blue-50/70 border-blue-200 hover:bg-blue-50'
              }`}
            >
              {linkedFolderName ? (
                <FolderCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <HardDrive className="w-4 h-4 shrink-0" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold truncate">Device Storage</span>
                <span className="block text-[10px] font-mono text-slate-500 truncate">
                  {linkedFolderName
                    ? `${linkedFolderName}/${COMPANY_FOLDER_NAME}`
                    : `${metrics.total} saved offline`}
                </span>
              </span>
            </button>
          </div>
        </nav>

        {/* Technician Profile & Offline App Install Footer */}
        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {profile.displayName || 'Service Engineer'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {profile.designation || 'HVAC Service Engineer'}
              {profile.employeeCode ? ` · ${profile.employeeCode}` : ''}
            </p>
          </div>
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserCog className="w-3.5 h-3.5" />
            Engineer Profile
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                <BrandEmblem className="w-7 h-7 shrink-0" />
                <div className="min-w-0 leading-tight">
                  <span className="block text-sm font-bold text-slate-900 truncate">
                    GROMOS INDIA
                  </span>
                  <span className="block text-[10.5px] font-medium text-slate-500 truncate">
                    Enhanced Air Conditioning
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  section === item.id || (section === 'view-report' && item.id === 'reports');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'builder') {
                        openNewReport();
                      } else {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-[#0B5CAD]/10 text-[#0B5CAD]' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <div className="pt-2 mt-2 border-t border-slate-100 space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setDeviceStorageModalOpen(true);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left rounded-lg border ${
                    linkedFolderName
                      ? 'text-emerald-800 bg-emerald-50/70 border-emerald-200'
                      : 'text-[#0B5CAD] bg-blue-50/70 border-blue-200'
                  }`}
                >
                  {linkedFolderName ? (
                    <FolderCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <HardDrive className="w-4 h-4 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold truncate">Device Storage</span>
                    <span className="block text-[10px] font-mono text-slate-500 truncate">
                      {linkedFolderName
                        ? `${linkedFolderName}/${COMPANY_FOLDER_NAME}`
                        : `${metrics.total} saved offline`}
                    </span>
                  </span>
                </button>
              </div>
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2.5">
              <PWAInstallButton />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 truncate">
                  {profile.displayName || 'Service Engineer'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setProfileModalOpen(true);
                  }}
                  className="text-xs font-medium text-[#0B5CAD] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Profile
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-8 pt-5 pb-4 sm:pt-6 sm:pb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => {
                  setA4PreviewOpen(false);
                  setSection('reports');
                }}
                className="min-w-0 leading-tight text-left hover:opacity-80 transition-opacity cursor-pointer"
                title="Go directly to Service Reports"
              >
                <span className="font-bold text-slate-900 whitespace-nowrap">GROMOS INDIA</span>
                {!breadcrumbLabel && (
                  <span className="block text-[11px] font-medium text-slate-500 whitespace-nowrap">
                    Enhanced Air Conditioning
                  </span>
                )}
              </button>
              {breadcrumbLabel && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    /
                  </span>
                  <span className="font-semibold text-slate-900 truncate">{breadcrumbLabel}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {section !== 'reports' && (
              <button
                type="button"
                onClick={() => {
                  setA4PreviewOpen(false);
                  setSection('reports');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B5CAD] bg-blue-50/80 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Service Reports
              </button>
            )}
            <button
              type="button"
              onClick={() => openNewReport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Service Report
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {toast && (
          <div className="no-print fixed bottom-6 right-5 z-40 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-lg shadow-lg">
            {toast}
          </div>
        )}

        <main className="flex-1 px-4 sm:px-8 pt-8 pb-16 sm:pt-10 sm:pb-20 max-w-[1280px] w-full mx-auto">
          {/* Unsaved Draft Recovery Bar */}
          {section !== 'builder' && recoverableDraft && (
            <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <RotateCcw className="w-4 h-4 text-[#0B5CAD] shrink-0" />
                <p className="leading-snug truncate">
                  Unsaved offline draft recovered for{' '}
                  <span className="font-semibold text-slate-900">
                    {recoverableDraft.draft.clientName || 'Untitled Client'}
                  </span>{' '}
                  <span className="font-mono text-slate-500">
                    (#{recoverableDraft.draft.reportNumber})
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDiscardRecoverableDraft}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleResumeRecoverableDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B5CAD] bg-[#0B5CAD]/10 border border-[#0B5CAD]/25 rounded-lg hover:bg-[#0B5CAD]/15 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Resume Draft
                </button>
              </div>
            </div>
          )}

          {/* SECTION: REPORTS DASHBOARD & LEDGER */}
          {section === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900">
                    HVAC Field Service Reports
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Works 100% offline — save drafts and finalized A4 PDF reports directly to your
                    device storage.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeviceStorageModalOpen(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      linkedFolderName
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70'
                        : 'text-[#0B5CAD] bg-blue-50/80 border-blue-200 hover:bg-blue-50'
                    }`}
                  >
                    {linkedFolderName ? (
                      <FolderCheck className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <HardDrive className="w-3.5 h-3.5" />
                    )}
                    {linkedFolderName ? `Folder: ${linkedFolderName}` : 'Device Storage'}
                    {metrics.total > 0 && (
                      <span className="font-mono tabular-nums">({metrics.total})</span>
                    )}
                  </button>

                  {filteredReports.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download CSV
                    </button>
                  )}
                </div>
              </div>

              {/* 4-Column Flat Metric Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="p-5">
                  <p className="text-xs text-slate-500">Total Service Reports</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {metrics.total}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Finalized &amp; Signed</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {metrics.completed}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Requires Follow-Up</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                    {metrics.followUp}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Active AMC Client Sites</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#0B5CAD] mt-1">
                    {metrics.activeAmc}
                  </p>
                </div>
              </div>

              {/* Quick Start Action Grid */}
              <section aria-label="Quick Start service tasks" className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Quick Start
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Start a new report with pre-selected service type and inspection checklist.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('templates')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0B5CAD] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    All Templates ({SERVICE_TEMPLATES.length})
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      templateId: 'pm-standard',
                      label: 'New Preventive Maintenance',
                      subtitle: 'Scheduled coil, filter & electrical PM',
                      icon: ClipboardCheck,
                      iconWrapClass: 'bg-blue-50 border-blue-100 text-[#0B5CAD]',
                    },
                    {
                      templateId: 'breakdown-diagnostic',
                      label: 'New Breakdown Call',
                      subtitle: 'Fault diagnosis, pressure & repair log',
                      icon: Wrench,
                      iconWrapClass: 'bg-amber-50 border-amber-100 text-amber-700',
                    },
                    {
                      templateId: 'chiller-ahu-audit',
                      label: 'New AMC Inspection',
                      subtitle: 'Chiller plant, AHU & water delta-T',
                      icon: Gauge,
                      iconWrapClass: 'bg-emerald-50 border-emerald-100 text-emerald-700',
                    },
                    {
                      templateId: 'installation-standard',
                      label: 'New Installation',
                      subtitle: 'Mounting, piping, vacuum & startup',
                      icon: HardHat,
                      iconWrapClass: 'bg-slate-100 border-slate-200 text-slate-700',
                    },
                  ].map((action) => {
                    const tpl =
                      SERVICE_TEMPLATES.find((t) => t.id === action.templateId) ??
                      SERVICE_TEMPLATES[0];
                    const Icon = action.icon;
                    return (
                      <button
                        key={action.templateId}
                        type="button"
                        onClick={() => openNewReport(tpl)}
                        className="group bg-white border border-slate-200 hover:border-[#0B5CAD] hover:bg-blue-50/25 rounded-xl p-4 text-left transition-colors flex flex-col justify-between gap-3 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${action.iconWrapClass}`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-[#0B5CAD] group-hover:translate-x-0.5 transition-all shrink-0 mt-0.5" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-slate-900 group-hover:text-[#0B5CAD] transition-colors leading-snug">
                            {action.label}
                          </p>
                          <p className="text-xs text-slate-500 leading-snug">{action.subtitle}</p>
                        </div>
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                          <span className="truncate">{tpl.defaultCategory}</span>
                          <span className="shrink-0">{tpl.checklistLabels.length} checks</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Monthly Service Performance Bar Chart */}
              <MonthlyPerformanceChart
                reports={reports}
                loading={loadingReports}
                selectedMonth={selectedMonth}
                onSelectMonth={setSelectedMonth}
                onCreateFirstReport={() => openNewReport()}
              />

              {/* Search & Filter Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
                  <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by report #, client, site, model, or engineer..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                    />
                  </div>

                  <select
                    aria-label="Filter by service type"
                    value={serviceTypeFilter}
                    onChange={(e) => setServiceTypeFilter(e.target.value as 'All' | ServiceType)}
                    className="px-3 py-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                  >
                    <option value="All">All Service Types</option>
                    {SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>

                  {selectedMonth && (
                    <button
                      type="button"
                      onClick={() => setSelectedMonth(null)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5CAD] bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Month: {formatMonthKeyDisplay(selectedMonth)}</span>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {metrics.coolingAlerts > 0 && (
                    <button
                      type="button"
                      onClick={() => setCoolingIssueOnly((prev) => !prev)}
                      title="Filter reports with Delta-T below 5°C (potential cooling issue)"
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        coolingIssueOnly
                          ? 'text-white bg-red-600 border-red-600 hover:bg-red-700'
                          : 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100/70'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Cooling Alert (ΔT &lt; 5°C)</span>
                      <span className="font-mono tabular-nums">({metrics.coolingAlerts})</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 overflow-x-auto">
                  {(['All', 'Draft', 'Requires Follow-up', 'Completed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        statusFilter === st
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Multi-Draft Selection & Bulk Sign Action Bar */}
              {(selectedDraftIds.length > 0 || visibleDraftReports.length > 1) && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
                    selectedDraftIds.length > 0
                      ? 'bg-blue-50/90 border-blue-200 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PenTool className="w-4 h-4 text-[#0B5CAD] shrink-0" />
                    {selectedDraftIds.length > 0 ? (
                      <p className="font-medium">
                        <span className="font-bold font-mono text-[#0B5CAD]">
                          {selectedDraftIds.length}
                        </span>{' '}
                        draft report{selectedDraftIds.length === 1 ? '' : 's'} selected — sign once
                        to finalize all together and download PDFs.
                      </p>
                    ) : (
                      <p>
                        You have{' '}
                        <strong className="font-semibold text-slate-900">
                          {visibleDraftReports.length} draft reports
                        </strong>
                        . Select multiple drafts to sign &amp; finalize all at one time.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {visibleDraftReports.length > 0 &&
                      selectedDraftIds.length < visibleDraftReports.length && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDraftIds(visibleDraftReports.map((r) => r.id))
                          }
                          className="px-3 py-1.5 text-xs font-medium text-[#0B5CAD] bg-white border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          Select All Drafts ({visibleDraftReports.length})
                        </button>
                      )}
                    {selectedDraftIds.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedDraftIds([])}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setBulkSignDraftIds([...selectedDraftIds])}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors cursor-pointer"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          Sign &amp; Finalize Selected ({selectedDraftIds.length})
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* High-Density Reports Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {loadingReports ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3, 4].map((row) => (
                      <div key={row} className="h-10 bg-slate-100 rounded-md" />
                    ))}
                  </div>
                ) : filteredReports.length === 0 ? (
                  <div className="py-16 px-6 text-center space-y-3">
                    <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {reports.length === 0
                          ? 'No service reports created yet'
                          : 'No reports match your current filters'}
                      </p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        {reports.length === 0
                          ? 'Create your first offline HVAC service report to log thermal readings, inspection checks, spare parts, and digital signatures directly on device storage.'
                          : 'Clear the search box or switch the status filter to view all records.'}
                      </p>
                    </div>
                    {reports.length === 0 && (
                      <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => openNewReport()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Create First Service Report
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeviceStorageModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <HardDrive className="w-3.5 h-3.5" />
                          Connect Device Folder / Import
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-3 pl-4 pr-1 w-9 text-left">
                            {visibleDraftReports.length > 0 && (
                              <input
                                type="checkbox"
                                checked={
                                  visibleDraftReports.length > 0 &&
                                  visibleDraftReports.every((r) => selectedDraftIds.includes(r.id))
                                }
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedDraftIds(visibleDraftReports.map((r) => r.id));
                                  } else {
                                    const visIds = new Set(visibleDraftReports.map((r) => r.id));
                                    setSelectedDraftIds((prev) =>
                                      prev.filter((id) => !visIds.has(id))
                                    );
                                  }
                                }}
                                title="Select all visible draft reports to sign & finalize at once"
                                aria-label="Select all visible draft reports"
                                className="rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD] cursor-pointer"
                              />
                            )}
                          </th>
                          <th className="text-left font-medium py-3 px-4">Report No.</th>
                          <th className="text-left font-medium py-3 px-4">Date</th>
                          <th className="text-left font-medium py-3 px-4">Client &amp; Equipment</th>
                          <th className="text-left font-medium py-3 px-4">Service Type</th>
                          <th className="text-right font-medium py-3 px-4">ΔT / Suction</th>
                          <th className="text-left font-medium py-3 px-4">Status</th>
                          <th className="text-right font-medium py-3 px-4">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredReports.map((rep) => {
                          const dt = calculateDeltaT(rep.readings);
                          const isCoolingIssue = hasLowDeltaTCoolingIssue(rep.readings);
                          const isDraftSelectable = rep.status !== 'Completed';
                          const isDraftSelected = selectedDraftIds.includes(rep.id);
                          return (
                            <tr
                              key={rep.id}
                              className={`transition-colors ${
                                isDraftSelected
                                  ? 'bg-blue-50/50 hover:bg-blue-50/75'
                                  : isCoolingIssue
                                    ? 'bg-red-50/35 hover:bg-red-50/60 border-l-2 border-l-red-500'
                                    : 'hover:bg-slate-50/75'
                              }`}
                            >
                              <td className="py-3 pl-4 pr-1 whitespace-nowrap">
                                {isDraftSelectable ? (
                                  <input
                                    type="checkbox"
                                    checked={isDraftSelected}
                                    onChange={() =>
                                      setSelectedDraftIds((prev) =>
                                        prev.includes(rep.id)
                                          ? prev.filter((id) => id !== rep.id)
                                          : [...prev, rep.id]
                                      )
                                    }
                                    aria-label={`Select draft report ${rep.reportNumber}`}
                                    className="rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD] cursor-pointer"
                                  />
                                ) : (
                                  <span
                                    title="Finalized & Signed"
                                    className="inline-flex text-emerald-600/70"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedReportId(rep.id);
                                    setSection('view-report');
                                  }}
                                  className="font-mono font-semibold text-[#0B5CAD] hover:underline tabular-nums cursor-pointer"
                                >
                                  {rep.reportNumber}
                                </button>
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                {rep.serviceDate}
                              </td>
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedReportId(rep.id);
                                    setSection('view-report');
                                  }}
                                  className="text-left group cursor-pointer"
                                >
                                  <p className="font-semibold text-slate-900 group-hover:text-[#0B5CAD] transition-colors truncate max-w-[220px]">
                                    {rep.clientName}
                                  </p>
                                  <p className="text-slate-500 mt-0.5 truncate max-w-[240px]">
                                    {rep.unitLocation ? `${rep.unitLocation} · ` : ''}
                                    {rep.equipmentCategory}
                                    {rep.equipmentBrand ? ` · ${rep.equipmentBrand}` : ''}
                                    {rep.equipmentModel ? ` ${rep.equipmentModel}` : ''}
                                  </p>
                                </button>
                              </td>
                              <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                                {rep.serviceType}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1">
                                  {isCoolingIssue && (
                                    <AlertTriangle
                                      className="w-3.5 h-3.5 text-red-600 shrink-0"
                                      aria-label="Potential cooling issue: Delta-T below 5°C"
                                    />
                                  )}
                                  <span
                                    className={
                                      isCoolingIssue ? 'text-red-700 font-semibold' : undefined
                                    }
                                    title={
                                      isCoolingIssue && dt.value !== null
                                        ? `Potential cooling issue — Return Air ${rep.readings.returnAirTemp}°C vs Supply Air ${rep.readings.supplyAirTemp}°C (ΔT ${dt.value.toFixed(1)}°C < 5°C)`
                                        : undefined
                                    }
                                  >
                                    {dt.value !== null ? `${dt.value.toFixed(1)}°C` : '—'}
                                  </span>
                                  <span className="text-slate-300 mx-1">/</span>
                                  <span>
                                    {rep.readings.suctionPressure
                                      ? `${rep.readings.suctionPressure} PSI`
                                      : '—'}
                                  </span>
                                </div>
                                {isCoolingIssue && (
                                  <div
                                    title={`Return Air: ${rep.readings.returnAirTemp}°C · Supply Air: ${rep.readings.supplyAirTemp}°C`}
                                    className="text-[10px] font-sans font-semibold text-red-700 mt-0.5"
                                  >
                                    Low ΔT (&lt; 5°C) · Cooling Issue
                                  </div>
                                )}
                              </td>
                              <td
                                className={`py-3 px-4 whitespace-nowrap ${formatStatusColor(
                                  rep.status
                                )}`}
                              >
                                <span>{rep.status}</span>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                {confirmDeleteReportId === rep.id ? (
                                  <div className="inline-flex items-center gap-2">
                                    <span className="text-red-700 font-medium">Delete?</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDeleteReportId(null);
                                        void handleDeleteReport(rep.id);
                                      }}
                                      className="px-2 py-1 text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteReportId(null)}
                                      className="px-2 py-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedReportId(rep.id);
                                        setSection('view-report');
                                      }}
                                      title="View & Print Report"
                                      aria-label={`View ${rep.reportNumber}`}
                                      className="p-1.5 text-slate-500 hover:text-[#0B5CAD] transition-colors cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                    {rep.status === 'Completed' ? (
                                      <button
                                        type="button"
                                        onClick={() => void handleDownloadRowPdf(rep)}
                                        title={`Download finalized PDF for ${rep.reportNumber}`}
                                        aria-label={`Download PDF ${rep.reportNumber}`}
                                        className="p-1.5 text-emerald-600 hover:text-emerald-800 transition-colors cursor-pointer"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setBulkSignDraftIds([rep.id])}
                                        title={`Finalize & Sign ${rep.reportNumber}`}
                                        aria-label={`Finalize and sign ${rep.reportNumber}`}
                                        className="p-1.5 text-[#0B5CAD] hover:text-[#094B8E] transition-colors cursor-pointer"
                                      >
                                        <PenTool className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyReportDirectLink(rep)}
                                      title={`Copy direct link to report ${rep.reportNumber}`}
                                      aria-label={`Copy direct link for ${rep.reportNumber}`}
                                      className="p-1.5 text-slate-500 hover:text-[#0B5CAD] transition-colors cursor-pointer"
                                    >
                                      <Link2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openEditReport(rep)}
                                      title="Edit Report"
                                      aria-label={`Edit ${rep.reportNumber}`}
                                      className="p-1.5 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openDuplicateReport(rep)}
                                      title="Duplicate Report"
                                      aria-label={`Duplicate ${rep.reportNumber}`}
                                      className="p-1.5 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
                                    >
                                      <Files className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteReportId(rep.id)}
                                      title="Delete Report"
                                      aria-label={`Delete ${rep.reportNumber}`}
                                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION: CLIENT ANALYTICS */}
          {section === 'analytics' && (
            <ClientAnalyticsView
              reports={reports}
              clients={clients}
              loading={loadingReports}
              onInspectClientReports={(clientName, serviceType) => {
                setSearchQuery(clientName);
                setStatusFilter('All');
                setServiceTypeFilter(serviceType ?? 'All');
                setSelectedMonth(null);
                setSection('reports');
              }}
              onCreateReportForClient={(client) =>
                openNewReport(client ? SERVICE_TEMPLATES[0] : undefined, client)
              }
            />
          )}

          {/* SECTION: REPORT BUILDER */}
          {section === 'builder' && builderDraft && (
            <ReportBuilder
              key={editingReportId ?? builderDraft.reportNumber}
              initialDraft={builderDraft}
              initialPhotos={builderInitialPhotos ?? (editingReportId ? activeReportPhotos : [])}
              initialVoiceMemos={
                builderInitialVoiceMemos ?? (editingReportId ? activeReportVoiceMemos : [])
              }
              editingId={editingReportId}
              clients={clients}
              previousReports={reports}
              unitLocationProfiles={unitLocationProfiles}
              hiddenClientKeys={hiddenClientKeys}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onRenameHistoricalClient={handleRenameHistoricalClient}
              onRemoveHistoricalClientOption={handleRemoveHistoricalClientOption}
              onSave={handleSaveReport}
              pdfExportSettings={pdfExportSettings}
              onChangePdfExportSettings={handleChangePdfExportSettings}
              onCancel={() => {
                setEditingReportId(null);
                setBuilderInitialPhotos(null);
                setBuilderInitialVoiceMemos(null);
                setRecoverableDraft(null);
                setSection('reports');
              }}
            />
          )}

          {/* SECTION: OFFICIAL DOCUMENT VIEW / PRINT */}
          {section === 'view-report' && selectedReport && (
            <>
              <ReportDocumentView
                report={selectedReport}
                photos={activeReportPhotos}
                voiceMemos={activeReportVoiceMemos}
                pdfExportSettings={pdfExportSettings}
                onChangePdfExportSettings={handleChangePdfExportSettings}
                canEdit={true}
                justFinalized={justFinalizedReportId === selectedReport.id}
                savedPdfResult={
                  lastSavedPdfInfo?.reportId === selectedReport.id ? lastSavedPdfInfo.result : null
                }
                onQuickFinalizeDraft={
                  selectedReport.status !== 'Completed'
                    ? () => setBulkSignDraftIds([selectedReport.id])
                    : undefined
                }
                onBack={() => {
                  setA4PreviewOpen(false);
                  setJustFinalizedReportId(null);
                  setSection('reports');
                }}
                onEdit={() => {
                  setA4PreviewOpen(false);
                  setJustFinalizedReportId(null);
                  openEditReport(selectedReport);
                }}
                onDuplicate={() => {
                  setA4PreviewOpen(false);
                  setJustFinalizedReportId(null);
                  openDuplicateReport(selectedReport);
                }}
                onPreviewA4={() => setA4PreviewOpen(true)}
                onAddPhotoDirect={handleAddPhotoDirect}
                onUpdatePhotoCaptionDirect={handleUpdatePhotoCaptionDirect}
                onDeletePhotoDirect={handleDeletePhotoDirect}
                onAddVoiceMemoDirect={handleAddVoiceMemoDirect}
                onUpdateVoiceMemoTitleDirect={handleUpdateVoiceMemoTitleDirect}
                onDeleteVoiceMemoDirect={handleDeleteVoiceMemoDirect}
              />
              <A4PreviewModal
                open={a4PreviewOpen}
                report={selectedReport}
                photos={activeReportPhotos}
                voiceMemos={activeReportVoiceMemos}
                pdfExportSettings={pdfExportSettings}
                onChangePdfExportSettings={handleChangePdfExportSettings}
                onClose={() => setA4PreviewOpen(false)}
              />
            </>
          )}

          {section === 'view-report' && !selectedReport && (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              {loadingReports ? (
                <>
                  <p className="text-sm font-semibold text-slate-900">Loading service report...</p>
                  <p className="text-xs text-slate-500">
                    Retrieving the requested report from GROMOS INDIA device storage.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-slate-900">Report not found</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDeepLink(null);
                      setSelectedReportId(null);
                      setSection('reports');
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg cursor-pointer"
                  >
                    Return to Service Reports
                  </button>
                </>
              )}
            </div>
          )}

          {/* SECTION: DELIVERY CHALLANS */}
          {section === 'challans' && (
            <DeliveryChallansPage
              challans={challans}
              clients={clients}
              reports={reports}
              loading={loadingChallans}
              defaultDispatcherName={profile.displayName || 'Service Engineer'}
              onSaveChallan={handleSaveChallan}
              onDeleteChallan={handleDeleteChallan}
              onNotify={showToast}
            />
          )}

          {/* SECTION: CLIENTS & SITES */}
          {section === 'clients' && (
            <ClientsDirectory
              clients={clients}
              loading={loadingClients}
              onCreateClient={handleCreateClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onStartReportForClient={(client) => openNewReport(SERVICE_TEMPLATES[0], client)}
            />
          )}

          {/* SECTION: SERVICE TEMPLATES */}
          {section === 'templates' && (
            <ServiceTemplatesView onUseTemplate={(tpl) => openNewReport(tpl)} />
          )}
        </main>
      </div>

      {/* Technician Profile Modal */}
      {profileModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">Engineer Profile Settings</h2>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close profile dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="p-name">
                  Full Name (appears on Service Reports)
                </label>
                <input
                  id="p-name"
                  type="text"
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  maxLength={120}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="p-role">
                  Designation
                </label>
                <input
                  id="p-role"
                  type="text"
                  value={profDesignation}
                  onChange={(e) => setProfDesignation(e.target.value)}
                  maxLength={100}
                  placeholder="e.g. Senior HVAC Service Engineer"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="p-code">
                  Employee / Technician ID
                </label>
                <input
                  id="p-code"
                  type="text"
                  value={profCode}
                  onChange={(e) => setProfCode(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. GI-ENG-14"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Device Storage & Report History Manager */}
      <FinalizedReportsDownloadModal
        open={deviceStorageModalOpen}
        reports={reports}
        clients={clients}
        challans={challans}
        pdfExportSettings={pdfExportSettings}
        onFetchReportPhotos={fetchReportPhotosForDownload}
        onFetchReportVoiceMemos={fetchReportVoiceMemosForDownload}
        onInspectReport={(reportId) => {
          setSelectedReportId(reportId);
          setSection('view-report');
        }}
        onEditReport={(rep) => openEditReport(rep)}
        onBulkSignDrafts={(ids) => setBulkSignDraftIds(ids)}
        onImportWorkspaceData={handleImportWorkspaceData}
        onFolderStatusChange={(folderName) => setLinkedFolderName(folderName)}
        onClose={() => setDeviceStorageModalOpen(false)}
      />

      {/* Multi-Draft Bulk Sign & Finalize Modal */}
      <BulkSignDraftsModal
        open={bulkSignDraftIds !== null}
        drafts={bulkSignDraftsList}
        defaultTechnicianName={profile.displayName || 'Service Engineer'}
        onFinalizeAll={handleBulkFinalizeDrafts}
        onDownloadPdf={handleDownloadRowPdf}
        onDownloadAllPdfs={handleDownloadBulkPdfs}
        onInspectReport={(reportId) => {
          setSelectedReportId(reportId);
          setSection('view-report');
        }}
        onClose={() => setBulkSignDraftIds(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
