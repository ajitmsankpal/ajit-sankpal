import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileDown,
  FileJson,
  FileText,
  FolderCheck,
  FolderOpen,
  HardDrive,
  Loader2,
  PenTool,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  clearSavedDirectoryHandle,
  COMPANY_FOLDER_NAME,
  downloadReportJsonToDevice,
  DRAFTS_SUBFOLDER,
  exportFullWorkspaceBackupToDevice,
  FINALIZED_SUBFOLDER,
  listDeviceFolderFiles,
  loadArchivedPdfs,
  parseImportedJsonFile,
  pickAndSaveDirectoryHandle,
  readDeviceFolderFile,
  saveDraftToDeviceFolder,
  saveFinalizedPdfToFolderOrDownload,
  supportsDirectoryPicker,
  triggerBlobDownload,
  type ArchivedPdfEntry,
  type DeviceFolderFileEntry,
  type SavedPdfResult,
} from '../utils/pdfFolderStorage';
import type { PdfExportSettings } from '../utils/pdfExportSettings';
import type { DeliveryChallan } from '../types/challan';
import {
  formatBytesLabel,
  type ClientSite,
  type ReportPhotoDraft,
  type ReportVoiceMemoDraft,
  type ServiceReport,
} from '../types/hvac';

type StorageTab = 'all' | 'finalized' | 'drafts' | 'folder';

interface FinalizedReportsDownloadModalProps {
  open: boolean;
  reports: ServiceReport[];
  clients: ClientSite[];
  challans: DeliveryChallan[];
  pdfExportSettings?: PdfExportSettings;
  onFetchReportPhotos: (reportId: string) => Promise<ReportPhotoDraft[]>;
  onFetchReportVoiceMemos?: (reportId: string) => Promise<ReportVoiceMemoDraft[]>;
  onInspectReport: (reportId: string) => void;
  onEditReport?: (report: ServiceReport) => void;
  onBulkSignDrafts?: (draftIds: string[]) => void;
  onImportWorkspaceData?: (data: {
    reports: ServiceReport[];
    clients: ClientSite[];
    challans: DeliveryChallan[];
    photosByReportId: Record<string, ReportPhotoDraft[]>;
  }) => Promise<{ reportsImported: number; clientsImported: number; challansImported: number }>;
  onFolderStatusChange?: (folderName: string | null) => void;
  onClose: () => void;
}

