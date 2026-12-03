export interface PickedPhonebookContact {
  name: string;
  phones: string[];
}

export interface NormalizedPhoneResult {
  digits: string;
  isValidTenDigits: boolean;
  rawDigits: string;
}

interface NavigatorContactsManager {
  select: (
    properties: Array<'name' | 'tel' | 'email' | 'address' | 'icon'>,
    options?: { multiple?: boolean }
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
}

/**
 * Normalizes a phone number from a device phonebook into a 10-digit mobile number.
 * Automatically strips common Indian country/trunk prefixes (+91, 91, 091, leading 0).
 */
export function normalizePhoneNumberToTenDigits(raw: string): NormalizedPhoneResult {
  const rawDigits = (raw || '').replace(/\D/g, '');
  let normalized = rawDigits;

  if (normalized.length === 13 && normalized.startsWith('091')) {
    normalized = normalized.slice(3);
  } else if (normalized.length === 12 && normalized.startsWith('91')) {
    normalized = normalized.slice(2);
  } else if (normalized.length === 11 && normalized.startsWith('0')) {
    normalized = normalized.slice(1);
  }

  return {
    digits: normalized,
    isValidTenDigits: normalized.length === 10,
    rawDigits,
  };
}

export function isNativeContactPickerAvailable(): boolean {
  if (typeof navigator === 'undefined') return false;
  const navWithContacts = navigator as Navigator & { contacts?: NavigatorContactsManager };
  return Boolean(navWithContacts.contacts && typeof navWithContacts.contacts.select === 'function');
}

export type PhonebookPickResult =
  | { status: 'picked'; contact: PickedPhonebookContact }
  | { status: 'cancelled' }
  | { status: 'unsupported'; reason: string };

/**
 * Opens the device's native Contacts / Phonebook picker using the Web Contact Picker API.
 * Works natively on Android Chrome / Edge mobile & installed PWAs.
 */
export async function pickContactFromDevicePhonebook(): Promise<PhonebookPickResult> {
  if (!isNativeContactPickerAvailable()) {
    return {
      status: 'unsupported',
      reason:
        'Direct native phonebook access is supported on Android Chrome / installed mobile app. You can import a contact (.vcf) from your phonebook below.',
    };
  }

  const navWithContacts = navigator as Navigator & { contacts?: NavigatorContactsManager };
  try {
    const selected = await navWithContacts.contacts!.select(['name', 'tel'], {
      multiple: false,
    });

    if (!Array.isArray(selected) || selected.length === 0) {
      return { status: 'cancelled' };
    }

    const first = selected[0];
    const name = (first.name?.[0] || '').trim();
    const phones = (first.tel || [])
      .map((t) => (t || '').trim())
      .filter((t) => t.length > 0);

    return {
      status: 'picked',
      contact: { name, phones },
    };
  } catch (err) {
    const domErr = err as { name?: string; message?: string };
    const errName = (domErr?.name || '').toLowerCase();
    const errMsg = (domErr?.message || '').toLowerCase();

    if (errName === 'aborterror' || errMsg.includes('cancel')) {
      return { status: 'cancelled' };
    }

    if (
      errName === 'securityerror' ||
      errName === 'invalidstateerror' ||
      errName === 'notallowederror' ||
      errMsg.includes('top-level') ||
      errMsg.includes('iframe')
    ) {
      return {
        status: 'unsupported',
        reason:
          'Device phonebook picker requires opening the app directly (outside an embedded preview frame) on Android Chrome. You can still import a .vcf contact card below.',
      };
    }

    return {
      status: 'unsupported',
      reason:
        'Unable to open the device phonebook directly on this browser. You can import a .vcf contact card below.',
    };
  }
}

/**
 * Parses one or more contacts from a standard vCard (.vcf) file exported/shared from Android or iOS Phonebook.
 */
export function parseVCardContacts(vcfContent: string): PickedPhonebookContact[] {
  // Unfold RFC 6350 folded lines (CRLF or LF followed by space or tab)
  const unfolded = vcfContent.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const results: PickedPhonebookContact[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    let fnName = '';
    let nName = '';
    const phones: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || /^END:VCARD/i.test(line)) continue;

      const colonIdx = line.indexOf(':');
      if (colonIdx < 0) continue;
      const keyPart = line.slice(0, colonIdx).toUpperCase();
      const valuePart = line.slice(colonIdx + 1).trim();
      if (!valuePart) continue;

      const baseProp = keyPart.split(';')[0].replace(/^[^.]+\./, '');

      if (baseProp === 'FN' && !fnName) {
        fnName = valuePart.replace(/\\,/g, ',').replace(/\\;/g, ';').trim();
      } else if (baseProp === 'N' && !nName) {
        // N:Last;First;Middle;Prefix;Suffix
        const parts = valuePart
          .split(';')
          .map((p) => p.trim())
          .filter(Boolean);
        if (parts.length >= 2) {
          nName = `${parts[1]} ${parts[0]}`.trim();
        } else if (parts.length === 1) {
          nName = parts[0];
        }
      } else if (baseProp === 'TEL') {
        const cleaned = valuePart.replace(/^tel:/i, '').trim();
        if (cleaned && !phones.includes(cleaned)) {
          phones.push(cleaned);
        }
      }
    }

    if (phones.length > 0) {
      results.push({
        name: fnName || nName || 'Phonebook Contact',
        phones,
      });
    }
  }

  return results;
}
