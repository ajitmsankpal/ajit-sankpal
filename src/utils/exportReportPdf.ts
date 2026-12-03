import { jsPDF } from 'jspdf';
import {
  buildFinalizedReportUrl,
  generateReportQrDataUrl,
  isFinalizedReportQrEligible,
} from './reportQr';
import {
  calculateWaterDeltaT,
  formatCoordsLabel,
  formatDurationSeconds,
  formatRybBlowerAmps,
  formatRybCompressorAmps,
  formatRybVoltage,
  getReportDocumentHeading,
  isChilledWaterReport,
  normalizeChecklistStatus,
  type ReportPhotoDraft,
  type ReportVoiceMemoDraft,
  type ServiceReport,
  type ServiceReportDraft,
} from '../types/hvac';
import {
  loadPdfExportSettings,
  normalizePdfExportSettings,
  type PdfExportSettings,
} from './pdfExportSettings';

function renderSignatureToPdfImage(
  signatureData: string
): { dataUrl: string; format: 'PNG' | 'JPEG' | 'WEBP' } | null {
  const trimmed = (signatureData || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    return {
      dataUrl: trimmed,
      format: detectPdfImageFormat(trimmed),
    };
  }
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 120;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const path = new Path2D(trimmed);
  ctx.stroke(path);
  return { dataUrl: canvas.toDataURL('image/png'), format: 'PNG' };
}

function renderBrandLogoToPngDataUrl(): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(2, 2); // Map 0..100 SVG viewBox onto 200×200 high-DPI canvas

    // 1. Outer light sky-blue organic offset ring/crescent
    ctx.save();
    ctx.translate(48.5, 51.2);
    ctx.rotate((-14 * Math.PI) / 180);
    const outerGrad = ctx.createLinearGradient(-36.5, -37.2, 39.5, 36.8);
    outerGrad.addColorStop(0, '#A6E6FD');
    outerGrad.addColorStop(0.5, '#6DC8F6');
    outerGrad.addColorStop(1, '#4CA6EA');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 44.5, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Main deep royal-blue circular badge
    ctx.save();
    ctx.translate(50.5, 49.5);
    ctx.rotate((-10 * Math.PI) / 180);
    const innerGrad = ctx.createLinearGradient(-32.5, -33.5, 31.5, 34.5);
    innerGrad.addColorStop(0, '#2C49A8');
    innerGrad.addColorStop(0.55, '#22378B');
    innerGrad.addColorStop(1, '#1B2B72');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 39.5, 38.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Stylized white "G" curving into inner upward bar
    ctx.fillStyle = '#FFFFFF';
    const gPath = new Path2D(
      'M58.8 21.8C54.3 18.6 48.7 16.8 42.7 16.8C28.4 16.8 18.2 27.7 18.2 41.2C18.2 54.8 28.4 65.4 42.7 65.4C46.5 65.4 50.1 64.5 53.2 62.9V41.6H47.6V58.4C46.1 59.1 44.4 59.5 42.7 59.5C32.0 59.5 24.4 51.4 24.4 41.2C24.4 31.1 32.0 22.8 42.7 22.8C49.0 22.8 54.4 25.6 58.8 30.8V21.8Z'
    );
    ctx.fill(gPath);

    // 4. White vertical "i" stem
    ctx.fillRect(54.6, 41.6, 5.8, 41.4);

    // 5. Sky-blue dot above the "i"
    const dotGrad = ctx.createRadialGradient(53.0, 34.0, 0.5, 54.3, 35.3, 4.3);
    dotGrad.addColorStop(0, '#9CE2FD');
    dotGrad.addColorStop(1, '#63BEF5');
    ctx.fillStyle = dotGrad;
    ctx.beginPath();
    ctx.arc(54.3, 35.3, 4.1, 0, Math.PI * 2);
    ctx.fill();

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function detectPdfImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

