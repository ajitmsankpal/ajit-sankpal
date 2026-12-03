import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileDown,
  Loader2,
  PenTool,
  X,
} from 'lucide-react';
import { SignaturePad } from './SignaturePad';
import { COMPANY_FOLDER_NAME, FINALIZED_SUBFOLDER, type SavedPdfResult } from '../utils/pdfFolderStorage';
import type { ServiceReport } from '../types/hvac';

export interface BulkFinalizePayload {
  reportIds: string[];
  technicianName: string;
  technicianSignature: string;
  clientSignerName: string;
  clientSignature: string;
  overrideExistingSignatures: boolean;
}

export interface BulkFinalizeResult {
  finalizedReports: ServiceReport[];
  savedResults: Record<string, SavedPdfResult>;
}

interface BulkSignDraftsModalProps {
  open: boolean;
  drafts: ServiceReport[];
  defaultTechnicianName: string;
  onFinalizeAll: (payload: BulkFinalizePayload) => Promise<BulkFinalizeResult>;
  onDownloadPdf: (report: ServiceReport) => Promise<void>;
  onDownloadAllPdfs: (reports: ServiceReport[]) => Promise<void>;
  onInspectReport: (reportId: string) => void;
  onClose: () => void;
}

export const BulkSignDraftsModal: React.FC<BulkSignDraftsModalProps> = ({
  open,
  drafts,
  defaultTechnicianName,
  onFinalizeAll,
  onDownloadPdf,
  onDownloadAllPdfs,
  onInspectReport,
  onClose,
}) => {
  const [technicianName, setTechnicianName] = useState(defaultTechnicianName);
  const [technicianSignature, setTechnicianSignature] = useState('');
  const [clientSignerName, setClientSignerName] = useState('');
  const [clientSignature, setClientSignature] = useState('');
  const [overrideExistingSignatures, setOverrideExistingSignatures] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [completedResult, setCompletedResult] = useState<BulkFinalizeResult | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFinalizing(false);
    setCompletedResult(null);
    setDownloadingId(null);
    setDownloadingAll(false);

    // Pre-populate engineer name & shared client signatory name if drafts share one
    const firstTech =
      drafts.find((d) => d.technicianName.trim())?.technicianName.trim() || defaultTechnicianName;
    setTechnicianName(firstTech);

    const uniqueSigners = Array.from(
      new Set(
        drafts
          .map((d) => (d.clientSignerName || d.contactPerson || '').trim())
          .filter(Boolean)
      )
    );
    setClientSignerName(uniqueSigners.length === 1 ? uniqueSigners[0] : '');

    // If only 1 draft is selected and already has signatures, pre-load them
    if (drafts.length === 1) {
      setTechnicianSignature(drafts[0].technicianSignature || '');
      setClientSignature(drafts[0].clientSignature || '');
    } else {
      setTechnicianSignature('');
      setClientSignature('');
    }
    setOverrideExistingSignatures(true);
  }, [open, drafts, defaultTechnicianName]);

  if (!open) return null;

  const handleSubmitBulkFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (drafts.length === 0) {
      setError('Select at least one draft report to sign and finalize.');
      return;
    }

    const trimmedTechName = technicianName.trim();
    if (!trimmedTechName) {
      setError('Attending Engineer name is required.');
      return;
    }

    const everyDraftHasTechSig = drafts.every((d) => Boolean(d.technicianSignature));
    if (!technicianSignature && (overrideExistingSignatures || !everyDraftHasTechSig)) {
      setError(
        'Please draw or upload the Service Engineer signature to sign and finalize all selected reports.'
      );
      return;
    }

    setFinalizing(true);
    try {
      const result = await onFinalizeAll({
        reportIds: drafts.map((d) => d.id),
        technicianName: trimmedTechName,
        technicianSignature,
        clientSignerName: clientSignerName.trim(),
        clientSignature,
        overrideExistingSignatures,
      });
      setCompletedResult(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to finalize the selected draft reports.'
      );
    } finally {
      setFinalizing(false);
    }
  };

  const handleSingleDownload = async (report: ServiceReport) => {
    setDownloadingId(report.id);
    setError(null);
    try {
      await onDownloadPdf(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to download PDF for ${report.reportNumber}.`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadAll = async () => {
    if (!completedResult || completedResult.finalizedReports.length === 0) return;
    setDownloadingAll(true);
    setError(null);
    try {
      await onDownloadAllPdfs(completedResult.finalizedReports);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download all finalized PDFs.');
    } finally {
      setDownloadingAll(false);
    }
  };

  const folderSavedCount = completedResult
    ? Object.values(completedResult.savedResults).filter((r) => r.method === 'folder').length
    : 0;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Sign and Finalize Multiple Draft Reports"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                completedResult
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-[#0B5CAD]/10 text-[#0B5CAD]'
              }`}
            >
              {completedResult ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <PenTool className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                {completedResult
                  ? `${completedResult.finalizedReports.length} Report${
                      completedResult.finalizedReports.length === 1 ? '' : 's'
                    } Finalized & Signed`
                  : `Sign & Finalize ${drafts.length} Draft Report${drafts.length === 1 ? '' : 's'} at Once`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {completedResult
                  ? 'All selected reports have been signed, finalized, and saved to device storage. Download the A4 PDFs below.'
                  : 'Sign once to apply digital signatures and finalize all selected drafts together — download options appear immediately after signing.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={finalizing}
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Close bulk sign modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {completedResult ? (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {error && (
              <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold text-emerald-950">
                  Ready to Download Finalized A4 PDF Reports
                </p>
                <p className="text-xs text-emerald-800">
                  {folderSavedCount > 0
                    ? `Saved ${folderSavedCount} PDF${folderSavedCount === 1 ? '' : 's'} into "${COMPANY_FOLDER_NAME}/${FINALIZED_SUBFOLDER}" on your linked device folder and archived inside the app.`
                    : 'All finalized reports are saved offline on this device. Use the Download buttons below to save PDFs to your Downloads folder.'}
                </p>
              </div>
              <button
                type="button"
                disabled={downloadingAll || downloadingId !== null}
                onClick={() => void handleDownloadAll()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {downloadingAll ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                {downloadingAll
                  ? 'Downloading All PDFs...'
                  : `Download All PDFs (${completedResult.finalizedReports.length})`}
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-medium">Report No.</th>
                    <th className="py-2.5 px-3 text-left font-medium">Client &amp; Unit Location</th>
                    <th className="py-2.5 px-3 text-left font-medium">Date</th>
                    <th className="py-2.5 px-4 text-right font-medium">Download &amp; View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {completedResult.finalizedReports.map((rep) => {
                    const isDownloadingThis = downloadingId === rep.id;
                    const savedInfo = completedResult.savedResults[rep.id];
                    return (
                      <tr key={rep.id} className="hover:bg-slate-50/75">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {rep.reportNumber}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-900 truncate max-w-[260px]">
                            {rep.clientName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate max-w-[280px]">
                            {rep.unitLocation || rep.equipmentCategory}
                            {savedInfo?.method === 'folder' ? ` · ${savedInfo.displayPath}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {rep.serviceDate}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onInspectReport(rep.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Open
                            </button>
                            <button
                              type="button"
                              disabled={downloadingAll || isDownloadingThis}
                              onClick={() => void handleSingleDownload(rep)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100/70 disabled:opacity-50 cursor-pointer"
                            >
                              {isDownloadingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              Download PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmitBulkFinalize(e)} className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Selected Drafts Summary */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Selected Draft Reports ({drafts.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    All listed drafts will be finalized together
                  </span>
                </div>
                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-slate-50/50">
                  {drafts.map((rep) => (
                    <div
                      key={rep.id}
                      className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono font-semibold text-[#0B5CAD] shrink-0">
                          {rep.reportNumber}
                        </span>
                        <span className="font-medium text-slate-900 truncate max-w-[200px]">
                          {rep.clientName}
                        </span>
                        {rep.unitLocation && (
                          <span className="text-slate-500 truncate max-w-[180px]">
                            · {rep.unitLocation}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {rep.serviceDate}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dual Signature Pads */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="bulk-tech-name"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Attending Engineer Name *
                    </label>
                    <input
                      id="bulk-tech-name"
                      type="text"
                      value={technicianName}
                      onChange={(e) => setTechnicianName(e.target.value)}
                      maxLength={120}
                      required
                      placeholder="Service engineer full name"
                      className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CAD]/20 focus:border-[#0B5CAD]"
                    />
                  </div>
                  <SignaturePad
                    label="Service Engineer Sign-Off *"
                    value={technicianSignature}
                    onChange={setTechnicianSignature}
                  />
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="bulk-client-name"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Client / Site Representative Name{' '}
                      <span className="text-[11px] font-normal text-slate-400">
                        (leave blank to keep each draft&apos;s contact)
                      </span>
                    </label>
                    <input
                      id="bulk-client-name"
                      type="text"
                      value={clientSignerName}
                      onChange={(e) => setClientSignerName(e.target.value)}
                      maxLength={120}
                      placeholder="Shared client signatory (optional)"
                      className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CAD]/20 focus:border-[#0B5CAD]"
                    />
                  </div>
                  <SignaturePad
                    label="Client / Site Representative Signature"
                    value={clientSignature}
                    onChange={setClientSignature}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={overrideExistingSignatures}
                  onChange={(e) => setOverrideExistingSignatures(e.target.checked)}
                  className="rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                />
                <span>
                  Apply these signatures across all {drafts.length} selected draft
                  {drafts.length === 1 ? '' : 's'} (uncheck to preserve any draft that is already signed)
                </span>
              </label>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500">
                Download PDF options will appear immediately after finalization completes.
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={finalizing}
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={finalizing}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {finalizing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Finalizing &amp; Signing {drafts.length} Report{drafts.length === 1 ? '' : 's'}...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Finalize &amp; Sign All ({drafts.length})
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Footer when completed */}
        {completedResult && (
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
