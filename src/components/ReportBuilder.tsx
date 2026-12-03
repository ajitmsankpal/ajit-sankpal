import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  History,
  Loader2,
  LocateFixed,
  Plus,
  RotateCcw,
  Save,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { A4PreviewModal } from './A4PreviewModal';
import { SignaturePad } from './SignaturePad';
import { CameraCapturePanel } from './CameraCapturePanel';
import { VoiceMemoRecorderPanel } from './VoiceMemoRecorderPanel';
import { PhonebookContactButton, type SavedQuickContact } from './PhonebookContactButton';
import { NameplateScannerModal } from './NameplateScannerModal';
import { PdfExportSettingsMenu } from './PdfExportSettingsMenu';
import { downloadServiceReportPdf } from '../utils/exportReportPdf';
import {
  loadPdfExportSettings,
  savePdfExportSettings,
  type PdfExportSettings,
} from '../utils/pdfExportSettings';
import { fetchLiveGpsAmbientTemp } from '../utils/mediaCapture';
import {
  buildUnitLocationProfileFromReport,
  clearActiveBuilderDraft,
  normalizeUnitLocationKey,
  saveActiveBuilderDraft,
  type UnitLocationProfile,
} from '../utils/offlineSyncStore';
import {
  calculateWaterDeltaT,
  CHECKLIST_STATUS_OPTIONS,
  createChecklistFromTemplate,
  EQUIPMENT_CATEGORIES,
  getNextSequentialReportNumber,
  isChilledWaterReport,
  normalizeChecklistStatus,
  REFRIGERANT_OPTIONS,
  SERVICE_TEMPLATES,
  SERVICE_TYPES,
  VALIDATION_LIMITS,
  type ChecklistStatus,
  type ClientSite,
  type EquipmentCategory,
  type NameplateScanResult,
  type ReportPhotoDraft,
  type ReportStatus,
  type ReportVoiceMemoDraft,
  type ServiceReport,
  type ServiceReportDraft,
  type ServiceType,
} from '../types/hvac';

interface ReportBuilderProps {
  initialDraft: ServiceReportDraft;
  initialPhotos: ReportPhotoDraft[];
  initialVoiceMemos?: ReportVoiceMemoDraft[];
  editingId: string | null;
  clients: ClientSite[];
  previousReports?: ServiceReport[];
  unitLocationProfiles?: UnitLocationProfile[];
  hiddenClientKeys?: string[];
  onUpdateClient?: (
    id: string,
    draft: Omit<ClientSite, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    syncRenameToReports?: boolean
  ) => Promise<void>;
  onDeleteClient?: (id: string) => Promise<void>;
  onRenameHistoricalClient?: (
    oldCompanyName: string,
    newCompanyName: string,
    oldSiteAddress: string,
    newSiteAddress: string
  ) => Promise<void>;
  onRemoveHistoricalClientOption?: (companyName: string, siteAddress: string) => void;
  onSave: (
    draft: ServiceReportDraft,
    targetStatus: ReportStatus,
    photos: ReportPhotoDraft[],
    voiceMemos: ReportVoiceMemoDraft[]
  ) => Promise<void>;
  onCancel: () => void;
  pdfExportSettings?: PdfExportSettings;
  onChangePdfExportSettings?: (next: PdfExportSettings) => void;
}

