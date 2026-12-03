import { Bytes, type Timestamp } from 'firebase/firestore';

export type ServiceType =
  | 'Preventive Maintenance'
  | 'Breakdown Repair'
  | 'Commissioning'
  | 'AMC Inspection'
  | 'Installation';

export type ReportStatus = 'Draft' | 'Requires Follow-up' | 'Completed';

export type EquipmentCategory =
  | 'VRV / VRF System'
  | 'Chiller Plant'
  | 'Chilled Water Unit'
  | 'Ductable / Package Unit'
  | 'Split / Cassette AC'
  | 'AHU / FCU'
  | 'Cold Room'
  | 'Other';

export type AmcStatus = 'Active AMC' | 'On-Call' | 'Warranty' | 'Expired';

export type ChecklistStatus = 'Done' | 'Not Done' | 'Not Available';

export const CHECKLIST_STATUS_OPTIONS: ChecklistStatus[] = [
  'Done',
  'Not Done',
  'Not Available',
];

export function normalizeChecklistStatus(status: string | undefined): ChecklistStatus {
  switch (status) {
    case 'Done':
    case 'Pass':
      return 'Done';
    case 'Not Done':
    case 'Attention':
      return 'Not Done';
    case 'Not Available':
    case 'Fail':
    case 'N/A':
      return 'Not Available';
    default:
      return 'Done';
  }
}

export interface DiagnosticReadings {
  supplyAirTemp: string;
  returnAirTemp: string;
  suctionPressure: string;
  dischargePressure: string;
  compressorAmps: string;
  compressorAmpsR?: string;
  compressorAmpsY?: string;
  compressorAmpsB?: string;
  voltage: string;
  voltageR?: string;
  voltageY?: string;
  voltageB?: string;
  blowerMotorAmpsR?: string;
  blowerMotorAmpsY?: string;
  blowerMotorAmpsB?: string;
  ambientTemp: string;
  refrigerantAdded: string;
  inletWaterTemp?: string;
  outletWaterTemp?: string;
  setpointTemp?: string;
}

export function formatRybVoltage(readings: DiagnosticReadings): string {
  const r = (readings.voltageR ?? '').trim();
  const y = (readings.voltageY ?? '').trim();
  const b = (readings.voltageB ?? '').trim();
  if (r || y || b) {
    return `${r || '—'} / ${y || '—'} / ${b || '—'}`;
  }
  const legacy = (readings.voltage ?? '').trim();
  return legacy || '';
}

export function formatRybCompressorAmps(readings: DiagnosticReadings): string {
  const r = (readings.compressorAmpsR ?? '').trim();
  const y = (readings.compressorAmpsY ?? '').trim();
  const b = (readings.compressorAmpsB ?? '').trim();
  if (r || y || b) {
    return `${r || '—'} / ${y || '—'} / ${b || '—'}`;
  }
  const legacy = (readings.compressorAmps ?? '').trim();
  return legacy || '';
}

export function formatRybBlowerAmps(readings: DiagnosticReadings): string {
  const r = (readings.blowerMotorAmpsR ?? '').trim();
  const y = (readings.blowerMotorAmpsY ?? '').trim();
  const b = (readings.blowerMotorAmpsB ?? '').trim();
  if (r || y || b) {
    return `${r || '—'} / ${y || '—'} / ${b || '—'}`;
  }
  return '';
}

export function isChilledWaterReport(report: {
  equipmentCategory?: string;
  refrigerantType?: string;
}): boolean {
  return (
    report.equipmentCategory === 'Chilled Water Unit' ||
    report.refrigerantType === 'Chilled Water'
  );
}

export function getReportDocumentHeading(serviceType: ServiceType | string): string {
  return serviceType === 'Preventive Maintenance'
    ? 'Preventive Maintenance Report'
    : 'HVAC Field Service Report';
}

export interface ChecklistItem {
  id: string;
  label: string;
  status: ChecklistStatus;
  note: string;
}

