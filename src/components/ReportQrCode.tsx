import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, QrCode, X } from 'lucide-react';
import {
  buildFinalizedReportUrl,
  generateReportQrDataUrl,
  isFinalizedReportQrEligible,
} from '../utils/reportQr';
import type { ServiceReport, ServiceReportDraft } from '../types/hvac';

interface ReportQrImageProps {
  report: ServiceReport | ServiceReportDraft;
  sizePx?: number;
  className?: string;
}

export const ReportQrImage: React.FC<ReportQrImageProps> = ({
  report,
  sizePx = 56,
  className = '',
}) => {
  const eligible = isFinalizedReportQrEligible(report);
  const directUrl = eligible ? buildFinalizedReportUrl(report) : '';
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!directUrl) {
      setDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateReportQrDataUrl(directUrl, Math.max(sizePx * 3, 200)).then((png) => {
      if (!cancelled) {
        setDataUrl(png);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [directUrl, sizePx]);

  if (!eligible || !dataUrl) return null;

  return (
    <div
      className={`inline-flex flex-col items-center justify-center bg-white border border-slate-300 rounded p-1 shrink-0 ${className}`}
      title={`Scan to open report #${report.reportNumber}`}
    >
      <img
        src={dataUrl}
        alt={`QR code for report ${report.reportNumber}`}
        width={sizePx}
        height={sizePx}
        style={{ width: sizePx, height: sizePx }}
        className="block"
      />
    </div>
  );
};

interface ReportQrFieldPanelProps {
  report: ServiceReport | ServiceReportDraft;
  onClose: () => void;
}

export const ReportQrFieldPanel: React.FC<ReportQrFieldPanelProps> = ({
  report,
  onClose,
}) => {
  const directUrl = buildFinalizedReportUrl(report);
  const [qrPng, setQrPng] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void generateReportQrDataUrl(directUrl, 360).then((png) => {
      if (!cancelled) {
        setQrPng(png);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [directUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(directUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadQrSticker = () => {
    if (!qrPng) return;
    const safeNo = (report.reportNumber || 'report').replace(/[^A-Za-z0-9-_]/g, '_');
    const link = document.createElement('a');
    link.href = qrPng;
    link.download = `GROMOS_QR_Report_${safeNo}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5">
      <div className="bg-white border border-slate-200 rounded-lg p-2.5 shrink-0">
        {qrPng ? (
          <img
            src={qrPng}
            alt={`Field QR code for report ${report.reportNumber}`}
            className="w-36 h-36 block"
          />
        ) : (
          <div className="w-36 h-36 bg-slate-100 rounded flex items-center justify-center text-slate-400">
            <QrCode className="w-7 h-7" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Field Scan QR Code — Report #{report.reportNumber}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Scan with any mobile camera on site to open this finalized service report directly.
              Also embedded automatically on printed sheets and exported PDFs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close QR code panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-700 truncate">
          {directUrl}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedLink ? 'Direct Link Copied' : 'Copy Direct Link'}
          </button>
          <button
            type="button"
            disabled={!qrPng}
            onClick={handleDownloadQrSticker}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download QR Sticker (PNG)
          </button>
        </div>
      </div>
    </div>
  );
};
