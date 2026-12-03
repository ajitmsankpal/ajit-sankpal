import React, { useMemo, useState } from 'react';
import { BarChart3, Plus, X } from 'lucide-react';
import {
  calculateDeltaT,
  type ReportStatus,
  type ServiceReport,
  type ServiceType,
} from '../types/hvac';

interface MonthlyPerformanceChartProps {
  reports: ServiceReport[];
  loading: boolean;
  selectedMonth: string | null;
  onSelectMonth: (monthKey: string | null) => void;
  onCreateFirstReport: () => void;
}

type BreakdownMode = 'status' | 'serviceType';
type MonthRange = 6 | 12;

interface SeriesDefinition {
  key: string;
  label: string;
  color: string;
}

const STATUS_SERIES: SeriesDefinition[] = [
  { key: 'Completed', label: 'Completed', color: '#16A34A' },
  { key: 'Requires Follow-up', label: 'Requires Follow-up', color: '#D97706' },
  { key: 'Draft', label: 'Draft', color: '#64748B' },
];

const SERVICE_TYPE_SERIES: SeriesDefinition[] = [
  { key: 'Preventive Maintenance', label: 'Preventive Maintenance', color: '#0B5CAD' },
  { key: 'Breakdown Repair', label: 'Breakdown Repair', color: '#DC2626' },
  { key: 'AMC Inspection', label: 'AMC Inspection', color: '#0891B2' },
  { key: 'Commissioning', label: 'Commissioning', color: '#4F46E5' },
  { key: 'Installation', label: 'Installation', color: '#64748B' },
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface MonthBucket {
  key: string; // YYYY-MM
  shortLabel: string; // Nov 26
  fullLabel: string; // November 2026
  total: number;
  completedCount: number;
  statusCounts: Record<ReportStatus, number>;
  serviceTypeCounts: Record<ServiceType, number>;
  avgDeltaT: number | null;
}

function getMonthKeyFromDate(dateStr: string): string | null {
  if (!dateStr || dateStr.length < 7) return null;
  const key = dateStr.slice(0, 7);
  return /^[0-9]{4}-[0-9]{2}$/.test(key) ? key : null;
}

function formatMonthLabels(year: number, monthIndex: number): {
  key: string;
  shortLabel: string;
  fullLabel: string;
} {
  const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const shortYear = String(year).slice(-2);
  const shortLabel = `${SHORT_MONTHS[monthIndex]} ${shortYear}`;
  const fullLabel = new Date(year, monthIndex, 1).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  return { key, shortLabel, fullLabel };
}

export function formatMonthKeyDisplay(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  if (Number.isNaN(y) || Number.isNaN(m) || m < 0 || m > 11) return monthKey;
  return new Date(y, m, 1).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export const MonthlyPerformanceChart: React.FC<MonthlyPerformanceChartProps> = ({
  reports,
  loading,
  selectedMonth,
  onSelectMonth,
  onCreateFirstReport,
}) => {
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('status');
  const [monthRange, setMonthRange] = useState<MonthRange>(6);
  const [hoveredMonthKey, setHoveredMonthKey] = useState<string | null>(null);

  const series = breakdownMode === 'status' ? STATUS_SERIES : SERVICE_TYPE_SERIES;

  // Build contiguous rolling 6 or 12 month buckets
  const { buckets, periodStats, maxCount, yTicks } = useMemo(() => {
    const now = new Date();
    let anchorYear = now.getFullYear();
    let anchorMonth = now.getMonth();

    // If a report exists in a newer month than current system date, anchor there so it stays visible
    for (const rep of reports) {
      const mk = getMonthKeyFromDate(rep.serviceDate);
      if (!mk) continue;
      const [yStr, mStr] = mk.split('-');
      const y = Number(yStr);
      const m = Number(mStr) - 1;
      if (y > anchorYear || (y === anchorYear && m > anchorMonth)) {
        anchorYear = y;
        anchorMonth = m;
      }
    }

    const list: MonthBucket[] = [];
    const lookup = new Map<string, MonthBucket & { deltaTSum: number; deltaTCount: number }>();

    for (let offset = monthRange - 1; offset >= 0; offset -= 1) {
      const d = new Date(anchorYear, anchorMonth - offset, 1);
      const { key, shortLabel, fullLabel } = formatMonthLabels(d.getFullYear(), d.getMonth());
      const bucket: MonthBucket & { deltaTSum: number; deltaTCount: number } = {
        key,
        shortLabel,
        fullLabel,
        total: 0,
        completedCount: 0,
        statusCounts: {
          Completed: 0,
          'Requires Follow-up': 0,
          Draft: 0,
        },
        serviceTypeCounts: {
          'Preventive Maintenance': 0,
          'Breakdown Repair': 0,
          'AMC Inspection': 0,
          Commissioning: 0,
          Installation: 0,
        },
        avgDeltaT: null,
        deltaTSum: 0,
        deltaTCount: 0,
      };
      list.push(bucket);
      lookup.set(key, bucket);
    }

    let periodTotal = 0;
    let periodCompleted = 0;
    let periodPm = 0;
    let periodBreakdown = 0;
    let periodDeltaSum = 0;
    let periodDeltaCount = 0;

    for (const rep of reports) {
      const mk = getMonthKeyFromDate(rep.serviceDate);
      if (!mk) continue;
      const bucket = lookup.get(mk);
      if (!bucket) continue;

      bucket.total += 1;
      periodTotal += 1;

      if (rep.status in bucket.statusCounts) {
        bucket.statusCounts[rep.status] += 1;
      }
      if (rep.status === 'Completed') {
        bucket.completedCount += 1;
        periodCompleted += 1;
      }

      if (rep.serviceType in bucket.serviceTypeCounts) {
        bucket.serviceTypeCounts[rep.serviceType] += 1;
      }
      if (rep.serviceType === 'Preventive Maintenance') {
        periodPm += 1;
      } else if (rep.serviceType === 'Breakdown Repair') {
        periodBreakdown += 1;
      }

      const dt = calculateDeltaT(rep.readings);
      if (dt.value !== null) {
        bucket.deltaTSum += dt.value;
        bucket.deltaTCount += 1;
        periodDeltaSum += dt.value;
        periodDeltaCount += 1;
      }
    }

    let peakBucket: MonthBucket | null = null;
    let rawMax = 0;

    for (const b of list) {
      const extended = lookup.get(b.key)!;
      if (extended.deltaTCount > 0) {
        b.avgDeltaT = Number((extended.deltaTSum / extended.deltaTCount).toFixed(1));
      }
      if (b.total > rawMax) {
        rawMax = b.total;
        peakBucket = b;
      }
    }

    // Nice integer ceiling divisible by 4 for crisp Y-axis gridlines
    const niceMax = rawMax === 0 ? 4 : Math.max(4, Math.ceil(rawMax / 4) * 4);
    const ticks = [0, niceMax / 4, niceMax / 2, (niceMax * 3) / 4, niceMax];

    const completionRate =
      periodTotal > 0 ? Math.round((periodCompleted / periodTotal) * 100) : null;
    const avgDeltaT =
      periodDeltaCount > 0 ? Number((periodDeltaSum / periodDeltaCount).toFixed(1)) : null;

    return {
      buckets: list,
      periodStats: {
        total: periodTotal,
        completed: periodCompleted,
        completionRate,
        peakMonth: peakBucket && peakBucket.total > 0 ? peakBucket : null,
        pmCount: periodPm,
        breakdownCount: periodBreakdown,
        avgDeltaT,
      },
      maxCount: niceMax,
      yTicks: ticks,
    };
  }, [reports, monthRange]);

  const seriesPeriodTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const s of series) totals[s.key] = 0;
    for (const b of buckets) {
      for (const s of series) {
        const val =
          breakdownMode === 'status'
            ? b.statusCounts[s.key as ReportStatus] || 0
            : b.serviceTypeCounts[s.key as ServiceType] || 0;
        totals[s.key] += val;
      }
    }
    return totals;
  }, [buckets, series, breakdownMode]);

  const activeInspectionBucket = useMemo(() => {
    const targetKey = hoveredMonthKey || selectedMonth;
    if (!targetKey) return null;
    return buckets.find((b) => b.key === targetKey) ?? null;
  }, [buckets, hoveredMonthKey, selectedMonth]);

  // SVG Coordinate Geometry
  const svgWidth = 720;
  const svgHeight = 250;
  const padTop = 24;
  const padRight = 16;
  const padBottom = 34;
  const padLeft = 36;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const slotW = plotW / buckets.length;
  const barW = Math.min(monthRange === 6 ? 44 : 26, slotW * 0.56);

  if (loading) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-5 w-52 bg-slate-100 rounded" />
          <div className="h-8 w-64 bg-slate-100 rounded-lg" />
        </div>
        <div className="h-[240px] bg-slate-50 border border-slate-100 rounded-lg" />
      </section>
    );
  }

  return (
    <section
      aria-label="Monthly service performance breakdown"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Monthly Service Performance
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {selectedMonth
              ? `Filtered ledger to ${formatMonthKeyDisplay(selectedMonth)} · Click bar again to show all months`
              : 'Click any month column to filter the service reports table below.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedMonth && (
            <button
              type="button"
              onClick={() => onSelectMonth(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B5CAD] bg-blue-50/70 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Clear Month
            </button>
          )}

          {/* Breakdown Mode Toggle */}
          <div
            role="group"
            aria-label="Breakdown grouping"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200"
          >
            <button
              type="button"
              onClick={() => setBreakdownMode('status')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                breakdownMode === 'status'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By Status
            </button>
            <button
              type="button"
              onClick={() => setBreakdownMode('serviceType')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                breakdownMode === 'serviceType'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By Service Type
            </button>
          </div>

          {/* Timeframe Range Toggle */}
          <div
            role="group"
            aria-label="Timeframe window"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200"
          >
            <button
              type="button"
              onClick={() => setMonthRange(6)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                monthRange === 6
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              6 Months
            </button>
            <button
              type="button"
              onClick={() => setMonthRange(12)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                monthRange === 12
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              12 Months
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Chart Canvas (Left) + Performance Rail (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
        {/* Bar Chart Area */}
        <div className="xl:col-span-9 p-6 space-y-4">
          {/* Legend & Inline Hover Readout */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {series.map((s) => (
                <div key={s.key} className="inline-flex items-center gap-1.5 text-slate-600">
                  <span
                    className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  <span>{s.label}</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    ({seriesPeriodTotals[s.key] ?? 0})
                  </span>
                </div>
              ))}
            </div>

            {activeInspectionBucket && (
              <div className="font-mono tabular-nums text-xs text-slate-700">
                <span className="font-sans font-semibold text-slate-900">
                  {activeInspectionBucket.fullLabel}:
                </span>{' '}
                {activeInspectionBucket.total}{' '}
                {activeInspectionBucket.total === 1 ? 'report' : 'reports'}
                {activeInspectionBucket.total > 0 && (
                  <>
                    <span className="text-slate-300 mx-1.5">·</span>
                    <span className="text-emerald-700">
                      {Math.round(
                        (activeInspectionBucket.completedCount / activeInspectionBucket.total) * 100
                      )}
                      % signed
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Chart SVG or Empty Overlay */}
          <div className="relative">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`Stacked monthly HVAC service performance bar chart for the last ${monthRange} months`}
            >
              {/* Horizontal Y-Axis Gridlines & Ticks */}
              {yTicks.map((tick) => {
                const y = padTop + plotH - (tick / maxCount) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke={tick === 0 ? '#CBD5E1' : '#E2E8F0'}
                      strokeWidth="1"
                      strokeDasharray={tick === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Monthly Stacked Bar Columns */}
              {buckets.map((bucket, idx) => {
                const slotX = padLeft + idx * slotW;
                const barX = slotX + (slotW - barW) / 2;
                const isSelected = selectedMonth === bucket.key;
                const isHovered = hoveredMonthKey === bucket.key;

                // Build vertical stack from bottom up
                let currentY = padTop + plotH;
                const segments = series
                  .map((s) => {
                    const count =
                      breakdownMode === 'status'
                        ? bucket.statusCounts[s.key as ReportStatus] || 0
                        : bucket.serviceTypeCounts[s.key as ServiceType] || 0;
                    if (count <= 0) return null;
                    const segH = (count / maxCount) * plotH;
                    currentY -= segH;
                    return {
                      key: s.key,
                      color: s.color,
                      count,
                      y: currentY,
                      h: segH,
                    };
                  })
                  .filter(
                    (seg): seg is { key: string; color: string; count: number; y: number; h: number } =>
                      seg !== null
                  );

                const topY = segments.length > 0 ? segments[segments.length - 1].y : padTop + plotH;

                return (
                  <g
                    key={bucket.key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${bucket.fullLabel}: ${bucket.total} service reports. Click to filter table.`}
                    aria-pressed={isSelected}
                    className="cursor-pointer outline-none"
                    onMouseEnter={() => setHoveredMonthKey(bucket.key)}
                    onMouseLeave={() => setHoveredMonthKey(null)}
                    onFocus={() => setHoveredMonthKey(bucket.key)}
                    onBlur={() => setHoveredMonthKey(null)}
                    onClick={() => onSelectMonth(isSelected ? null : bucket.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectMonth(isSelected ? null : bucket.key);
                      }
                    }}
                  >
                    {/* Column interactive hit area & subtle selection/hover band */}
                    <rect
                      x={slotX + 2}
                      y={padTop - 6}
                      width={Math.max(0, slotW - 4)}
                      height={plotH + 10}
                      rx="6"
                      fill={
                        isSelected
                          ? '#EFF6FF'
                          : isHovered
                            ? '#F8FAFC'
                            : 'transparent'
                      }
                      stroke={isSelected ? '#93C5FD' : 'transparent'}
                      strokeWidth="1"
                    />

                    {/* Stacked segments */}
                    {segments.map((seg, sIdx) => {
                      const isTopSegment = sIdx === segments.length - 1;
                      return (
                        <rect
                          key={seg.key}
                          x={barX}
                          y={seg.y}
                          width={barW}
                          height={Math.max(1.5, seg.h)}
                          rx={isTopSegment ? 3 : 0}
                          fill={seg.color}
                          opacity={selectedMonth && !isSelected ? 0.45 : 1}
                          className="transition-opacity duration-150"
                        />
                      );
                    })}

                    {/* Total count label above non-zero bar */}
                    {bucket.total > 0 && (
                      <text
                        x={slotX + slotW / 2}
                        y={Math.max(13, topY - 6)}
                        textAnchor="middle"
                        fill={isSelected ? '#0B5CAD' : '#0F172A'}
                        fontSize="11"
                        fontWeight="600"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {bucket.total}
                      </text>
                    )}

                    {/* Month X-Axis Label */}
                    <text
                      x={slotX + slotW / 2}
                      y={svgHeight - 10}
                      textAnchor="middle"
                      fill={isSelected ? '#0B5CAD' : '#475569'}
                      fontSize={monthRange === 12 ? '9.5' : '11'}
                      fontWeight={isSelected ? '600' : '500'}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {bucket.shortLabel}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Empty Period Guidance Banner */}
            {periodStats.total === 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="flex items-center gap-2 text-slate-600">
                  <BarChart3 className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    No service reports logged in the last {monthRange} months yet. Bars populate automatically as reports are saved.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCreateFirstReport}
                  className="inline-flex items-center gap-1 font-semibold text-[#0B5CAD] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Log First Service Report
                </button>
              </div>
            )}
          </div>

          {/* Detailed Monthly Breakdown Bar (visible when hovering or selecting a month) */}
          {activeInspectionBucket && activeInspectionBucket.total > 0 && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-semibold text-slate-900">
                  {activeInspectionBucket.fullLabel} Breakdown:
                </span>
                {series.map((s) => {
                  const val =
                    breakdownMode === 'status'
                      ? activeInspectionBucket.statusCounts[s.key as ReportStatus] || 0
                      : activeInspectionBucket.serviceTypeCounts[s.key as ServiceType] || 0;
                  if (val === 0) return null;
                  const pct = Math.round((val / activeInspectionBucket.total) * 100);
                  return (
                    <span key={s.key} className="inline-flex items-center gap-1.5 text-slate-700">
                      <span
                        className="w-2 h-2 rounded-[1px]"
                        style={{ backgroundColor: s.color }}
                        aria-hidden="true"
                      />
                      <span>{s.label}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {val}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">({pct}%)</span>
                    </span>
                  );
                })}
              </div>

              {activeInspectionBucket.avgDeltaT !== null && (
                <span className="font-mono tabular-nums text-slate-600">
                  Avg ΔT: <strong className="text-slate-900">{activeInspectionBucket.avgDeltaT.toFixed(1)} °C</strong>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right Performance Summary Rail */}
        <aside className="xl:col-span-3 p-6 bg-slate-50/50 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <p className="text-xs font-semibold text-slate-500">
              {monthRange}-Month Performance Summary
            </p>

            <div className="space-y-3.5 divide-y divide-slate-200/80">
              <div className="pt-0">
                <p className="text-xs text-slate-500">Completion Rate</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                    {periodStats.completionRate !== null ? `${periodStats.completionRate}%` : '—'}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {periodStats.completed}/{periodStats.total} signed
                  </span>
                </div>
              </div>

              <div className="pt-3.5">
                <p className="text-xs text-slate-500">Peak Service Month</p>
                <div className="flex items-baseline justify-between mt-1 gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {periodStats.peakMonth ? periodStats.peakMonth.fullLabel : '—'}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#0B5CAD] font-semibold shrink-0">
                    {periodStats.peakMonth ? `${periodStats.peakMonth.total} jobs` : '0 jobs'}
                  </span>
                </div>
              </div>

              <div className="pt-3.5">
                <p className="text-xs text-slate-500">PM vs. Breakdown Mix</p>
                <div className="flex items-baseline justify-between mt-1 text-xs font-mono tabular-nums">
                  <span className="text-[#0B5CAD] font-semibold">
                    {periodStats.pmCount} PM
                  </span>
                  <span className="text-slate-300" aria-hidden="true">/</span>
                  <span className="text-red-700 font-semibold">
                    {periodStats.breakdownCount} Breakdown
                  </span>
                </div>
              </div>

              <div className="pt-3.5">
                <p className="text-xs text-slate-500">Average Measured ΔT</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                    {periodStats.avgDeltaT !== null ? `${periodStats.avgDeltaT.toFixed(1)} °C` : '—'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {periodStats.avgDeltaT === null
                      ? 'No temp logs'
                      : periodStats.avgDeltaT >= 5 && periodStats.avgDeltaT <= 10
                        ? 'Nominal range'
                        : 'Review units'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed pt-3 border-t border-slate-200/80">
            Metrics recalculate live from stored Firestore field service reports.
          </p>
        </aside>
      </div>
    </section>
  );
};