export interface PartItem {
  name: string;
  qty: string;
  unit: string;
  remark: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  designation: string;
  employeeCode: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClientSite {
  id: string;
  ownerId: string;
  companyName: string;
  siteName: string;
  address: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  amcStatus: AmcStatus;
  primaryEquipment: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ServiceReport {
  id: string;
  ownerId: string;
  reportNumber: string;
  serviceDate: string;
  serviceType: ServiceType;
  status: ReportStatus;
  clientId: string;
  clientName: string;
  siteAddress: string;
  contactPerson: string;
  contactPhone: string;
  technicianName: string;
  equipmentCategory: EquipmentCategory;
  equipmentBrand: string;
  equipmentModel: string;
  serialNumber: string;
  capacity: string;
  refrigerantType: string;
  unitLocation: string;
  readings: DiagnosticReadings;
  checklist: ChecklistItem[];
  partsUsed: PartItem[];
  faultSummary: string;
  workPerformed: string;
  recommendations: string;
  nextServiceDate: string;
  technicianSignature: string;
  clientSignature: string;
  clientSignerName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReportPhoto {
  id: string;
  ownerId: string;
  reportId: string;
  caption: string;
  dataUrl: string;
  latitude: string;
  longitude: string;
  accuracyMeters: string;
  capturedAt: string;
  createdAt?: Timestamp;
}

export interface ReportPhotoDraft {
  id: string;
  caption: string;
  dataUrl: string;
  latitude: string;
  longitude: string;
  accuracyMeters: string;
  capturedAt: string;
  persisted?: boolean;
}

export type VoiceMemoMimeType =
  | 'audio/webm'
  | 'audio/ogg'
  | 'audio/mp4'
  | 'audio/mpeg'
  | 'audio/wav';

export const ALLOWED_VOICE_MEMO_MIMES: VoiceMemoMimeType[] = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
];

export interface ReportVoiceMemo {
  id: string;
  ownerId: string;
  reportId: string;
  title: string;
  mimeType: VoiceMemoMimeType;
  audioBlob: Bytes;
  durationSec: number;
  sizeBytes: number;
  recordedAt: string;
  createdAt?: Timestamp;
}

export interface ReportVoiceMemoDraft {
  id: string;
  title: string;
  mimeType: VoiceMemoMimeType;
  /** Raw binary audio bytes stored directly in IndexedDB and written as Firestore Bytes */
  audioBytes: Uint8Array;
  durationSec: number;
  sizeBytes: number;
  recordedAt: string;
  persisted?: boolean;
}

export interface NameplateScanResult {
  modelNumber: string;
  serialNumber: string;
  brand: string;
  capacity: string;
  refrigerantType: string;
  confidence: 'high' | 'medium' | 'low';
  notes: string;
}

export type ServiceReportDraft = Omit<ServiceReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
export type ClientSiteDraft = Omit<ClientSite, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export const SERVICE_TYPES: ServiceType[] = [
  'Preventive Maintenance',
  'Breakdown Repair',
  'Commissioning',
  'AMC Inspection',
  'Installation',
];

export const EQUIPMENT_CATEGORIES: EquipmentCategory[] = [
  'VRV / VRF System',
  'Chiller Plant',
  'Chilled Water Unit',
  'Ductable / Package Unit',
  'Split / Cassette AC',
  'AHU / FCU',
  'Cold Room',
  'Other',
];

export const REFRIGERANT_OPTIONS = [
  'R-410A',
  'R-32',
  'R-134a',
  'R-407C',
  'R-404A',
  'R-22',
  'R-1234yf',
  'Chilled Water',
];

export const AMC_STATUSES: AmcStatus[] = ['Active AMC', 'On-Call', 'Warranty', 'Expired'];

// Blueprint-synchronized validation constants
export const VALIDATION_LIMITS = {
  reportNumberMax: 40,
  reportNumberPattern: /^[A-Za-z0-9-]+$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  numericPattern: /^$|^-?[0-9]+(\.[0-9]+)?$/,
  maxChecklistItems: 20,
  maxPartsItems: 25,
  maxSignatureChars: 100000,
  maxPhotosPerReport: 8,
  maxPhotoDataUrlChars: 180000,
  maxVoiceMemosPerReport: 5,
  maxVoiceMemoDurationSec: 60,
  maxVoiceMemoBytes: 550000,
  coordinatePattern: /^$|^-?[0-9]+(\.[0-9]+)?$/,
};

export interface ServiceTemplate {
  id: string;
  title: string;
  serviceType: ServiceType;
  defaultCategory: EquipmentCategory;
  summary: string;
  checklistLabels: string[];
  defaultRecommendations: string;
}

export const SERVICE_TEMPLATES: ServiceTemplate[] = [
  {
    id: 'pm-standard',
    title: 'Preventive Maintenance (PM)',
    serviceType: 'Preventive Maintenance',
    defaultCategory: 'VRV / VRF System',
    summary:
      'Comprehensive scheduled servicing covering coil jet-cleaning, filter wash, drain flushing, electrical torque inspection, and refrigerant performance logging.',
    checklistLabels: [
      'Terminals and Connectors Tightness',
      'Return & Supply Air Filters Cleaned',
      'Evaporator & Condenser Coils Inspected / Cleaned',
      'Condensate Drain Pan & Line Flushed',
      'Electrical Terminals, Contactor & Capacitor Checked',
      'Thermostat / Controller Setpoint & Sensors Verified',
      'Blower Motor, Fan Bearings & Vibration Check',
      'Refrigerant Line Pressure & Leak Check',
      'Pipe Insulation & Duct Sealing Integrity',
    ],
    defaultRecommendations:
      'Maintain clean filter intervals every 30 days. Next scheduled preventive maintenance due in 90 days.',
  },
  {
    id: 'breakdown-diagnostic',
    title: 'Breakdown Repair & Fault Diagnosis',
    serviceType: 'Breakdown Repair',
    defaultCategory: 'Ductable / Package Unit',
    summary:
      'Root-cause troubleshooting for cooling failure, compressor trips, PCB errors, refrigerant leaks, or airflow faults with corrective parts tracking.',
    checklistLabels: [
      'Terminals and Connectors Tightness',
      'Error Code / Fault History Logged',
      'Compressor Winding & Insulation Resistance Tested',
      'High / Low Pressure Safety Cutouts Verified',
      'Nitrogen Pressure Test & Leak Detection',
      'Vacuum Dehydration & Refrigerant Charging Verified',
      'Supply / Return Air Delta-T Restored to Nominal',
      'Full Load Run-Test Completed (30+ mins)',
    ],
    defaultRecommendations:
      'Monitor system cooling stability for 48 hours and report any abnormal noise or error codes immediately.',
  },
  {
    id: 'chiller-ahu-audit',
    title: 'Chiller Plant & AHU Inspection',
    serviceType: 'AMC Inspection',
    defaultCategory: 'Chiller Plant',
    summary:
      'Industrial thermal plant inspection covering chilled water flow, condenser approach, AHU belts, VFD parameters, and strainer condition.',
    checklistLabels: [
      'Terminals and Connectors Tightness',
      'Chilled Water Supply / Return Differential Checked',
      'Condenser Water Pump & Cooling Tower Approach Checked',
      'Y-Strainer & Automatic Air Vent Inspected',
      'AHU V-Belt Tension, Pulley Alignment & Dampers Checked',
      'VFD Frequency, Phase Balance & Overload Relay Verified',
      'Oil Level, Sight Glass & Compressor Suction Superheat',
      'BMS / Safety Interlocks & Flow Switch Tested',
    ],
    defaultRecommendations:
      'Review water treatment chemical dosing logs monthly to preserve heat exchanger efficiency.',
  },
  {
    id: 'commissioning-handover',
    title: 'New System Commissioning & Handover',
    serviceType: 'Commissioning',
    defaultCategory: 'VRV / VRF System',
    summary:
      'Pre-start mechanical verification, pressure & vacuum sign-off, airflow balancing, and client handover documentation for new installations.',
    checklistLabels: [
      'Terminals and Connectors Tightness',
      'Indoor & Outdoor Unit Mounting & Clearances Verified',
      'Copper Piping Brazing & 400 PSI Nitrogen Hold Passed',
      'Deep Vacuum (< 500 Microns) Achieved & Verified',
      'Power Supply Voltage, Earthing & MCB Rating Verified',
      'Condensate Gravity Slope & Drain Pump Tested',
      'Addressing, Remote / Central Controller Paired',
      'Client Operator Handover & Warranty Briefing Completed',
    ],
    defaultRecommendations:
      'System commissioned and handed over in optimal operating condition. First complimentary warranty check due in 90 days.',
  },
  {
    id: 'installation-standard',
    title: 'New HVAC System Installation',
    serviceType: 'Installation',
    defaultCategory: 'Split / Cassette AC',
    summary:
      'Complete mechanical and electrical installation checklist covering unit mounting, insulated copper piping, drain slope, pressure testing, and startup verification.',
    checklistLabels: [
      'Terminals and Connectors Tightness',
      'Indoor & Outdoor Brackets / Vibration Pads Mounted Level',
      'Refrigerant Copper Piping Insulated & Clamped',
      'Condensate Drain Pipe Sloped & Leak-Tested',
      'Flare Nuts Torqued & Pressure Hold Check Passed',
      'Vacuum Pull-Down Completed Before Valve Opening',
      'Dedicated MCB, Power Cabling & Earthing Verified',
      'Initial Cooling Test & Customer Demonstration Completed',
    ],
    defaultRecommendations:
      'Keep outdoor unit surroundings clear for airflow. Schedule first preventive maintenance after 90 days of operation.',
  },
];

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const REPORT_SERIES_START = 1001;

const NAME_HONORIFICS = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'er', 'eng', 'shri', 'smt']);

