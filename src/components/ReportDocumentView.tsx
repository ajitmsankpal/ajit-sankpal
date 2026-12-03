import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  FileDown,
  Files,
  Link2,
  Loader2,
  MapPin,
  Maximize2,
  Mic,
  PenTool,
  Printer,
  QrCode,
  X,
} from 'lucide-react';
import { BrandEmblem } from './BrandMark';
import { SignatureDisplay } from './SignaturePad';
import { CameraCapturePanel } from './CameraCapturePanel';
import { VoiceMemoRecorderPanel } from './VoiceMemoRecorderPanel';
import { ReportQrFieldPanel, ReportQrImage } from './ReportQrCode';
import { PdfExportSettingsMenu } from './PdfExportSettingsMenu';
import { buildFinalizedReportUrl, isFinalizedReportQrEligible } from '../utils/reportQr';
import {
  downloadServiceReportPdf,
  printServiceReportPdf,
} from '../utils/exportReportPdf';
import {
  loadPdfExportSettings,
  normalizePdfExportSettings,
  type PdfExportSettings,
} from '../utils/pdfExportSettings';
import type { SavedPdfResult } from '../utils/pdfFolderStorage';
import {
  calculateDeltaT,
  calculateWaterDeltaT,
  formatCoordsLabel,
  formatDurationSeconds,
  formatRybBlowerAmps,
  formatRybCompressorAmps,
  formatRybVoltage,
  getReportDocumentHeading,
  isChilledWaterReport,
  normalizeChecklistStatus,
  type ChecklistStatus,
  type ReportPhotoDraft,
  type ReportVoiceMemoDraft,
  type ServiceReport,
  type ServiceReportDraft,
} from '../types/hvac';

interface ReportDocumentViewProps {
  report: ServiceReport | ServiceReportDraft;
  photos?: ReportPhotoDraft[];
  voiceMemos?: ReportVoiceMemoDraft[];
  canEdit?: boolean;
  onBack?: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onPreviewA4?: () => void;
  onAddPhotoDirect?: (photo: ReportPhotoDraft) => Promise<void>;
  onUpdatePhotoCaptionDirect?: (id: string, caption: string) => Promise<void>;
  onDeletePhotoDirect?: (id: string) => Promise<void>;
  onAddVoiceMemoDirect?: (memo: ReportVoiceMemoDraft) => Promise<void>;
  onUpdateVoiceMemoTitleDirect?: (id: string, title: string) => Promise<void>;
  onDeleteVoiceMemoDirect?: (id: string) => Promise<void>;
  embedded?: boolean;
  a4Fixed?: boolean;
  justFinalized?: boolean;
  savedPdfResult?: SavedPdfResult | null;
  onQuickFinalizeDraft?: () => void;
  pdfExportSettings?: PdfExportSettings;
  onChangePdfExportSettings?: (next: PdfExportSettings) => void;
}

function statusTextClass(status: string): string {
  switch (status) {
    case 'Completed':
      return 'text-emerald-700';
    case 'Requires Follow-up':
      return 'text-amber-700';
    default:
      return 'text-slate-600';
  }
}

function checklistStatusStyle(status: ChecklistStatus): string {
  switch (status) {
    case 'Done':
      return 'text-emerald-700 font-semibold';
    case 'Not Done':
      return 'text-amber-700 font-semibold';
    default:
      return 'text-slate-500 font-medium';
  }
}

