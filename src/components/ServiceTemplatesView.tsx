import React from 'react';
import { ArrowRight, ClipboardCheck } from 'lucide-react';
import { SERVICE_TEMPLATES, type ServiceTemplate } from '../types/hvac';

interface ServiceTemplatesViewProps {
  onUseTemplate: (template: ServiceTemplate) => void;
}

export const ServiceTemplatesView: React.FC<ServiceTemplatesViewProps> = ({
  onUseTemplate,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Standard HVAC Service Templates</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Launch an online field report pre-loaded with engineering inspection points for each job type.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {SERVICE_TEMPLATES.map((tpl, idx) => (
          <div
            key={tpl.id}
            className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{tpl.serviceType} · {tpl.defaultCategory}</span>
                <span className="font-mono tabular-nums text-slate-400">
                  {String(idx + 1).padStart(2, '0')}
                </span>
              </div>

              <h3 className="text-base font-semibold text-slate-900">{tpl.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{tpl.summary}</p>

              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#0B5CAD]" />
                  Included Checkpoints ({tpl.checklistLabels.length})
                </p>
                <ul className="space-y-1 text-xs text-slate-600">
                  {tpl.checklistLabels.slice(0, 5).map((label) => (
                    <li key={label} className="truncate">
                      · {label}
                    </li>
                  ))}
                  {tpl.checklistLabels.length > 5 && (
                    <li className="text-slate-400">
                      + {tpl.checklistLabels.length - 5} additional inspection items
                    </li>
                  )}
                </ul>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => onUseTemplate(tpl)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Use Template
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