/**
 * Extracts uppercase initials from the service engineer's first name and surname.
 * Example: "AJIT SANKAPAL" -> "AS", "Ajit Kumar Sankapal" -> "AS", "AJIT" -> "A".
 */
export function getEngineerInitials(engineerName?: string): string {
  const tokens = (engineerName || '')
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[^A-Za-z]/g, ''))
    .filter((part) => part.length > 0);

  if (tokens.length === 0) return 'SE';

  const cleaned =
    tokens.length > 1 && NAME_HONORIFICS.has(tokens[0].toLowerCase())
      ? tokens.slice(1)
      : tokens;

  if (cleaned.length === 0) return 'SE';
  if (cleaned.length === 1) {
    return cleaned[0].slice(0, 1).toUpperCase();
  }

  const firstInitial = cleaned[0][0].toUpperCase();
  const surnameInitial = cleaned[cleaned.length - 1][0].toUpperCase();
  return `${firstInitial}${surnameInitial}`;
}

/**
 * Computes the next sequential report number prefixed with the service engineer's initials
 * starting from 1001 (e.g. "AS-1001", "AS-1002", ...).
 * Advances automatically for every next service report in the series regardless of status.
 */
export function getNextSequentialReportNumber(
  reports: Pick<ServiceReport, 'reportNumber' | 'status'>[] = [],
  engineerName?: string
): string {
  const prefix = getEngineerInitials(engineerName);
  const pattern = /^[A-Za-z]+-(\d+)$/;
  let maxSeries = REPORT_SERIES_START - 1;

  for (const r of reports) {
    const trimmed = (r.reportNumber || '').trim();
    const match = pattern.exec(trimmed);
    if (match) {
      const num = parseInt(match[1], 10);
      if (Number.isFinite(num) && num >= REPORT_SERIES_START && num > maxSeries) {
        maxSeries = num;
      }
    }
  }

  return `${prefix}-${maxSeries + 1}`;
}

