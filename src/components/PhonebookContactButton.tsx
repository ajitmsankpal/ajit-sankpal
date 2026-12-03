import React, { useMemo, useRef, useState } from 'react';
import { BookUser, Phone, Search, Upload, X } from 'lucide-react';
import {
  normalizePhoneNumberToTenDigits,
  parseVCardContacts,
  pickContactFromDevicePhonebook,
  type PickedPhonebookContact,
} from '../utils/phonebookPicker';

export interface SavedQuickContact {
  name: string;
  phone: string;
  subtitle?: string;
}

interface PhonebookContactButtonProps {
  onSelectContact: (digits: string, contactName?: string) => void;
  onInvalidPhone?: (message: string) => void;
  savedContacts?: SavedQuickContact[];
  disabled?: boolean;
}

export const PhonebookContactButton: React.FC<PhonebookContactButtonProps> = ({
  onSelectContact,
  onInvalidPhone,
  savedContacts = [],
  disabled = false,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [modalNotice, setModalNotice] = useState<string | null>(null);
  const [pickedMultiContact, setPickedMultiContact] = useState<PickedPhonebookContact | null>(null);
  const [vcfContacts, setVcfContacts] = useState<PickedPhonebookContact[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const applySelectedNumber = (rawPhone: string, contactName?: string) => {
    const normalized = normalizePhoneNumberToTenDigits(rawPhone);
    if (!normalized.isValidTenDigits) {
      setModalOpen(false);
      setPickedMultiContact(null);
      if (normalized.digits.length > 0) {
        onSelectContact(normalized.digits.slice(0, 10), contactName);
      }
      onInvalidPhone?.(
        `Enter correct number. The selected contact number "${rawPhone}" has ${normalized.digits.length} ${
          normalized.digits.length === 1 ? 'digit' : 'digits'
        } instead of 10 digits.`
      );
      return;
    }

    onSelectContact(normalized.digits, contactName);
    setModalOpen(false);
    setPickedMultiContact(null);
    setModalNotice(null);
  };

  const handleOpenPhonebook = async () => {
    if (disabled || loading) return;
    setLoading(true);
    setModalNotice(null);
    setPickedMultiContact(null);

    try {
      const result = await pickContactFromDevicePhonebook();

      if (result.status === 'cancelled') {
        return;
      }

      if (result.status === 'picked') {
        const { contact } = result;
        if (contact.phones.length === 0) {
          onInvalidPhone?.(
            `Selected contact${contact.name ? ` "${contact.name}"` : ''} does not have a phone number saved.`
          );
          return;
        }
        if (contact.phones.length === 1) {
          applySelectedNumber(contact.phones[0], contact.name);
          return;
        }
        // Contact has multiple numbers -> let technician choose which mobile number to use
        setPickedMultiContact(contact);
        setModalOpen(true);
        return;
      }

      // Native Contact Picker unavailable on this browser/iframe -> open .vcf / saved contacts modal
      setModalNotice(result.reason);
      setModalOpen(true);
    } finally {
      setLoading(false);
    }
  };

  const handleVcfFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseVCardContacts(text);
      if (parsed.length === 0) {
        setModalNotice('No phone numbers were found in the selected contact (.vcf) file.');
        return;
      }
      if (parsed.length === 1 && parsed[0].phones.length === 1) {
        applySelectedNumber(parsed[0].phones[0], parsed[0].name);
        return;
      }
      setVcfContacts(parsed);
      setModalNotice(
        `Loaded ${parsed.length} ${parsed.length === 1 ? 'contact' : 'contacts'} from ${file.name}. Tap a number to add it.`
      );
    } catch {
      setModalNotice('Unable to read the selected .vcf contact file.');
    }
  };

  const dedupedSavedContacts = useMemo(() => {
    const seen = new Set<string>();
    const list: SavedQuickContact[] = [];
    for (const c of savedContacts) {
      const digits = normalizePhoneNumberToTenDigits(c.phone).digits;
      if (digits.length !== 10) continue;
      const key = `${digits}||${c.name.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ ...c, phone: digits });
    }
    return list;
  }, [savedContacts]);

  const filteredVcf = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return vcfContacts;
    return vcfContacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phones.some((p) => p.replace(/\D/g, '').includes(q))
    );
  }, [vcfContacts, searchQuery]);

  const filteredSaved = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dedupedSavedContacts;
    return dedupedSavedContacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.subtitle || '').toLowerCase().includes(q) ||
        c.phone.includes(q)
    );
  }, [dedupedSavedContacts, searchQuery]);

  return (
    <>
      <button
        type="button"
        disabled={disabled || loading}
        onClick={() => void handleOpenPhonebook()}
        title="Pick mobile number from device phonebook"
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5CAD] bg-blue-50/80 border border-blue-200 rounded-lg hover:bg-blue-100/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <BookUser className="w-3.5 h-3.5 shrink-0" />
        {loading ? 'Opening...' : 'Phonebook'}
      </button>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="phonebook-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-[#0B5CAD] flex items-center justify-center shrink-0">
                  <BookUser className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="phonebook-modal-title" className="text-sm font-semibold text-slate-900">
                    {pickedMultiContact
                      ? `Choose Number for ${pickedMultiContact.name || 'Contact'}`
                      : 'Add Number from Device Phonebook'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Automatically formats to a 10-digit mobile number.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setPickedMultiContact(null);
                }}
                aria-label="Close phonebook dialog"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pickedMultiContact ? (
              <div className="space-y-2 overflow-y-auto">
                {pickedMultiContact.phones.map((phone, idx) => {
                  const norm = normalizePhoneNumberToTenDigits(phone);
                  return (
                    <button
                      key={`${phone}-${idx}`}
                      type="button"
                      onClick={() => applySelectedNumber(phone, pickedMultiContact.name)}
                      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left bg-slate-50 hover:bg-blue-50/70 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Phone className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />
                        <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                          {phone}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-mono shrink-0 ${
                          norm.isValidTenDigits ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {norm.isValidTenDigits ? norm.digits : `${norm.digits.length} digits`}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3 overflow-y-auto min-h-0 flex-1">
                {modalNotice && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
                    {modalNotice}
                  </p>
                )}

                {/* Import .vcf Contact Card from Phonebook */}
                <div className="flex items-center justify-between gap-3 p-3 bg-blue-50/50 border border-blue-200/80 rounded-lg">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      Import Phonebook Contact (.vcf)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Pick a shared or exported vCard file from your phone&apos;s Contacts app.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] hover:bg-[#094B8E] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose .vcf
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".vcf,.vcard,text/vcard,text/x-vcard"
                    onChange={(e) => void handleVcfFileUpload(e)}
                    className="hidden"
                  />
                </div>

                {(vcfContacts.length > 0 || dedupedSavedContacts.length > 0) && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by name or mobile number..."
                      className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD]"
                    />
                  </div>
                )}

                {/* Imported vCard contacts list */}
                {filteredVcf.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Phonebook Contacts ({filteredVcf.length})
                    </p>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {filteredVcf.map((contact, idx) =>
                        contact.phones.map((phone, pIdx) => (
                          <button
                            key={`vcf-${idx}-${pIdx}`}
                            type="button"
                            onClick={() => applySelectedNumber(phone, contact.name)}
                            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left bg-white hover:bg-blue-50/60 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer"
                          >
                            <span className="text-xs font-medium text-slate-900 truncate">
                              {contact.name}
                            </span>
                            <span className="font-mono text-xs text-[#0B5CAD] tabular-nums shrink-0">
                              {phone}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Saved workspace contacts quick-pick */}
                {filteredSaved.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Saved Site Contacts ({filteredSaved.length})
                    </p>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {filteredSaved.map((c, idx) => (
                        <button
                          key={`saved-${c.phone}-${idx}`}
                          type="button"
                          onClick={() => applySelectedNumber(c.phone, c.name)}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left bg-white hover:bg-blue-50/60 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 truncate">
                              {c.name || c.subtitle || 'Saved Contact'}
                            </p>
                            {c.subtitle && c.name && (
                              <p className="text-[11px] text-slate-500 truncate">{c.subtitle}</p>
                            )}
                          </div>
                          <span className="font-mono text-xs font-semibold text-[#0B5CAD] tabular-nums shrink-0">
                            {c.phone}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setPickedMultiContact(null);
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