export const ReportDocumentView: React.FC<ReportDocumentViewProps> = ({
  report,
  photos = [],
  voiceMemos = [],
  canEdit = false,
  onBack,
  onEdit,
  onDuplicate,
  onPreviewA4,
  onAddPhotoDirect,
  onUpdatePhotoCaptionDirect,
  onDeletePhotoDirect,
  onAddVoiceMemoDirect,
  onUpdateVoiceMemoTitleDirect,
  onDeleteVoiceMemoDirect,
  embedded = false,
  a4Fixed = false,
  justFinalized = false,
  savedPdfResult = null,
  onQuickFinalizeDraft,
  pdfExportSettings,
  onChangePdfExportSettings,
}) => {
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [showDirectCamera, setShowDirectCamera] = useState(false);
  const [showDirectVoiceMemo, setShowDirectVoiceMemo] = useState(false);
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);
  const exportCfg = normalizePdfExportSettings(pdfExportSettings ?? loadPdfExportSettings());
  const qrEligible = isFinalizedReportQrEligible(report);
  const chilledWater = isChilledWaterReport(report);
  const documentHeading = getReportDocumentHeading(report.serviceType);
  const deltaT = calculateDeltaT(report.readings);
  const waterDeltaT = calculateWaterDeltaT(report.readings);

  const handlePrintPdf = async () => {
    setPrintingPdf(true);
    try {
      await printServiceReportPdf(report, photos, voiceMemos, exportCfg);
    } finally {
      setPrintingPdf(false);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadServiceReportPdf(report, photos, voiceMemos, exportCfg);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleCopySummary = async () => {
    const lines = [
      `GROMOS INDIA — ${documentHeading.toUpperCase()}`,
      `Report No: ${report.reportNumber} | Date: ${report.serviceDate} | Status: ${report.status}`,
      `Service Type: ${report.serviceType}`,
      `Client: ${report.clientName}${report.siteAddress ? ` (${report.siteAddress})` : ''}`,
      `Contact: ${report.contactPerson || '—'} ${report.contactPhone ? `/ ${report.contactPhone}` : ''}`,
      `Technician: ${report.technicianName}`,
      `Equipment: ${report.equipmentCategory} — ${[report.equipmentBrand, report.equipmentModel].filter(Boolean).join(' ') || 'N/A'} (${report.capacity || 'N/A'})`,
      `Serial No: ${report.serialNumber || '—'} | ${chilledWater ? 'Cooling Medium' : 'Refrigerant'}: ${report.refrigerantType || '—'}`,
      chilledWater
        ? `Readings: Setpoint ${report.readings.setpointTemp || '—'}°C | Supply ${report.readings.supplyAirTemp || '—'}°C | Return ${report.readings.returnAirTemp || '—'}°C | Air ΔT ${deltaT.formatted} | Inlet Water ${report.readings.inletWaterTemp || '—'}°C | Outlet Water ${report.readings.outletWaterTemp || '—'}°C | Water ΔT ${waterDeltaT.formatted} | Ambient ${report.readings.ambientTemp || '—'}°C | Voltage (RY/YB/RB) ${formatRybVoltage(report.readings) || '—'} V | Blower Amps (R/Y/B) ${formatRybBlowerAmps(report.readings) || '—'} A`
        : `Readings: Setpoint ${report.readings.setpointTemp || '—'}°C | Supply ${report.readings.supplyAirTemp || '—'}°C | Return ${report.readings.returnAirTemp || '—'}°C | Air ΔT ${deltaT.formatted} | Ambient ${report.readings.ambientTemp || '—'}°C | Suction ${report.readings.suctionPressure || '—'} PSI | Discharge ${report.readings.dischargePressure || '—'} PSI | Voltage (RY/YB/RB) ${formatRybVoltage(report.readings) || '—'} V | Compressor Amps (R/Y/B) ${formatRybCompressorAmps(report.readings) || '—'} A | Blower Amps (R/Y/B) ${formatRybBlowerAmps(report.readings) || '—'} A`,
      report.faultSummary ? `Fault / Observations: ${report.faultSummary}` : '',
      report.workPerformed ? `Work Performed: ${report.workPerformed}` : '',
      report.recommendations ? `Recommendations: ${report.recommendations}` : '',
      photos.length > 0
        ? `Site Photos (${photos.length}): ${photos
            .map((p, i) => {
              const gps = formatCoordsLabel(p.latitude, p.longitude, p.accuracyMeters);
              return `${p.caption || `Photo #${i + 1}`} [${gps}]`;
            })
            .join('; ')}`
        : '',
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const handleCopyDirectLink = async () => {
    try {
      const directUrl = buildFinalizedReportUrl(report);
      await navigator.clipboard.writeText(directUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.reportNumber || 'service-report'}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const voltageRybDisplay = formatRybVoltage(report.readings);
  const compressorAmpsRybDisplay = formatRybCompressorAmps(report.readings);
  const blowerAmpsRybDisplay = formatRybBlowerAmps(report.readings);

  const temperatureRows: { label: string; value: string; unit: string }[] = chilledWater
    ? [
        { label: 'Setpoint Temp', value: report.readings.setpointTemp ?? '', unit: '°C' },
        { label: 'Supply Air Temp', value: report.readings.supplyAirTemp, unit: '°C' },
        { label: 'Return Air Temp', value: report.readings.returnAirTemp, unit: '°C' },
        { label: 'Ambient Temp', value: report.readings.ambientTemp, unit: '°C' },
        { label: 'Inlet Water Temp', value: report.readings.inletWaterTemp ?? '', unit: '°C' },
        { label: 'Outlet Water Temp', value: report.readings.outletWaterTemp ?? '', unit: '°C' },
        {
          label: 'Water Delta-T (ΔT)',
          value: waterDeltaT.value !== null ? waterDeltaT.value.toFixed(1) : '',
          unit: '°C',
        },
      ]
    : [
        { label: 'Setpoint Temp', value: report.readings.setpointTemp ?? '', unit: '°C' },
        { label: 'Supply Air Temp', value: report.readings.supplyAirTemp, unit: '°C' },
        { label: 'Return Air Temp', value: report.readings.returnAirTemp, unit: '°C' },
        { label: 'Ambient Temp', value: report.readings.ambientTemp, unit: '°C' },
      ];

  const electricalRows: { label: string; value: string; unit: string }[] = chilledWater
    ? [
        { label: 'Supply Voltage (RY / YB / RB)', value: voltageRybDisplay, unit: 'V' },
        { label: 'Blower Motor Amps (R / Y / B)', value: blowerAmpsRybDisplay, unit: 'A' },
      ]
    : [
        { label: 'Supply Voltage (RY / YB / RB)', value: voltageRybDisplay, unit: 'V' },
        { label: 'Compressor Amps (R / Y / B)', value: compressorAmpsRybDisplay, unit: 'A' },
        { label: 'Blower Motor Amps (R / Y / B)', value: blowerAmpsRybDisplay, unit: 'A' },
      ];

  const totalVoiceMemoDurationSec = voiceMemos.reduce(
    (sum, m) => sum + (Number.isFinite(m.durationSec) ? m.durationSec : 0),
    0
  );

  return (
    <div className={embedded ? '' : 'space-y-6'}>
      {/* Action toolbar (hidden when printing) */}
      {!embedded && (
        <div className="no-print flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-4 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                All Reports
              </button>
            )}
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums truncate">
              {report.reportNumber}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Summary Copied' : 'Copy Summary'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            {qrEligible && (
              <button
                type="button"
                onClick={() => setShowQrPanel((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showQrPanel
                    ? 'text-[#0B5CAD] bg-blue-50 border-blue-200'
                    : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                {showQrPanel ? 'Hide QR Code' : 'Field QR'}
              </button>
            )}
            {onDuplicate && (
              <button
                type="button"
                onClick={onDuplicate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Files className="w-3.5 h-3.5" />
                Duplicate
              </button>
            )}
            {canEdit && onAddPhotoDirect && (
              <button
                type="button"
                onClick={() => setShowDirectCamera((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5CAD] bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showDirectCamera ? <X className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                {showDirectCamera ? 'Close Camera' : 'Attach Site Photo'}
              </button>
            )}
            {canEdit && onAddVoiceMemoDirect && (
              <button
                type="button"
                onClick={() => setShowDirectVoiceMemo((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5CAD] bg-blue-50/70 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showDirectVoiceMemo ? <X className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {showDirectVoiceMemo
                  ? 'Close Voice Memo'
                  : voiceMemos.length > 0
                    ? `Voice Memos (${voiceMemos.length})`
                    : 'Attach Voice Memo'}
              </button>
            )}
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit Report
              </button>
            )}
            {onChangePdfExportSettings && (
              <PdfExportSettingsMenu
                settings={exportCfg}
                onChange={onChangePdfExportSettings}
                counts={{
                  checklist: report.checklist.length,
                  parts: report.partsUsed.length,
                  photos: photos.length,
                  voiceMemos: voiceMemos.length,
                }}
                compact
              />
            )}
            <button
              type="button"
              disabled={printingPdf}
              onClick={() => void handlePrintPdf()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {printingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              {printingPdf ? 'Preparing PDF...' : 'Print PDF'}
            </button>
            {onPreviewA4 && (
              <button
                type="button"
                onClick={onPreviewA4}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B5CAD] bg-blue-50/80 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Preview A4
              </button>
            )}
            {report.status === 'Completed' ? (
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {downloadingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
              </button>
            ) : (
              onQuickFinalizeDraft && (
                <button
                  type="button"
                  onClick={onQuickFinalizeDraft}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Finalize &amp; Sign Report
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Expandable Field QR Code & Direct Link Panel */}
      {!embedded && qrEligible && showQrPanel && (
        <div className="mx-auto max-w-[860px]">
          <ReportQrFieldPanel report={report} onClose={() => setShowQrPanel(false)} />
        </div>
      )}

      {/* Post-Finalization Print & PDF Action Bar */}
      {!embedded && report.status === 'Completed' && (
        <div
          className={`no-print mx-auto max-w-[860px] rounded-xl border p-4 sm:px-5 flex flex-wrap items-center justify-between gap-4 ${
            justFinalized
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                {justFinalized
                  ? `Report ${report.reportNumber} Finalized & Signed`
                  : `Finalized Service Report · ${report.reportNumber}`}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {savedPdfResult
                  ? savedPdfResult.method === 'folder'
                    ? `Saved directly to your device folder (${savedPdfResult.displayPath}). Download or print the A4 PDF anytime below.`
                    : `Archived in Device Storage and ready to download (${savedPdfResult.displayPath}).`
                  : 'Download or print the official A4 PDF, or return directly to Service Reports.'}
              </p>
              {savedPdfResult && (
                <p className="text-[11px] font-mono text-emerald-800 mt-1 break-all">
                  {savedPdfResult.method === 'folder'
                    ? `${savedPdfResult.folderName} · ${savedPdfResult.displayPath}`
                    : `Downloads/${savedPdfResult.displayPath}`}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B5CAD] bg-white border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Go to Service Reports
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyDirectLink()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {linkCopied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              {linkCopied ? 'Direct Link Copied' : 'Copy Direct Link'}
            </button>
            <button
              type="button"
              disabled={printingPdf}
              onClick={() => void handlePrintPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {printingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              {printingPdf ? 'Preparing PDF...' : 'Print PDF File'}
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {downloadingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>
          </div>
        </div>
      )}

      {/* Direct Camera Attachment Drawer (for quick field photo addition to current report) */}
      {!embedded && canEdit && showDirectCamera && onAddPhotoDirect && (
        <div className="no-print mx-auto max-w-[860px] bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Capture &amp; Attach Site Photo to {report.reportNumber}
              </h2>
              <p className="text-xs text-slate-500">
                Photos are tagged with your live GPS coordinates and attached immediately to this document.
              </p>
            </div>
          </div>
          <CameraCapturePanel
            reportNumber={report.reportNumber}
            photos={photos}
            startOpen
            onAddPhoto={(photo) => void onAddPhotoDirect(photo)}
            onUpdateCaption={(id, caption) => {
              if (onUpdatePhotoCaptionDirect) void onUpdatePhotoCaptionDirect(id, caption);
            }}
            onRemovePhoto={(id) => {
              if (onDeletePhotoDirect) void onDeletePhotoDirect(id);
            }}
          />
        </div>
      )}

      {/* On-screen Field Voice Memos playback & recording panel (hidden on print) */}
      {!embedded && (voiceMemos.length > 0 || (canEdit && showDirectVoiceMemo && onAddVoiceMemoDirect)) && (
        <div className="no-print mx-auto max-w-[860px] bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Field Voice Memos — {report.reportNumber}
              </h2>
              <p className="text-xs text-slate-500">
                Technician audio notes stored as binary blobs in this report&apos;s Firestore subcollection.
              </p>
            </div>
            {showDirectVoiceMemo && (
              <button
                type="button"
                onClick={() => setShowDirectVoiceMemo(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close voice memo drawer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <VoiceMemoRecorderPanel
            reportNumber={report.reportNumber}
            memos={voiceMemos}
            readOnly={!canEdit || !onAddVoiceMemoDirect}
            onAddMemo={(memo) => {
              if (onAddVoiceMemoDirect) void onAddVoiceMemoDirect(memo);
            }}
            onUpdateTitle={(id, title) => {
              if (onUpdateVoiceMemoTitleDirect) void onUpdateVoiceMemoTitleDirect(id, title);
            }}
            onRemoveMemo={(id) => {
              if (onDeleteVoiceMemoDirect) void onDeleteVoiceMemoDirect(id);
            }}
          />
        </div>
      )}

      {/* Official Single-Page A4 Service Report Document Sheet (210 × 297 mm proportion) */}
      <article
        className={
          a4Fixed
            ? 'print-sheet w-[794px] h-[1123px] overflow-hidden bg-[#ecf8fa] px-7 py-6 text-slate-900 flex flex-col justify-between'
            : 'print-sheet mx-auto max-w-[794px] min-h-[1123px] bg-[#ecf8fa] border border-slate-200 rounded-xl px-6 py-5 sm:px-7 sm:py-6 text-slate-900 flex flex-col justify-between'
        }
      >
        <div className="space-y-3.5">
          {/* Letterhead */}
          <header className="flex items-start justify-between gap-4 pb-3 border-b border-slate-300">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandEmblem className="w-8 h-8 shrink-0" />
              <div className="min-w-0">
                <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-tight">
                  GROMOS INDIA
                </h1>
                <p className="text-[10.5px] text-slate-600 leading-tight mt-0.5">
                  Enhanced Air Conditioning
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <p className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                  {documentHeading}
                </p>
                <p className="font-mono text-xs font-semibold text-[#0B5CAD] tabular-nums mt-0.5">
                  {report.reportNumber}
                </p>
                <div className="flex justify-end items-center gap-1.5 text-[10.5px] text-slate-500 font-mono tabular-nums">
                  <span>{report.serviceDate}</span>
                  {report.status && report.status !== 'Draft' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className={`font-sans font-semibold ${statusTextClass(report.status)}`}>
                        {report.status}
                      </span>
                    </>
                  )}
                </div>
              </div>
              {qrEligible && <ReportQrImage report={report} sizePx={50} />}
            </div>
          </header>

          {/* Section 1: Client & Service Engagement (2-column compact cards) */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 space-y-1">
              <h2 className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Client &amp; Site Information
              </h2>
              <p className="text-xs font-bold text-slate-900 truncate">
                {report.clientName || 'Unspecified Client'}
              </p>
              <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                {report.siteAddress || 'No site address provided'}
              </p>
              <div className="pt-0.5 text-[10.5px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>
                  <span className="text-slate-400">Contact: </span>
                  {report.contactPerson || '—'}
                </span>
                <span>
                  <span className="text-slate-400">Ph: </span>
                  <span className="font-mono tabular-nums">{report.contactPhone || '—'}</span>
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 space-y-1">
              <h2 className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Service Engagement
              </h2>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <div>
                  <dt className="text-[10px] text-slate-400">Service Type</dt>
                  <dd className="font-semibold text-slate-900 truncate">{report.serviceType}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-400">Service Date</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {report.serviceDate}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] text-slate-400">Attending Engineer</dt>
                  <dd className="font-semibold text-slate-900 truncate">{report.technicianName}</dd>
                </div>
              </dl>
            </div>
          </section>

          {/* Section 2: Equipment Specifications (4×2 compact grid) */}
          {exportCfg.includeEquipmentSpecs && (
            <section className="space-y-1.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300/80 pb-1">
                Equipment Specifications
              </h2>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2 text-[11px] bg-white border border-slate-200 rounded-lg px-3.5 py-2.5">
                <div>
                  <dt className="text-[10px] text-slate-400">System Category</dt>
                  <dd className="font-semibold text-slate-900 truncate">{report.equipmentCategory}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-400">Make / Brand</dt>
                  <dd className="font-semibold text-slate-900 truncate">{report.equipmentBrand || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-400">Model Number</dt>
                  <dd className="font-mono font-semibold text-slate-900 truncate">
                    {report.equipmentModel || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-400">Serial Number</dt>
                  <dd className="font-mono font-semibold text-slate-900 truncate">
                    {report.serialNumber || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-400">Cooling Capacity</dt>
                  <dd className="font-mono font-semibold text-slate-900 truncate">
                    {report.capacity || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-400">
                    {chilledWater ? 'Cooling Medium' : 'Refrigerant'}
                  </dt>
                  <dd className="font-mono font-semibold text-slate-900 truncate">
                    {report.refrigerantType || '—'}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] text-slate-400">Unit Location / Tag</dt>
                  <dd className="font-semibold text-slate-900 truncate">{report.unitLocation || '—'}</dd>
                </div>
              </dl>
            </section>
          )}

          {/* Section 3: Operating Diagnostic Readings (Technical Diagnostics) */}
          {exportCfg.includeTechnicalDiagnostics && (
            <section className="space-y-1.5">
              <div className="flex items-center justify-between border-b border-slate-300/80 pb-1">
                <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-800">
                  Operating Diagnostic Readings
                </h2>
              <div className="flex items-center gap-3">
                {chilledWater && waterDeltaT.value !== null && (
                  <span className="text-[10.5px] font-semibold text-[#0B5CAD]">
                    Water ΔT: {waterDeltaT.formatted}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
              {/* Group 1: Temperature Readings (°C) */}
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-1">
                  <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-600">
                    Temperature Readings (°C)
                  </p>
                </div>
                <div className="divide-y divide-slate-200">
                  {temperatureRows.map((row) => (
                    <div
                      key={row.label}
                      className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="text-slate-600 truncate">{row.label}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                        {row.value ? `${row.value} ${row.unit}` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Group 2: Voltage & Ampere Readings (RYB Format) + Group 3: Pressure Readings (PSI) */}
              <div className="space-y-2">
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                  <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-1">
                    <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-600">
                      Voltage &amp; Ampere Readings (RYB Format)
                    </p>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {electricalRows.map((row) => (
                      <div
                        key={row.label}
                        className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px]"
                      >
                        <span className="text-slate-600 truncate">{row.label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                          {row.value ? `${row.value} ${row.unit}` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {!chilledWater && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                    <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-1">
                      <p className="text-[9.5px] font-bold uppercase tracking-wide text-slate-600">
                        Pressure Readings (PSI)
                      </p>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-slate-200">
                      <div className="px-2.5 py-1 flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-slate-600 truncate">Suction</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                          {report.readings.suctionPressure
                            ? `${report.readings.suctionPressure} PSI`
                            : '—'}
                        </span>
                      </div>
                      <div className="px-2.5 py-1 flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-slate-600 truncate">Discharge</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                          {report.readings.dischargePressure
                            ? `${report.readings.dischargePressure} PSI`
                            : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
          )}

          {/* Section 4: Technical Inspection Checklist (2-column compact grid) */}
          {exportCfg.includeInspectionChecklist && report.checklist.length > 0 && (
            <section className="space-y-1.5">
              <div className="flex items-center justify-between border-b border-slate-300/80 pb-1">
                <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-800">
                  Technical Inspection Checklist
                </h2>
                <span className="text-[10.5px] font-mono text-slate-500 tabular-nums">
                  {report.checklist.length} checkpoints
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[0, 1].map((colIdx) => {
                  const half = Math.ceil(report.checklist.length / 2);
                  const slice =
                    colIdx === 0
                      ? report.checklist.slice(0, half)
                      : report.checklist.slice(half);
                  if (slice.length === 0) return null;
                  return (
                    <div
                      key={colIdx}
                      className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                    >
                      <table className="w-full text-[10.5px] border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                            <th className="text-left font-semibold py-1 px-2 w-7">#</th>
                            <th className="text-left font-semibold py-1 px-1.5">Check Point</th>
                            <th className="text-right font-semibold py-1 px-2 w-20">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {slice.map((item, idx) => {
                            const num = colIdx === 0 ? idx + 1 : half + idx + 1;
                            const normalizedStatus = normalizeChecklistStatus(item.status);
                            return (
                              <tr key={item.id || num}>
                                <td className="py-1 px-2 font-mono text-slate-400 tabular-nums">
                                  {String(num).padStart(2, '0')}
                                </td>
                                <td className="py-1 px-1.5 text-slate-800 leading-tight">
                                  <span className="font-medium">{item.label}</span>
                                  {item.note && (
                                    <span className="text-slate-500"> ({item.note})</span>
                                  )}
                                </td>
                                <td
                                  className={`py-1 px-2 text-right whitespace-nowrap ${checklistStatusStyle(
                                    normalizedStatus
                                  )}`}
                                >
                                  {normalizedStatus}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 5: Findings, Work Performed, Parts & Recommendations */}
          {(exportCfg.includeFindingsAndWork ||
            (exportCfg.includePartsUsed && report.partsUsed.length > 0)) && (
            <section className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300/80 pb-1">
                {exportCfg.includeFindingsAndWork &&
                exportCfg.includePartsUsed &&
                report.partsUsed.length > 0
                  ? 'Findings, Work Performed & Parts'
                  : exportCfg.includeFindingsAndWork
                    ? 'Findings & Work Performed'
                    : 'Parts & Consumables Replaced'}
              </h2>

              {exportCfg.includeFindingsAndWork && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-0.5">
                      Fault / Site Observations
                    </h3>
                    <p className="text-[11px] text-slate-800 leading-snug whitespace-pre-line line-clamp-4">
                      {report.faultSummary || 'No faults reported during routine inspection.'}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-0.5">
                      Corrective Work Performed
                    </h3>
                    <p className="text-[11px] text-slate-800 leading-snug whitespace-pre-line line-clamp-4">
                      {report.workPerformed || 'Standard service procedure executed per checklist.'}
                    </p>
                  </div>
                </div>
              )}

              {exportCfg.includePartsUsed && report.partsUsed.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                  <table className="w-full text-[10.5px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="text-left font-semibold py-1 px-2.5">Parts &amp; Consumables Replaced</th>
                        <th className="text-right font-semibold py-1 px-2.5 w-20">Qty</th>
                        <th className="text-left font-semibold py-1 px-2.5">Remarks / Warranty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.partsUsed.slice(0, 4).map((part, i) => (
                        <tr key={`${part.name}-${i}`}>
                          <td className="py-1 px-2.5 text-slate-900 font-medium">{part.name}</td>
                          <td className="py-1 px-2.5 text-right font-mono tabular-nums text-slate-800">
                            {part.qty} {part.unit}
                          </td>
                          <td className="py-1 px-2.5 text-slate-600">{part.remark || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {exportCfg.includeFindingsAndWork && report.recommendations && (
                <div className="bg-white/90 border border-slate-200 rounded-lg px-3 py-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mr-1.5">
                    Engineer Recommendations:
                  </span>
                  <span className="text-[11px] text-slate-800 leading-snug">
                    {report.recommendations}
                  </span>
                </div>
              )}
            </section>
          )}

          {/* Section 6: Site Photo Evidence & Live GPS Coordinates (Included in Print, A4 Preview & PDF) */}
          {exportCfg.includeSitePhotos && photos.length > 0 && (
            <section className="space-y-1.5">
              <div className="flex items-center justify-between border-b border-slate-300/80 pb-1">
                <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-800">
                  Site Photo Evidence &amp; Live GPS Coordinates
                </h2>
                <span className="text-[10.5px] font-mono text-slate-500 tabular-nums">
                  {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
                </span>
              </div>
              <div
                className={`grid gap-2 ${
                  photos.length === 1
                    ? 'grid-cols-2'
                    : photos.length === 2
                      ? 'grid-cols-2'
                      : photos.length === 3
                        ? 'grid-cols-3'
                        : 'grid-cols-2 sm:grid-cols-4'
                }`}
              >
                {photos.map((photo, idx) => (
                  <figure
                    key={photo.id}
                    className="bg-white border border-slate-200 rounded-lg overflow-hidden break-inside-avoid"
                  >
                    <div className="h-24 bg-slate-100 overflow-hidden">
                      <img
                        src={photo.dataUrl}
                        alt={photo.caption || `Site photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <figcaption className="px-2 py-1.5 space-y-0.5">
                      <p className="text-[10px] font-semibold text-slate-900 truncate">
                        {photo.caption || `Site Photo #${idx + 1}`}
                      </p>
                      <p className="flex items-center gap-1 text-[9.5px] font-mono tabular-nums text-[#0B5CAD] truncate">
                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">
                          {formatCoordsLabel(photo.latitude, photo.longitude, photo.accuracyMeters)}
                        </span>
                      </p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}

          {/* Compact A4 reference block when voice memos are attached & enabled */}
          {exportCfg.includeVoiceMemos && voiceMemos.length > 0 && (
            <div className="bg-white/95 border border-slate-200 rounded-lg px-3 py-2 space-y-1 text-[10px]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#0B5CAD]">
                  <Mic className="w-3 h-3 shrink-0" />
                  Field Voice Memos ({voiceMemos.length}{' '}
                  {voiceMemos.length === 1 ? 'audio note' : 'audio notes'} ·{' '}
                  {formatDurationSeconds(totalVoiceMemoDurationSec)} total)
                </span>
                <span className="text-slate-500 truncate">
                  Audio playback stored in online service record
                </span>
              </div>
              <p className="text-[10.5px] text-slate-800 leading-snug line-clamp-2">
                {voiceMemos
                  .map(
                    (m, idx) =>
                      `${idx + 1}. ${m.title?.trim() || `Voice Memo #${idx + 1}`} (${formatDurationSeconds(m.durationSec)})`
                  )
                  .join(' · ')}
              </p>
            </div>
          )}
        </div>

        {/* Section 7: Digital Sign-Off & Footer (anchored neatly at bottom of A4 sheet) */}
        <div className="pt-3 mt-3 border-t border-slate-300 space-y-2.5">
          {exportCfg.includeDigitalSignatures && (
            <section className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Service Engineer Sign-Off
                </p>
                <div className="h-16 border border-slate-200 rounded-lg bg-white flex items-center justify-center overflow-hidden">
                  <SignatureDisplay
                    value={report.technicianSignature}
                    alt="Service engineer signature"
                    placeholder="Pending engineer signature"
                  />
                </div>
                <div className="text-[10.5px] text-slate-700 flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{report.technicianName}</span>
                  <span className="text-slate-400 shrink-0">GROMOS INDIA</span>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Client / Site Representative Acknowledgement
                </p>
                <div className="h-16 border border-slate-200 rounded-lg bg-white flex items-center justify-center overflow-hidden">
                  <SignatureDisplay
                    value={report.clientSignature}
                    alt="Client representative signature"
                    placeholder="Pending client acknowledgement"
                  />
                </div>
                <div className="text-[10.5px] text-slate-700 flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">
                    {report.clientSignerName || report.contactPerson || 'Authorized Representative'}
                  </span>
                  <span className="text-slate-400 font-mono tabular-nums shrink-0">
                    {report.serviceDate}
                  </span>
                </div>
              </div>
            </section>
          )}

          <footer
            className={`${
              exportCfg.includeDigitalSignatures ? 'pt-2 border-t border-slate-200/90' : ''
            } flex items-center justify-between gap-2 text-[10px] text-slate-500`}
          >
            <span>GROMOS INDIA · Official HVAC Field Service Record</span>
            <span className="font-mono tabular-nums">
              Ref: {report.reportNumber} · Page 1 of 1 (A4)
            </span>
          </footer>
        </div>
      </article>
    </div>
  );
};
