import { jsPDF } from 'jspdf';
import { type DeliveryChallan, type DeliveryChallanDraft } from '../types/challan';

function detectPdfImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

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

    ctx.scale(2, 2);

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

    ctx.fillStyle = '#FFFFFF';
    const gPath = new Path2D(
      'M58.8 21.8C54.3 18.6 48.7 16.8 42.7 16.8C28.4 16.8 18.2 27.7 18.2 41.2C18.2 54.8 28.4 65.4 42.7 65.4C46.5 65.4 50.1 64.5 53.2 62.9V41.6H47.6V58.4C46.1 59.1 44.4 59.5 42.7 59.5C32.0 59.5 24.4 51.4 24.4 41.2C24.4 31.1 32.0 22.8 42.7 22.8C49.0 22.8 54.4 25.6 58.8 30.8V21.8Z'
    );
    ctx.fill(gPath);

    ctx.fillRect(54.6, 41.6, 5.8, 41.4);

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

function clampLines(doc: jsPDF, text: string, maxWidth: number, maxLines: number): string[] {
  const split = doc.splitTextToSize(text || '—', maxWidth) as string[];
  if (split.length <= maxLines) return split;
  const sliced = split.slice(0, maxLines);
  const last = sliced[maxLines - 1] || '';
  sliced[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1).trimEnd()}…` : `${last}…`;
  return sliced;
}

function buildDeliveryChallanPdfDoc(challan: DeliveryChallan | DeliveryChallanDraft): jsPDF {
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
  const sigBlockTop = pageH - 40;

  // Full A4 page background tint (#ecf8fa)
  doc.setFillColor(236, 248, 250);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Outer crisp border frame
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(marginX - 2, 7, contentW + 4, pageH - 14, 'S');

  let y = 12;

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

  // 1. LETTERHEAD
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
  doc.text('Enhanced Air Conditioning', marginX + 11, y + 7);

  const headerRightX = pageW - marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('DELIVERY CHALLAN', headerRightX, y + 1.8, { align: 'right' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 92, 173);
  if (challan.challanNumber) {
    doc.text(challan.challanNumber, headerRightX, y + 5.6, { align: 'right' });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const headerMeta =
    challan.status && challan.status !== 'Draft'
      ? `${challan.challanDate || '—'}  ·  ${challan.status}`
      : `${challan.challanDate || '—'}`;
  doc.text(headerMeta, headerRightX, y + 9, { align: 'right' });

  y += 11.6;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageW - marginX, y);
  y += 4;

  // 2. CONSIGNEE & DISPATCH CARDS
  const infoBoxH = 24;
  const colGap = 4;
  const halfW = (contentW - colGap) / 2;

  // Left card: Consignee / Customer
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, halfW, infoBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('DELIVER TO (CONSIGNEE)', marginX + 2.5, y + 3.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(clampLines(doc, challan.clientName || 'UNSPECIFIED CLIENT', halfW - 5, 1), marginX + 2.5, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  doc.text(
    clampLines(doc, challan.deliveryAddress || 'No delivery address provided', halfW - 5, 2),
    marginX + 2.5,
    y + 11.8
  );

  doc.setFontSize(7.1);
  doc.setTextColor(71, 85, 105);
  const contactLine = `Attn: ${challan.contactPerson || '—'}   |   Ph: ${challan.contactPhone || '—'}`;
  doc.text(clampLines(doc, contactLine, halfW - 5, 1), marginX + 2.5, y + 21.5);

  // Right card: Dispatch & Transport
  const rightX = marginX + halfW + colGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightX, y, halfW, infoBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('DISPATCH & TRANSPORT DETAILS', rightX + 2.5, y + 3.8);

  const dispCells: [string, string, number, number][] = [
    ['Challan Type', challan.challanType || '—', 0, 0],
    ['PO / Report Ref', challan.referencePoNumber || '—', 1, 0],
    ['Dispatched By', challan.dispatchedBy || '—', 0, 1],
    ['Vehicle No.', challan.vehicleNumber || '—', 1, 1],
    ['Transporter / Mode', challan.transporterName || 'Company / Direct', 0, 2],
  ];
  const dispColW = (halfW - 5) / 2;
  for (const [lbl, val, cx, cy] of dispCells) {
    const px = rightX + 2.5 + cx * dispColW;
    const py = y + 7.6 + cy * 5.4;
    const maxW = cy === 2 ? halfW - 5 : dispColW - 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, px, py);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text(clampLines(doc, val, maxW, 1), px, py + 2.8);
  }

  y += infoBoxH + 5;

  // 3. MATERIAL / EQUIPMENT LINE ITEMS TABLE
  const validItems = challan.items.filter((it) => it.description.trim().length > 0);
  const totalQtySummary = validItems.reduce((sum, it) => {
    const num = parseFloat(it.qty);
    return sum + (Number.isFinite(num) ? num : 0);
  }, 0);

  drawSectionBar(
    'Dispatched Materials & Equipment',
    `${validItems.length} line item${validItems.length === 1 ? '' : 's'}  ·  Total Qty: ${totalQtySummary || validItems.length}`
  );

  // Table header
  const colWidths = [10, 62, 34, 34, 15, 13, 22]; // Sum = 190 mm
  const colHeaders = ['#', 'Description of Goods', 'Model / Part Code', 'Serial / Batch No.', 'Qty', 'Unit', 'Remarks'];
  const headerH = 6.2;

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(marginX, y, contentW, headerH, 'FD');

  let cx = marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(51, 65, 85);
  colHeaders.forEach((h, i) => {
    const align = i === 0 || i === 4 || i === 5 ? 'center' : 'left';
    const textX = align === 'center' ? cx + colWidths[i] / 2 : cx + 1.8;
    doc.text(h, textX, y + 4.1, { align });
    if (i > 0) {
      doc.line(cx, y, cx, y + headerH);
    }
    cx += colWidths[i];
  });
  y += headerH;

  // Reserve room for instructions + signatures
  const instructionsH = challan.specialInstructions.trim() ? 22 : 0;
  const maxTableBottom = sigBlockTop - instructionsH - 5;
  const rowH = validItems.length > 14 ? 6.4 : 7.6;

  if (validItems.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, 10, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text('No material line items added.', marginX + contentW / 2, y + 6, { align: 'center' });
    y += 10;
  } else {
    for (let idx = 0; idx < validItems.length; idx += 1) {
      if (y + rowH > maxTableBottom) break;
      const item = validItems[idx];
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(203, 213, 225);
      doc.rect(marginX, y, contentW, rowH, 'FD');

      const cells = [
        String(idx + 1),
        item.description,
        item.modelOrCode || '—',
        item.serialOrBatch || '—',
        item.qty || '1',
        item.unit || 'Nos',
        item.remarks || '—',
      ];

      let rx = marginX;
      cells.forEach((val, ci) => {
        if (ci > 0) {
          doc.setDrawColor(226, 232, 240);
          doc.line(rx, y, rx, y + rowH);
        }
        const isMono = ci === 0 || ci === 2 || ci === 3 || ci === 4;
        doc.setFont(isMono ? 'courier' : 'helvetica', ci === 1 || ci === 4 ? 'bold' : 'normal');
        doc.setFontSize(ci === 1 ? 7.3 : 7.0);
        doc.setTextColor(15, 23, 42);

        const align = ci === 0 || ci === 4 || ci === 5 ? 'center' : 'left';
        const tx = align === 'center' ? rx + colWidths[ci] / 2 : rx + 1.8;
        const clamped = clampLines(doc, val, colWidths[ci] - 3, 1)[0] || '';
        doc.text(clamped, tx, y + rowH / 2 + 1.1, { align });
        rx += colWidths[ci];
      });
      y += rowH;
    }
  }

  y += 4;

  // 4. SPECIAL INSTRUCTIONS / DELIVERY TERMS
  if (challan.specialInstructions.trim() && y + 18 <= sigBlockTop) {
    drawSectionBar('Delivery Instructions & Remarks');
    const noteBoxH = Math.min(18, sigBlockTop - y - 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentW, noteBoxH, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(51, 65, 85);
    const noteLines = clampLines(doc, challan.specialInstructions.trim(), contentW - 5, 3);
    doc.text(noteLines, marginX + 2.5, y + 4.2);
  }

  // 5. SIGNATURES BLOCK (Anchored cleanly above footer)
  const sigBoxH = 29;
  const sigBoxW = (contentW - 6) / 2;

  // Left: Authorized Signatory (GROMOS INDIA)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, sigBlockTop, sigBoxW, sigBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('DISPATCHED BY (FOR GROMOS INDIA)', marginX + 2.5, sigBlockTop + 3.8);

  const dispSigImg = renderSignatureToPdfImage(challan.dispatcherSignature);
  if (dispSigImg) {
    doc.addImage(dispSigImg.dataUrl, dispSigImg.format, marginX + 8, sigBlockTop + 5.2, 46, 13.8);
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(marginX + 3, sigBlockTop + 21.5, marginX + sigBoxW - 3, sigBlockTop + 21.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(challan.dispatchedBy || 'Authorized Signatory', marginX + 3, sigBlockTop + 25.5);

  // Right: Receiver's Acknowledgement
  const sigRightX = marginX + sigBoxW + 6;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(sigRightX, sigBlockTop, sigBoxW, sigBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('RECEIVED IN GOOD CONDITION (CUSTOMER)', sigRightX + 2.5, sigBlockTop + 3.8);

  const recvSigImg = renderSignatureToPdfImage(challan.receiverSignature);
  if (recvSigImg) {
    doc.addImage(recvSigImg.dataUrl, recvSigImg.format, sigRightX + 8, sigBlockTop + 5.2, 46, 13.8);
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(sigRightX + 3, sigBlockTop + 21.5, sigRightX + sigBoxW - 3, sigBlockTop + 21.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    challan.receiverName || challan.contactPerson || 'Receiver Name & Stamp',
    sigRightX + 3,
    sigBlockTop + 25.5
  );

  // 6. FOOTER
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(marginX, footerY - 3, pageW - marginX, footerY - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'GROMOS INDIA · Enhanced Air Conditioning · Official Delivery Challan (Not a Tax Invoice)',
    marginX,
    footerY
  );
  doc.text(
    challan.challanNumber ? `Challan ${challan.challanNumber}` : 'Delivery Challan',
    pageW - marginX,
    footerY,
    { align: 'right' }
  );

  return doc;
}

export function buildChallanPdfFileName(challan: DeliveryChallan | DeliveryChallanDraft): string {
  const numPart = (challan.challanNumber || 'CHALLAN').replace(/[^A-Za-z0-9-_]/g, '');
  const clientPart = (challan.clientName || 'CLIENT')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return `DeliveryChallan_${numPart}${clientPart ? `_${clientPart}` : ''}.pdf`;
}

export function downloadDeliveryChallanPdf(challan: DeliveryChallan | DeliveryChallanDraft): string {
  const doc = buildDeliveryChallanPdfDoc(challan);
  const fileName = buildChallanPdfFileName(challan);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    link.remove();
  }, 250);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60000);
  return fileName;
}

export function printDeliveryChallanPdf(challan: DeliveryChallan | DeliveryChallanDraft): void {
  const doc = buildDeliveryChallanPdfDoc(challan);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.src = url;
  document.body.appendChild(iframe);

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      downloadDeliveryChallanPdf(challan);
    }
    window.setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(url);
    }, 60000);
  };
}
