export interface PdfExportSettings {
  includeEquipmentSpecs: boolean;
  includeTechnicalDiagnostics: boolean;
  includeInspectionChecklist: boolean;
  includeFindingsAndWork: boolean;
  includePartsUsed: boolean;
  includeSitePhotos: boolean;
  includeVoiceMemos: boolean;
  includeDigitalSignatures: boolean;
}

export type PdfExportSectionKey = keyof PdfExportSettings;

export interface PdfExportSectionMeta {
  key: PdfExportSectionKey;
  label: string;
  description: string;
}

export const DEFAULT_PDF_EXPORT_SETTINGS: PdfExportSettings = {
  includeEquipmentSpecs: true,
  includeTechnicalDiagnostics: true,
  includeInspectionChecklist: true,
  includeFindingsAndWork: true,
  includePartsUsed: true,
  includeSitePhotos: true,
  includeVoiceMemos: true,
  includeDigitalSignatures: true,
};

export const PDF_EXPORT_SECTIONS: PdfExportSectionMeta[] = [
  {
    key: 'includeEquipmentSpecs',
    label: 'Equipment Specifications',
    description: 'System category, brand, model, serial number, capacity, and location',
  },
  {
    key: 'includeTechnicalDiagnostics',
    label: 'Technical Diagnostics',
    description: 'Operating temperatures, RYB voltage & amperes, and pressure readings',
  },
  {
    key: 'includeInspectionChecklist',
    label: 'Inspection Checklist',
    description: 'Two-column technical checkpoint inspection table and statuses',
  },
  {
    key: 'includeFindingsAndWork',
    label: 'Findings & Work Performed',
    description: 'Site observations, corrective work summary, and recommendations',
  },
  {
    key: 'includePartsUsed',
    label: 'Parts & Consumables',
    description: 'Itemized spare parts replaced, quantities, and warranty remarks',
  },
  {
    key: 'includeSitePhotos',
    label: 'Site Photos & GPS',
    description: 'Attached field photo evidence with live GPS coordinates',
  },
  {
    key: 'includeVoiceMemos',
    label: 'Voice Memos',
    description: 'Field audio note titles, counts, and recorded durations summary',
  },
  {
    key: 'includeDigitalSignatures',
    label: 'Digital Signatures',
    description: 'Service engineer and client representative sign-off blocks',
  },
];

const STORAGE_KEY = 'gromos-india-pdf-export-settings-v1';

export function normalizePdfExportSettings(
  raw?: Partial<PdfExportSettings> | null
): PdfExportSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PDF_EXPORT_SETTINGS };
  }
  return {
    includeEquipmentSpecs:
      typeof raw.includeEquipmentSpecs === 'boolean'
        ? raw.includeEquipmentSpecs
        : DEFAULT_PDF_EXPORT_SETTINGS.includeEquipmentSpecs,
    includeTechnicalDiagnostics:
      typeof raw.includeTechnicalDiagnostics === 'boolean'
        ? raw.includeTechnicalDiagnostics
        : DEFAULT_PDF_EXPORT_SETTINGS.includeTechnicalDiagnostics,
    includeInspectionChecklist:
      typeof raw.includeInspectionChecklist === 'boolean'
        ? raw.includeInspectionChecklist
        : DEFAULT_PDF_EXPORT_SETTINGS.includeInspectionChecklist,
    includeFindingsAndWork:
      typeof raw.includeFindingsAndWork === 'boolean'
        ? raw.includeFindingsAndWork
        : DEFAULT_PDF_EXPORT_SETTINGS.includeFindingsAndWork,
    includePartsUsed:
      typeof raw.includePartsUsed === 'boolean'
        ? raw.includePartsUsed
        : DEFAULT_PDF_EXPORT_SETTINGS.includePartsUsed,
    includeSitePhotos:
      typeof raw.includeSitePhotos === 'boolean'
        ? raw.includeSitePhotos
        : DEFAULT_PDF_EXPORT_SETTINGS.includeSitePhotos,
    includeVoiceMemos:
      typeof raw.includeVoiceMemos === 'boolean'
        ? raw.includeVoiceMemos
        : DEFAULT_PDF_EXPORT_SETTINGS.includeVoiceMemos,
    includeDigitalSignatures:
      typeof raw.includeDigitalSignatures === 'boolean'
        ? raw.includeDigitalSignatures
        : DEFAULT_PDF_EXPORT_SETTINGS.includeDigitalSignatures,
  };
}

export function loadPdfExportSettings(): PdfExportSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PDF_EXPORT_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PDF_EXPORT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PdfExportSettings>;
    return normalizePdfExportSettings(parsed);
  } catch {
    return { ...DEFAULT_PDF_EXPORT_SETTINGS };
  }
}

export function savePdfExportSettings(settings: PdfExportSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(normalizePdfExportSettings(settings))
    );
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function countEnabledPdfSections(settings: PdfExportSettings): {
  enabled: number;
  total: number;
} {
  const total = PDF_EXPORT_SECTIONS.length;
  const enabled = PDF_EXPORT_SECTIONS.reduce(
    (acc, item) => acc + (settings[item.key] ? 1 : 0),
    0
  );
  return { enabled, total };
}
