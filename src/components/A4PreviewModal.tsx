import React, { useState } from 'react';
import { Download, Loader2, Printer, X } from 'lucide-react';
import { ReportDocumentView } from './ReportDocumentView';
import { PdfExportSettingsMenu } from './PdfExportSettingsMenu';
import {
  downloadServiceReportPdf,
  printServiceReportPdf,
} from '../utils/exportReportPdf';
import {
  loadPdfExportSettings,
  normalizePdfExportSettings,
  type PdfExportSettings,
} from '../utils/pdfExportSettings';
import type {
  ReportPhotoDraft,
  ReportVoiceMemoDraft,
  ServiceReport,
  ServiceReportDraft,
} from '../types/hvac';

interface A4PreviewModalProps {
  open: boolean;
  report: ServiceReport | ServiceReportDraft;
  photos?: ReportPhotoDraft[];
  voiceMemos?: ReportVoiceMemoDraft[];
  pdfExportSettings?: PdfExportSettings;
  onChangePdfExportSettings?: (next: PdfExportSettings) => void;
  onClose: () => void;
}

type ZoomLevel = 0.75 | 0.9 | 1;

export const A4PreviewModal: React.FC<A4PreviewModalProps> = ({
  open,
  report,
  photos = [],
  voiceMemos = [],
  pdfExportSettings,
  onChangePdfExportSettings,
  onClose,
}) => {
  const [zoom, setZoom] = useState<ZoomLevel>(0.9);
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);

  if (!open) return null;

  const exportCfg = normalizePdfExportSettings(pdfExportSettings ?? loadPdfExportSettings());

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadServiceReportPdf(report, photos, voiceMemos, exportCfg);
    } finally {
      setDownloading(false);
    }
  };

  const handlePrintPdf = async () => {
    setPrinting(true);
    try {
      await printServiceReportPdf(report, photos, voiceMemos, exportCfg);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/70">
      {/* Top Preview Control Bar */}
      <div className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            Single-Page A4 Preview
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
            210 × 297 mm · Page 1 of 1 · {report.reportNumber}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          {/* Zoom selector */}
          <div className="hidden sm:inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200">
            {([0.75, 0.9, 1] as ZoomLevel[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setZoom(level)}
                className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  zoom === level
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {Math.round(level * 100)}%
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={printing}
            onClick={() => void handlePrintPdf()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {printing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Printer className="w-3.5 h-3.5" />
            )}
            {printing ? 'Preparing PDF...' : 'Print PDF'}
          </button>

          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {downloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {downloading ? 'Generating PDF...' : 'Download PDF'}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close A4 preview"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Single A4 Paper Stage */}
      <div className="flex-1 overflow-auto p-6 sm:p-8 flex justify-center items-start">
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top center',
          }}
          className="transition-transform duration-150"
        >
          <div className="relative w-[794px] h-[1123px] shadow-2xl rounded-sm overflow-hidden bg-[#ecf8fa] border border-slate-300">
            <ReportDocumentView
              report={report}
              photos={photos}
              voiceMemos={voiceMemos}
              pdfExportSettings={exportCfg}
              embedded
              a4Fixed
            />
          </div>
        </div>
      </div>
    </div>
  );
};
