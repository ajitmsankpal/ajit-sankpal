import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Edit3,
  FilePlus2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AMC_STATUSES,
  type AmcStatus,
  type ClientSite,
  type ClientSiteDraft,
} from '../types/hvac';
import { PhonebookContactButton } from './PhonebookContactButton';

interface ClientsDirectoryProps {
  clients: ClientSite[];
  loading: boolean;
  onCreateClient: (draft: ClientSiteDraft) => Promise<void>;
  onUpdateClient: (id: string, draft: ClientSiteDraft, syncRenameToReports?: boolean) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
  onStartReportForClient: (client: ClientSite) => void;
}

const EMPTY_CLIENT: ClientSiteDraft = {
  companyName: '',
  siteName: '',
  address: '',
  contactPerson: '',
  contactPhone: '',
  contactEmail: '',
  amcStatus: 'Active AMC',
  primaryEquipment: '',
};

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CAD]/20 focus:border-[#0B5CAD] transition-colors';

function amcColor(status: AmcStatus): string {
  switch (status) {
    case 'Active AMC':
      return 'text-emerald-700 font-medium';
    case 'Warranty':
      return 'text-[#0B5CAD] font-medium';
    case 'Expired':
      return 'text-red-700 font-medium';
    default:
      return 'text-slate-600 font-medium';
  }
}

export const ClientsDirectory: React.FC<ClientsDirectoryProps> = ({
  clients,
  loading,
  onCreateClient,
  onUpdateClient,
  onDeleteClient,
  onStartReportForClient,
}) => {
  const [search, setSearch] = useState('');
  const [amcFilter, setAmcFilter] = useState<'All' | AmcStatus>('All');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginalName, setEditingOriginalName] = useState('');
  const [syncRenameToReports, setSyncRenameToReports] = useState(true);
  const [form, setForm] = useState<ClientSiteDraft>(EMPTY_CLIENT);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [phonePopupMessage, setPhonePopupMessage] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (amcFilter !== 'All' && c.amcStatus !== amcFilter) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.siteName.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        c.primaryEquipment.toLowerCase().includes(q)
      );
    });
  }, [clients, search, amcFilter]);

  const openNew = () => {
    setEditingId(null);
    setEditingOriginalName('');
    setSyncRenameToReports(true);
    setForm(EMPTY_CLIENT);
    setFormOpen(true);
  };

  const openEdit = (client: ClientSite) => {
    setEditingId(client.id);
    setEditingOriginalName(client.companyName);
    setSyncRenameToReports(true);
    setForm({
      companyName: client.companyName.toUpperCase(),
      siteName: client.siteName,
      address: client.address,
      contactPerson: client.contactPerson,
      contactPhone: client.contactPhone.replace(/\D/g, '').slice(0, 10),
      contactEmail: client.contactEmail,
      amcStatus: client.amcStatus,
      primaryEquipment: client.primaryEquipment,
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyName.trim()) return;
    const cleanPhone = form.contactPhone.replace(/\D/g, '');
    if (cleanPhone.length > 0 && cleanPhone.length !== 10) {
      setPhonePopupMessage(
        `Enter correct number. Contact number must be exactly 10 digits (currently ${cleanPhone.length} ${cleanPhone.length === 1 ? 'digit' : 'digits'}).`
      );
      return;
    }
    const normalizedForm: ClientSiteDraft = {
      ...form,
      companyName: form.companyName.trim().toUpperCase(),
      contactPhone: cleanPhone.slice(0, 10),
    };
    setSaving(true);
    try {
      if (editingId) {
        await onUpdateClient(editingId, normalizedForm, syncRenameToReports);
      } else {
        await onCreateClient(normalizedForm);
      }
      setFormOpen(false);
      setEditingId(null);
      setEditingOriginalName('');
      setForm(EMPTY_CLIENT);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Clients &amp; Facility Sites</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Store commercial and residential HVAC sites for instant auto-fill inside service reports.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Client Site
        </button>
      </div>

      {/* Add / Edit Inline Drawer Form */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Client Site' : 'Register New Client Site'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Close client form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="c-company">
                Company / Client Name *
              </label>
              <input
                id="c-company"
                type="text"
                value={form.companyName}
                onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value.toUpperCase() }))}
                maxLength={160}
                placeholder="e.g. HORIZON TECH PARK"
                className={`${INPUT_CLASS} uppercase`}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="c-site">
                Site / Branch Label
              </label>
              <input
                id="c-site"
                type="text"
                value={form.siteName}
                onChange={(e) => setForm((p) => ({ ...p, siteName: e.target.value }))}
                maxLength={160}
                placeholder="e.g. Tower B Chiller Plant"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="c-amc">
                Contract / AMC Status
              </label>
              <select
                id="c-amc"
                value={form.amcStatus}
                onChange={(e) => setForm((p) => ({ ...p, amcStatus: e.target.value as AmcStatus }))}
                className={INPUT_CLASS}
              >
                {AMC_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="c-addr">
                Facility Address
              </label>
              <input
                id="c-addr"
                type="text"
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                maxLength={400}
                placeholder="Full street address & city"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="c-equip">
                Installed Primary HVAC Units
              </label>
              <input
                id="c-equip"
                type="text"
                value={form.primaryEquipment}
                onChange={(e) => setForm((p) => ({ ...p, primaryEquipment: e.target.value }))}
                maxLength={200}
                placeholder="e.g. 2x Daikin VRV IV 16HP"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="c-person">
                Contact Person
              </label>
              <input
                id="c-person"
                type="text"
                value={form.contactPerson}
                onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                maxLength={120}
                placeholder="Facility engineer / manager"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-medium text-slate-600" htmlFor="c-phone">
                  Contact Phone <span className="text-[11px] font-normal text-slate-400">(10 digits only)</span>
                </label>
                {form.contactPhone.length > 0 && (
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      form.contactPhone.length === 10 ? 'text-emerald-700 font-semibold' : 'text-amber-700'
                    }`}
                  >
                    {form.contactPhone.length}/10
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="c-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  value={form.contactPhone}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '');
                    if (digitsOnly.length > 10) {
                      setForm((p) => ({ ...p, contactPhone: digitsOnly.slice(0, 10) }));
                      setPhonePopupMessage(
                        'Enter correct number. Contact number cannot be more than 10 digits.'
                      );
                      return;
                    }
                    setForm((p) => ({ ...p, contactPhone: digitsOnly }));
                  }}
                  onBlur={() => {
                    const digitsOnly = form.contactPhone.replace(/\D/g, '');
                    if (digitsOnly.length > 0 && digitsOnly.length !== 10) {
                      setPhonePopupMessage(
                        `Enter correct number. Contact number must be exactly 10 digits (entered ${digitsOnly.length} ${digitsOnly.length === 1 ? 'digit' : 'digits'}).`
                      );
                    }
                  }}
                  placeholder="10-digit mobile number"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
                <PhonebookContactButton
                  savedContacts={clients
                    .filter((c) => Boolean(c.contactPhone))
                    .map((c) => ({
                      name: c.contactPerson || c.companyName,
                      phone: c.contactPhone,
                      subtitle: c.companyName,
                    }))}
                  onSelectContact={(digits, contactName) => {
                    setForm((p) => ({
                      ...p,
                      contactPhone: digits,
                      contactPerson:
                        !p.contactPerson.trim() && contactName?.trim()
                          ? contactName.trim().slice(0, 120)
                          : p.contactPerson,
                    }));
                  }}
                  onInvalidPhone={(msg) => setPhonePopupMessage(msg)}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="c-email">
                Contact Email
              </label>
              <input
                id="c-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
                maxLength={254}
                placeholder="maintenance@client.com"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {editingId &&
            editingOriginalName.trim().toLowerCase() !== form.companyName.trim().toLowerCase() && (
              <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncRenameToReports}
                  onChange={(e) => setSyncRenameToReports(e.target.checked)}
                  className="rounded border-slate-300 text-[#0B5CAD] focus:ring-[#0B5CAD]"
                />
                <span>
                  Also rename{' '}
                  <strong className="font-semibold text-slate-900">
                    {editingOriginalName}
                  </strong>{' '}
                  to{' '}
                  <strong className="font-semibold text-slate-900">
                    {form.companyName.trim() || 'new name'}
                  </strong>{' '}
                  on existing service reports
                </span>
              </label>
            )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : editingId ? 'Update Client Site' : 'Save Client Site'}
            </button>
          </div>
        </form>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, site, or equipment..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 overflow-x-auto">
          {(['All', ...AMC_STATUSES] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setAmcFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                amcFilter === status
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Clients Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-10 bg-slate-100 rounded-md" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                {clients.length === 0 ? 'No client sites registered yet' : 'No matching client sites'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {clients.length === 0
                  ? 'Add your AMC and on-call customer facilities here to pre-fill service reports in one click.'
                  : 'Try adjusting your search query or contract status filter.'}
              </p>
            </div>
            {clients.length === 0 && (
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Register First Client
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left font-medium py-3 px-4">Client &amp; Site</th>
                  <th className="text-left font-medium py-3 px-4">Contact</th>
                  <th className="text-left font-medium py-3 px-4">Primary Equipment</th>
                  <th className="text-left font-medium py-3 px-4">Contract</th>
                  <th className="text-right font-medium py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((client) => (
                  <tr key={client.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{client.companyName}</p>
                      <p className="text-slate-500 mt-0.5 truncate max-w-xs">
                        {[client.siteName, client.address].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-800">{client.contactPerson || '—'}</p>
                      <p className="font-mono tabular-nums text-slate-500 mt-0.5">
                        {client.contactPhone || client.contactEmail || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {client.primaryEquipment || '—'}
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${amcColor(client.amcStatus)}`}>
                      {client.amcStatus}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === client.id ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-red-700 font-medium">Delete?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteClient(client.id);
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
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onStartReportForClient(client)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#0B5CAD] bg-blue-50/70 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                          >
                            <FilePlus2 className="w-3.5 h-3.5" />
                            New Report
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(client)}
                            aria-label={`Edit ${client.companyName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 rounded-md transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(client.id)}
                            aria-label={`Delete ${client.companyName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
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

      {phonePopupMessage && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="client-phone-popup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-red-600" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 id="client-phone-popup-title" className="text-sm font-semibold text-slate-900">
                  Enter Correct Number
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{phonePopupMessage}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPhonePopupMessage(null);
                  document.getElementById('c-phone')?.focus();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