export function generateReportNumber(engineerName?: string): string {
  return `${getEngineerInitials(engineerName)}-${REPORT_SERIES_START}`;
}

export function createChecklistFromTemplate(template: ServiceTemplate): ChecklistItem[] {
  return template.checklistLabels.map((label, idx) => ({
    id: `chk-${idx + 1}`,
    label,
    status: 'Done',
    note: '',
  }));
}

export function createEmptyReadings(): DiagnosticReadings {
  return {
    supplyAirTemp: '',
    returnAirTemp: '',
    suctionPressure: '',
    dischargePressure: '',
    compressorAmps: '',
    compressorAmpsR: '',
    compressorAmpsY: '',
    compressorAmpsB: '',
    voltage: '',
    voltageR: '',
    voltageY: '',
    voltageB: '',
    blowerMotorAmpsR: '',
    blowerMotorAmpsY: '',
    blowerMotorAmpsB: '',
    ambientTemp: '',
    refrigerantAdded: '',
    inletWaterTemp: '',
    outletWaterTemp: '',
    setpointTemp: '',
  };
}

export function createEmptyReportDraft(
  technicianName: string,
  template: ServiceTemplate = SERVICE_TEMPLATES[0],
  client?: ClientSite,
  nextReportNumber?: string
): ServiceReportDraft {
  return {
    reportNumber: nextReportNumber || generateReportNumber(technicianName),
    serviceDate: todayISO(),
    serviceType: template.serviceType,
    status: 'Draft',
    clientId: client?.id ?? '',
    clientName: client?.companyName ?? '',
    siteAddress: client ? [client.siteName, client.address].filter(Boolean).join(' — ') : '',
    contactPerson: client?.contactPerson ?? '',
    contactPhone: client?.contactPhone ?? '',
    technicianName: technicianName || 'Field Service Engineer',
    equipmentCategory: template.defaultCategory,
    equipmentBrand: '',
    equipmentModel: '',
    serialNumber: '',
    capacity: '',
    refrigerantType: '',
    unitLocation: '',
    readings: createEmptyReadings(),
    checklist: createChecklistFromTemplate(template),
    partsUsed: [],
    faultSummary: '',
    workPerformed: '',
    recommendations: '',
    nextServiceDate: '',
    technicianSignature: '',
    clientSignature: '',
    clientSignerName: client?.contactPerson ?? '',
  };
}