interface ClientDropdownOption {
  key: string;
  clientId: string;
  companyName: string;
  siteAddress: string;
  contactPerson: string;
  contactPhone: string;
  primaryEquipment: string;
  label: string;
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CAD]/20 focus:border-[#0B5CAD] transition-colors';

const LABEL_CLASS = 'block text-xs font-medium text-slate-600 mb-1.5';

export const ReportBuilder: React.FC<ReportBuilderProps> = ({
  initialDraft,
  initialPhotos,
  initialVoiceMemos = [],
  editingId,
  clients,
  previousReports = [],
  unitLocationProfiles = [],
  hiddenClientKeys = [],
  onUpdateClient,
  onDeleteClient,
  onRenameHistoricalClient,
  onRemoveHistoricalClientOption,
  onSave,
  onCancel,
  pdfExportSettings,
  onChangePdfExportSettings,
}) => {
  const [localExportSettings, setLocalExportSettings] = useState<PdfExportSettings>(() =>
    loadPdfExportSettings()
  );
  const activeExportSettings = pdfExportSettings ?? localExportSettings;
  const handleUpdateExportSettings = (next: PdfExportSettings) => {
    if (onChangePdfExportSettings) {
      onChangePdfExportSettings(next);
    } else {
      setLocalExportSettings(next);
      savePdfExportSettings(next);
    }
  };
  const [draft, setDraft] = useState<ServiceReportDraft>(() => ({
    ...initialDraft,
    clientSignerName: initialDraft.contactPerson || initialDraft.clientSignerName,
    checklist: initialDraft.checklist.map((item) => ({
      ...item,
      status: normalizeChecklistStatus(item.status),
    })),
  }));
  const [photos, setPhotos] = useState<ReportPhotoDraft[]>(initialPhotos);
  const [voiceMemos, setVoiceMemos] = useState<ReportVoiceMemoDraft[]>(initialVoiceMemos);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanBanner, setScanBanner] = useState<string | null>(null);
  const [unitLocationBanner, setUnitLocationBanner] = useState<string | null>(null);
  const [phonePopupMessage, setPhonePopupMessage] = useState<string | null>(null);
  const [newCheckLabel, setNewCheckLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [ambientGpsLoading, setAmbientGpsLoading] = useState(false);
  const [ambientGpsInfo, setAmbientGpsInfo] = useState<string | null>(null);
  const [ambientGpsError, setAmbientGpsError] = useState<string | null>(null);
  const [localSavedAt, setLocalSavedAt] = useState<string | null>(null);
  const [reportNumberManuallyEdited, setReportNumberManuallyEdited] = useState<boolean>(
    Boolean(editingId)
  );

  // Continuously auto-save in-progress report, photos & voice memos to IndexedDB for offline resilience
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void saveActiveBuilderDraft(editingId, draft, photos, voiceMemos).then(() => {
        setLocalSavedAt(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        );
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [editingId, draft, photos, voiceMemos]);

  const handleFetchLiveAmbientTemp = async (silent = false) => {
    setAmbientGpsLoading(true);
    if (!silent) {
      setAmbientGpsError(null);
    }
    try {
      const result = await fetchLiveGpsAmbientTemp();
      setDraft((prev) => ({
        ...prev,
        readings: {
          ...prev.readings,
          ambientTemp: result.temperatureC,
        },
      }));
      setAmbientGpsInfo(`Live GPS (${result.latitude}, ${result.longitude})`);
      setAmbientGpsError(null);
    } catch (err) {
      if (!silent) {
        setAmbientGpsError(
          err instanceof Error ? err.message : 'Unable to fetch live GPS ambient temperature.'
        );
      }
    } finally {
      setAmbientGpsLoading(false);
    }
  };

  // On a new report with empty ambient temp, try fetching live GPS ambient temp once silently
  useEffect(() => {
    if (!editingId && !initialDraft.readings.ambientTemp) {
      void handleFetchLiveAmbientTemp(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync persisted photos when opening an existing report asynchronously
  useEffect(() => {
    if (editingId && initialPhotos.length > 0) {
      setPhotos((prev) => {
        const unsaved = prev.filter((p) => !p.persisted);
        const existingIds = new Set(initialPhotos.map((p) => p.id));
        return [...initialPhotos, ...unsaved.filter((p) => !existingIds.has(p.id))];
      });
    }
  }, [editingId, initialPhotos]);

  // Sync persisted voice memos when opening an existing report asynchronously
  useEffect(() => {
    if (editingId && initialVoiceMemos.length > 0) {
      setVoiceMemos((prev) => {
        const unsaved = prev.filter((m) => !m.persisted);
        const existingIds = new Set(initialVoiceMemos.map((m) => m.id));
        return [...initialVoiceMemos, ...unsaved.filter((m) => !existingIds.has(m.id))];
      });
    }
  }, [editingId, initialVoiceMemos]);

  const chilledWater = isChilledWaterReport(draft);
  const waterDeltaT = calculateWaterDeltaT(draft.readings);

  const updateField = <K extends keyof ServiceReportDraft>(
    key: K,
    value: ServiceReportDraft[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (formError) setFormError(null);
  };

  const updateReading = (key: keyof ServiceReportDraft['readings'], value: string) => {
    // Allow user to type partial negative/decimal values cleanly while sanitizing letters
    if (value === '' || /^-?[0-9]*\.?[0-9]*$/.test(value)) {
      setDraft((prev) => ({
        ...prev,
        readings: { ...prev.readings, [key]: value.slice(0, 16) },
      }));
    }
  };

  const [selectedClientOptionKey, setSelectedClientOptionKey] = useState<string>(
    initialDraft.clientId ? `client:${initialDraft.clientId}` : ''
  );
  const [inlineClientEditOpen, setInlineClientEditOpen] = useState(false);
  const [inlineClientName, setInlineClientName] = useState('');
  const [inlineClientAddress, setInlineClientAddress] = useState('');
  const [inlineSyncToReports, setInlineSyncToReports] = useState(true);
  const [inlineClientBusy, setInlineClientBusy] = useState(false);
  const [confirmDeleteClientOpen, setConfirmDeleteClientOpen] = useState(false);

  const savedQuickContacts = useMemo<SavedQuickContact[]>(() => {
    const list: SavedQuickContact[] = [];
    for (const c of clients) {
      if (c.contactPhone) {
        list.push({
          name: c.contactPerson || c.companyName,
          phone: c.contactPhone,
          subtitle: c.companyName,
        });
      }
    }
    for (const rep of previousReports) {
      if (rep.contactPhone) {
        list.push({
          name: rep.contactPerson || rep.clientName,
          phone: rep.contactPhone,
          subtitle: rep.clientName,
        });
      }
    }
    return list;
  }, [clients, previousReports]);

  // Unified dropdown options: saved Client Sites + unique Company & Address entries from previous reports
  const clientDropdownOptions = useMemo<ClientDropdownOption[]>(() => {
    const norm = (val: string) => val.trim().toLowerCase().replace(/\s+/g, ' ');
    const hiddenSet = new Set(hiddenClientKeys);
    const seen = new Set<string>();
    const options: ClientDropdownOption[] = [];

    for (const c of clients) {
      const fullAddr = [c.siteName, c.address].filter(Boolean).join(' — ');
      const dedupeKey = `${norm(c.companyName)}||${norm(fullAddr)}`;
      seen.add(dedupeKey);
      options.push({
        key: `client:${c.id}`,
        clientId: c.id,
        companyName: c.companyName,
        siteAddress: fullAddr,
        contactPerson: c.contactPerson,
        contactPhone: c.contactPhone,
        primaryEquipment: c.primaryEquipment,
        label: fullAddr ? `${c.companyName} — ${fullAddr}` : c.companyName,
      });
    }

    for (const rep of previousReports) {
      const comp = rep.clientName.trim();
      const addr = rep.siteAddress.trim();
      if (!comp) continue;
      const dedupeKey = `${norm(comp)}||${norm(addr)}`;
      const companyOnlyKey = `${norm(comp)}||*`;
      if (seen.has(dedupeKey) || hiddenSet.has(dedupeKey) || hiddenSet.has(companyOnlyKey)) {
        continue;
      }
      seen.add(dedupeKey);
      options.push({
        key: `report:${rep.id}`,
        clientId: '',
        companyName: comp,
        siteAddress: addr,
        contactPerson: rep.contactPerson || '',
        contactPhone: rep.contactPhone || '',
        primaryEquipment: rep.equipmentModel || '',
        label: addr ? `${comp} — ${addr}` : comp,
      });
    }

    options.sort((a, b) => a.label.localeCompare(b.label));
    return options;
  }, [clients, previousReports, hiddenClientKeys]);

  const selectedClientOption = useMemo(
    () => clientDropdownOptions.find((opt) => opt.key === selectedClientOptionKey) ?? null,
    [clientDropdownOptions, selectedClientOptionKey]
  );

  // Saved Unit Locations directory: merges persisted UnitLocationProfiles + historical reports
  const savedUnitLocationProfiles = useMemo<UnitLocationProfile[]>(() => {
    const map = new Map<string, UnitLocationProfile>();
    for (const p of unitLocationProfiles) {
      if (p.key && p.unitLocation.trim()) {
        map.set(p.key, p);
      }
    }
    for (const rep of previousReports) {
      const derived = buildUnitLocationProfileFromReport(rep);
      if (derived && !map.has(derived.key)) {
        map.set(derived.key, derived);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.unitLocation.localeCompare(b.unitLocation)
    );
  }, [unitLocationProfiles, previousReports]);

  const { matchingClientUnitLocations, otherUnitLocations } = useMemo(() => {
    const activeClientNorm = draft.clientName.trim().toLowerCase().replace(/\s+/g, ' ');
    const matching: UnitLocationProfile[] = [];
    const others: UnitLocationProfile[] = [];

    for (const p of savedUnitLocationProfiles) {
      const pClientNorm = p.clientName.trim().toLowerCase().replace(/\s+/g, ' ');
      const isMatch =
        (draft.clientId && p.clientId && draft.clientId === p.clientId) ||
        (activeClientNorm.length > 0 && pClientNorm === activeClientNorm);
      if (isMatch) {
        matching.push(p);
      } else {
        others.push(p);
      }
    }
    return { matchingClientUnitLocations: matching, otherUnitLocations: others };
  }, [savedUnitLocationProfiles, draft.clientId, draft.clientName]);

  const activeUnitLocationKey = useMemo(() => {
    const key = normalizeUnitLocationKey(draft.unitLocation);
    return savedUnitLocationProfiles.some((p) => p.key === key) ? key : '';
  }, [draft.unitLocation, savedUnitLocationProfiles]);

  const applyUnitLocationProfile = (profile: UnitLocationProfile) => {
    setDraft((prev) => {
      const shouldFillClient = !prev.clientName.trim() && Boolean(profile.clientName.trim());
      const nextContact = shouldFillClient
        ? profile.contactPerson || prev.contactPerson
        : prev.contactPerson;
      const nextPhone = shouldFillClient
        ? (profile.contactPhone || prev.contactPhone).replace(/\D/g, '').slice(0, 10)
        : prev.contactPhone;

      const restoredReadings = {
        ...prev.readings,
        ...profile.readings,
        ambientTemp: profile.readings.ambientTemp || prev.readings.ambientTemp,
      };

      const restoredChecklist =
        profile.checklist && profile.checklist.length > 0
          ? profile.checklist.map((item) => ({
              ...item,
              status: normalizeChecklistStatus(item.status),
            }))
          : prev.checklist;

      const restoredParts =
        profile.partsUsed && profile.partsUsed.length > 0
          ? profile.partsUsed.map((part) => ({ ...part }))
          : prev.partsUsed;

      return {
        ...prev,
        ...(shouldFillClient
          ? {
              clientId: profile.clientId,
              clientName: profile.clientName.toUpperCase(),
              siteAddress: profile.siteAddress || prev.siteAddress,
              contactPerson: nextContact,
              contactPhone: nextPhone,
              clientSignerName: nextContact || prev.clientSignerName,
            }
          : {}),
        unitLocation: profile.unitLocation,
        equipmentCategory: profile.equipmentCategory,
        equipmentBrand: profile.equipmentBrand,
        equipmentModel: profile.equipmentModel,
        serialNumber: profile.serialNumber,
        capacity: profile.capacity,
        refrigerantType: profile.refrigerantType,
        serviceType: profile.serviceType || prev.serviceType,
        readings: restoredReadings,
        checklist: restoredChecklist,
        faultSummary: profile.faultSummary,
        workPerformed: profile.workPerformed,
        recommendations: profile.recommendations,
        partsUsed: restoredParts,
      };
    });

    if (formError) setFormError(null);
    const eqSummary = [profile.equipmentBrand, profile.equipmentModel || profile.equipmentCategory]
      .filter(Boolean)
      .join(' ');
    const refPart = profile.lastReportNumber ? ` · Last #${profile.lastReportNumber}` : '';
    setUnitLocationBanner(
      `Auto-filled last saved details for "${profile.unitLocation}"${
        eqSummary ? ` (${eqSummary}${refPart})` : ''
      }. Update any changed values and save or finalize.`
    );
  };

  const handleUnitLocationInputChange = (nextValue: string) => {
    updateField('unitLocation', nextValue);
    const normalized = normalizeUnitLocationKey(nextValue);
    if (!normalized) return;
    const exactProfile = savedUnitLocationProfiles.find((p) => p.key === normalized);
    if (exactProfile) {
      applyUnitLocationProfile(exactProfile);
    }
  };

  const handleClearReadingsOnly = () => {
    setDraft((prev) => ({
      ...prev,
      readings: {
        setpointTemp: '',
        supplyAirTemp: '',
        returnAirTemp: '',
        ambientTemp: prev.readings.ambientTemp,
        inletWaterTemp: '',
        outletWaterTemp: '',
        suctionPressure: '',
        dischargePressure: '',
        voltage: '',
        voltageR: '',
        voltageY: '',
        voltageB: '',
        compressorAmps: '',
        compressorAmpsR: '',
        compressorAmpsY: '',
        compressorAmpsB: '',
        blowerMotorAmpsR: '',
        blowerMotorAmpsY: '',
        blowerMotorAmpsB: '',
        refrigerantAdded: '',
      },
    }));
  };

  const handleSelectClientOption = (optionKey: string) => {
    setSelectedClientOptionKey(optionKey);
    setInlineClientEditOpen(false);
    setConfirmDeleteClientOpen(false);
    if (!optionKey) {
      updateField('clientId', '');
      return;
    }
    const found = clientDropdownOptions.find((opt) => opt.key === optionKey);
    if (!found) return;
    setDraft((prev) => {
      const nextContact = found.contactPerson || prev.contactPerson;
      const nextPhone = (found.contactPhone || prev.contactPhone).replace(/\D/g, '').slice(0, 10);
      return {
        ...prev,
        clientId: found.clientId,
        clientName: found.companyName.toUpperCase(),
        siteAddress: found.siteAddress,
        contactPerson: nextContact,
        contactPhone: nextPhone,
        clientSignerName: nextContact,
      };
    });
  };

  const handleOpenInlineClientEdit = () => {
    if (!selectedClientOption) return;
    setConfirmDeleteClientOpen(false);
    setInlineClientName(selectedClientOption.companyName.toUpperCase());
    setInlineClientAddress(selectedClientOption.siteAddress);
    setInlineSyncToReports(true);
    setInlineClientEditOpen(true);
  };

  const handleSaveInlineClientEdit = async () => {
    if (!selectedClientOption) return;
    const trimmedName = inlineClientName.trim().toUpperCase();
    const trimmedAddress = inlineClientAddress.trim();
    if (!trimmedName) return;

    setInlineClientBusy(true);
    try {
      if (selectedClientOption.clientId && onUpdateClient) {
        const existingClient = clients.find((c) => c.id === selectedClientOption.clientId);
        if (existingClient) {
          await onUpdateClient(
            existingClient.id,
            {
              companyName: trimmedName,
              siteName: '',
              address: trimmedAddress,
              contactPerson: existingClient.contactPerson,
              contactPhone: existingClient.contactPhone,
              contactEmail: existingClient.contactEmail,
              amcStatus: existingClient.amcStatus,
              primaryEquipment: existingClient.primaryEquipment,
            },
            inlineSyncToReports
          );
        }
      } else if (onRenameHistoricalClient) {
        await onRenameHistoricalClient(
          selectedClientOption.companyName,
          trimmedName,
          selectedClientOption.siteAddress,
          trimmedAddress
        );
      }

      setDraft((prev) => ({
        ...prev,
        clientName: trimmedName,
        siteAddress: trimmedAddress,
      }));
      setInlineClientEditOpen(false);
    } finally {
      setInlineClientBusy(false);
    }
  };

  const handleConfirmDeleteSelectedClient = async () => {
    if (!selectedClientOption) return;
    setInlineClientBusy(true);
    try {
      if (selectedClientOption.clientId && onDeleteClient) {
        await onDeleteClient(selectedClientOption.clientId);
      } else if (onRemoveHistoricalClientOption) {
        onRemoveHistoricalClientOption(
          selectedClientOption.companyName,
          selectedClientOption.siteAddress
        );
      }
      setSelectedClientOptionKey('');
      setConfirmDeleteClientOpen(false);
      setInlineClientEditOpen(false);
      setDraft((prev) => ({
        ...prev,
        clientId: '',
        clientName: '',
        siteAddress: '',
      }));
    } finally {
      setInlineClientBusy(false);
    }
  };

  const handleApplyServiceTypeTemplate = (serviceType: ServiceType) => {
    const template =
      SERVICE_TEMPLATES.find((t) => t.serviceType === serviceType) ?? SERVICE_TEMPLATES[0];
    setDraft((prev) => ({
      ...prev,
      serviceType,
      equipmentCategory: template.defaultCategory,
      checklist: createChecklistFromTemplate(template),
    }));
  };

  const updateChecklistItem = (
    idx: number,
    patch: Partial<{ status: ChecklistStatus; note: string; label: string }>
  ) => {
    setDraft((prev) => {
      const next = [...prev.checklist];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, checklist: next };
    });
  };

  const addChecklistItem = () => {
    const trimmed = newCheckLabel.trim();
    if (!trimmed || draft.checklist.length >= VALIDATION_LIMITS.maxChecklistItems) return;
    setDraft((prev) => ({
      ...prev,
      checklist: [
        ...prev.checklist,
        {
          id: `chk-${Date.now().toString(36)}`,
          label: trimmed.slice(0, 160),
          status: 'Done',
          note: '',
        },
      ],
    }));
    setNewCheckLabel('');
  };

  const removeChecklistItem = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((_, i) => i !== idx),
    }));
  };

  const addPartRow = () => {
    if (draft.partsUsed.length >= VALIDATION_LIMITS.maxPartsItems) return;
    setDraft((prev) => ({
      ...prev,
      partsUsed: [...prev.partsUsed, { name: '', qty: '1', unit: 'pcs', remark: '' }],
    }));
  };

  const updatePartRow = (
    idx: number,
    patch: Partial<{ name: string; qty: string; unit: string; remark: string }>
  ) => {
    setDraft((prev) => {
      const next = [...prev.partsUsed];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, partsUsed: next };
    });
  };

  const removePartRow = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      partsUsed: prev.partsUsed.filter((_, i) => i !== idx),
    }));
  };

  const handleApplyNameplateScan = (
    scan: NameplateScanResult,
    attachedPhoto?: ReportPhotoDraft
  ) => {
    setDraft((prev) => ({
      ...prev,
      equipmentModel: scan.modelNumber || prev.equipmentModel,
      serialNumber: scan.serialNumber || prev.serialNumber,
      equipmentBrand: scan.brand || prev.equipmentBrand,
      capacity: scan.capacity || prev.capacity,
      refrigerantType: scan.refrigerantType
        ? REFRIGERANT_OPTIONS.find(
            (opt) => opt.toLowerCase() === scan.refrigerantType.toLowerCase()
          ) || prev.refrigerantType
        : prev.refrigerantType,
    }));

    if (attachedPhoto && photos.length < VALIDATION_LIMITS.maxPhotosPerReport) {
      setPhotos((prev) => [...prev, attachedPhoto]);
    }

    const filled: string[] = [];
    if (scan.modelNumber) filled.push(`Model: ${scan.modelNumber}`);
    if (scan.serialNumber) filled.push(`Serial: ${scan.serialNumber}`);
    if (scan.brand) filled.push(`Brand: ${scan.brand}`);
    setScanBanner(
      filled.length > 0
        ? `Auto-filled from nameplate (${filled.join(' · ')})`
        : 'Scan applied. You can refine equipment fields manually below.'
    );
  };

  const validateAndSubmit = async (targetStatus: ReportStatus) => {
    if (!draft.clientName.trim()) {
      setFormError('Client / Company Name is required before saving the report.');
      return;
    }
    if (!draft.technicianName.trim()) {
      setFormError('Attending Technician Name is required.');
      return;
    }
    if (!VALIDATION_LIMITS.reportNumberPattern.test(draft.reportNumber.trim()) || draft.reportNumber.trim().length < 3) {
      setFormError('Report Number must be at least 3 alphanumeric or hyphen characters (e.g. AS-1001).');
      return;
    }
    if (!VALIDATION_LIMITS.datePattern.test(draft.serviceDate.trim())) {
      setFormError('Please enter a valid Service Date (YYYY-MM-DD).');
      return;
    }
    const cleanPhone = draft.contactPhone.replace(/\D/g, '');
    if (cleanPhone.length > 0 && cleanPhone.length !== 10) {
      setPhonePopupMessage(
        `Enter correct number. Contact number must be exactly 10 digits (currently ${cleanPhone.length} ${cleanPhone.length === 1 ? 'digit' : 'digits'}).`
      );
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await onSave({ ...draft, status: targetStatus }, targetStatus, photos, voiceMemos);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save service report.');
      setSaving(false);
    }
  };

  const handleDirectDownloadPdf = async () => {
    setDownloadingPdf(true);
    setFormError(null);
    try {
      await downloadServiceReportPdf(draft, photos, voiceMemos, activeExportSettings);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to download PDF report.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Builder Header */}
      <div className="pb-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {editingId ? `Editing Report ${draft.reportNumber}` : 'Create HVAC Service Report'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete field parameters, diagnostic measurements, and digital sign-off offline on device storage.
          </p>
        </div>

        <PdfExportSettingsMenu
          settings={activeExportSettings}
          onChange={handleUpdateExportSettings}
          counts={{
            checklist: draft.checklist.length,
            parts: draft.partsUsed.length,
            photos: photos.length,
            voiceMemos: voiceMemos.length,
          }}
        />
      </div>

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void validateAndSubmit(draft.status);
        }}
        className="space-y-8"
      >
          {/* Section 1: Job, Template & Client Information */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  01. Job &amp; Client Information
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select a saved client site or enter facility contact details directly.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-slate-500 whitespace-nowrap" htmlFor="tpl-select">
                  Load Checklist:
                </label>
                <select
                  id="tpl-select"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleApplyServiceTypeTemplate(e.target.value as ServiceType);
                    }
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                >
                  <option value="" disabled>
                    Service Type
                  </option>
                  {SERVICE_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className={LABEL_CLASS} htmlFor="rep-number">
                  Report Number *
                </label>
                <input
                  id="rep-number"
                  type="text"
                  value={draft.reportNumber}
                  onChange={(e) => {
                    setReportNumberManuallyEdited(true);
                    updateField('reportNumber', e.target.value.toUpperCase());
                  }}
                  maxLength={40}
                  placeholder="e.g. AS-1001"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  required
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="rep-date">
                  Service Date *
                </label>
                <input
                  id="rep-date"
                  type="date"
                  value={draft.serviceDate}
                  onChange={(e) => updateField('serviceDate', e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  required
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="rep-type">
                  Service Type
                </label>
                <select
                  id="rep-type"
                  value={draft.serviceType}
                  onChange={(e) => updateField('serviceType', e.target.value as ServiceType)}
                  className={INPUT_CLASS}
                >
                  {SERVICE_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="rep-tech">
                  Attending Engineer *
                </label>
                <input
                  id="rep-tech"
                  type="text"
                  value={draft.technicianName}
                  onChange={(e) => {
                    const nextTechName = e.target.value;
                    setDraft((prev) => ({
                      ...prev,
                      technicianName: nextTechName,
                      reportNumber:
                        !editingId && !reportNumberManuallyEdited
                          ? getNextSequentialReportNumber(previousReports, nextTechName)
                          : prev.reportNumber,
                    }));
                    if (formError) setFormError(null);
                  }}
                  maxLength={120}
                  placeholder="e.g. AJIT SANKAPAL"
                  className={INPUT_CLASS}
                  required
                />
              </div>
            </div>

            <div className="pt-1 space-y-2.5">
              <label className={LABEL_CLASS} htmlFor="client-quick-select">
                CUSTOMER DETAILS
              </label>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <select
                  id="client-quick-select"
                  value={selectedClientOptionKey}
                  onChange={(e) => handleSelectClientOption(e.target.value)}
                  className={`${INPUT_CLASS} flex-1 min-w-0`}
                >
                  <option value="">Select Existing</option>
                  {clientDropdownOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {selectedClientOption && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleOpenInlineClientEdit}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Client
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineClientEditOpen(false);
                        setConfirmDeleteClientOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Client
                    </button>
                  </div>
                )}
              </div>

              {inlineClientEditOpen && selectedClientOption && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Edit Saved Client Name &amp; Address
                    </p>
                    <span className="text-[11px] text-slate-500">
                      {selectedClientOption.clientId ? 'Saved Client Record' : 'From Previous Reports'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1" htmlFor="inline-client-name">
                        Client / Company Name *
                      </label>
                      <input
                        id="inline-client-name"
                        type="text"
                        value={inlineClientName}
                        onChange={(e) => setInlineClientName(e.target.value.toUpperCase())}
                        maxLength={160}
                        className={`${INPUT_CLASS} uppercase`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1" htmlFor="inline-client-addr">
                        Site / Facility Address
                      </label>
                      <input
                        id="inline-client-addr"
                        type="text"
                        value={inlineClientAddress}
                        onChange={(e) => setInlineClientAddress(e.target.value)}
                        maxLength={400}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  {selectedClientOption.clientId && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inlineSyncToReports}
                        onChange={(e) => setInlineSyncToReports(e.target.checked)}
                        className="rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                      />
                      <span>Also update client name on existing service reports</span>
                    </label>
                  )}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={inlineClientBusy}
                      onClick={() => setInlineClientEditOpen(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={inlineClientBusy || !inlineClientName.trim()}
                      onClick={() => void handleSaveInlineClientEdit()}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {inlineClientBusy ? 'Saving...' : 'Save Client Name'}
                    </button>
                  </div>
                </div>
              )}

              {confirmDeleteClientOpen && selectedClientOption && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <p className="text-red-900">
                    Delete{' '}
                    <strong className="font-semibold">{selectedClientOption.companyName}</strong>{' '}
                    from saved client names? Existing service reports remain preserved.
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={inlineClientBusy}
                      onClick={() => setConfirmDeleteClientOpen(false)}
                      className="px-2.5 py-1.5 font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={inlineClientBusy}
                      onClick={() => void handleConfirmDeleteSelectedClient()}
                      className="px-3 py-1.5 font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {inlineClientBusy ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS} htmlFor="client-name">
                  Client / Company Name *
                </label>
                <input
                  id="client-name"
                  type="text"
                  value={draft.clientName}
                  onChange={(e) => {
                    const upperName = e.target.value.toUpperCase();
                    setSelectedClientOptionKey('');
                    setDraft((prev) => ({
                      ...prev,
                      clientId: '',
                      clientName: upperName,
                    }));
                    if (formError) setFormError(null);
                  }}
                  maxLength={160}
                  placeholder="e.g. APEX MEDICAL CENTER"
                  className={`${INPUT_CLASS} uppercase`}
                  required
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="site-address">
                  Site / Facility Address
                </label>
                <input
                  id="site-address"
                  type="text"
                  value={draft.siteAddress}
                  onChange={(e) => {
                    setSelectedClientOptionKey('');
                    setDraft((prev) => ({
                      ...prev,
                      clientId: '',
                      siteAddress: e.target.value,
                    }));
                    if (formError) setFormError(null);
                  }}
                  maxLength={400}
                  placeholder="Building, floor, street address"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="contact-person">
                  Site Contact Person
                </label>
                <input
                  id="contact-person"
                  type="text"
                  value={draft.contactPerson}
                  onChange={(e) => {
                    const name = e.target.value;
                    setDraft((prev) => ({
                      ...prev,
                      contactPerson: name,
                      clientSignerName: name,
                    }));
                    if (formError) setFormError(null);
                  }}
                  maxLength={120}
                  placeholder="Facility manager name"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-slate-600" htmlFor="contact-phone">
                    Contact Phone <span className="text-[11px] font-normal text-slate-400">(10 digits only)</span>
                  </label>
                  {draft.contactPhone.length > 0 && (
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        draft.contactPhone.length === 10 ? 'text-emerald-700 font-semibold' : 'text-amber-700'
                      }`}
                    >
                      {draft.contactPhone.length}/10
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="contact-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    value={draft.contactPhone}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '');
                      if (digitsOnly.length > 10) {
                        updateField('contactPhone', digitsOnly.slice(0, 10));
                        setPhonePopupMessage(
                          'Enter correct number. Contact number cannot be more than 10 digits.'
                        );
                        return;
                      }
                      updateField('contactPhone', digitsOnly);
                    }}
                    onBlur={() => {
                      const digitsOnly = draft.contactPhone.replace(/\D/g, '');
                      if (digitsOnly.length > 0 && digitsOnly.length !== 10) {
                        setPhonePopupMessage(
                          `Enter correct number. Contact number must be exactly 10 digits (entered ${digitsOnly.length} ${digitsOnly.length === 1 ? 'digit' : 'digits'}).`
                        );
                      }
                    }}
                    placeholder="10-digit mobile number (e.g. 9876543210)"
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                  <PhonebookContactButton
                    savedContacts={savedQuickContacts}
                    onSelectContact={(digits, contactName) => {
                      setDraft((prev) => {
                        const shouldFillName = !prev.contactPerson.trim() && Boolean(contactName?.trim());
                        const nextPerson = shouldFillName
                          ? contactName!.trim().slice(0, 120)
                          : prev.contactPerson;
                        return {
                          ...prev,
                          contactPhone: digits,
                          contactPerson: nextPerson,
                          clientSignerName: shouldFillName ? nextPerson : prev.clientSignerName,
                        };
                      });
                      if (formError) setFormError(null);
                    }}
                    onInvalidPhone={(msg) => setPhonePopupMessage(msg)}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 2: HVAC Equipment Identification */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  02. HVAC Equipment Specifications
                  {!activeExportSettings.includeEquipmentSpecs && (
                    <span className="ml-2 text-xs font-medium text-amber-700">
                      · Excluded from A4 PDF
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scan the unit nameplate with your camera to auto-read model &amp; serial numbers, or type manually.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B5CAD] bg-blue-50/80 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ScanLine className="w-4 h-4" />
                Auto-Read Model &amp; Serial (Camera)
              </button>
            </div>

            {unitLocationBanner && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-blue-50/90 border border-blue-200 rounded-lg text-xs text-slate-800">
                <span className="flex items-center gap-2 min-w-0">
                  <History className="w-4 h-4 text-[#0B5CAD] shrink-0" />
                  <span>{unitLocationBanner}</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleClearReadingsOnly}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0B5CAD] bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Readings Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnitLocationBanner(null)}
                    className="text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {scanBanner && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                <span>{scanBanner}</span>
                <button
                  type="button"
                  onClick={() => setScanBanner(null)}
                  className="text-emerald-700 hover:text-emerald-900 font-medium cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 1st Position: Unit Location / Zone Tag with automatic recall of last saved details */}
              <div className="sm:col-span-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-600" htmlFor="eq-loc">
                    Unit Location / Zone Tag
                  </label>
                  {savedUnitLocationProfiles.length > 0 && (
                    <span className="text-[11px] text-[#0B5CAD] font-medium">
                      {savedUnitLocationProfiles.length} saved unit
                      {savedUnitLocationProfiles.length === 1 ? '' : 's'} · auto-fills last values
                    </span>
                  )}
                </div>
                {savedUnitLocationProfiles.length > 0 && (
                  <select
                    id="eq-loc-saved-select"
                    aria-label="Select saved unit location to auto-fill equipment and last saved details"
                    value={activeUnitLocationKey}
                    onChange={(e) => {
                      const key = e.target.value;
                      if (!key) return;
                      const found = savedUnitLocationProfiles.find((p) => p.key === key);
                      if (found) applyUnitLocationProfile(found);
                    }}
                    className={`${INPUT_CLASS} bg-blue-50/40 border-blue-200/90 text-xs font-medium`}
                  >
                    <option value="">
                      Select Saved Unit Location (Auto-Fill Last Details)...
                    </option>
                    {matchingClientUnitLocations.length > 0 && (
                      <optgroup label="Saved Units for This Client">
                        {matchingClientUnitLocations.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.unitLocation}
                            {p.equipmentBrand || p.equipmentModel
                              ? ` — ${[p.equipmentBrand, p.equipmentModel].filter(Boolean).join(' ')}`
                              : ''}
                            {p.lastServiceDate ? ` (${p.lastServiceDate})` : ''}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {otherUnitLocations.length > 0 && (
                      <optgroup
                        label={
                          matchingClientUnitLocations.length > 0
                            ? 'Other Saved Unit Locations'
                            : 'Saved Unit Locations'
                        }
                      >
                        {otherUnitLocations.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.unitLocation}
                            {p.clientName ? ` · ${p.clientName}` : ''}
                            {p.equipmentBrand || p.equipmentModel
                              ? ` — ${[p.equipmentBrand, p.equipmentModel].filter(Boolean).join(' ')}`
                              : ''}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                )}
                <input
                  id="eq-loc"
                  type="text"
                  list="saved-unit-locations-datalist"
                  value={draft.unitLocation}
                  onChange={(e) => handleUnitLocationInputChange(e.target.value)}
                  maxLength={160}
                  placeholder="e.g. Terrace Plant Room — ODU #2 / 3rd Floor Server AHU"
                  className={INPUT_CLASS}
                />
                {savedUnitLocationProfiles.length > 0 && (
                  <datalist id="saved-unit-locations-datalist">
                    {savedUnitLocationProfiles.map((p) => (
                      <option key={p.key} value={p.unitLocation} />
                    ))}
                  </datalist>
                )}
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="eq-cat">
                  System Category
                </label>
                <select
                  id="eq-cat"
                  value={draft.equipmentCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as EquipmentCategory;
                    setDraft((prev) => {
                      const dxOnlyCats: EquipmentCategory[] = [
                        'VRV / VRF System',
                        'Ductable / Package Unit',
                        'Split / Cassette AC',
                        'Cold Room',
                      ];
                      let nextRef = prev.refrigerantType;
                      if (nextCat === 'Chilled Water Unit') {
                        nextRef = 'Chilled Water';
                      } else if (
                        prev.equipmentCategory === 'Chilled Water Unit' &&
                        dxOnlyCats.includes(nextCat) &&
                        prev.refrigerantType === 'Chilled Water'
                      ) {
                        nextRef = '';
                      }
                      return {
                        ...prev,
                        equipmentCategory: nextCat,
                        refrigerantType: nextRef,
                      };
                    });
                    if (formError) setFormError(null);
                  }}
                  className={INPUT_CLASS}
                >
                  {EQUIPMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="eq-brand">
                  Brand / Make
                </label>
                <input
                  id="eq-brand"
                  type="text"
                  value={draft.equipmentBrand}
                  onChange={(e) => updateField('equipmentBrand', e.target.value)}
                  maxLength={100}
                  placeholder="Daikin, Carrier, Trane, Blue Star..."
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="eq-model">
                  Model Number
                </label>
                <input
                  id="eq-model"
                  type="text"
                  value={draft.equipmentModel}
                  onChange={(e) => updateField('equipmentModel', e.target.value)}
                  maxLength={100}
                  placeholder="Enter model number"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="eq-serial">
                  Serial Number
                </label>
                <input
                  id="eq-serial"
                  type="text"
                  value={draft.serialNumber}
                  onChange={(e) => updateField('serialNumber', e.target.value)}
                  maxLength={100}
                  placeholder="Unit serial / asset ID"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="eq-cap">
                  Capacity (TR / HP / kW)
                </label>
                <input
                  id="eq-cap"
                  type="text"
                  value={draft.capacity}
                  onChange={(e) => updateField('capacity', e.target.value)}
                  maxLength={60}
                  placeholder="e.g. 16 HP / 11 TR"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="eq-ref">
                  {chilledWater ? 'Cooling Medium / Refrigerant' : 'Refrigerant Type'}
                </label>
                <select
                  id="eq-ref"
                  value={draft.refrigerantType}
                  onChange={(e) => updateField('refrigerantType', e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                >
                  <option value="">Select Refrigerant Type</option>
                  {REFRIGERANT_OPTIONS.map((ref) => (
                    <option key={ref} value={ref}>
                      {ref}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Section 3: Technical Diagnostic Readings */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  03. Operating Diagnostic Readings
                  {!activeExportSettings.includeTechnicalDiagnostics && (
                    <span className="ml-2 text-xs font-medium text-amber-700">
                      · Excluded from A4 PDF
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {chilledWater
                    ? 'Chilled water mode active: log air & chilled water inlet/outlet temperatures, voltage, and live GPS ambient temp.'
                    : 'Log thermal, pressure, electrical measurements, and live GPS ambient temp.'}
                </p>
              </div>
              {chilledWater && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-1.5">
                    <span className="text-[#0B5CAD] font-sans font-medium">Water ΔT:</span>
                    <span className="font-semibold text-slate-900">{waterDeltaT.formatted}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Column 1: All Temperature Readings */}
              <div className="bg-slate-50/60 border border-slate-200/90 rounded-xl p-4 space-y-4">
                <div className="pb-2 border-b border-slate-200/80">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Temperature Readings (°C)
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="r-setpoint">
                      Setpoint (°C)
                    </label>
                    <input
                      id="r-setpoint"
                      type="text"
                      inputMode="decimal"
                      value={draft.readings.setpointTemp ?? ''}
                      onChange={(e) => updateReading('setpointTemp', e.target.value)}
                      placeholder="e.g. 22.0"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-slate-600" htmlFor="r-amb">
                        Ambient Temp (°C)
                      </label>
                      <button
                        type="button"
                        disabled={ambientGpsLoading}
                        onClick={() => void handleFetchLiveAmbientTemp(false)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B5CAD] hover:text-[#094B8E] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                        title="Fetch live outdoor ambient temperature using device GPS"
                      >
                        {ambientGpsLoading ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <LocateFixed className="w-3 h-3" />
                        )}
                        {ambientGpsLoading ? 'GPS...' : 'Live GPS'}
                      </button>
                    </div>
                    <input
                      id="r-amb"
                      type="text"
                      inputMode="decimal"
                      value={draft.readings.ambientTemp}
                      onChange={(e) => updateReading('ambientTemp', e.target.value)}
                      placeholder="e.g. 34.0"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                    {ambientGpsInfo && !ambientGpsError && (
                      <p className="text-[10.5px] font-mono text-emerald-700 mt-1 truncate">
                        {ambientGpsInfo}
                      </p>
                    )}
                    {ambientGpsError && (
                      <p className="text-[10.5px] text-amber-700 mt-1 leading-snug">
                        {ambientGpsError}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={LABEL_CLASS} htmlFor="r-supply">
                      Supply Air Temp (°C)
                    </label>
                    <input
                      id="r-supply"
                      type="text"
                      inputMode="decimal"
                      value={draft.readings.supplyAirTemp}
                      onChange={(e) => updateReading('supplyAirTemp', e.target.value)}
                      placeholder="e.g. 12.8"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS} htmlFor="r-return">
                      Return Air Temp (°C)
                    </label>
                    <input
                      id="r-return"
                      type="text"
                      inputMode="decimal"
                      value={draft.readings.returnAirTemp}
                      onChange={(e) => updateReading('returnAirTemp', e.target.value)}
                      placeholder="e.g. 24.2"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>

                  {chilledWater && (
                    <>
                      <div>
                        <label className={LABEL_CLASS} htmlFor="r-inlet-water">
                          Inlet Water Temp (°C)
                        </label>
                        <input
                          id="r-inlet-water"
                          type="text"
                          inputMode="decimal"
                          value={draft.readings.inletWaterTemp ?? ''}
                          onChange={(e) => updateReading('inletWaterTemp', e.target.value)}
                          placeholder="e.g. 7.0"
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLASS} htmlFor="r-outlet-water">
                          Outlet Water Temp (°C)
                        </label>
                        <input
                          id="r-outlet-water"
                          type="text"
                          inputMode="decimal"
                          value={draft.readings.outletWaterTemp ?? ''}
                          onChange={(e) => updateReading('outletWaterTemp', e.target.value)}
                          placeholder="e.g. 12.0"
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Column 2: Voltage & Ampere in RYB Format (+ Pressures for DX units) */}
              <div className="bg-slate-50/60 border border-slate-200/90 rounded-xl p-4 space-y-4">
                <div className="pb-2 border-b border-slate-200/80">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Voltage &amp; Ampere Readings (RYB Format)
                  </h4>
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="r-volt-r">
                      Supply Voltage — RY / YB / RB (V)
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-red-600">
                          RY
                        </span>
                        <input
                          id="r-volt-r"
                          type="text"
                          inputMode="decimal"
                          aria-label="Supply Voltage RY (V)"
                          value={
                            draft.readings.voltageR ??
                            (!draft.readings.voltageY && !draft.readings.voltageB
                              ? draft.readings.voltage
                              : '')
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '' || /^-?[0-9]*\.?[0-9]*$/.test(val)) {
                              const clamped = val.slice(0, 16);
                              setDraft((prev) => ({
                                ...prev,
                                readings: {
                                  ...prev.readings,
                                  voltageR: clamped,
                                  voltage: clamped,
                                },
                              }));
                            }
                          }}
                          placeholder="415"
                          className={`${INPUT_CLASS} pl-9 font-mono tabular-nums`}
                        />
                      </div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-amber-600">
                          YB
                        </span>
                        <input
                          id="r-volt-y"
                          type="text"
                          inputMode="decimal"
                          aria-label="Supply Voltage YB (V)"
                          value={draft.readings.voltageY ?? ''}
                          onChange={(e) => updateReading('voltageY', e.target.value)}
                          placeholder="415"
                          className={`${INPUT_CLASS} pl-9 font-mono tabular-nums`}
                        />
                      </div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-blue-600">
                          RB
                        </span>
                        <input
                          id="r-volt-b"
                          type="text"
                          inputMode="decimal"
                          aria-label="Supply Voltage RB (V)"
                          value={draft.readings.voltageB ?? ''}
                          onChange={(e) => updateReading('voltageB', e.target.value)}
                          placeholder="415"
                          className={`${INPUT_CLASS} pl-9 font-mono tabular-nums`}
                        />
                      </div>
                    </div>
                  </div>

                  {!chilledWater && (
                    <div>
                      <label className={LABEL_CLASS} htmlFor="r-comp-r">
                        Compressor Amps — R / Y / B (A)
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="relative">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-red-600">
                            R
                          </span>
                          <input
                            id="r-comp-r"
                            type="text"
                            inputMode="decimal"
                            aria-label="Compressor Amps R phase (A)"
                            value={
                              draft.readings.compressorAmpsR ??
                              (!draft.readings.compressorAmpsY && !draft.readings.compressorAmpsB
                                ? draft.readings.compressorAmps
                                : '')
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '' || /^-?[0-9]*\.?[0-9]*$/.test(val)) {
                                const clamped = val.slice(0, 16);
                                setDraft((prev) => ({
                                  ...prev,
                                  readings: {
                                    ...prev.readings,
                                    compressorAmpsR: clamped,
                                    compressorAmps: clamped,
                                  },
                                }));
                              }
                            }}
                            placeholder="14.6"
                            className={`${INPUT_CLASS} pl-7 font-mono tabular-nums`}
                          />
                        </div>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-amber-600">
                            Y
                          </span>
                          <input
                            id="r-comp-y"
                            type="text"
                            inputMode="decimal"
                            aria-label="Compressor Amps Y phase (A)"
                            value={draft.readings.compressorAmpsY ?? ''}
                            onChange={(e) => updateReading('compressorAmpsY', e.target.value)}
                            placeholder="14.5"
                            className={`${INPUT_CLASS} pl-7 font-mono tabular-nums`}
                          />
                        </div>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-blue-600">
                            B
                          </span>
                          <input
                            id="r-comp-b"
                            type="text"
                            inputMode="decimal"
                            aria-label="Compressor Amps B phase (A)"
                            value={draft.readings.compressorAmpsB ?? ''}
                            onChange={(e) => updateReading('compressorAmpsB', e.target.value)}
                            placeholder="14.7"
                            className={`${INPUT_CLASS} pl-7 font-mono tabular-nums`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className={LABEL_CLASS} htmlFor="r-blower-r">
                      Blower Motor Amps — R / Y / B (A)
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-red-600">
                          R
                        </span>
                        <input
                          id="r-blower-r"
                          type="text"
                          inputMode="decimal"
                          aria-label="Blower Motor Amps R phase (A)"
                          value={draft.readings.blowerMotorAmpsR ?? ''}
                          onChange={(e) => updateReading('blowerMotorAmpsR', e.target.value)}
                          placeholder="4.2"
                          className={`${INPUT_CLASS} pl-7 font-mono tabular-nums`}
                        />
                      </div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-amber-600">
                          Y
                        </span>
                        <input
                          id="r-blower-y"
                          type="text"
                          inputMode="decimal"
                          aria-label="Blower Motor Amps Y phase (A)"
                          value={draft.readings.blowerMotorAmpsY ?? ''}
                          onChange={(e) => updateReading('blowerMotorAmpsY', e.target.value)}
                          placeholder="4.1"
                          className={`${INPUT_CLASS} pl-7 font-mono tabular-nums`}
                        />
                      </div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-blue-600">
                          B
                        </span>
                        <input
                          id="r-blower-b"
                          type="text"
                          inputMode="decimal"
                          aria-label="Blower Motor Amps B phase (A)"
                          value={draft.readings.blowerMotorAmpsB ?? ''}
                          onChange={(e) => updateReading('blowerMotorAmpsB', e.target.value)}
                          placeholder="4.3"
                          className={`${INPUT_CLASS} pl-7 font-mono tabular-nums`}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Grouped Pressure Readings (Gas-based DX units) */}
            {!chilledWater && (
              <div className="bg-slate-50/60 border border-slate-200/90 rounded-xl p-4 space-y-3.5">
                <div className="pb-2 border-b border-slate-200/80">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Pressure Readings (PSI)
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="r-suction">
                      Suction Pressure (PSI)
                    </label>
                    <input
                      id="r-suction"
                      type="text"
                      inputMode="decimal"
                      value={draft.readings.suctionPressure}
                      onChange={(e) => updateReading('suctionPressure', e.target.value)}
                      placeholder="e.g. 125"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS} htmlFor="r-discharge">
                      Discharge Pressure (PSI)
                    </label>
                    <input
                      id="r-discharge"
                      type="text"
                      inputMode="decimal"
                      value={draft.readings.dischargePressure}
                      onChange={(e) => updateReading('dischargePressure', e.target.value)}
                      placeholder="e.g. 385"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Section 4: Inspection Checklist */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  04. Technical Inspection Checklist
                  {!activeExportSettings.includeInspectionChecklist && (
                    <span className="ml-2 text-xs font-medium text-amber-700">
                      · Excluded from A4 PDF
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mark each checkpoint and note any corrective observation ({draft.checklist.length}/{VALIDATION_LIMITS.maxChecklistItems}).
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {draft.checklist.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="py-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                >
                  <div className="lg:col-span-4 flex items-center gap-2.5">
                    <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-sm font-medium text-slate-800">{item.label}</span>
                  </div>

                  <div className="lg:col-span-4 flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                    {CHECKLIST_STATUS_OPTIONS.map((opt) => {
                      const active = normalizeChecklistStatus(item.status) === opt;
                      const activeColor =
                        opt === 'Done'
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : opt === 'Not Done'
                            ? 'bg-white text-amber-700 shadow-xs'
                            : 'bg-white text-slate-700 shadow-xs';
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => updateChecklistItem(idx, { status: opt })}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active ? activeColor : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  <div className="lg:col-span-4 flex items-center gap-2">
                    <input
                      type="text"
                      value={item.note}
                      onChange={(e) => updateChecklistItem(idx, { note: e.target.value })}
                      maxLength={300}
                      placeholder="Optional remark..."
                      className="flex-1 px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                    />
                    <button
                      type="button"
                      onClick={() => removeChecklistItem(idx)}
                      title="Remove checklist item"
                      aria-label={`Remove ${item.label}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {draft.checklist.length < VALIDATION_LIMITS.maxChecklistItems && (
              <div className="flex items-center gap-2 pt-2">
                <input
                  type="text"
                  value={newCheckLabel}
                  onChange={(e) => setNewCheckLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addChecklistItem();
                    }
                  }}
                  maxLength={160}
                  placeholder="Add custom inspection check item..."
                  className="flex-1 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B5CAD]"
                />
                <button
                  type="button"
                  onClick={addChecklistItem}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Check
                </button>
              </div>
            )}
          </section>

          {/* Section 5: Findings, Work Performed & Parts Replaced */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                05. Findings, Work Performed &amp; Spare Parts
                {!activeExportSettings.includeFindingsAndWork && (
                  <span className="ml-2 text-xs font-medium text-amber-700">
                    · Findings excluded from A4 PDF
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Document diagnosed faults, corrective actions, and replaced spares.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS} htmlFor="fault-summary">
                  Fault / Observation Summary
                </label>
                <textarea
                  id="fault-summary"
                  rows={3}
                  value={draft.faultSummary}
                  onChange={(e) => updateField('faultSummary', e.target.value)}
                  maxLength={2000}
                  placeholder="Describe reported issue, error codes, or inspection findings..."
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="work-performed">
                  Corrective Work Performed
                </label>
                <textarea
                  id="work-performed"
                  rows={3}
                  value={draft.workPerformed}
                  onChange={(e) => updateField('workPerformed', e.target.value)}
                  maxLength={3000}
                  placeholder="Detail coil cleaning, brazing, capacitor replacement, pressure test, etc..."
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            {/* Parts Used */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Parts &amp; Consumables Used ({draft.partsUsed.length}/{VALIDATION_LIMITS.maxPartsItems})
                  {!activeExportSettings.includePartsUsed && (
                    <span className="ml-2 font-medium text-amber-700">
                      · Excluded from A4 PDF
                    </span>
                  )}
                </span>
                {draft.partsUsed.length < VALIDATION_LIMITS.maxPartsItems && (
                  <button
                    type="button"
                    onClick={addPartRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B5CAD] bg-blue-50/70 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Part Row
                  </button>
                )}
              </div>

              {draft.partsUsed.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 px-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                  No spare parts logged. Click &ldquo;Add Part Row&rdquo; if any spares or consumables were replaced.
                </p>
              ) : (
                <div className="space-y-2">
                  {draft.partsUsed.map((part, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <input
                        type="text"
                        value={part.name}
                        onChange={(e) => updatePartRow(idx, { name: e.target.value })}
                        maxLength={160}
                        placeholder="Part name (e.g. Dual Run Capacitor 45/5 uF)"
                        className="sm:col-span-5 px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                      />
                      <input
                        type="text"
                        value={part.qty}
                        onChange={(e) => updatePartRow(idx, { qty: e.target.value })}
                        maxLength={20}
                        placeholder="Qty"
                        className="sm:col-span-2 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                      />
                      <input
                        type="text"
                        value={part.unit}
                        onChange={(e) => updatePartRow(idx, { unit: e.target.value })}
                        maxLength={30}
                        placeholder="Unit (pcs/kg/m)"
                        className="sm:col-span-2 px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                      />
                      <div className="sm:col-span-3 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={part.remark}
                          onChange={(e) => updatePartRow(idx, { remark: e.target.value })}
                          maxLength={200}
                          placeholder="Warranty / note"
                          className="flex-1 px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                        />
                        <button
                          type="button"
                          onClick={() => removePartRow(idx)}
                          aria-label="Remove part row"
                          className="p-2 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-1">
              <label className={LABEL_CLASS} htmlFor="recommendations">
                Recommendations &amp; Follow-Up Notes
              </label>
              <textarea
                id="recommendations"
                rows={2}
                value={draft.recommendations}
                onChange={(e) => updateField('recommendations', e.target.value)}
                maxLength={2000}
                placeholder="Preventive advice or pending follow-up action..."
                className={INPUT_CLASS}
              />
            </div>
          </section>

          {/* Section 6: Site Photo Evidence & Live GPS */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                06. Site Photo Evidence &amp; Live GPS Coordinates
                {!activeExportSettings.includeSitePhotos && (
                  <span className="ml-2 text-xs font-medium text-amber-700">
                    · Excluded from A4 PDF
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Capture equipment photos directly with your device camera, automatically tagged with live latitude &amp; longitude.
              </p>
            </div>

            <CameraCapturePanel
              reportNumber={draft.reportNumber}
              photos={photos}
              onAddPhoto={(photo) => setPhotos((prev) => [...prev, photo])}
              onUpdateCaption={(id, caption) =>
                setPhotos((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, caption } : p))
                )
              }
              onRemovePhoto={(id) =>
                setPhotos((prev) => prev.filter((p) => p.id !== id))
              }
            />
          </section>

          {/* Section 7: Field Voice Memos */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                07. Field Voice Memos (Audio Notes)
                {!activeExportSettings.includeVoiceMemos && (
                  <span className="ml-2 text-xs font-medium text-amber-700">
                    · Excluded from A4 PDF
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Record short spoken diagnostic observations or client instructions stored directly as audio blobs in this report.
              </p>
            </div>

            <VoiceMemoRecorderPanel
              reportNumber={draft.reportNumber}
              memos={voiceMemos}
              onAddMemo={(memo) => setVoiceMemos((prev) => [...prev, memo])}
              onUpdateTitle={(id, title) =>
                setVoiceMemos((prev) =>
                  prev.map((m) => (m.id === id ? { ...m, title } : m))
                )
              }
              onRemoveMemo={(id) =>
                setVoiceMemos((prev) => prev.filter((m) => m.id !== id))
              }
            />
          </section>

          {/* Section 8: Digital Sign-Off */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                08. Digital Signatures &amp; Handover
                {!activeExportSettings.includeDigitalSignatures && (
                  <span className="ml-2 text-xs font-medium text-amber-700">
                    · Excluded from A4 PDF
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Capture signatures on-site. Finalizing a report locks it for official audit integrity.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <SignaturePad
                  label={`Engineer Signature (${draft.technicianName || 'Technician'})`}
                  value={draft.technicianSignature}
                  onChange={(path) => updateField('technicianSignature', path)}
                />
              </div>

              <div className="space-y-3">
                <SignaturePad
                  label="Client / Site Representative Signature"
                  value={draft.clientSignature}
                  onChange={(path) => updateField('clientSignature', path)}
                />
                <div>
                  <label className={LABEL_CLASS} htmlFor="client-signer-name">
                    Client Signatory Full Name
                  </label>
                  <input
                    id="client-signer-name"
                    type="text"
                    value={draft.clientSignerName}
                    onChange={(e) => {
                      const name = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        clientSignerName: name,
                        contactPerson: name,
                      }));
                      if (formError) setFormError(null);
                    }}
                    maxLength={120}
                    placeholder="Same as Site Contact Person"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Sticky Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  void clearActiveBuilderDraft();
                  onCancel();
                }}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              {localSavedAt && (
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  Saved locally {localSavedAt}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => void validateAndSubmit('Draft')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setPreviewOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0B5CAD] bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-100/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                Report Preview
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void validateAndSubmit('Requires Follow-up')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mark Follow-up
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void validateAndSubmit('Completed')}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'Finalizing & Saving PDF...' : 'Finalize & Sign Report'}
              </button>
              {draft.status === 'Completed' && (
                <button
                  type="button"
                  disabled={saving || downloadingPdf}
                  onClick={() => void handleDirectDownloadPdf()}
                  title="Download finalized A4 PDF report to your device"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {downloadingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  ) : (
                    <Download className="w-4 h-4 text-emerald-600" />
                  )}
                  {downloadingPdf ? 'Downloading...' : 'Download PDF'}
                </button>
              )}
            </div>
          </div>
      </form>

      <NameplateScannerModal
        open={scannerOpen}
        reportNumber={draft.reportNumber}
        onClose={() => setScannerOpen(false)}
        onApplyScan={handleApplyNameplateScan}
      />

      <A4PreviewModal
        open={previewOpen}
        report={draft}
        photos={photos}
        voiceMemos={voiceMemos}
        pdfExportSettings={activeExportSettings}
        onChangePdfExportSettings={handleUpdateExportSettings}
        onClose={() => setPreviewOpen(false)}
      />

      {phonePopupMessage && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="phone-popup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-red-600" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 id="phone-popup-title" className="text-sm font-semibold text-slate-900">
                  Enter Correct Number
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{phonePopupMessage}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPhonePopupMessage(null);
                  document.getElementById('contact-phone')?.focus();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
