import QRCode from 'qrcode';
import type { ServiceReport, ServiceReportDraft } from '../types/hvac';

export function getReportId(report: ServiceReport | ServiceReportDraft): string | null {
  if ('id' in report && typeof report.id === 'string' && report.id.trim().length > 0) {
    return report.id.trim();
  }
  return null;
}

export function isFinalizedReportQrEligible(
  report: ServiceReport | ServiceReportDraft
): boolean {
  return report.status === 'Completed' && Boolean(getReportId(report) || report.reportNumber.trim());
}

/**
 * Builds the direct deep-link URL to open a finalized report view when scanned in the field.
 * Uses the persisted Firestore document ID when available, or falls back to reportNumber
 * for offline-finalized reports awaiting sync.
 */
export function buildFinalizedReportUrl(
  report: ServiceReport | ServiceReportDraft
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://gromos-india.local';
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';
  const baseUrl = `${origin}${pathname}`;

  const id = getReportId(report);
  if (id && !id.startsWith('offline-')) {
    return `${baseUrl}?report=${encodeURIComponent(id)}`;
  }

  const reportNo = report.reportNumber.trim();
  if (reportNo) {
    return `${baseUrl}?reportNo=${encodeURIComponent(reportNo)}`;
  }

  return baseUrl;
}

/**
 * Generates a high-contrast PNG data URL for a report QR code using the `qrcode` library.
 */
export async function generateReportQrDataUrl(
  url: string,
  widthPx = 220
): Promise<string | null> {
  if (!url) return null;
  try {
    return await QRCode.toDataURL(url, {
      width: widthPx,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    });
  } catch {
    return null;
  }
}