export const FinalizedReportsDownloadModal: React.FC<FinalizedReportsDownloadModalProps> = ({
  open,
  reports,
  clients,
  challans,
  pdfExportSettings,
  onFetchReportPhotos,
  onFetchReportVoiceMemos,
  onInspectReport,
  onEditReport,
  onBulkSignDrafts,
  onImportWorkspaceData,
  onFolderStatusChange,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<StorageTab>('all');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [downloadedIds, setDownloadedIds] = useState<Record<string, SavedPdfResult>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Device folder & in-app archive state
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [folderPermissionGranted, setFolderPermissionGranted] = useState(false);
  const [folderFiles, setFolderFiles] = useState<DeviceFolderFileEntry[]>([]);
  const [archivedPdfs, setArchivedPdfs] = useState<ArchivedPdfEntry[]>([]);
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const canPickFolder = supportsDirectoryPicker();

  const refreshDeviceStorageState = useCallback(
    async (interactive = false) => {
      setLoadingFolder(true);
      try {
        const [folderState, archived] = await Promise.all([
          listDeviceFolderFiles(interactive),
          loadArchivedPdfs(),
        ]);
        setLinkedFolderName(folderState.folderName);
        setFolderPermissionGranted(folderState.permissionGranted);
        setFolderFiles(folderState.files);
        setArchivedPdfs(archived);
        onFolderStatusChange?.(folderState.folderName);
      } finally {
        setLoadingFolder(false);
      }
    },
    [onFolderStatusChange]
  );

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setStatusMessage(null);
    void refreshDeviceStorageState(false);
  }, [open, refreshDeviceStorageState]);

  const finalizedCount = useMemo(
    () => reports.filter((r) => r.status === 'Completed').length,
    [reports]
  );

  const draftsCount = useMemo(
    () => reports.filter((r) => r.status !== 'Completed').length,
    [reports]
  );

  const tabReports = useMemo(() => {
    if (activeTab === 'finalized') {
      return reports.filter((r) => r.status === 'Completed');
    }
    if (activeTab === 'drafts') {
      return reports.filter((r) => r.status !== 'Completed');
    }
    return reports;
  }, [reports, activeTab]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const rep of tabReports) {
      if (rep.serviceDate && rep.serviceDate.length >= 7) {
        months.add(rep.serviceDate.slice(0, 7));
      }
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [tabReports]);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tabReports.filter((r) => {
      if (monthFilter !== 'ALL' && !r.serviceDate.startsWith(monthFilter)) return false;
      if (!q) return true;
      return (
        r.reportNumber.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.siteAddress.toLowerCase().includes(q) ||
        r.equipmentBrand.toLowerCase().includes(q) ||
        r.equipmentModel.toLowerCase().includes(q) ||
        r.serviceType.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [tabReports, search, monthFilter]);

  if (!open) return null;

  const visibleSelectedCount = filteredReports.filter((r) => selectedIds.includes(r.id)).length;
  const selectedDraftIds = selectedIds.filter((id) => {
    const rep = reports.find((r) => r.id === id);
    return rep && rep.status !== 'Completed';
  });
  const allVisibleSelected =
    filteredReports.length > 0 && visibleSelectedCount === filteredReports.length;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredReports.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const rep of filteredReports) {
          next.add(rep.id);
        }
        return Array.from(next);
      });
    }
  };

  const handleConnectDeviceFolder = async () => {
    setPickingFolder(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await pickAndSaveDirectoryHandle();
      if (result.handle) {
        setStatusMessage(
          `Connected "${result.handle.name}/${COMPANY_FOLDER_NAME}" with "${DRAFTS_SUBFOLDER}" and "${FINALIZED_SUBFOLDER}" folders on your device.`
        );
        await refreshDeviceStorageState(false);
      } else if (result.error) {
        setErrorMessage(result.error);
      }
    } finally {
      setPickingFolder(false);
    }
  };

  const handleDisconnectFolder = async () => {
    await clearSavedDirectoryHandle();
    setLinkedFolderName(null);
    setFolderPermissionGranted(false);
    setFolderFiles([]);
    onFolderStatusChange?.(null);
    setStatusMessage(
      'Disconnected external folder. Reports continue saving safely inside on-device app storage and Downloads.'
    );
  };

  const handleSaveSinglePdf = async (report: ServiceReport) => {
    setDownloadingId(report.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const photos = await onFetchReportPhotos(report.id);
      const voiceMemos = onFetchReportVoiceMemos ? await onFetchReportVoiceMemos(report.id) : [];
      const result = await saveFinalizedPdfToFolderOrDownload(
        report,
        photos,
        voiceMemos,
        pdfExportSettings,
        { interactivePermission: true }
      );
      setDownloadedIds((prev) => ({ ...prev, [report.id]: result }));
      setStatusMessage(
        result.method === 'folder'
          ? `Saved ${result.displayPath} directly to your device storage folder.`
          : `Downloaded ${result.displayPath} to your device Downloads folder.`
      );
      await refreshDeviceStorageState(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Unable to save PDF for report #${report.reportNumber}.`
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSaveSingleDraftJson = async (report: ServiceReport) => {
    setDownloadingId(report.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const photos = await onFetchReportPhotos(report.id);
      const folderResult = await saveDraftToDeviceFolder(report, photos, true);
      if (folderResult) {
        setDownloadedIds((prev) => ({ ...prev, [report.id]: folderResult }));
        setStatusMessage(`Saved draft file ${folderResult.displayPath} to device folder.`);
        await refreshDeviceStorageState(false);
      } else {
        const fileName = downloadReportJsonToDevice(report, photos);
        setStatusMessage(`Downloaded draft file ${fileName} to your device Downloads folder.`);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Unable to save draft #${report.reportNumber}.`
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSaveBatch = async (syncAllReportsToFolder = false) => {
    const targets = syncAllReportsToFolder
      ? reports
      : selectedIds.length > 0
        ? tabReports.filter((r) => selectedIds.includes(r.id))
        : filteredReports;
    if (targets.length === 0) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setBatchProgress({
      current: 0,
      total: targets.length,
      label: syncAllReportsToFolder ? 'Syncing to GROMOS INDIA folder' : 'Saving reports',
    });

    let successCount = 0;
    let savedToFolderCount = 0;
    try {
      for (let i = 0; i < targets.length; i += 1) {
        const rep = targets[i];
        setBatchProgress({
          current: i + 1,
          total: targets.length,
          label: syncAllReportsToFolder ? 'Syncing to folder' : 'Saving',
        });
        setDownloadingId(rep.id);
        try {
          const photos = await onFetchReportPhotos(rep.id);
          const voiceMemos = onFetchReportVoiceMemos ? await onFetchReportVoiceMemos(rep.id) : [];

          if (syncAllReportsToFolder && rep.status !== 'Completed') {
            const draftRes = await saveDraftToDeviceFolder(rep, photos, i === 0);
            if (draftRes) {
              setDownloadedIds((prev) => ({ ...prev, [rep.id]: draftRes }));
              savedToFolderCount += 1;
              successCount += 1;
              continue;
            }
          }

          const result = await saveFinalizedPdfToFolderOrDownload(
            rep,
            photos,
            voiceMemos,
            pdfExportSettings,
            { interactivePermission: i === 0 }
          );
          setDownloadedIds((prev) => ({ ...prev, [rep.id]: result }));
          if (result.method === 'folder') {
            savedToFolderCount += 1;
          }
          successCount += 1;
          if (result.method === 'download' && i < targets.length - 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 260));
          }
        } catch {
          // Continue remaining reports
        }
      }

      if (successCount > 0) {
        setStatusMessage(
          savedToFolderCount > 0
            ? `Saved ${successCount} report${successCount === 1 ? '' : 's'} into "${COMPANY_FOLDER_NAME}" on your device storage.`
            : `Downloaded ${successCount} report PDF${successCount === 1 ? '' : 's'} to your device Downloads folder.`
        );
        await refreshDeviceStorageState(false);
      } else {
        setErrorMessage('Unable to save the selected reports. Please try again.');
      }
    } finally {
      setDownloadingId(null);
      setBatchProgress(null);
    }
  };

  const handleExportFullBackup = async () => {
    setExportingBackup(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await exportFullWorkspaceBackupToDevice(
        reports,
        clients,
        challans,
        onFetchReportPhotos
      );
      setStatusMessage(
        result.method === 'folder'
          ? `Full offline backup saved to ${result.displayPath}.`
          : `Full offline backup downloaded (${result.displayPath}).`
      );
      await refreshDeviceStorageState(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to export full offline backup.'
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportWorkspaceData) return;

    setImportingFile(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = parseImportedJsonFile(text);
      const counts = await onImportWorkspaceData(parsed);
      setStatusMessage(
        `Imported ${counts.reportsImported} report${counts.reportsImported === 1 ? '' : 's'}${
          counts.clientsImported > 0 ? `, ${counts.clientsImported} client(s)` : ''
        }${counts.challansImported > 0 ? `, ${counts.challansImported} challan(s)` : ''} into device storage.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to import the selected JSON file.'
      );
    } finally {
      setImportingFile(false);
    }
  };

  const handleOpenDeviceFolderFile = async (entry: DeviceFolderFileEntry) => {
    setErrorMessage(null);
    try {
      const file = await readDeviceFolderFile(entry.subfolder, entry.fileName);
      if (!file) {
        setErrorMessage(`Could not read "${entry.fileName}" from device folder.`);
        return;
      }
      if (entry.kind === 'pdf') {
        triggerBlobDownload(file, entry.fileName);
        setStatusMessage(`Opened / downloaded "${entry.fileName}" from ${COMPANY_FOLDER_NAME}/${entry.subfolder}.`);
      } else if (onImportWorkspaceData) {
        const text = await file.text();
        const parsed = parseImportedJsonFile(text);
        const counts = await onImportWorkspaceData(parsed);
        setStatusMessage(
          `Loaded ${counts.reportsImported} report${counts.reportsImported === 1 ? '' : 's'} from "${COMPANY_FOLDER_NAME}/${entry.subfolder}/${entry.fileName}".`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Unable to open "${entry.fileName}".`
      );
    }
  };

  const isBusy = downloadingId !== null || batchProgress !== null || exportingBackup || importingFile;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Device Storage & Saved Reports"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Window Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0B5CAD]/10 text-[#0B5CAD] flex items-center justify-center shrink-0 mt-0.5">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Device Storage &amp; Report History
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Offline storage for all Drafts and Finalized A4 PDF reports inside{' '}
                <span className="font-mono font-medium text-slate-700">
                  {linkedFolderName
                    ? `${linkedFolderName}/${COMPANY_FOLDER_NAME}`
                    : `${COMPANY_FOLDER_NAME}`}
                </span>
                .
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Close device storage window"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Device Folder Access Bar */}
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {linkedFolderName && folderPermissionGranted ? (
                <FolderCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <FolderOpen className="w-5 h-5 text-[#0B5CAD] shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {linkedFolderName
                    ? folderPermissionGranted
                      ? `Connected Folder: ${linkedFolderName} / ${COMPANY_FOLDER_NAME} (${DRAFTS_SUBFOLDER} & ${FINALIZED_SUBFOLDER})`
                      : `Folder Saved: ${linkedFolderName} / ${COMPANY_FOLDER_NAME} (Tap Grant Access)`
                    : 'Built-in Offline Device Storage Active'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {linkedFolderName && folderPermissionGranted
                    ? `Drafts auto-save to ${COMPANY_FOLDER_NAME}/${DRAFTS_SUBFOLDER} and finalized PDFs auto-save to ${COMPANY_FOLDER_NAME}/${FINALIZED_SUBFOLDER}.`
                    : canPickFolder
                      ? `Connect your Downloads or Documents folder to automatically create "${COMPANY_FOLDER_NAME}/${DRAFTS_SUBFOLDER}" and "${COMPANY_FOLDER_NAME}/${FINALIZED_SUBFOLDER}" on disk.`
                      : 'All drafts and finalized reports are saved offline on this device. Use Save PDF, Export Backup, or Import File anytime.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canPickFolder && (
                <>
                  {linkedFolderName && !folderPermissionGranted && (
                    <button
                      type="button"
                      disabled={loadingFolder}
                      onClick={() => void refreshDeviceStorageState(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100/70 transition-colors cursor-pointer"
                    >
                      <FolderCheck className="w-3.5 h-3.5" />
                      Grant Folder Access
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pickingFolder || isBusy}
                    onClick={() => void handleConnectDeviceFolder()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {pickingFolder
                      ? 'Opening...'
                      : linkedFolderName
                        ? 'Change Folder'
                        : 'Connect Device Folder'}
                  </button>
                  {linkedFolderName && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDisconnectFolder()}
                      title="Disconnect folder"
                      aria-label="Disconnect device folder"
                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}

              {linkedFolderName && folderPermissionGranted && reports.length > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleSaveBatch(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B5CAD] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100/70 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync All to Folder
                </button>
              )}

              {onImportWorkspaceData && (
                <>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleImportFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {importingFile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    Import JSON
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleExportFullBackup()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {exportingBackup ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileArchive className="w-3.5 h-3.5" />
                )}
                Backup All
              </button>
            </div>
          </div>

          {/* Section Tabs + Search */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: `All Reports (${reports.length})` },
                  { id: 'finalized', label: `Finalized (${finalizedCount})` },
                  { id: 'drafts', label: `Drafts (${draftsCount})` },
                  {
                    id: 'folder',
                    label: `Saved Files (${folderFiles.length + archivedPdfs.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setSelectedIds([]);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab !== 'folder' && (
              <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search report #, client, unit..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                  />
                </div>

                <select
                  aria-label="Filter reports by month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD] font-mono tabular-nums"
                >
                  <option value="ALL">All Months</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                {onBulkSignDrafts && selectedDraftIds.length > 0 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const ids = [...selectedDraftIds];
                      setSelectedIds([]);
                      onClose();
                      onBulkSignDrafts(ids);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    Sign &amp; Finalize ({selectedDraftIds.length})
                  </button>
                )}

                {activeTab !== 'drafts' && (
                  <button
                    type="button"
                    disabled={isBusy || filteredReports.filter((r) => r.status === 'Completed').length === 0}
                    onClick={() => void handleSaveBatch(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {batchProgress ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {batchProgress.label} {batchProgress.current}/{batchProgress.total}...
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        {selectedIds.length > 0
                          ? `Download Selected PDFs (${selectedIds.length})`
                          : `Download Finalized PDFs (${filteredReports.filter((r) => r.status === 'Completed').length})`}
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Feedback Banners */}
        {(statusMessage || errorMessage) && (
          <div className="px-6 pt-3 space-y-2">
            {statusMessage && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}
            {errorMessage && (
              <div className="flex items-start gap-2 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>
        )}

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {activeTab === 'folder' ? (
            <div className="space-y-6">
              {/* Linked OS Device Folder Files */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Linked Device Folder ({linkedFolderName ? `${linkedFolderName}/${COMPANY_FOLDER_NAME}` : 'Not Connected'})
                  </h3>
                  {linkedFolderName && (
                    <button
                      type="button"
                      disabled={loadingFolder}
                      onClick={() => void refreshDeviceStorageState(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0B5CAD] hover:underline cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingFolder ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  )}
                </div>

                {!linkedFolderName ? (
                  <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center space-y-2 bg-slate-50/60">
                    <FolderOpen className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-xs font-semibold text-slate-800">
                      {canPickFolder
                        ? 'No external device folder linked yet'
                        : 'Built-in Device Archive Active'}
                    </p>
                    <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                      {canPickFolder
                        ? `Click "Connect Device Folder" above and select your Downloads folder to automatically create "${COMPANY_FOLDER_NAME}/${DRAFTS_SUBFOLDER}" and "${COMPANY_FOLDER_NAME}/${FINALIZED_SUBFOLDER}" on disk.`
                        : 'This mobile browser manages downloads automatically in your device Downloads folder. All finalized PDFs archived on this device are listed directly below.'}
                    </p>
                  </div>
                ) : !folderPermissionGranted ? (
                  <div className="border border-amber-200 bg-amber-50/70 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-amber-900">
                      Browser permission is needed to read &amp; write files in{' '}
                      <strong className="font-mono">
                        {linkedFolderName}/{COMPANY_FOLDER_NAME}
                      </strong>
                      .
                    </p>
                    <button
                      type="button"
                      onClick={() => void refreshDeviceStorageState(true)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] cursor-pointer"
                    >
                      Grant Access
                    </button>
                  </div>
                ) : folderFiles.length === 0 ? (
                  <div className="border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                    Folder <strong className="font-mono">{linkedFolderName}/{COMPANY_FOLDER_NAME}</strong>{' '}
                    is connected and ready. Save a draft, finalize a report, or click &ldquo;Sync All to Folder&rdquo;.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-4 text-left font-medium">Subfolder</th>
                          <th className="py-2.5 px-3 text-left font-medium">File Name</th>
                          <th className="py-2.5 px-3 text-right font-medium">Size</th>
                          <th className="py-2.5 px-4 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {folderFiles.map((f) => (
                          <tr key={`${f.subfolder}/${f.fileName}`} className="hover:bg-slate-50/75">
                            <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                              {COMPANY_FOLDER_NAME}/{f.subfolder}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-slate-900 break-all">
                              <span className="inline-flex items-center gap-1.5">
                                {f.kind === 'pdf' ? (
                                  <FileText className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />
                                ) : (
                                  <FileJson className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                )}
                                {f.fileName}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                              {formatBytesLabel(f.sizeBytes)}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleOpenDeviceFolderFile(f)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0B5CAD] bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                              >
                                {f.kind === 'pdf' ? (
                                  <>
                                    <Download className="w-3 h-3" />
                                    Open PDF
                                  </>
                                ) : (
                                  <>
                                    <Upload className="w-3 h-3" />
                                    Load in App
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* In-App Archived PDFs (works on every device offline) */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  On-Device Archived PDFs ({archivedPdfs.length})
                </h3>
                {archivedPdfs.length === 0 ? (
                  <div className="border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                    Finalized PDFs generated on this device are automatically archived here for instant offline re-download.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-4 text-left font-medium">Report No.</th>
                          <th className="py-2.5 px-3 text-left font-medium">Client &amp; File</th>
                          <th className="py-2.5 px-3 text-right font-medium">Size</th>
                          <th className="py-2.5 px-4 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {archivedPdfs.map((entry) => (
                          <tr key={entry.reportId} className="hover:bg-slate-50/75">
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {entry.reportNumber}
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-900">{entry.clientName}</p>
                              <p className="text-[11px] font-mono text-slate-500 break-all">
                                {entry.folderPath}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                              {formatBytesLabel(entry.sizeBytes)}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => triggerBlobDownload(entry.blob, entry.fileName)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0B5CAD] bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                Download PDF
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : tabReports.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <FileDown className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                {activeTab === 'drafts'
                  ? 'No draft reports saved yet'
                  : activeTab === 'finalized'
                    ? 'No finalized reports yet'
                    : 'No reports saved on this device yet'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Save any draft or finalized service report to access its history, PDF, and JSON copy directly from device storage.
              </p>
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-900">No reports match your search</p>
              <p className="text-xs text-slate-500">
                Clear your search or switch the month filter to view all saved reports.
              </p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pl-4 pr-2 w-9 text-left">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all visible reports"
                        className="rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD] cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3 text-left font-medium">Report No.</th>
                    <th className="py-2.5 px-3 text-left font-medium">Date</th>
                    <th className="py-2.5 px-3 text-left font-medium">Client &amp; Equipment</th>
                    <th className="py-2.5 px-3 text-left font-medium">Status</th>
                    <th className="py-2.5 px-4 text-right font-medium">Device Storage Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReports.map((rep) => {
                    const isSelected = selectedIds.includes(rep.id);
                    const isSavingThis = downloadingId === rep.id;
                    const savedResult = downloadedIds[rep.id];
                    const isFinalized = rep.status === 'Completed';
                    return (
                      <tr
                        key={rep.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/75'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(rep.id)}
                            aria-label={`Select report ${rep.reportNumber}`}
                            className="rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD] cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {rep.reportNumber}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {rep.serviceDate}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-900 truncate max-w-[220px]">
                            {rep.clientName}
                          </p>
                          <p className="text-slate-500 mt-0.5 truncate max-w-[240px]">
                            {rep.equipmentCategory}
                            {rep.equipmentBrand ? ` · ${rep.equipmentBrand}` : ''}
                            {rep.equipmentModel ? ` ${rep.equipmentModel}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={
                              isFinalized
                                ? 'text-emerald-700 font-semibold'
                                : rep.status === 'Requires Follow-up'
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-600 font-medium'
                            }
                          >
                            {rep.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onInspectReport(rep.id);
                              }}
                              title="Open Full Report"
                              aria-label={`Open report ${rep.reportNumber}`}
                              className="p-1.5 text-slate-500 hover:text-[#0B5CAD] transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {onEditReport && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onEditReport(rep);
                                }}
                                title="Edit Report"
                                aria-label={`Edit report ${rep.reportNumber}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveSingleDraftJson(rep)}
                              title={
                                isFinalized
                                  ? 'Save portable JSON copy to device storage'
                                  : `Save draft JSON to ${COMPANY_FOLDER_NAME}/${DRAFTS_SUBFOLDER}`
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <FileJson className="w-3.5 h-3.5 text-amber-600" />
                              {isFinalized ? 'JSON' : 'Save Draft'}
                            </button>
                            {isFinalized ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleSaveSinglePdf(rep)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                                  savedResult
                                    ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70'
                                    : 'text-[#0B5CAD] bg-blue-50/70 border-blue-200 hover:bg-blue-50'
                                }`}
                              >
                                {isSavingThis ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    Saving...
                                  </>
                                ) : savedResult ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    Saved
                                  </>
                                ) : (
                                  <>
                                    <Download className="w-3.5 h-3.5" />
                                    Download PDF
                                  </>
                                )}
                              </button>
                            ) : (
                              onBulkSignDrafts && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    onClose();
                                    onBulkSignDrafts([rep.id]);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <PenTool className="w-3.5 h-3.5" />
                                  Finalize &amp; Sign
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <HardDrive className="w-4 h-4 text-[#0B5CAD] shrink-0" />
            <span>
              Storage Path:{' '}
              <strong className="font-mono font-semibold text-slate-900">
                {linkedFolderName
                  ? `${linkedFolderName}/${COMPANY_FOLDER_NAME}/{${DRAFTS_SUBFOLDER}, ${FINALIZED_SUBFOLDER}}`
                  : `On-Device Storage + Downloads`}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
