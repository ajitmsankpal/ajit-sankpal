import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  countEnabledPdfSections,
  DEFAULT_PDF_EXPORT_SETTINGS,
  PDF_EXPORT_SECTIONS,
  type PdfExportSectionKey,
  type PdfExportSettings,
} from '../utils/pdfExportSettings';

interface PdfExportSettingsCounts {
  checklist?: number;
  parts?: number;
  photos?: number;
  voiceMemos?: number;
}

interface PdfExportSettingsMenuProps {
  settings: PdfExportSettings;
  onChange: (next: PdfExportSettings) => void;
  counts?: PdfExportSettingsCounts;
  align?: 'left' | 'right';
  compact?: boolean;
}

export const PdfExportSettingsMenu: React.FC<PdfExportSettingsMenuProps> = ({
  settings,
  onChange,
  counts,
  align = 'right',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { enabled, total } = countEnabledPdfSections(settings);
  const isCustomized = enabled < total;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const toggleSection = (key: PdfExportSectionKey) => {
    onChange({
      ...settings,
      [key]: !settings[key],
    });
  };

  const handleSelectAll = () => {
    onChange({ ...DEFAULT_PDF_EXPORT_SETTINGS });
  };

  const getCountHint = (key: PdfExportSectionKey): string | null => {
    if (!counts) return null;
    if (key === 'includeInspectionChecklist' && typeof counts.checklist === 'number') {
      return `${counts.checklist} ${counts.checklist === 1 ? 'item' : 'items'}`;
    }
    if (key === 'includePartsUsed' && typeof counts.parts === 'number') {
      return counts.parts > 0
        ? `${counts.parts} ${counts.parts === 1 ? 'part' : 'parts'}`
        : 'none logged';
    }
    if (key === 'includeSitePhotos' && typeof counts.photos === 'number') {
      return counts.photos > 0
        ? `${counts.photos} ${counts.photos === 1 ? 'photo' : 'photos'}`
        : 'none attached';
    }
    if (key === 'includeVoiceMemos' && typeof counts.voiceMemos === 'number') {
      return counts.voiceMemos > 0
        ? `${counts.voiceMemos} ${counts.voiceMemos === 1 ? 'memo' : 'memos'}`
        : 'none recorded';
    }
    return null;
  };

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-2 rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5CAD]/30 ${
          compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2 text-xs'
        } ${
          open || isCustomized
            ? 'text-[#0B5CAD] bg-blue-50/80 border-blue-200 hover:bg-blue-50'
            : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        <span>PDF Export Settings</span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span className="font-mono tabular-nums text-[11px] font-semibold">
          {enabled}/{total}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="PDF Export Settings"
          className={`absolute z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">PDF Export Settings</p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Toggle which sections appear in the generated A4 report and preview.
              </p>
            </div>
            {isCustomized && (
              <button
                type="button"
                onClick={handleSelectAll}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B5CAD] hover:text-[#094B8E] whitespace-nowrap shrink-0 cursor-pointer pt-0.5"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          {/* Toggle List */}
          <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
            {PDF_EXPORT_SECTIONS.map((section) => {
              const checked = settings[section.key];
              const countHint = getCountHint(section.key);
              return (
                <button
                  key={section.key}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => toggleSection(section.key)}
                  className="w-full px-4 py-2.5 min-h-[44px] flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-slate-50"
                >
                  <div className="min-w-0 pr-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-xs font-semibold ${
                          checked ? 'text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {section.label}
                      </span>
                      {countHint && (
                        <>
                          <span className="text-slate-300 text-[11px]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500">
                            {countHint}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      {section.description}
                    </p>
                  </div>

                  {/* Accessible Switch Track */}
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                      checked ? 'bg-[#0B5CAD]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
                        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500">
              {enabled === total
                ? 'All sections included'
                : `${enabled} of ${total} sections included`}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B5CAD] rounded-md hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