export function calculateDeltaT(readings: DiagnosticReadings): {
  value: number | null;
  formatted: string;
  assessment: 'nominal' | 'low' | 'high' | 'none';
  label: string;
} {
  const supply = parseFloat(readings.supplyAirTemp);
  const ret = parseFloat(readings.returnAirTemp);
  if (Number.isNaN(supply) || Number.isNaN(ret)) {
    return { value: null, formatted: '—', assessment: 'none', label: 'Enter Supply & Return °C' };
  }
  const delta = Number((ret - supply).toFixed(1));
  if (delta >= 5 && delta <= 10) {
    return { value: delta, formatted: `${delta.toFixed(1)} °C`, assessment: 'nominal', label: 'Nominal (5–10 °C)' };
  }
  if (delta < 5) {
    return { value: delta, formatted: `${delta.toFixed(1)} °C`, assessment: 'low', label: 'Low ΔT — Verify charge or coil load' };
  }
  return { value: delta, formatted: `${delta.toFixed(1)} °C`, assessment: 'high', label: 'High ΔT — Verify airflow or filter' };
}

export const COOLING_ISSUE_DELTA_T_THRESHOLD = 5;

export function hasLowDeltaTCoolingIssue(readings: DiagnosticReadings): boolean {
  const dt = calculateDeltaT(readings);
  return dt.value !== null && dt.value < COOLING_ISSUE_DELTA_T_THRESHOLD;
}

