import { type Timestamp } from 'firebase/firestore';
import {
  sanitizeTenDigitPhone,
  todayISO,
  VALIDATION_LIMITS,
  type ClientSite,
} from './hvac';

export type DeliveryChallanType =
  | 'Equipment Delivery'
  | 'Spare Parts Dispatch'
  | 'Returnable Gate Pass'
  | 'Material Transfer'
  | 'Warranty Replacement';

export type DeliveryChallanStatus = 'Draft' | 'Dispatched' | 'Delivered';

export interface DeliveryChallanItem {
  description: string;
  modelOrCode: string;
  serialOrBatch: string;
  qty: string;
  unit: string;
  remarks: string;
}

export interface DeliveryChallan {
  id: string;
  ownerId: string;
  challanNumber: string;
  challanDate: string;
  challanType: DeliveryChallanType;
  status: DeliveryChallanStatus;
  referencePoNumber: string;
  clientId: string;
  clientName: string;
  deliveryAddress: string;
  contactPerson: string;
  contactPhone: string;
  dispatchedBy: string;
  vehicleNumber: string;
  transporterName: string;
  items: DeliveryChallanItem[];
  specialInstructions: string;
  dispatcherSignature: string;
  receiverSignature: string;
  receiverName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type DeliveryChallanDraft = Omit<
  DeliveryChallan,
  'id' | 'ownerId' | 'createdAt' | 'updatedAt'
>;

export const DELIVERY_CHALLAN_TYPES: DeliveryChallanType[] = [
  'Equipment Delivery',
  'Spare Parts Dispatch',
  'Returnable Gate Pass',
  'Material Transfer',
  'Warranty Replacement',
];

export const DELIVERY_CHALLAN_STATUSES: DeliveryChallanStatus[] = [
  'Draft',
  'Dispatched',
  'Delivered',
];

export const CHALLAN_UNIT_OPTIONS = [
  'Nos',
  'Set',
  'Pcs',
  'Unit',
  'Cyl',
  'Kg',
  'Mtr',
  'Roll',
  'Box',
  'Lot',
];

export const CHALLAN_QUICK_ITEMS: Omit<DeliveryChallanItem, 'serialOrBatch' | 'remarks'>[] = [
  { description: 'HVAC Indoor Unit (IDU)', modelOrCode: '', qty: '1', unit: 'Nos' },
  { description: 'HVAC Outdoor Unit (ODU)', modelOrCode: '', qty: '1', unit: 'Nos' },
  { description: 'Insulated Copper Piping Roll', modelOrCode: '', qty: '1', unit: 'Roll' },
  { description: 'Refrigerant Gas Cylinder (R-410A / R-32)', modelOrCode: '', qty: '1', unit: 'Cyl' },
  { description: 'Replacement Compressor Assembly', modelOrCode: '', qty: '1', unit: 'Nos' },
  { description: 'Inverter PCB / Control Board', modelOrCode: '', qty: '1', unit: 'Pcs' },
  { description: 'Blower Motor / Condenser Fan Motor', modelOrCode: '', qty: '1', unit: 'Nos' },
  { description: 'Washable Return Air Filter Set', modelOrCode: '', qty: '1', unit: 'Set' },
];

export const CHALLAN_SERIES_START = 1001;
export const CHALLAN_MAX_ITEMS = 30;

export function getNextSequentialChallanNumber(
  challans: Pick<DeliveryChallan, 'challanNumber'>[] = []
): string {
  const pattern = /^DC-(\d+)$/i;
  let maxNum = CHALLAN_SERIES_START - 1;
  for (const ch of challans) {
    const match = pattern.exec((ch.challanNumber || '').trim());
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed >= CHALLAN_SERIES_START && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `DC-${maxNum + 1}`;
}

export function createEmptyChallanItem(): DeliveryChallanItem {
  return {
    description: '',
    modelOrCode: '',
    serialOrBatch: '',
    qty: '1',
    unit: 'Nos',
    remarks: '',
  };
}

export function createEmptyChallanDraft(
  dispatchedBy: string,
  challanType: DeliveryChallanType = 'Equipment Delivery',
  nextChallanNumber?: string,
  client?: ClientSite
): DeliveryChallanDraft {
  return {
    challanNumber: nextChallanNumber || `DC-${CHALLAN_SERIES_START}`,
    challanDate: todayISO(),
    challanType,
    status: 'Draft',
    referencePoNumber: '',
    clientId: client?.id ?? '',
    clientName: client?.companyName ?? '',
    deliveryAddress: client
      ? [client.siteName, client.address].filter(Boolean).join(' — ')
      : '',
    contactPerson: client?.contactPerson ?? '',
    contactPhone: client?.contactPhone ?? '',
    dispatchedBy: dispatchedBy || 'Service Engineer',
    vehicleNumber: '',
    transporterName: '',
    items: [createEmptyChallanItem()],
    specialInstructions:
      challanType === 'Returnable Gate Pass'
        ? 'Material dispatched on returnable basis. Please verify item serial numbers and return after servicing/testing.'
        : 'Please inspect all HVAC units and spare parts upon delivery and acknowledge receipt below.',
    dispatcherSignature: '',
    receiverSignature: '',
    receiverName: client?.contactPerson ?? '',
  };
}

function clamp(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

export function sanitizeChallanPayload(draft: DeliveryChallanDraft, ownerId: string) {
  const cleanNumber =
    clamp(draft.challanNumber, VALIDATION_LIMITS.reportNumberMax).replace(/[^A-Za-z0-9-]/g, '') ||
    `DC-${CHALLAN_SERIES_START}`;

  const cleanDate = clamp(draft.challanDate, 10);
  const cleanItems: DeliveryChallanItem[] = draft.items
    .slice(0, CHALLAN_MAX_ITEMS)
    .filter((item) => item.description.trim().length > 0)
    .map((item) => ({
      description: clamp(item.description, 200),
      modelOrCode: clamp(item.modelOrCode, 100),
      serialOrBatch: clamp(item.serialOrBatch, 100),
      qty: clamp(item.qty || '1', 20) || '1',
      unit: clamp(item.unit || 'Nos', 30),
      remarks: clamp(item.remarks, 200),
    }));

  return {
    ownerId,
    challanNumber: cleanNumber.length >= 3 ? cleanNumber : `DC-${CHALLAN_SERIES_START}`,
    challanDate: VALIDATION_LIMITS.datePattern.test(cleanDate) ? cleanDate : todayISO(),
    challanType: DELIVERY_CHALLAN_TYPES.includes(draft.challanType)
      ? draft.challanType
      : 'Equipment Delivery',
    status: DELIVERY_CHALLAN_STATUSES.includes(draft.status) ? draft.status : 'Draft',
    referencePoNumber: clamp(draft.referencePoNumber, 80),
    clientId: /^[a-zA-Z0-9_-]{1,128}$/.test(clamp(draft.clientId, 128))
      ? clamp(draft.clientId, 128)
      : '',
    clientName: (clamp(draft.clientName, 160) || 'UNNAMED CLIENT').toUpperCase(),
    deliveryAddress: clamp(draft.deliveryAddress, 400),
    contactPerson: clamp(draft.contactPerson, 120),
    contactPhone: sanitizeTenDigitPhone(draft.contactPhone),
    dispatchedBy: clamp(draft.dispatchedBy, 120) || 'Service Engineer',
    vehicleNumber: clamp(draft.vehicleNumber, 40).toUpperCase(),
    transporterName: clamp(draft.transporterName, 120),
    items: cleanItems,
    specialInstructions: clamp(draft.specialInstructions, 2000),
    dispatcherSignature: (draft.dispatcherSignature ?? '').slice(
      0,
      VALIDATION_LIMITS.maxSignatureChars
    ),
    receiverSignature: (draft.receiverSignature ?? '').slice(
      0,
      VALIDATION_LIMITS.maxSignatureChars
    ),
    receiverName: clamp(draft.receiverName || draft.contactPerson, 120),
  };
}