function formatPhotoTimestamp(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function clampLines(doc: jsPDF, text: string, maxWidth: number, maxLines: number): string[] {
  const split = doc.splitTextToSize(text || '—', maxWidth) as string[];
  if (split.length <= maxLines) return split;
  const sliced = split.slice(0, maxLines);
  const last = sliced[maxLines - 1] || '';
  sliced[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1).trimEnd()}…` : `${last}…`;
  return sliced;
}

/**
 * Generates an aligned, single-page A4 (210 × 297 mm) official service report PDF.
 * Dynamically balances vertical spacing across sections so all content, photos,
 * and digital sign-off blocks sit cleanly on one single A4 sheet.
 */
async function buildServiceReportPdfDoc(
  report: ServiceReport | ServiceReportDraft,
  photos: ReportPhotoDraft[] = [],
  voiceMemos: ReportVoiceMemoDraft[] = [],
  settings?: Partial<PdfExportSettings>
): Promise<jsPDF> {
  const cfg = normalizePdfExportSettings(settings ?? loadPdfExportSettings());

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 10;
  const contentW = pageW - marginX * 2; // 190 mm
  const footerY = pageH - 7;
  const sigBlockTop = cfg.includeDigitalSignatures ? pageH - 36 : footerY - 6; // Reserved cleanly at bottom of Page 1

  // Full A4 page background tint (#ecf8fa)
  doc.setFillColor(236, 248, 250);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Subtle crisp outer border frame on A4 page
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(marginX - 2, 7, contentW + 4, pageH - 14, 'S');

  let y = 11.5;

  const drawSectionBar = (title: string, rightText?: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(title.toUpperCase(), marginX, y);
    if (rightText) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(71, 85, 105);
      doc.text(rightText, pageW - marginX, y, { align: 'right' });
    }
    y += 1.5;
    doc.setDrawColor(186, 210, 224);
    doc.setLineWidth(0.28);
    doc.line(marginX, y, pageW - marginX, y);
    y += 3.2;
  };

  // =========================================================================
  // 1. LETTERHEAD (compact 14 mm)
  // =========================================================================
  const brandLogoPng = renderBrandLogoToPngDataUrl();
  if (brandLogoPng) {
    doc.addImage(brandLogoPng, 'PNG', marginX - 0.3, y - 1.3, 9.4, 9.4);
  } else {
    doc.setFillColor(34, 55, 139);
    doc.circle(marginX + 4.25, y + 3.25, 4.3, 'F');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text('GROMOS INDIA', marginX + 11, y + 3.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Enhanced Air Conditioning',
    marginX + 11,
    y + 7
  );

  const qrPng = isFinalizedReportQrEligible(report)
    ? await generateReportQrDataUrl(buildFinalizedReportUrl(report), 240)
    : null;
  const qrSize = 11.4;
  const qrBoxPad = 0.6;
  const qrBoxSize = qrSize + qrBoxPad * 2; // 12.6 mm
  const headerRightX = qrPng ? pageW - marginX - qrBoxSize - 2.6 : pageW - marginX;

  if (qrPng) {
    const qrBoxX = pageW - marginX - qrBoxSize;
    const qrBoxY = y - 1.9;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.roundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 0.8, 0.8, 'FD');
    doc.addImage(qrPng, 'PNG', qrBoxX + qrBoxPad, qrBoxY + qrBoxPad, qrSize, qrSize);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    getReportDocumentHeading(report.serviceType).toUpperCase(),
    headerRightX,
    y + 1.8,
    { align: 'right' }
  );

  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 92, 173);
  if (report.reportNumber) {
    doc.text(report.reportNumber, headerRightX, y + 5.6, { align: 'right' });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const headerMetaLine =
    report.status && report.status !== 'Draft'
      ? `${report.serviceDate || '—'}  ·  ${report.status}`
      : `${report.serviceDate || '—'}`;
  doc.text(headerMetaLine, headerRightX, y + 9, {
    align: 'right',
  });

  y += 11.6;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageW - marginX, y);
  y += 3.8;

  // =========================================================================
  // 2. CLIENT & SERVICE ENGAGEMENT (side-by-side compact box, ~20 mm)
  // =========================================================================
  const infoBoxH = 20;
  const colGap = 4;
  const halfW = (contentW - colGap) / 2;

  // Left card: Client & Site
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, halfW, infoBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('CLIENT & SITE INFORMATION', marginX + 2.5, y + 3.6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  const clientTitle = clampLines(doc, report.clientName || 'Unspecified Client', halfW - 5, 1);
  doc.text(clientTitle, marginX + 2.5, y + 7.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  const addrLines = clampLines(
    doc,
    report.siteAddress || 'No site address provided',
    halfW - 5,
    2
  );
  doc.text(addrLines, marginX + 2.5, y + 11.2);

  doc.setFontSize(7.1);
  doc.setTextColor(71, 85, 105);
  const contactText = `Contact: ${report.contactPerson || '—'}   |   Ph: ${report.contactPhone || '—'}`;
  doc.text(clampLines(doc, contactText, halfW - 5, 1), marginX + 2.5, y + 18.2);

  // Right card: Service Engagement
  const rightX = marginX + halfW + colGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightX, y, halfW, infoBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('SERVICE ENGAGEMENT', rightX + 2.5, y + 3.6);

  const engCells: [string, string, number, number, boolean][] = [
    ['Service Type', report.serviceType || '—', 0, 0, false],
    ['Service Date', report.serviceDate || '—', 1, 0, false],
    ['Attending Engineer', report.technicianName || '—', 0, 1, true],
  ];
  const engColW = (halfW - 5) / 2;
  for (const [lbl, val, cx, cy, fullSpan] of engCells) {
    const px = rightX + 2.5 + cx * engColW;
    const py = y + 7.4 + cy * 6.4;
    const cellMaxW = fullSpan ? halfW - 5 : engColW - 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, px, py);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(clampLines(doc, val, cellMaxW, 1), px, py + 3.3);
  }

  y += infoBoxH + 4;

  // =========================================================================
  // 3. EQUIPMENT SPECIFICATIONS (4×2 compact grid, ~16.5 mm)
  // =========================================================================
  const chilledWater = isChilledWaterReport(report);

  if (cfg.includeEquipmentSpecs) {
    drawSectionBar('Equipment Specifications');
    const eqBoxH = 16.5;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentW, eqBoxH, 1.2, 1.2, 'FD');

    const eqFields: [string, string][] = [
      ['System Category', report.equipmentCategory || '—'],
      ['Make / Brand', report.equipmentBrand || '—'],
      ['Model Number', report.equipmentModel || '—'],
      ['Serial Number', report.serialNumber || '—'],
      ['Cooling Capacity', report.capacity || '—'],
      [chilledWater ? 'Cooling Medium' : 'Refrigerant', report.refrigerantType || '—'],
      ['Unit Location / Tag', report.unitLocation || '—'],
    ];

    const colW4 = contentW / 4;
    for (let i = 0; i < 4; i += 1) {
      const [lbl, val] = eqFields[i];
      const x = marginX + 2.5 + i * colW4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(100, 116, 139);
      doc.text(lbl, x, y + 3.5);
      doc.setFont(i >= 2 ? 'courier' : 'helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(clampLines(doc, val, colW4 - 4, 1), x, y + 7);
    }
    for (let i = 4; i < 7; i += 1) {
      const [lbl, val] = eqFields[i];
      const x = marginX + 2.5 + (i - 4) * colW4;
      const maxW = i === 6 ? colW4 * 2 - 5 : colW4 - 4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(100, 116, 139);
      doc.text(lbl, x, y + 11);
      doc.setFont(i < 6 ? 'courier' : 'helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(clampLines(doc, val, maxW, 1), x, y + 14.5);
    }

    y += eqBoxH + 4;
  }

  // =========================================================================
  // 4. OPERATING DIAGNOSTIC READINGS (Technical Diagnostics)
  //    Column 1: Temperature Readings (°C)
  //    Column 2: Voltage & Ampere Readings (RYB Format) + Pressure Readings (PSI) for gas units
  // =========================================================================
  if (cfg.includeTechnicalDiagnostics) {
    const waterDeltaT = calculateWaterDeltaT(report.readings);
    const readingNoteParts: string[] = [];
    if (chilledWater && waterDeltaT.value !== null) {
      readingNoteParts.push(`Water ΔT: ${waterDeltaT.formatted}`);
    }
    drawSectionBar(
      'Operating Diagnostic Readings',
      readingNoteParts.length > 0 ? readingNoteParts.join('  ·  ') : undefined
    );

    const voltageRyb = formatRybVoltage(report.readings);
    const compressorAmpsRyb = formatRybCompressorAmps(report.readings);
    const blowerAmpsRyb = formatRybBlowerAmps(report.readings);

  const tempRowsPdf: [string, string][] = chilledWater
    ? [
        ['Setpoint Temp', report.readings.setpointTemp ? `${report.readings.setpointTemp} °C` : '—'],
        ['Supply Air Temp', report.readings.supplyAirTemp ? `${report.readings.supplyAirTemp} °C` : '—'],
        ['Return Air Temp', report.readings.returnAirTemp ? `${report.readings.returnAirTemp} °C` : '—'],
        ['Ambient Temp', report.readings.ambientTemp ? `${report.readings.ambientTemp} °C` : '—'],
        ['Inlet Water Temp', report.readings.inletWaterTemp ? `${report.readings.inletWaterTemp} °C` : '—'],
        ['Outlet Water Temp', report.readings.outletWaterTemp ? `${report.readings.outletWaterTemp} °C` : '—'],
        ['Water Delta-T (ΔT)', waterDeltaT.value !== null ? `${waterDeltaT.value.toFixed(1)} °C` : '—'],
      ]
    : [
        ['Setpoint Temp', report.readings.setpointTemp ? `${report.readings.setpointTemp} °C` : '—'],
        ['Supply Air Temp', report.readings.supplyAirTemp ? `${report.readings.supplyAirTemp} °C` : '—'],
        ['Return Air Temp', report.readings.returnAirTemp ? `${report.readings.returnAirTemp} °C` : '—'],
        ['Ambient Temp', report.readings.ambientTemp ? `${report.readings.ambientTemp} °C` : '—'],
      ];

  const electricalRowsPdf: [string, string][] = chilledWater
    ? [
        ['Supply Voltage (RY / YB / RB)', voltageRyb ? `${voltageRyb} V` : '—'],
        ['Blower Motor Amps (R / Y / B)', blowerAmpsRyb ? `${blowerAmpsRyb} A` : '—'],
      ]
    : [
        ['Supply Voltage (RY / YB / RB)', voltageRyb ? `${voltageRyb} V` : '—'],
        ['Compressor Amps (R / Y / B)', compressorAmpsRyb ? `${compressorAmpsRyb} A` : '—'],
        ['Blower Motor Amps (R / Y / B)', blowerAmpsRyb ? `${blowerAmpsRyb} A` : '—'],
      ];

  const drawReadingGroupCard = (
    xStart: number,
    yStart: number,
    width: number,
    headerLabel: string,
    rows: [string, string][],
    headerH: number,
    rowH: number
  ): number => {
    // Group header
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(xStart, yStart, width, headerH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    doc.text(headerLabel, xStart + 2.0, yStart + headerH - 1.5);

    let cursorY = yStart + headerH;
    rows.forEach(([lbl, val]) => {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(xStart, cursorY, width, rowH, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(71, 85, 105);
      doc.text(lbl, xStart + 2.0, cursorY + rowH - 1.4);

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(15, 23, 42);
      doc.text(val, xStart + width - 2.0, cursorY + rowH - 1.4, { align: 'right' });
      cursorY += rowH;
    });
    return cursorY - yStart;
  };

  const rColGap = 3.2;
  const rColW = (contentW - rColGap) / 2;
  const rRightX = marginX + rColW + rColGap;

  if (chilledWater) {
    const tempH = drawReadingGroupCard(
      marginX,
      y,
      rColW,
      'TEMPERATURE READINGS (°C)',
      tempRowsPdf,
      4.8,
      4.2
    );
    const elecH = drawReadingGroupCard(
      rRightX,
      y,
      rColW,
      'VOLTAGE & AMPERE READINGS (RYB FORMAT)',
      electricalRowsPdf,
      4.8,
      5.2
    );
    y += Math.max(tempH, elecH) + 3.8;
  } else {
    const tempH = drawReadingGroupCard(
      marginX,
      y,
      rColW,
      'TEMPERATURE READINGS (°C)',
      tempRowsPdf,
      4.8,
      5.0
    );
    const elecH = drawReadingGroupCard(
      rRightX,
      y,
      rColW,
      'VOLTAGE & AMPERE READINGS (RYB FORMAT)',
      electricalRowsPdf,
      4.8,
      4.6
    );
    const pressureStartY = y + elecH + 1.6;
    const pressureHeaderH = 4.6;
    const pressureRowH = 5.0;

    // Pressure Readings (PSI) grouped card directly below Voltage & Ampere Readings
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(rRightX, pressureStartY, rColW, pressureHeaderH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    doc.text('PRESSURE READINGS (PSI)', rRightX + 2.0, pressureStartY + pressureHeaderH - 1.4);

    const pCellW = rColW / 2;
    const pRowY = pressureStartY + pressureHeaderH;
    const pressurePairs: [string, string][] = [
      ['Suction', report.readings.suctionPressure ? `${report.readings.suctionPressure} PSI` : '—'],
      ['Discharge', report.readings.dischargePressure ? `${report.readings.dischargePressure} PSI` : '—'],
    ];
    pressurePairs.forEach(([lbl, val], idx) => {
      const px = rRightX + idx * pCellW;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(px, pRowY, pCellW, pressureRowH, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(71, 85, 105);
      doc.text(lbl, px + 2.0, pRowY + pressureRowH - 1.5);

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(15, 23, 42);
      doc.text(val, px + pCellW - 2.0, pRowY + pressureRowH - 1.5, { align: 'right' });
    });

    const rightTotalH = elecH + 1.6 + pressureHeaderH + pressureRowH;
    y += Math.max(tempH, rightTotalH) + 3.8;
  }
  }

  // =========================================================================
  // 5. TECHNICAL INSPECTION CHECKLIST (2-column compact table)
  // =========================================================================
  if (cfg.includeInspectionChecklist && report.checklist.length > 0) {
    drawSectionBar('Technical Inspection Checklist', `${report.checklist.length} checkpoints`);
    const items = report.checklist.slice(0, 20);
    const halfCount = Math.ceil(items.length / 2);
    const leftItems = items.slice(0, halfCount);
    const rightItems = items.slice(halfCount);
    const cColW = (contentW - 2) / 2;
    const cRowH = halfCount > 7 ? 4.8 : 5.5;

    // Column headers
    const drawChecklistHeader = (xStart: number) => {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.rect(xStart, y, cColW, 5.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      doc.text('#', xStart + 1.8, y + 3.5);
      doc.text('Check Point / Remark', xStart + 7, y + 3.5);
      doc.text('Status', xStart + cColW - 1.8, y + 3.5, { align: 'right' });
    };
    drawChecklistHeader(marginX);
    if (rightItems.length > 0) {
      drawChecklistHeader(marginX + cColW + 2);
    }
    y += 5.2;

    const renderChecklistCell = (
      xStart: number,
      rowY: number,
      num: number,
      item: (typeof items)[number]
    ) => {
      const normalized = normalizeChecklistStatus(item.status);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(xStart, rowY, cColW, cRowH, 'FD');

      doc.setFont('courier', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(148, 163, 184);
      doc.text(String(num).padStart(2, '0'), xStart + 1.8, rowY + cRowH - 1.5);

      const combinedLabel = item.note ? `${item.label} (${item.note})` : item.label;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.0);
      doc.setTextColor(15, 23, 42);
      doc.text(clampLines(doc, combinedLabel, cColW - 26, 1), xStart + 7, rowY + cRowH - 1.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      if (normalized === 'Done') {
        doc.setTextColor(21, 128, 61);
      } else if (normalized === 'Not Done') {
        doc.setTextColor(180, 83, 9);
      } else {
        doc.setTextColor(100, 116, 139);
      }
      doc.text(normalized, xStart + cColW - 1.8, rowY + cRowH - 1.5, { align: 'right' });
    };

    for (let r = 0; r < halfCount; r += 1) {
      const rowY = y + r * cRowH;
      renderChecklistCell(marginX, rowY, r + 1, leftItems[r]);
      if (rightItems[r]) {
        renderChecklistCell(marginX + cColW + 2, rowY, halfCount + r + 1, rightItems[r]);
      }
    }
    y += halfCount * cRowH + 4;
  }

  // =========================================================================
  // 6. DYNAMIC LOWER BODY: FINDINGS, PARTS, RECOMMENDATIONS, PHOTOS & VOICE MEMOS
  // =========================================================================
  const validPhotos = cfg.includeSitePhotos ? photos.filter((p) => Boolean(p?.dataUrl)) : [];
  const hasAnyPhotos = validPhotos.length > 0;
  const showVoiceMemos = cfg.includeVoiceMemos && voiceMemos.length > 0;

  const showFindings = cfg.includeFindingsAndWork;
  const hasParts = cfg.includePartsUsed && report.partsUsed.length > 0;
  const hasRecs = cfg.includeFindingsAndWork && Boolean(report.recommendations.trim());

  const voiceMemoBudget = showVoiceMemos ? 13 : 0;
  const remainingH = Math.max(36, sigBlockTop - y - 2.5);
  const partsBudget = hasParts ? Math.min(24, 4.6 + Math.min(report.partsUsed.length, 5) * 4.0) : 0;
  const recBudget = hasRecs ? 11.5 : 0;
  const photoBudget = hasAnyPhotos ? 35 : 0;
  const findingsBudget = Math.max(
    15,
    Math.min(
      hasAnyPhotos ? 24 : 44,
      remainingH - partsBudget - recBudget - photoBudget - voiceMemoBudget - 8
    )
  );

  if (showFindings || hasParts) {
    const sectionHeading =
      showFindings && hasParts
        ? 'Findings, Work Performed & Parts'
        : showFindings
          ? 'Findings & Work Performed'
          : 'Parts & Consumables Replaced';
    drawSectionBar(sectionHeading);
  }

  // Side-by-side Fault Summary & Work Performed boxes
  if (showFindings) {
    const textBoxH = findingsBudget;
    const drawNoteCard = (x: number, title: string, body: string) => {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, halfW, textBoxH, 1.2, 1.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(title.toUpperCase(), x + 2.4, y + 3.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(15, 23, 42);
      const maxLines = Math.max(2, Math.floor((textBoxH - 5.5) / 3.4));
      doc.text(clampLines(doc, body, halfW - 4.8, maxLines), x + 2.4, y + 7.2);
    };

    drawNoteCard(
      marginX,
      'Fault / Site Observations',
      report.faultSummary || 'No faults reported during routine inspection.'
    );
    drawNoteCard(
      rightX,
      'Corrective Work Performed',
      report.workPerformed || 'Standard service procedure executed per checklist.'
    );
    y += textBoxH + 2.6;
  }

  // Compact Parts Replaced table (if any)
  if (hasParts && y + 10 < sigBlockTop - recBudget - voiceMemoBudget) {
    const visibleParts = report.partsUsed.slice(0, 6);
    const pRowH = 4.4;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, pRowH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text('Parts & Consumables Replaced', marginX + 2.2, y + 3.1);
    doc.text('Qty', marginX + 114, y + 3.1, { align: 'right' });
    doc.text('Remarks / Warranty', marginX + 120, y + 3.1);
    y += pRowH;

    for (const part of visibleParts) {
      if (y + pRowH > sigBlockTop - recBudget - voiceMemoBudget - 2) break;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, pRowH, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(15, 23, 42);
      doc.text(clampLines(doc, part.name, 95, 1), marginX + 2.2, y + 3.1);
      doc.setFont('courier', 'bold');
      doc.text(`${part.qty} ${part.unit}`.trim(), marginX + 114, y + 3.1, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(clampLines(doc, part.remark || '—', contentW - 123, 1), marginX + 120, y + 3.1);
      y += pRowH;
    }
    y += 2.2;
  }

  // Compact Engineer Recommendations strip
  if (hasRecs && y + 9 < sigBlockTop - (hasAnyPhotos ? 28 : 0) - voiceMemoBudget) {
    const rBoxH = Math.min(
      12,
      sigBlockTop - (hasAnyPhotos ? 30 : 0) - voiceMemoBudget - y - 2
    );
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentW, rBoxH, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text('ENGINEER RECOMMENDATIONS:', marginX + 2.4, y + 3.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(clampLines(doc, report.recommendations, contentW - 5, 2), marginX + 2.4, y + 6.9);
    y += rBoxH + 2.2;
  }

  // Site Photo Evidence & Live GPS Coordinates strip (Page 1 when space allows; otherwise overflowed cleanly to Page 2+)
  let overflowPhotos: ReportPhotoDraft[] = [];
  if (hasAnyPhotos) {
    if (sigBlockTop - voiceMemoBudget - y >= 24) {
      const page1Photos = validPhotos.slice(0, 4);
      overflowPhotos = validPhotos.slice(4);

      drawSectionBar(
        'Site Photo Evidence & Live GPS Coordinates',
        `${validPhotos.length} ${validPhotos.length === 1 ? 'photo' : 'photos'} attached`
      );

      const availablePhotoH = Math.min(34, sigBlockTop - voiceMemoBudget - y - 2.2);
      const cols = Math.min(4, Math.max(2, page1Photos.length));
      const pGap = 2.6;
      const cardW = (contentW - pGap * (cols - 1)) / cols;
      const captionAreaH = 9.0;
      const imgH = Math.max(12, availablePhotoH - captionAreaH - 1.4);

      page1Photos.forEach((photo, idx) => {
        const px = marginX + idx * (cardW + pGap);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(px, y, cardW, availablePhotoH, 1.2, 1.2, 'FD');

        try {
          const fmt = detectPdfImageFormat(photo.dataUrl);
          doc.addImage(photo.dataUrl, fmt, px + 1.1, y + 1.1, cardW - 2.2, imgH);
        } catch {
          doc.setFillColor(241, 245, 249);
          doc.rect(px + 1.1, y + 1.1, cardW - 2.2, imgH, 'F');
        }

        const textStartY = y + 1.1 + imgH + 3.2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(15, 23, 42);
        const cap = clampLines(doc, photo.caption || `Site Photo #${idx + 1}`, cardW - 3, 1);
        doc.text(cap, px + 1.5, textStartY);

        doc.setFont('courier', 'normal');
        doc.setFontSize(5.9);
        doc.setTextColor(11, 92, 173);
        const gpsLabel = formatCoordsLabel(photo.latitude, photo.longitude, photo.accuracyMeters);
        const ts = formatPhotoTimestamp(photo.capturedAt);
        const metaLine = ts ? `GPS: ${gpsLabel} · ${ts}` : `GPS: ${gpsLabel}`;
        doc.text(clampLines(doc, metaLine, cardW - 3, 1), px + 1.5, textStartY + 3.2);
      });

      y += availablePhotoH + 2;
    } else {
      // Page 1 is full with checklist/parts — guarantee ALL site photos & GPS appear on Page 2+
      overflowPhotos = validPhotos;
    }
  }

  // Compact Field Voice Memos summary strip (when enabled in PDF Export Settings and memos exist)
  if (showVoiceMemos && sigBlockTop - y >= 10) {
    const totalMemoSec = voiceMemos.reduce(
      (sum, m) => sum + (Number.isFinite(m.durationSec) ? m.durationSec : 0),
      0
    );
    const memoBoxH = Math.min(12.2, sigBlockTop - y - 1.5);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentW, memoBoxH, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(11, 92, 173);
    doc.text(
      `FIELD VOICE MEMOS (${voiceMemos.length} ${voiceMemos.length === 1 ? 'audio note' : 'audio notes'} · ${formatDurationSeconds(totalMemoSec)} total)`,
      marginX + 2.4,
      y + 3.7
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Audio playback stored in online service record', pageW - marginX - 2.4, y + 3.7, {
      align: 'right',
    });

    const memoListSummary = voiceMemos
      .map(
        (m, idx) =>
          `${idx + 1}. ${m.title?.trim() || `Voice Memo #${idx + 1}`} (${formatDurationSeconds(m.durationSec)})`
      )
      .join('   ·   ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(15, 23, 42);
    doc.text(clampLines(doc, memoListSummary, contentW - 5, 2), marginX + 2.4, y + 7.4);
    y += memoBoxH + 2;
  }

  const extraPhotoPages = overflowPhotos.length > 0 ? Math.ceil(overflowPhotos.length / 6) : 0;
  const totalPages = 1 + extraPhotoPages;

  // =========================================================================
  // 7. DIGITAL SIGN-OFF (Anchored cleanly at bottom of Page 1 when enabled)
  // =========================================================================
  if (cfg.includeDigitalSignatures) {
    const sigY = sigBlockTop;
    doc.setDrawColor(186, 210, 224);
    doc.setLineWidth(0.28);
    doc.line(marginX, sigY - 2, pageW - marginX, sigY - 2);

    const sigBoxH = 16.5;
    const renderSigCard = (
      x: number,
      title: string,
      pathData: string,
      signerName: string,
      subRight: string
    ) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(100, 116, 139);
      doc.text(title, x, sigY + 1.5);

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, sigY + 2.8, halfW, sigBoxH, 1.2, 1.2, 'FD');

      const sigImg = renderSignatureToPdfImage(pathData);
      if (sigImg) {
        doc.addImage(sigImg.dataUrl, sigImg.format, x + 6, sigY + 3.6, halfW - 12, sigBoxH - 1.6);
      } else {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.2);
        doc.setTextColor(148, 163, 184);
        doc.text('Pending signature', x + halfW / 2, sigY + 12, { align: 'center' });
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.text(clampLines(doc, signerName, halfW * 0.62, 1), x, sigY + sigBoxH + 6.4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(subRight, x + halfW, sigY + sigBoxH + 6.4, { align: 'right' });
    };

    renderSigCard(
      marginX,
      'Service Engineer Sign-Off',
      report.technicianSignature,
      report.technicianName || 'Service Engineer',
      'GROMOS INDIA'
    );
    renderSigCard(
      rightX,
      'Client / Site Representative Acknowledgement',
      report.clientSignature,
      report.clientSignerName || report.contactPerson || 'Authorized Representative',
      report.serviceDate || ''
    );
  }

  // Official Footer (Single A4 Page 1 of 1)
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(marginX, footerY - 3.5, pageW - marginX, footerY - 3.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  const footerLeftText = report.reportNumber
    ? `GROMOS INDIA · Official HVAC Field Service Record · Ref: ${report.reportNumber}`
    : 'GROMOS INDIA · Official HVAC Field Service Record';
  doc.text(footerLeftText, marginX, footerY);
  doc.text(`Page 1 of ${totalPages} · A4`, pageW - marginX, footerY, { align: 'right' });

  // =========================================================================
  // 8. OPTIONAL CONTINUATION PAGE(S) FOR SITE PHOTOS & LIVE GPS COORDINATES
  // =========================================================================
  if (overflowPhotos.length > 0) {
    const startNumber = validPhotos.length - overflowPhotos.length + 1;
    for (let pageIdx = 0; pageIdx < extraPhotoPages; pageIdx += 1) {
      const pageChunk = overflowPhotos.slice(pageIdx * 6, pageIdx * 6 + 6);
      doc.addPage('a4', 'portrait');
      doc.setFillColor(236, 248, 250);
      doc.rect(0, 0, pageW, pageH, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.rect(marginX - 2, 7, contentW + 4, pageH - 14, 'S');

      let py = 13;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.8);
      doc.setTextColor(15, 23, 42);
      const headerLabel =
        startNumber > 1
          ? 'GROMOS INDIA — SITE PHOTO EVIDENCE & LIVE GPS COORDINATES (CONTINUED)'
          : 'GROMOS INDIA — SITE PHOTO EVIDENCE & LIVE GPS COORDINATES';
      doc.text(headerLabel, marginX, py);
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(11, 92, 173);
      if (report.reportNumber) {
        doc.text(report.reportNumber, pageW - marginX, py, { align: 'right' });
      }

      py += 2.5;
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.line(marginX, py, pageW - marginX, py);
      py += 5;

      const p2Cols = 2;
      const p2Gap = 4;
      const p2CardW = (contentW - p2Gap) / p2Cols;
      const p2CardH = 82;
      const p2ImgH = 62;

      pageChunk.forEach((photo, idx) => {
        const col = idx % p2Cols;
        const row = Math.floor(idx / p2Cols);
        const px = marginX + col * (p2CardW + p2Gap);
        const cy = py + row * (p2CardH + 4);
        const photoNum = startNumber + pageIdx * 6 + idx;

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(px, cy, p2CardW, p2CardH, 1.4, 1.4, 'FD');

        try {
          const fmt = detectPdfImageFormat(photo.dataUrl);
          doc.addImage(photo.dataUrl, fmt, px + 2, cy + 2, p2CardW - 4, p2ImgH);
        } catch {
          doc.setFillColor(241, 245, 249);
          doc.rect(px + 2, cy + 2, p2CardW - 4, p2ImgH, 'F');
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(15, 23, 42);
        doc.text(
          clampLines(doc, photo.caption || `Site Photo #${photoNum}`, p2CardW - 4, 1),
          px + 2,
          cy + p2ImgH + 6.4
        );

        doc.setFont('courier', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(11, 92, 173);
        const gpsLabel = formatCoordsLabel(photo.latitude, photo.longitude, photo.accuracyMeters);
        const ts = formatPhotoTimestamp(photo.capturedAt);
        const metaLine = ts ? `GPS: ${gpsLabel} · ${ts}` : `GPS: ${gpsLabel}`;
        doc.text(
          clampLines(doc, metaLine, p2CardW - 4, 1),
          px + 2,
          cy + p2ImgH + 11.0
        );
      });

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(marginX, footerY - 3.5, pageW - marginX, footerY - 3.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(footerLeftText, marginX, footerY);
      doc.text(`Page ${pageIdx + 2} of ${totalPages} · A4`, pageW - marginX, footerY, {
        align: 'right',
      });
    }
  }

  return doc;
}

export function buildReportPdfFileName(
  report: ServiceReport | ServiceReportDraft,
  includeCompanyPrefix = true
): string {
  const safeReportNo = (report.reportNumber || 'GI-Report').replace(/[^A-Za-z0-9-_]/g, '_');
  const safeClient = (report.clientName || '')
    .trim()
    .replace(/[^A-Za-z0-9-_ ]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 48);

  if (includeCompanyPrefix) {
    return safeClient
      ? `GROMOS_INDIA_${safeClient}_${safeReportNo}.pdf`
      : `GROMOS_INDIA_${safeReportNo}.pdf`;
  }
  return safeClient ? `${safeClient}_${safeReportNo}.pdf` : `${safeReportNo}.pdf`;
}

export async function buildServiceReportPdfBlob(
  report: ServiceReport | ServiceReportDraft,
  photos: ReportPhotoDraft[] = [],
  voiceMemos: ReportVoiceMemoDraft[] = [],
  settings?: Partial<PdfExportSettings>
): Promise<Blob> {
  const doc = await buildServiceReportPdfDoc(report, photos, voiceMemos, settings);
  return doc.output('blob');
}

export async function downloadServiceReportPdf(
  report: ServiceReport | ServiceReportDraft,
  photos: ReportPhotoDraft[] = [],
  voiceMemos: ReportVoiceMemoDraft[] = [],
  settings?: Partial<PdfExportSettings>
): Promise<string> {
  const doc = await buildServiceReportPdfDoc(report, photos, voiceMemos, settings);
  const fileName = buildReportPdfFileName(report, true);
  doc.save(fileName);
  return fileName;
}

export async function printServiceReportPdf(
  report: ServiceReport | ServiceReportDraft,
  photos: ReportPhotoDraft[] = [],
  voiceMemos: ReportVoiceMemoDraft[] = [],
  settings?: Partial<PdfExportSettings>
): Promise<void> {
  const doc = await buildServiceReportPdfDoc(report, photos, voiceMemos, settings);
  doc.autoPrint();
  const pdfBlob = doc.output('blob');
  const blobUrl = URL.createObjectURL(pdfBlob);

  await new Promise<void>((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');

    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    const cleanup = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
      URL.revokeObjectURL(blobUrl);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
      finish();
      window.setTimeout(cleanup, 60000);
    };

    iframe.onerror = () => {
      window.print();
      cleanup();
      finish();
    };

    iframe.src = blobUrl;
    document.body.appendChild(iframe);

    // Safety timeout in case PDF viewer does not fire onload in restricted environments
    window.setTimeout(() => {
      if (!settled) {
        window.print();
        finish();
        window.setTimeout(cleanup, 60000);
      }
    }, 3500);
  });
}
