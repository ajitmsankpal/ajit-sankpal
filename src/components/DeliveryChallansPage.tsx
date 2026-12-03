import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileDown,
  Files,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Truck,
  Wrench,
} from 'lucide-react';
import { BrandEmblem } from './BrandMark';
import { SignatureDisplay, SignaturePad } from './SignaturePad';
import { PhonebookContactButton, type SavedQuickContact } from './PhonebookContactButton';
import {
  downloadDeliveryChallanPdf,
  printDeliveryChallanPdf,
} from '../utils/exportChallanPdf';
import {
  CHALLAN_MAX_ITEMS,
  CHALLAN_QUICK_ITEMS,
  CHALLAN_UNIT_OPTIONS,
  createEmptyChallanDraft,
  createEmptyChallanItem,
  DELIVERY_CHALLAN_STATUSES,
  DELIVERY_CHALLAN_TYPES,
  getNextSequentialChallanNumber,
  type DeliveryChallan,
  type DeliveryChallanDraft,
  type DeliveryChallanItem,
  type DeliveryChallanStatus,
  type DeliveryChallanType,
} from '../types/challan';
import { VALIDATION_LIMITS, type ClientSite, type ServiceReport } from '../types/hvac';

interface DeliveryChallansPageProps {
  challans: DeliveryChallan[];
  clients: ClientSite[];
  reports: ServiceReport[];
  loading: boolean;
  defaultDispatcherName: string;
  isOnline?: boolean;
  onSaveChallan: (
    draft: DeliveryChallanDraft,
    targetStatus: DeliveryChallanStatus,
    editingId: string | null
  ) => Promise<DeliveryChallan>;
  onDeleteChallan: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD] focus:ring-1 focus:ring-[#0B5CAD] placeholder:text-slate-400';
const LABEL_CLASS = 'block text-xs font-medium text-slate-700 mb-1.5';

function formatChallanStatusClass(status: DeliveryChallanStatus): string {
  switch (status) {
    case 'Delivered':
      return 'text-emerald-700 font-semibold';
    case 'Dispatched':
      return 'text-[#0B5CAD] font-semibold';
    default:
      return 'text-slate-600 font-medium';
  }
}

export const DeliveryChallansPage: React.FC<DeliveryChallansPageProps> = ({
  challans,
  clients,
  reports,
  loading,
  defaultDispatcherName,
  onSaveChallan,
  onDeleteChallan,
  onNotify,
}) => {
  const [mode, setMode] = useState<'list' | 'form' | 'view'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DeliveryChallanDraft | null>(null);
  const [selectedClientKey, setSelectedClientKey] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [phonePopupMessage, setPhonePopupMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // List filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | DeliveryChallanStatus>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | DeliveryChallanType>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const viewingChallan = useMemo(
    () => challans.find((c) => c.id === viewingId) ?? null,
    [challans, viewingId]
  );

  const metrics = useMemo(() => {
    const total = challans.length;
    const dispatched = challans.filter((c) => c.status === 'Dispatched').length;
    const delivered = challans.filter((c) => c.status === 'Delivered').length;
    const drafts = challans.filter((c) => c.status === 'Draft').length;
    return { total, dispatched, delivered, drafts };
  }, [challans]);

  const filteredChallans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return challans.filter((ch) => {
      if (statusFilter !== 'All' && ch.status !== statusFilter) return false;
      if (typeFilter !== 'All' && ch.challanType !== typeFilter) return false;
      if (!q) return true;
      return (
        ch.challanNumber.toLowerCase().includes(q) ||
        ch.clientName.toLowerCase().includes(q) ||
        ch.deliveryAddress.toLowerCase().includes(q) ||
        ch.referencePoNumber.toLowerCase().includes(q) ||
        ch.vehicleNumber.toLowerCase().includes(q) ||
        ch.dispatchedBy.toLowerCase().includes(q) ||
        ch.items.some(
          (it) =>
            it.description.toLowerCase().includes(q) ||
            it.modelOrCode.toLowerCase().includes(q) ||
            it.serialOrBatch.toLowerCase().includes(q)
        )
      );
    });
  }, [challans, searchQuery, statusFilter, typeFilter]);

  const savedQuickContacts = useMemo<SavedQuickContact[]>(() => {
    const list: SavedQuickContact[] = [];
    for (const c of clients) {
      if (c.contactPhone) {
        list.push({
          name: c.contactPerson || c.companyName,
          phone: c.contactPhone,
          subtitle: c.companyName,
        });
      }
    }
    for (const rep of reports) {
      if (rep.contactPhone) {
        list.push({
          name: rep.contactPerson || rep.clientName,
          phone: rep.contactPhone,
          subtitle: rep.clientName,
        });
      }
    }
    return list;
  }, [clients, reports]);

  const clientOptions = useMemo(() => {
    const norm = (val: string) => val.trim().toLowerCase().replace(/\s+/g, ' ');
    const seen = new Set<string>();
    const list: {
      key: string;
      clientId: string;
      companyName: string;
      address: string;
      contactPerson: string;
      contactPhone: string;
      label: string;
    }[] = [];

    for (const c of clients) {
      const fullAddr = [c.siteName, c.address].filter(Boolean).join(' — ');
      const dedupe = `${norm(c.companyName)}||${norm(fullAddr)}`;
      seen.add(dedupe);
      list.push({
        key: `client:${c.id}`,
        clientId: c.id,
        companyName: c.companyName,
        address: fullAddr,
        contactPerson: c.contactPerson,
        contactPhone: c.contactPhone,
        label: fullAddr ? `${c.companyName} — ${fullAddr}` : c.companyName,
      });
    }

    for (const rep of reports) {
      const comp = rep.clientName.trim();
      const addr = rep.siteAddress.trim();
      if (!comp) continue;
      const dedupe = `${norm(comp)}||${norm(addr)}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      list.push({
        key: `rep:${rep.id}`,
        clientId: '',
        companyName: comp,
        address: addr,
        contactPerson: rep.contactPerson || '',
        contactPhone: rep.contactPhone || '',
        label: addr ? `${comp} — ${addr}` : comp,
      });
    }

    list.sort((a, b) => a.label.localeCompare(b.label));
    return list;
  }, [clients, reports]);

  const openNewChallan = (type: DeliveryChallanType = 'Equipment Delivery') => {
    const nextNum = getNextSequentialChallanNumber(challans);
    setEditingId(null);
    setSelectedClientKey('');
    setFormError(null);
    setDraft(createEmptyChallanDraft(defaultDispatcherName, type, nextNum));
    setMode('form');
  };

  const openEditChallan = (challan: DeliveryChallan) => {
    const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = challan;
    setEditingId(challan.id);
    setSelectedClientKey(challan.clientId ? `client:${challan.clientId}` : '');
    setFormError(null);
    setDraft({
      ...rest,
      items: rest.items.length > 0 ? rest.items : [createEmptyChallanItem()],
    });
    setMode('form');
  };

  const openDuplicateChallan = (challan: DeliveryChallan) => {
    const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = challan;
    const nextNum = getNextSequentialChallanNumber(challans);
    setEditingId(null);
    setSelectedClientKey(challan.clientId ? `client:${challan.clientId}` : '');
    setFormError(null);
    setDraft({
      ...rest,
      challanNumber: nextNum,
      status: 'Draft',
      dispatcherSignature: '',
      receiverSignature: '',
      items: rest.items.length > 0 ? rest.items : [createEmptyChallanItem()],
    });
    setMode('form');
    onNotify(`Duplicated into new delivery challan ${nextNum}.`);
  };

  const updateField = <K extends keyof DeliveryChallanDraft>(
    key: K,
    value: DeliveryChallanDraft[K]
  ) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
    if (formError) setFormError(null);
  };

  const handleSelectClient = (key: string) => {
    setSelectedClientKey(key);
    if (!key) {
      updateField('clientId', '');
      return;
    }
    const found = clientOptions.find((o) => o.key === key);
    if (!found) return;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            clientId: found.clientId,
            clientName: found.companyName.toUpperCase(),
            deliveryAddress: found.address,
            contactPerson: found.contactPerson || prev.contactPerson,
            contactPhone: (found.contactPhone || prev.contactPhone).replace(/\D/g, '').slice(0, 10),
            receiverName: found.contactPerson || prev.receiverName,
          }
        : prev
    );
  };

  const updateItem = (idx: number, patch: Partial<DeliveryChallanItem>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
      return { ...prev, items: next };
    });
  };

  const addEmptyItemRow = () => {
    setDraft((prev) => {
      if (!prev || prev.items.length >= CHALLAN_MAX_ITEMS) return prev;
      return { ...prev, items: [...prev.items, createEmptyChallanItem()] };
    });
  };

  const addQuickItem = (preset: (typeof CHALLAN_QUICK_ITEMS)[number]) => {
    setDraft((prev) => {
      if (!prev || prev.items.length >= CHALLAN_MAX_ITEMS) return prev;
      const newItem: DeliveryChallanItem = {
        description: preset.description,
        modelOrCode: preset.modelOrCode,
        serialOrBatch: '',
        qty: preset.qty,
        unit: preset.unit,
        remarks: '',
      };
      // Replace single blank starter row if present
      if (prev.items.length === 1 && !prev.items[0].description.trim()) {
        return { ...prev, items: [newItem] };
      }
      return { ...prev, items: [...prev.items, newItem] };
    });
  };

  const removeItemRow = (idx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = prev.items.filter((_, i) => i !== idx);
      return { ...prev, items: next.length > 0 ? next : [createEmptyChallanItem()] };
    });
  };

  const handleSubmitChallan = async (targetStatus: DeliveryChallanStatus) => {
    if (!draft) return;
    if (!draft.clientName.trim()) {
      setFormError('Client / Consignee Name is required before saving the delivery challan.');
      return;
    }
    if (!draft.dispatchedBy.trim()) {
      setFormError('Dispatched By (Engineer / Staff Name) is required.');
      return;
    }
    if (
      !VALIDATION_LIMITS.reportNumberPattern.test(draft.challanNumber.trim()) ||
      draft.challanNumber.trim().length < 3
    ) {
      setFormError('Challan Number must be at least 3 alphanumeric or hyphen characters (e.g. DC-1001).');
      return;
    }
    if (!VALIDATION_LIMITS.datePattern.test(draft.challanDate.trim())) {
      setFormError('Please enter a valid Challan Date (YYYY-MM-DD).');
      return;
    }
    const cleanPhone = draft.contactPhone.replace(/\D/g, '');
    if (cleanPhone.length > 0 && cleanPhone.length !== 10) {
      setPhonePopupMessage(
        `Enter correct number. Contact number must be exactly 10 digits (currently ${cleanPhone.length} ${cleanPhone.length === 1 ? 'digit' : 'digits'}).`
      );
      return;
    }
    const nonEmptyItems = draft.items.filter((it) => it.description.trim().length > 0);
    if (nonEmptyItems.length === 0) {
      setFormError('Add at least one material or equipment line item to the delivery challan.');
      return;
    }

    // Trigger PDF auto-download inside active click gesture when finalizing / delivering
    let downloadedFileName: string | null = null;
    if (targetStatus === 'Delivered' || targetStatus === 'Dispatched') {
      try {
        downloadedFileName = downloadDeliveryChallanPdf({
          ...draft,
          status: targetStatus,
          items: nonEmptyItems,
        });
      } catch {
        downloadedFileName = null;
      }
    }

    setSaving(true);
    setFormError(null);
    try {
      const saved = await onSaveChallan(
        { ...draft, status: targetStatus, items: nonEmptyItems },
        targetStatus,
        editingId
      );
      setViewingId(saved.id);
      setEditingId(null);
      setDraft(null);
      setMode('view');
      if (downloadedFileName) {
        onNotify(`Delivery Challan ${saved.challanNumber} saved & downloaded (${downloadedFileName}).`);
      } else {
        onNotify(`Delivery Challan ${saved.challanNumber} saved as ${targetStatus}.`);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save delivery challan.');
    } finally {
      setSaving(false);
    }
  };

  // =========================================================================
  // VIEW 1: OFFICIAL A4 DELIVERY CHALLAN VIEW / PRINT
  // =========================================================================
  if (mode === 'view' && viewingChallan) {
    const totalQty = viewingChallan.items.reduce((sum, it) => {
      const n = parseFloat(it.qty);
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0);

    return (
      <div className="space-y-6">
        {/* Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              All Delivery Challans
            </button>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums truncate">
              {viewingChallan.challanNumber}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEditChallan(viewingChallan)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Challan
            </button>
            <button
              type="button"
              onClick={() => openDuplicateChallan(viewingChallan)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Files className="w-3.5 h-3.5" />
              Duplicate
            </button>
            <button
              type="button"
              onClick={() => printDeliveryChallanPdf(viewingChallan)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print PDF
            </button>
            <button
              type="button"
              onClick={() => {
                const fileName = downloadDeliveryChallanPdf(viewingChallan);
                onNotify(`Downloaded ${fileName} to Downloads folder.`);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF
            </button>
          </div>
        </div>

        {/* Official A4 Delivery Challan Sheet */}
        <article className="print-sheet mx-auto max-w-[794px] min-h-[1040px] bg-[#ecf8fa] border border-slate-200 rounded-xl px-6 py-6 sm:px-8 sm:py-7 text-slate-900 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            {/* Letterhead */}
            <header className="flex items-start justify-between gap-4 pb-3.5 border-b border-slate-300">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandEmblem className="w-9 h-9 shrink-0" />
                <div className="min-w-0">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-tight">
                    GROMOS INDIA
                  </h1>
                  <p className="text-[11px] text-slate-600 leading-tight mt-0.5">
                    Enhanced Air Conditioning
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                  DELIVERY CHALLAN
                </p>
                <p className="font-mono text-sm font-semibold text-[#0B5CAD] tabular-nums mt-0.5">
                  {viewingChallan.challanNumber}
                </p>
                <div className="flex justify-end items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  <span>{viewingChallan.challanDate}</span>
                  {viewingChallan.status !== 'Draft' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className={`font-sans ${formatChallanStatusClass(viewingChallan.status)}`}>
                        {viewingChallan.status}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </header>

            {/* Consignee & Dispatch Details */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-1">
                <h2 className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Deliver To (Consignee)
                </h2>
                <p className="text-xs font-bold text-slate-900">{viewingChallan.clientName}</p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  {viewingChallan.deliveryAddress || 'No delivery address provided'}
                </p>
                <div className="pt-1 text-[10.5px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                  <span>
                    <span className="text-slate-400">Attn: </span>
                    {viewingChallan.contactPerson || '—'}
                  </span>
                  <span>
                    <span className="text-slate-400">Ph: </span>
                    <span className="font-mono tabular-nums">
                      {viewingChallan.contactPhone || '—'}
                    </span>
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-1.5">
                <h2 className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Dispatch &amp; Transport Details
                </h2>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <div>
                    <dt className="text-[10px] text-slate-400">Challan Type</dt>
                    <dd className="font-semibold text-slate-900 truncate">
                      {viewingChallan.challanType}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-slate-400">PO / Report Ref</dt>
                    <dd className="font-mono font-semibold text-slate-900 truncate">
                      {viewingChallan.referencePoNumber || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-slate-400">Dispatched By</dt>
                    <dd className="font-semibold text-slate-900 truncate">
                      {viewingChallan.dispatchedBy}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-slate-400">Vehicle No.</dt>
                    <dd className="font-mono font-semibold text-slate-900 truncate">
                      {viewingChallan.vehicleNumber || '—'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[10px] text-slate-400">Transporter / Mode</dt>
                    <dd className="font-semibold text-slate-900 truncate">
                      {viewingChallan.transporterName || 'Company / Direct'}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* Dispatched Line Items */}
            <section className="space-y-2">
              <div className="flex items-center justify-between border-b border-slate-300/80 pb-1">
                <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-800">
                  Dispatched Materials &amp; Equipment
                </h2>
                <span className="text-[10.5px] font-mono text-slate-600 tabular-nums">
                  {viewingChallan.items.length} item{viewingChallan.items.length === 1 ? '' : 's'} ·
                  Total Qty: {totalQty || viewingChallan.items.length}
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                      <th className="py-2 px-2.5 text-center w-8">#</th>
                      <th className="py-2 px-2.5">Description of Goods</th>
                      <th className="py-2 px-2.5">Model / Code</th>
                      <th className="py-2 px-2.5">Serial / Batch</th>
                      <th className="py-2 px-2.5 text-center">Qty</th>
                      <th className="py-2 px-2.5 text-center">Unit</th>
                      <th className="py-2 px-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewingChallan.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-2.5 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-900">
                          {item.description}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-700">
                          {item.modelOrCode || '—'}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-slate-700">
                          {item.serialOrBatch || '—'}
                        </td>
                        <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-900">
                          {item.qty}
                        </td>
                        <td className="py-2 px-2.5 text-center text-slate-600">{item.unit}</td>
                        <td className="py-2 px-2.5 text-slate-600">{item.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Delivery Instructions */}
            {viewingChallan.specialInstructions.trim() && (
              <section className="space-y-1.5">
                <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300/80 pb-1">
                  Delivery Instructions &amp; Remarks
                </h2>
                <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-[11px] text-slate-700 whitespace-pre-wrap">
                  {viewingChallan.specialInstructions}
                </div>
              </section>
            )}
          </div>

          {/* Signatures & Footer */}
          <div className="space-y-4 pt-4">
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Dispatched By (For GROMOS INDIA)
                </p>
                <div className="h-16 flex items-center justify-center border-b border-slate-200 overflow-hidden">
                  <SignatureDisplay
                    value={viewingChallan.dispatcherSignature}
                    alt="Dispatched by signature"
                    placeholder="Authorized Signature"
                    svgClassName="w-full h-14"
                  />
                </div>
                <p className="text-xs font-semibold text-slate-900">{viewingChallan.dispatchedBy}</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Received in Good Condition (Customer)
                </p>
                <div className="h-16 flex items-center justify-center border-b border-slate-200 overflow-hidden">
                  <SignatureDisplay
                    value={viewingChallan.receiverSignature}
                    alt="Receiver acknowledgement signature"
                    placeholder="Receiver Signature & Stamp"
                    svgClassName="w-full h-14"
                  />
                </div>
                <p className="text-xs font-semibold text-slate-900">
                  {viewingChallan.receiverName || viewingChallan.contactPerson || 'Customer Representative'}
                </p>
              </div>
            </section>

            <footer className="pt-2 border-t border-slate-300/80 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>
                GROMOS INDIA · Enhanced Air Conditioning · Official Delivery Challan (Not a Tax Invoice)
              </span>
              <span className="font-mono">{viewingChallan.challanNumber}</span>
            </footer>
          </div>
        </article>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: CREATE / EDIT DELIVERY CHALLAN FORM
  // =========================================================================
  if (mode === 'form' && draft) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {editingId
                ? `Editing Delivery Challan ${draft.challanNumber}`
                : 'Create New Delivery Challan'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Record HVAC equipment dispatch, spare parts issue, returnable gate pass, and customer handover acknowledgement.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setMode('list');
              setEditingId(null);
              setDraft(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Challans
          </button>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmitChallan(draft.status);
          }}
          className="space-y-6"
        >
          {/* Section 01: Challan Header & Consignee */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                01. Challan Header &amp; Customer / Consignee Details
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign challan type, reference PO or service report number, and delivery destination.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className={LABEL_CLASS} htmlFor="dc-number">
                  Challan Number *
                </label>
                <input
                  id="dc-number"
                  type="text"
                  value={draft.challanNumber}
                  onChange={(e) => updateField('challanNumber', e.target.value.toUpperCase())}
                  maxLength={40}
                  placeholder="e.g. DC-1001"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  required
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="dc-date">
                  Challan Date *
                </label>
                <input
                  id="dc-date"
                  type="date"
                  value={draft.challanDate}
                  onChange={(e) => updateField('challanDate', e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                  required
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="dc-type">
                  Challan Type
                </label>
                <select
                  id="dc-type"
                  value={draft.challanType}
                  onChange={(e) => updateField('challanType', e.target.value as DeliveryChallanType)}
                  className={INPUT_CLASS}
                >
                  {DELIVERY_CHALLAN_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="dc-ref">
                  PO / Service Report Ref
                </label>
                <input
                  id="dc-ref"
                  type="text"
                  value={draft.referencePoNumber}
                  onChange={(e) => updateField('referencePoNumber', e.target.value)}
                  maxLength={80}
                  placeholder="e.g. PO-2026-08 / AS-1004"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
            </div>

            <div className="pt-1 space-y-2.5">
              <label className={LABEL_CLASS} htmlFor="dc-client-select">
                CUSTOMER DETAILS
              </label>
              <select
                id="dc-client-select"
                value={selectedClientKey}
                onChange={(e) => handleSelectClient(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">
                  — Enter client &amp; delivery address below —
                </option>
                {clientOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS} htmlFor="dc-client-name">
                  Client / Consignee Name *
                </label>
                <input
                  id="dc-client-name"
                  type="text"
                  value={draft.clientName}
                  onChange={(e) => updateField('clientName', e.target.value.toUpperCase())}
                  maxLength={160}
                  placeholder="e.g. APEX HEALTHCARE TOWER"
                  className={`${INPUT_CLASS} uppercase`}
                  required
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="dc-contact-person">
                  Site Contact Person
                </label>
                <input
                  id="dc-contact-person"
                  type="text"
                  value={draft.contactPerson}
                  onChange={(e) => {
                    const name = e.target.value;
                    setDraft((prev) =>
                      prev
                        ? { ...prev, contactPerson: name, receiverName: prev.receiverName || name }
                        : prev
                    );
                  }}
                  maxLength={120}
                  placeholder="Receiver / Facility Manager Name"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="dc-address">
                  Delivery Address
                </label>
                <input
                  id="dc-address"
                  type="text"
                  value={draft.deliveryAddress}
                  onChange={(e) => updateField('deliveryAddress', e.target.value)}
                  maxLength={400}
                  placeholder="Full site delivery address"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="dc-phone">
                    Contact Mobile (10 Digits)
                  </label>
                  <PhonebookContactButton
                    savedContacts={savedQuickContacts}
                    onSelectContact={(digits, contactName) => {
                      updateField('contactPhone', digits);
                      if (contactName && !draft.contactPerson.trim()) {
                        updateField('contactPerson', contactName);
                      }
                    }}
                    onInvalidPhone={(msg) => setPhonePopupMessage(msg)}
                  />
                </div>
                <input
                  id="dc-phone"
                  type="tel"
                  inputMode="numeric"
                  value={draft.contactPhone}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    updateField('contactPhone', digits.slice(0, 12));
                  }}
                  onBlur={() => {
                    const digits = draft.contactPhone.replace(/\D/g, '');
                    if (digits.length > 0 && digits.length !== 10) {
                      setPhonePopupMessage(
                        `Enter correct number. Contact number must be exactly 10 digits (currently ${digits.length} ${digits.length === 1 ? 'digit' : 'digits'}).`
                      );
                    }
                  }}
                  placeholder="10-digit mobile number"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
            </div>
          </section>

          {/* Section 02: Dispatch & Transport */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                02. Dispatch &amp; Transport Details
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={LABEL_CLASS} htmlFor="dc-dispatched-by">
                  Dispatched By *
                </label>
                <input
                  id="dc-dispatched-by"
                  type="text"
                  value={draft.dispatchedBy}
                  onChange={(e) => updateField('dispatchedBy', e.target.value)}
                  maxLength={120}
                  placeholder="Engineer / Store Coordinator"
                  className={INPUT_CLASS}
                  required
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="dc-vehicle">
                  Vehicle Number
                </label>
                <input
                  id="dc-vehicle"
                  type="text"
                  value={draft.vehicleNumber}
                  onChange={(e) => updateField('vehicleNumber', e.target.value.toUpperCase())}
                  maxLength={40}
                  placeholder="e.g. MH-12-AB-4567"
                  className={`${INPUT_CLASS} font-mono uppercase`}
                />
              </div>

              <div>
                <label className={LABEL_CLASS} htmlFor="dc-transporter">
                  Transporter / Delivery Mode
                </label>
                <input
                  id="dc-transporter"
                  type="text"
                  value={draft.transporterName}
                  onChange={(e) => updateField('transporterName', e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Company Tempo / Hand Delivery / Courier"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* Section 03: Materials & Equipment Line Items */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  03. Materials &amp; Equipment Line Items
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  List all HVAC units, spare parts, copper piping, or refrigerant cylinders being dispatched.
                </p>
              </div>
              <button
                type="button"
                onClick={addEmptyItemRow}
                disabled={draft.items.length >= CHALLAN_MAX_ITEMS}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B5CAD] bg-blue-50/80 border border-blue-200 rounded-lg hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Item Row
              </button>
            </div>

            {/* Quick-add common HVAC dispatch items */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 mr-1">Quick Add:</span>
              {CHALLAN_QUICK_ITEMS.map((preset) => (
                <button
                  key={preset.description}
                  type="button"
                  onClick={() => addQuickItem(preset)}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:border-[#0B5CAD]/50 hover:text-[#0B5CAD] transition-colors cursor-pointer"
                >
                  + {preset.description}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {draft.items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3.5 bg-slate-50/70 border border-slate-200 rounded-lg items-end"
                >
                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      #{idx + 1} Description of Goods *
                    </label>
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => updateItem(idx, { description: e.target.value })}
                      maxLength={200}
                      placeholder="e.g. Daikin 5TR Ductable Indoor Unit"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Model / Part Code
                    </label>
                    <input
                      type="text"
                      value={item.modelOrCode}
                      onChange={(e) => updateItem(idx, { modelOrCode: e.target.value })}
                      maxLength={100}
                      placeholder="Model / SKU"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Serial / Batch No.
                    </label>
                    <input
                      type="text"
                      value={item.serialOrBatch}
                      onChange={(e) => updateItem(idx, { serialOrBatch: e.target.value })}
                      maxLength={100}
                      placeholder="S/N"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Qty *
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.qty}
                      onChange={(e) => updateItem(idx, { qty: e.target.value.slice(0, 20) })}
                      placeholder="1"
                      className={`${INPUT_CLASS} font-mono text-center`}
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Unit
                    </label>
                    <select
                      value={item.unit}
                      onChange={(e) => updateItem(idx, { unit: e.target.value })}
                      className={INPUT_CLASS}
                    >
                      {CHALLAN_UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2 flex items-end gap-1.5">
                    <div className="flex-1 min-w-0">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Remarks
                      </label>
                      <input
                        type="text"
                        value={item.remarks}
                        onChange={(e) => updateItem(idx, { remarks: e.target.value })}
                        maxLength={200}
                        placeholder="New / Returnable"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItemRow(idx)}
                      title="Remove line item"
                      aria-label={`Remove item ${idx + 1}`}
                      className="p-2 text-slate-400 hover:text-red-600 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 04: Instructions & Digital Handover Signatures */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                04. Delivery Instructions &amp; Digital Handover Signatures
              </h3>
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="dc-instructions">
                Special Instructions / Terms
              </label>
              <textarea
                id="dc-instructions"
                rows={3}
                value={draft.specialInstructions}
                onChange={(e) => updateField('specialInstructions', e.target.value)}
                maxLength={2000}
                placeholder="Delivery notes, gate pass instructions, warranty or returnable terms..."
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <SignaturePad
                label={`Dispatched By Signature (${draft.dispatchedBy || 'GROMOS INDIA'})`}
                value={draft.dispatcherSignature}
                onChange={(sig) => updateField('dispatcherSignature', sig)}
              />
              <div className="space-y-3">
                <SignaturePad
                  label="Customer / Receiver Acknowledgement Signature"
                  value={draft.receiverSignature}
                  onChange={(sig) => updateField('receiverSignature', sig)}
                />
                <div>
                  <label className={LABEL_CLASS} htmlFor="dc-receiver-name">
                    Receiver Full Name
                  </label>
                  <input
                    id="dc-receiver-name"
                    type="text"
                    value={draft.receiverName}
                    onChange={(e) => updateField('receiverName', e.target.value)}
                    maxLength={120}
                    placeholder="Same as Site Contact Person"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Form Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('list');
                setEditingId(null);
                setDraft(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const file = downloadDeliveryChallanPdf(draft);
                  onNotify(`Downloaded ${file} to Downloads folder.`);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100/70 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                Download PDF
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmitChallan('Draft')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmitChallan('Dispatched')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0B5CAD] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100/70 disabled:opacity-50 cursor-pointer"
              >
                <Truck className="w-4 h-4" />
                Save &amp; Dispatch
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmitChallan('Delivered')}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'Saving...' : 'Finalize & Mark Delivered'}
              </button>
            </div>
          </div>
        </form>

        {/* 10-digit Phone Validation Modal */}
        {phonePopupMessage && (
          <div
            role="alertdialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          >
            <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-sm w-full p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5 text-red-600" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900">Enter Correct Number</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{phonePopupMessage}</p>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setPhonePopupMessage(null);
                    document.getElementById('dc-phone')?.focus();
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: DELIVERY CHALLANS LEDGER PAGE (DEFAULT)
  // =========================================================================
  const quickOptions: {
    type: DeliveryChallanType;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      type: 'Equipment Delivery',
      title: 'Equipment Delivery',
      subtitle: 'IDU, ODU, VRV, Chiller or AHU dispatch',
      icon: Truck,
    },
    {
      type: 'Spare Parts Dispatch',
      title: 'Spare Parts Dispatch',
      subtitle: 'Compressors, PCBs, motors, copper & gas',
      icon: Wrench,
    },
    {
      type: 'Returnable Gate Pass',
      title: 'Returnable Gate Pass',
      subtitle: 'Repairable parts, tools & test cylinders',
      icon: RotateCcw,
    },
    {
      type: 'Warranty Replacement',
      title: 'Warranty Replacement',
      subtitle: 'Defective-to-new warranty unit swap',
      icon: Package,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Delivery Challans</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create, track, print, and download official GROMOS INDIA HVAC delivery challans and gate passes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openNewChallan('Equipment Delivery')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Delivery Challan
        </button>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-[11px] font-medium text-slate-500">Total Challans</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.total}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-[11px] font-medium text-slate-500">In Transit / Dispatched</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0B5CAD] mt-1">
            {metrics.dispatched}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-[11px] font-medium text-slate-500">Delivered &amp; Signed</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {metrics.delivered}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <p className="text-[11px] font-medium text-slate-500">Draft Challans</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-600 mt-1">
            {metrics.drafts}
          </p>
        </div>
      </div>

      {/* Quick Start Challan Options */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Quick Start Delivery Challan Options
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {quickOptions.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.type}
                type="button"
                onClick={() => openNewChallan(opt.type)}
                className="group text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B5CAD] hover:bg-blue-50/30 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#0B5CAD]/10 text-[#0B5CAD] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <Plus className="w-4 h-4 text-slate-300 group-hover:text-[#0B5CAD] transition-colors" />
                </div>
                <p className="text-sm font-semibold text-slate-900 mt-3">{opt.title}</p>
                <p className="text-xs text-slate-500 mt-0.5 leading-snug">{opt.subtitle}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search challan no., client, vehicle, PO ref, or item..."
              className="w-full pl-9 pr-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B5CAD]"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'All' | DeliveryChallanType)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
          >
            <option value="All">All Challan Types</option>
            {DELIVERY_CHALLAN_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | DeliveryChallanStatus)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
          >
            <option value="All">All Statuses</option>
            {DELIVERY_CHALLAN_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading delivery challans...</div>
        ) : filteredChallans.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Truck className="w-8 h-8 text-slate-300 mx-auto" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {challans.length === 0 ? 'No Delivery Challans Yet' : 'No matching challans found'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {challans.length === 0
                  ? 'Create your first HVAC equipment or spare parts delivery challan above.'
                  : 'Try clearing your search or status filter.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  <th className="py-3 px-4">Challan No.</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Consignee &amp; Destination</th>
                  <th className="py-3 px-4">Type / Ref</th>
                  <th className="py-3 px-4 text-center">Items</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredChallans.map((ch) => (
                  <tr key={ch.id} className="hover:bg-slate-50/75 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setViewingId(ch.id);
                          setMode('view');
                        }}
                        className="font-mono font-semibold text-[#0B5CAD] hover:underline tabular-nums cursor-pointer"
                      >
                        {ch.challanNumber}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {ch.challanDate}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => {
                          setViewingId(ch.id);
                          setMode('view');
                        }}
                        className="text-left group cursor-pointer"
                      >
                        <p className="font-semibold text-slate-900 group-hover:text-[#0B5CAD] truncate max-w-[240px]">
                          {ch.clientName}
                        </p>
                        <p className="text-slate-500 mt-0.5 truncate max-w-[260px]">
                          {ch.deliveryAddress || ch.vehicleNumber || '—'}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-slate-700 font-medium">{ch.challanType}</p>
                      {ch.referencePoNumber && (
                        <p className="text-[11px] font-mono text-slate-500">
                          Ref: {ch.referencePoNumber}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-mono tabular-nums text-slate-700">
                      {ch.items.length}
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${formatChallanStatusClass(ch.status)}`}>
                      {ch.status}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === ch.id ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-red-700 font-medium">Delete?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteChallan(ch.id);
                            }}
                            className="px-2 py-1 text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setViewingId(ch.id);
                              setMode('view');
                            }}
                            title="View & Print Delivery Challan"
                            className="p-1.5 text-slate-500 hover:text-[#0B5CAD] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const file = downloadDeliveryChallanPdf(ch);
                              onNotify(`Downloaded ${file} to Downloads folder.`);
                            }}
                            title="Download Delivery Challan PDF"
                            className="p-1.5 text-slate-500 hover:text-[#0B5CAD] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditChallan(ch)}
                            title="Edit Delivery Challan"
                            className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDuplicateChallan(ch)}
                            title="Duplicate Delivery Challan"
                            className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            <Files className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ch.id)}
                            title="Delete Delivery Challan"
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