export function calculateWaterDeltaT(readings: DiagnosticReadings): {
  value: number | null;
  formatted: string;
  assessment: 'nominal' | 'low' | 'high' | 'none';
  label: string;
} {
  const inlet = parseFloat(readings.inletWaterTemp ?? '');
  const outlet = parseFloat(readings.outletWaterTemp ?? '');
  if (Number.isNaN(inlet) || Number.isNaN(outlet)) {
    return { value: null, formatted: '—', assessment: 'none', label: 'Enter Inlet & Outlet °C' };
  }
  const delta = Number((outlet - inlet).toFixed(1));
  if (delta >= 4 && delta <= 7) {
    return { value: delta, formatted: `${delta.toFixed(1)} °C`, assessment: 'nominal', label: 'Nominal (4–7 °C)' };
  }
  if (delta < 4) {
    return { value: delta, formatted: `${delta.toFixed(1)} °C`, assessment: 'low', label: 'Low Water ΔT' };
  }
  return { value: delta, formatted: `${delta.toFixed(1)} °C`, assessment: 'high', label: 'High Water ΔT' };
}

function clampString(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function sanitizeNumericString(val: string | undefined): string {
  let cleaned = (val ?? '').trim().slice(0, 16);
  if (!cleaned) return '';
  if (cleaned.startsWith('.')) cleaned = `0${cleaned}`;
  if (cleaned.startsWith('-.')) cleaned = `-0.${cleaned.slice(2)}`;
  if (cleaned.endsWith('.')) cleaned = cleaned.slice(0, -1);
  if (!cleaned || cleaned === '-') return '';
  return VALIDATION_LIMITS.numericPattern.test(cleaned) ? cleaned : '';
}

function sanitizeDateString(val: string | undefined, fallback: string): string {
  const cleaned = (val ?? '').trim();
  return VALIDATION_LIMITS.datePattern.test(cleaned) ? cleaned : fallback;
}

export function sanitizeTenDigitPhone(val: string | undefined): string {
  return (val ?? '').replace(/\D/g, '').slice(0, 10);
}

export function sanitizeReportPayload(draft: ServiceReportDraft, ownerId: string) {
  const cleanReportNum =
    clampString(draft.reportNumber, VALIDATION_LIMITS.reportNumberMax).replace(/[^A-Za-z0-9-]/g, '') ||
    generateReportNumber(draft.technicianName);

  const cleanChecklist: ChecklistItem[] = draft.checklist
    .slice(0, VALIDATION_LIMITS.maxChecklistItems)
    .filter((item) => item.label.trim().length > 0)
    .map((item, idx) => ({
      id: clampString(item.id || `chk-${idx + 1}`, 64) || `chk-${idx + 1}`,
      label: clampString(item.label, 160),
      status: normalizeChecklistStatus(item.status),
      note: clampString(item.note, 300),
    }));

  const cleanParts: PartItem[] = draft.partsUsed
    .slice(0, VALIDATION_LIMITS.maxPartsItems)
    .filter((p) => p.name.trim().length > 0)
    .map((p) => ({
      name: clampString(p.name, 160),
      qty: clampString(p.qty || '1', 20) || '1',
      unit: clampString(p.unit || 'pcs', 30),
      remark: clampString(p.remark, 200),
    }));

  const cleanNextDate = clampString(draft.nextServiceDate, 10);

  return {
    ownerId,
    reportNumber:
      cleanReportNum.length >= 3 ? cleanReportNum : generateReportNumber(draft.technicianName),
    serviceDate: sanitizeDateString(draft.serviceDate, todayISO()),
    serviceType: SERVICE_TYPES.includes(draft.serviceType) ? draft.serviceType : 'Preventive Maintenance',
    status: (['Draft', 'Requires Follow-up', 'Completed'] as ReportStatus[]).includes(draft.status)
      ? draft.status
      : 'Draft',
    clientId: /^[a-zA-Z0-9_-]{1,128}$/.test(clampString(draft.clientId, 128))
      ? clampString(draft.clientId, 128)
      : '',
    clientName: (clampString(draft.clientName, 160) || 'UNNAMED CLIENT').toUpperCase(),
    siteAddress: clampString(draft.siteAddress, 400),
    contactPerson: clampString(draft.contactPerson, 120),
    contactPhone: sanitizeTenDigitPhone(draft.contactPhone),
    technicianName: clampString(draft.technicianName, 120) || 'Field Service Engineer',
    equipmentCategory: EQUIPMENT_CATEGORIES.includes(draft.equipmentCategory)
      ? draft.equipmentCategory
      : 'VRV / VRF System',
    equipmentBrand: clampString(draft.equipmentBrand, 100),
    equipmentModel: clampString(draft.equipmentModel, 100),
    serialNumber: clampString(draft.serialNumber, 100),
    capacity: clampString(draft.capacity, 60),
    refrigerantType: clampString(draft.refrigerantType, 40),
    unitLocation: clampString(draft.unitLocation, 160),
    readings: {
      supplyAirTemp: sanitizeNumericString(draft.readings.supplyAirTemp),
      returnAirTemp: sanitizeNumericString(draft.readings.returnAirTemp),
      suctionPressure: isChilledWaterReport(draft)
        ? ''
        : sanitizeNumericString(draft.readings.suctionPressure),
      dischargePressure: isChilledWaterReport(draft)
        ? ''
        : sanitizeNumericString(draft.readings.dischargePressure),
      compressorAmps: isChilledWaterReport(draft)
        ? ''
        : sanitizeNumericString(draft.readings.compressorAmpsR || draft.readings.compressorAmps),
      compressorAmpsR: isChilledWaterReport(draft)
        ? ''
        : sanitizeNumericString(draft.readings.compressorAmpsR),
      compressorAmpsY: isChilledWaterReport(draft)
        ? ''
        : sanitizeNumericString(draft.readings.compressorAmpsY),
      compressorAmpsB: isChilledWaterReport(draft)
        ? ''
        : sanitizeNumericString(draft.readings.compressorAmpsB),
      voltage: sanitizeNumericString(draft.readings.voltageR || draft.readings.voltage),
      voltageR: sanitizeNumericString(draft.readings.voltageR),
      voltageY: sanitizeNumericString(draft.readings.voltageY),
      voltageB: sanitizeNumericString(draft.readings.voltageB),
      blowerMotorAmpsR: sanitizeNumericString(draft.readings.blowerMotorAmpsR),
      blowerMotorAmpsY: sanitizeNumericString(draft.readings.blowerMotorAmpsY),
      blowerMotorAmpsB: sanitizeNumericString(draft.readings.blowerMotorAmpsB),
      ambientTemp: sanitizeNumericString(draft.readings.ambientTemp),
      refrigerantAdded: '',
      inletWaterTemp: isChilledWaterReport(draft)
        ? sanitizeNumericString(draft.readings.inletWaterTemp)
        : '',
      outletWaterTemp: isChilledWaterReport(draft)
        ? sanitizeNumericString(draft.readings.outletWaterTemp)
        : '',
      setpointTemp: sanitizeNumericString(draft.readings.setpointTemp),
    },
    checklist: cleanChecklist,
    partsUsed: cleanParts,
    faultSummary: clampString(draft.faultSummary, 2000),
    workPerformed: clampString(draft.workPerformed, 3000),
    recommendations: clampString(draft.recommendations, 2000),
    nextServiceDate: VALIDATION_LIMITS.datePattern.test(cleanNextDate) ? cleanNextDate : '',
    technicianSignature: (draft.technicianSignature ?? '').slice(0, VALIDATION_LIMITS.maxSignatureChars),
    clientSignature: (draft.clientSignature ?? '').slice(0, VALIDATION_LIMITS.maxSignatureChars),
    clientSignerName: clampString(draft.clientSignerName || draft.contactPerson, 120),
  };
}

export function sanitizeClientPayload(draft: ClientSiteDraft, ownerId: string) {
  return {
    ownerId,
    companyName: clampString(draft.companyName, 160).toUpperCase(),
    siteName: clampString(draft.siteName, 160),
    address: clampString(draft.address, 400),
    contactPerson: clampString(draft.contactPerson, 120),
    contactPhone: sanitizeTenDigitPhone(draft.contactPhone),
    contactEmail: clampString(draft.contactEmail, 254),
    amcStatus: AMC_STATUSES.includes(draft.amcStatus) ? draft.amcStatus : 'Active AMC',
    primaryEquipment: clampString(draft.primaryEquipment, 200),
  };
}

export function sanitizePhotoPayload(
  photo: ReportPhotoDraft,
  ownerId: string,
  reportId: string
) {
  const cleanLat = clampString(photo.latitude, 24);
  const cleanLng = clampString(photo.longitude, 24);
  const cleanAcc = clampString(photo.accuracyMeters, 16);
  const cleanCaptured = clampString(photo.capturedAt, 40) || new Date().toISOString();

  return {
    ownerId,
    reportId,
    caption: clampString(photo.caption, 200),
    dataUrl: photo.dataUrl.slice(0, VALIDATION_LIMITS.maxPhotoDataUrlChars),
    latitude: VALIDATION_LIMITS.coordinatePattern.test(cleanLat) ? cleanLat : '',
    longitude: VALIDATION_LIMITS.coordinatePattern.test(cleanLng) ? cleanLng : '',
    accuracyMeters: /^[0-9]+(\.[0-9]+)?$/.test(cleanAcc) ? cleanAcc : '',
    capturedAt: cleanCaptured.length >= 10 ? cleanCaptured : new Date().toISOString(),
  };
}

export function formatCoordsLabel(lat: string, lng: string, accuracy?: string): string {
  if (!lat || !lng) return 'GPS unavailable';
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (Number.isNaN(latNum) || Number.isNaN(lngNum)) return `${lat}, ${lng}`;
  const base = `${latNum.toFixed(6)}, ${lngNum.toFixed(6)}`;
  return accuracy ? `${base} (±${Math.round(Number(accuracy))} m)` : base;
}

export function normalizeVoiceMemoMimeType(rawMime: string | undefined): VoiceMemoMimeType {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-m4a' || base === 'audio/aac' || base === 'video/mp4') {
    return 'audio/mp4';
  }
  if (base === 'audio/mp3') {
    return 'audio/mpeg';
  }
  if (base === 'audio/x-wav' || base === 'audio/wave') {
    return 'audio/wav';
  }
  if (ALLOWED_VOICE_MEMO_MIMES.includes(base as VoiceMemoMimeType)) {
    return base as VoiceMemoMimeType;
  }
  return 'audio/webm';
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function toUint8Array(raw: unknown): Uint8Array {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  if (Array.isArray(raw)) {
    return new Uint8Array(raw.map((n) => Number(n) || 0));
  }
  return new Uint8Array(0);
}

export function sanitizeVoiceMemoPayload(
  memo: ReportVoiceMemoDraft,
  ownerId: string,
  reportId: string
) {
  const bytes = toUint8Array(memo.audioBytes);
  const clippedBytes =
    bytes.byteLength > VALIDATION_LIMITS.maxVoiceMemoBytes
      ? bytes.slice(0, VALIDATION_LIMITS.maxVoiceMemoBytes)
      : bytes;
  const cleanRecordedAt = clampString(memo.recordedAt, 40) || new Date().toISOString();
  const cleanDuration = Math.min(
    65,
    Math.max(1, Math.round(Number.isFinite(memo.durationSec) ? memo.durationSec : 1))
  );

  return {
    ownerId,
    reportId,
    title: clampString(memo.title, 160),
    mimeType: normalizeVoiceMemoMimeType(memo.mimeType),
    audioBlob: Bytes.fromUint8Array(clippedBytes),
    durationSec: cleanDuration,
    sizeBytes: clippedBytes.byteLength,
    recordedAt: cleanRecordedAt.length >= 10 ? cleanRecordedAt : new Date().toISOString(),
  };
}

