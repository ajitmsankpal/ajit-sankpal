import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  FilePlus2,
  PieChart as PieChartIcon,
  Search,
  X,
} from 'lucide-react';
import type { AmcStatus, ClientSite, ServiceReport, ServiceType } from '../types/hvac';

interface ClientAnalyticsViewProps {
  reports: ServiceReport[];
  clients: ClientSite[];
  loading: boolean;
  isBootstrappedAdmin?: boolean;
  adminScopeAll?: boolean;
  onChangeAdminScope?: (all: boolean) => void;
  onInspectClientReports: (clientName: string, serviceType?: ServiceType) => void;
  onCreateReportForClient: (client?: ClientSite) => void;
}

type TimeframeKey = 'all' | '12m' | '90d';
type RankSortMode = 'visits' | 'attention';

interface ServiceSeriesMeta {
  key: ServiceType;
  label: string;
  shortLabel: string;
  color: string;
}

const SERVICE_TYPE_SERIES: ServiceSeriesMeta[] = [
  {
    key: 'Preventive Maintenance',
    label: 'Preventive Maintenance',
    shortLabel: 'PM',
    color: '#0B5CAD',
  },
  {
    key: 'Breakdown Repair',
    label: 'Breakdown Repair',
    shortLabel: 'Breakdown',
    color: '#DC2626',
  },
  {
    key: 'AMC Inspection',
    label: 'AMC Inspection',
    shortLabel: 'AMC',
    color: '#0891B2',
  },
  {
    key: 'Commissioning',
    label: 'Commissioning',
    shortLabel: 'Commissioning',
    color: '#4F46E5',
  },
  {
    key: 'Installation',
    label: 'Installation',
    shortLabel: 'Installation',
    color: '#64748B',
  },
];

interface ClientBucket {
  key: string;
  displayName: string;
  matchedClient?: ClientSite;
  amcStatus: AmcStatus | 'Unlisted';
  totalVisits: number;
  counts: Record<ServiceType, number>;
  breakdownCount: number;
  followUpCount: number;
  completedCount: number;
  latestServiceDate: string;
  attentionScore: number;
}

function normalizeClientKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function createEmptyCounts(): Record<ServiceType, number> {
  return {
    'Preventive Maintenance': 0,
    'Breakdown Repair': 0,
    'AMC Inspection': 0,
    Commissioning: 0,
    Installation: 0,
  };
}

function getCutoffDateString(daysBack: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysBack);
  return date.toISOString().slice(0, 10);
}

function formatAmcColor(status: AmcStatus | 'Unlisted'): string {
  switch (status) {
    case 'Active AMC':
      return 'text-emerald-700';
    case 'Warranty':
      return 'text-[#0B5CAD]';
    case 'Expired':
      return 'text-red-700';
    default:
      return 'text-slate-500';
  }
}

export const ClientAnalyticsView: React.FC<ClientAnalyticsViewProps> = ({
  reports,
  clients,
  loading,
  isBootstrappedAdmin = false,
  adminScopeAll = false,
  onChangeAdminScope,
  onInspectClientReports,
  onCreateReportForClient,
}) => {
  const [timeframe, setTimeframe] = useState<TimeframeKey>('all');
  const [sortMode, setSortMode] = useState<RankSortMode>('visits');
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClientKey, setSelectedClientKey] = useState<string | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<ServiceType | null>(null);
  const [lockedSlice, setLockedSlice] = useState<ServiceType | null>(null);

  const timeframeReports = useMemo(() => {
    if (timeframe === 'all') return reports;
    const cutoff = getCutoffDateString(timeframe === '90d' ? 90 : 365);
    return reports.filter((rep) => (rep.serviceDate || '') >= cutoff);
  }, [reports, timeframe]);

  const clientBuckets = useMemo<ClientBucket[]>(() => {
    const clientById = new Map<string, ClientSite>();
    const clientByName = new Map<string, ClientSite>();
    for (const c of clients) {
      clientById.set(c.id, c);
      const norm = normalizeClientKey(c.companyName);
      if (norm && !clientByName.has(norm)) {
        clientByName.set(norm, c);
      }
    }

    const bucketMap = new Map<string, ClientBucket>();

    for (const rep of timeframeReports) {
      const matchedById = rep.clientId ? clientById.get(rep.clientId) : undefined;
      const normReportName = normalizeClientKey(rep.clientName || '');
      const matchedByName =
        !matchedById && normReportName ? clientByName.get(normReportName) : undefined;
      const matchedClient = matchedById ?? matchedByName;

      const bucketKey = matchedClient
        ? `client:${matchedClient.id}`
        : normReportName
          ? `name:${normReportName}`
          : 'name:unspecified-client';

      let bucket = bucketMap.get(bucketKey);
      if (!bucket) {
        bucket = {
          key: bucketKey,
          displayName:
            matchedClient?.companyName.trim() ||
            rep.clientName.trim() ||
            'Unspecified Client',
          matchedClient,
          amcStatus: matchedClient?.amcStatus ?? 'Unlisted',
          totalVisits: 0,
          counts: createEmptyCounts(),
          breakdownCount: 0,
          followUpCount: 0,
          completedCount: 0,
          latestServiceDate: rep.serviceDate || '',
          attentionScore: 0,
        };
        bucketMap.set(bucketKey, bucket);
      }

      bucket.totalVisits += 1;
      if (rep.serviceType in bucket.counts) {
        bucket.counts[rep.serviceType] += 1;
      }
      if (rep.serviceType === 'Breakdown Repair') {
        bucket.breakdownCount += 1;
      }
      if (rep.status === 'Requires Follow-up') {
        bucket.followUpCount += 1;
      }
      if (rep.status === 'Completed') {
        bucket.completedCount += 1;
      }
      if ((rep.serviceDate || '') > bucket.latestServiceDate) {
        bucket.latestServiceDate = rep.serviceDate || '';
      }
    }

    const list = Array.from(bucketMap.values()).map((b) => ({
      ...b,
      attentionScore: b.breakdownCount * 2 + b.followUpCount * 2 + b.totalVisits,
    }));

    list.sort((a, b) => {
      if (sortMode === 'attention') {
        const aUrgent = a.breakdownCount + a.followUpCount;
        const bUrgent = b.breakdownCount + b.followUpCount;
        if (bUrgent !== aUrgent) return bUrgent - aUrgent;
        if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
      } else {
        if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
        const aUrgent = a.breakdownCount + a.followUpCount;
        const bUrgent = b.breakdownCount + b.followUpCount;
        if (bUrgent !== aUrgent) return bUrgent - aUrgent;
      }
      return b.latestServiceDate.localeCompare(a.latestServiceDate);
    });

    return list;
  }, [timeframeReports, clients, sortMode]);

  // Resolve effective selected client: defaults to #1 highest-attention client if available
  const effectiveSelectedKey = useMemo(() => {
    if (selectedClientKey === 'ALL') return 'ALL';
    if (selectedClientKey && clientBuckets.some((b) => b.key === selectedClientKey)) {
      return selectedClientKey;
    }
    return clientBuckets.length > 0 ? clientBuckets[0].key : 'ALL';
  }, [selectedClientKey, clientBuckets]);

  const selectedBucket = useMemo(() => {
    if (effectiveSelectedKey === 'ALL') return null;
    return clientBuckets.find((b) => b.key === effectiveSelectedKey) ?? null;
  }, [effectiveSelectedKey, clientBuckets]);

  const selectedRankIndex = useMemo(() => {
    if (!selectedBucket) return -1;
    return clientBuckets.findIndex((b) => b.key === selectedBucket.key);
  }, [clientBuckets, selectedBucket]);

  // Portfolio aggregate counts for "All Clients"
  const aggregateCounts = useMemo(() => {
    const counts = createEmptyCounts();
    let breakdowns = 0;
    let followUps = 0;
    let latestDate = '';
    for (const rep of timeframeReports) {
      if (rep.serviceType in counts) {
        counts[rep.serviceType] += 1;
      }
      if (rep.serviceType === 'Breakdown Repair') breakdowns += 1;
      if (rep.status === 'Requires Follow-up') followUps += 1;
      if ((rep.serviceDate || '') > latestDate) latestDate = rep.serviceDate || '';
    }
    return {
      totalVisits: timeframeReports.length,
      counts,
      breakdownCount: breakdowns,
      followUpCount: followUps,
      latestServiceDate: latestDate,
    };
  }, [timeframeReports]);

  const activeCounts = selectedBucket ? selectedBucket.counts : aggregateCounts.counts;
  const activeTotal = selectedBucket ? selectedBucket.totalVisits : aggregateCounts.totalVisits;

  const visibleClientsList = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clientBuckets;
    return clientBuckets.filter(
      (b) =>
        b.displayName.toLowerCase().includes(q) ||
        b.amcStatus.toLowerCase().includes(q)
    );
  }, [clientBuckets, clientSearch]);

  const maxClientVisits = useMemo(() => {
    return Math.max(1, ...clientBuckets.map((b) => b.totalVisits));
  }, [clientBuckets]);

  // Build SVG Doughnut segments cleanly with stroke-dasharray / stroke-dashoffset
  const doughnutGeometry = useMemo(() => {
    const radius = 84;
    const circumference = 2 * Math.PI * radius;
    const nonZero = SERVICE_TYPE_SERIES.filter((s) => activeCounts[s.key] > 0);
    const gap = nonZero.length > 1 ? 3 : 0;

    let cumulativeFraction = 0;
    const segments = nonZero.map((series) => {
      const count = activeCounts[series.key];
      const fraction = activeTotal > 0 ? count / activeTotal : 0;
      const rawLength = fraction * circumference;
      const visibleLength = Math.max(2, rawLength - gap);
      const offset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;

      return {
        ...series,
        count,
        fraction,
        percent: fraction * 100,
        dashArray: `${visibleLength} ${circumference - visibleLength}`,
        dashOffset: offset,
      };
    });

    return { radius, circumference, segments };
  }, [activeCounts, activeTotal]);

  const activeSliceKey = hoveredSlice ?? lockedSlice;
  const activeSliceData = useMemo(() => {
    if (!activeSliceKey) return null;
    const series = SERVICE_TYPE_SERIES.find((s) => s.key === activeSliceKey);
    if (!series) return null;
    const count = activeCounts[series.key] || 0;
    const percent = activeTotal > 0 ? (count / activeTotal) * 100 : 0;
    return { ...series, count, percent };
  }, [activeSliceKey, activeCounts, activeTotal]);

  const summaryMetrics = useMemo(() => {
    const clientsServiced = clientBuckets.length;
    const topClient = clientBuckets[0] ?? null;
    const urgentCount = timeframeReports.filter(
      (r) => r.serviceType === 'Breakdown Repair' || r.status === 'Requires Follow-up'
    ).length;
    const avgVisits =
      clientsServiced > 0 ? timeframeReports.length / clientsServiced : 0;

    return {
      clientsServiced,
      topClient,
      urgentCount,
      avgVisits,
    };
  }, [clientBuckets, timeframeReports]);

  const handleSelectClient = (key: string) => {
    setSelectedClientKey(key);
    setHoveredSlice(null);
    setLockedSlice(null);
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Client Analytics
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Service type distribution per client and visit frequency ranking to identify high-attention sites.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isBootstrappedAdmin && onChangeAdminScope && (
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => onChangeAdminScope(false)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  !adminScopeAll
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Reports
              </button>
              <button
                type="button"
                onClick={() => onChangeAdminScope(true)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  adminScopeAll
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Company Reports
              </button>
            </div>
          )}

          {/* Timeframe segmented filter */}
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200"
            role="group"
            aria-label="Analytics timeframe"
          >
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: '12m', label: '12 Months' },
                { id: '90d', label: '90 Days' },
              ] as { id: TimeframeKey; label: string }[]
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  timeframe === tf.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Loading Skeleton State */}
      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="p-5 space-y-2">
                <div className="h-3 w-24 bg-slate-100 rounded animate-pulse" />
                <div className="h-7 w-20 bg-slate-100 rounded animate-pulse" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 h-[420px] flex items-center justify-center">
              <div className="w-48 h-48 rounded-full border-[24px] border-slate-100 animate-pulse" />
            </div>
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 bg-slate-50 rounded-lg animate-pulse" />
              ))}
            </div>
          </div>
        </div>
      ) : reports.length === 0 ? (
        /* Empty State: No reports at all */
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center space-y-3">
          <PieChartIcon className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              No client analytics data yet
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Log your first HVAC service report to visualize per-client service type breakdowns and track which facilities need frequent field attention.
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => onCreateReportForClient()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Create First Service Report
            </button>
          </div>
        </div>
      ) : timeframeReports.length === 0 ? (
        /* Empty State: No reports in selected timeframe */
        <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center space-y-3">
          <PieChartIcon className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              No service reports recorded in the selected timeframe
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Switch back to All Time to review historical service type distribution across your clients.
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setTimeframe('all')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap cursor-pointer"
            >
              Show All Time
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 4-Column Flat Metric Strip (Single-Elevation, Tabular Numerals) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs text-slate-500">Clients Serviced</p>
              <div className="flex items-baseline gap-2 mt-1">
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {summaryMetrics.clientsServiced}
                </p>
                {clients.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    / {clients.length} total
                  </span>
                )}
              </div>
            </div>

            <div className="p-5 min-w-0">
              <p className="text-xs text-slate-500">Highest-Attention Client</p>
              <p
                className="text-sm font-bold text-slate-900 truncate mt-1.5"
                title={summaryMetrics.topClient?.displayName}
              >
                {summaryMetrics.topClient?.displayName ?? '—'}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#0B5CAD] mt-0.5">
                {summaryMetrics.topClient
                  ? `${summaryMetrics.topClient.totalVisits} ${
                      summaryMetrics.topClient.totalVisits === 1 ? 'visit' : 'visits'
                    }`
                  : '—'}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs text-slate-500">Breakdowns &amp; Follow-Ups</p>
              <p
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  summaryMetrics.urgentCount > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {summaryMetrics.urgentCount}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs text-slate-500">Avg. Visits / Client</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {summaryMetrics.avgVisits.toFixed(1)}
              </p>
            </div>
          </div>

          {/* Main 2-Column Split: Doughnut Visualization + Client Attention Ranking */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT: Per-Client Service Type Distribution Doughnut Chart */}
            <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Service Type Distribution
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {selectedBucket
                      ? `Breakdown for ${selectedBucket.displayName}`
                      : `Combined distribution across all ${clientBuckets.length} serviced clients`}
                  </p>
                </div>

                {/* Client selector dropdown */}
                <div className="w-full sm:w-64 shrink-0">
                  <label htmlFor="analytics-client-select" className="sr-only">
                    Select client for service distribution
                  </label>
                  <select
                    id="analytics-client-select"
                    value={effectiveSelectedKey}
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B5CAD] cursor-pointer"
                  >
                    <option value="ALL">
                      All Clients ({timeframeReports.length} visits)
                    </option>
                    {clientBuckets.map((bucket, idx) => (
                      <option key={bucket.key} value={bucket.key}>
                        #{idx + 1} {bucket.displayName} ({bucket.totalVisits}{' '}
                        {bucket.totalVisits === 1 ? 'visit' : 'visits'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Doughnut SVG + Interactive Breakdown Legend */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center py-1">
                {/* Interactive Doughnut Chart */}
                <div className="md:col-span-6 flex flex-col items-center justify-center">
                  <div className="relative w-[228px] h-[228px]">
                    <svg
                      viewBox="0 0 228 228"
                      className="w-full h-full -rotate-90 overflow-visible"
                      role="img"
                      aria-label={`Doughnut chart showing service type distribution for ${
                        selectedBucket ? selectedBucket.displayName : 'All Clients'
                      }`}
                    >
                      {/* Base subtle track ring */}
                      <circle
                        cx="114"
                        cy="114"
                        r={doughnutGeometry.radius}
                        fill="none"
                        stroke="#F1F5F9"
                        strokeWidth="30"
                      />

                      {doughnutGeometry.segments.map((seg) => {
                        const isActive = activeSliceKey === seg.key;
                        const isDimmed = activeSliceKey !== null && !isActive;
                        return (
                          <circle
                            key={seg.key}
                            cx="114"
                            cy="114"
                            r={doughnutGeometry.radius}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth={isActive ? 35 : 30}
                            strokeDasharray={seg.dashArray}
                            strokeDashoffset={seg.dashOffset}
                            opacity={isDimmed ? 0.3 : 1}
                            role="button"
                            tabIndex={0}
                            aria-label={`${seg.label}: ${seg.count} visits (${seg.percent.toFixed(1)}%)`}
                            onMouseEnter={() => setHoveredSlice(seg.key)}
                            onMouseLeave={() => setHoveredSlice(null)}
                            onFocus={() => setHoveredSlice(seg.key)}
                            onBlur={() => setHoveredSlice(null)}
                            onClick={() =>
                              setLockedSlice((prev) => (prev === seg.key ? null : seg.key))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setLockedSlice((prev) =>
                                  prev === seg.key ? null : seg.key
                                );
                              }
                            }}
                            className="transition-all duration-200 cursor-pointer focus:outline-none"
                          />
                        );
                      })}
                    </svg>

                    {/* Center Dynamic KPI Readout */}
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                      {activeSliceData ? (
                        <>
                          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 leading-none">
                            {activeSliceData.count}
                          </span>
                          <span
                            className="text-xs font-mono font-semibold tabular-nums mt-1"
                            style={{ color: activeSliceData.color }}
                          >
                            {activeSliceData.percent.toFixed(1)}%
                          </span>
                          <span className="text-[11px] font-medium text-slate-600 mt-1 leading-tight max-w-[116px]">
                            {activeSliceData.label}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 leading-none">
                            {activeTotal}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 mt-1.5">
                            {activeTotal === 1 ? 'Total Visit' : 'Total Visits'}
                          </span>
                          <span className="text-[10.5px] font-mono tabular-nums text-[#0B5CAD] mt-1">
                            {selectedBucket
                              ? `Rank #${selectedRankIndex + 1}`
                              : `${clientBuckets.length} Clients`}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {lockedSlice && (
                    <button
                      type="button"
                      onClick={() => setLockedSlice(null)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      Clear slice selection
                    </button>
                  )}
                </div>

                {/* Interactive Service Type Breakdown List */}
                <div className="md:col-span-6 space-y-2.5">
                  {SERVICE_TYPE_SERIES.map((series) => {
                    const count = activeCounts[series.key] || 0;
                    const percent = activeTotal > 0 ? (count / activeTotal) * 100 : 0;
                    const isSelected = activeSliceKey === series.key;
                    const isEmpty = count === 0;

                    return (
                      <button
                        key={series.key}
                        type="button"
                        disabled={isEmpty}
                        onMouseEnter={() => {
                          if (!isEmpty) setHoveredSlice(series.key);
                        }}
                        onMouseLeave={() => setHoveredSlice(null)}
                        onClick={() => {
                          if (!isEmpty) {
                            setLockedSlice((prev) =>
                              prev === series.key ? null : series.key
                            );
                          }
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                          isSelected
                            ? 'bg-slate-50 border-slate-300'
                            : 'bg-white border-transparent hover:bg-slate-50/80'
                        } ${isEmpty ? 'opacity-45 cursor-default' : 'cursor-pointer'}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                              style={{ backgroundColor: series.color }}
                              aria-hidden="true"
                            />
                            <span className="font-medium text-slate-800 truncate">
                              {series.label}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums shrink-0 flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{count}</span>
                            <span className="text-slate-400 w-11 text-right">
                              {percent.toFixed(0)}%
                            </span>
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${percent}%`,
                              backgroundColor: series.color,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Contextual Client Summary & Action Footer */}
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                {selectedBucket ? (
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                    <span className={`font-semibold ${formatAmcColor(selectedBucket.amcStatus)}`}>
                      {selectedBucket.amcStatus}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Last visit: {selectedBucket.latestServiceDate || '—'}
                    </span>
                    {selectedBucket.breakdownCount > 0 && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-medium text-red-700 font-mono tabular-nums">
                          {selectedBucket.breakdownCount}{' '}
                          {selectedBucket.breakdownCount === 1 ? 'Breakdown' : 'Breakdowns'}
                        </span>
                      </>
                    )}
                    {selectedBucket.followUpCount > 0 && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-medium text-amber-700 font-mono tabular-nums">
                          {selectedBucket.followUpCount} Follow-up
                        </span>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>Portfolio Overview</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {aggregateCounts.breakdownCount} Breakdowns
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {aggregateCounts.followUpCount} Pending Follow-ups
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  {selectedBucket && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectClientReports(
                          selectedBucket.displayName,
                          lockedSlice ?? undefined
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      View Reports
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onCreateReportForClient(selectedBucket?.matchedClient)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B5CAD] rounded-lg hover:bg-[#094B8E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    {selectedBucket ? 'Log Visit' : 'New Report'}
                  </button>
                </div>
              </div>
            </section>

            {/* RIGHT: Client Attention Frequency Ranking */}
            <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-200 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Client Attention Ranking
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Select any client to inspect its service type doughnut.
                    </p>
                  </div>

                  {/* Sort toggle */}
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSortMode('visits')}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        sortMode === 'visits'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Visits
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortMode('attention')}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        sortMode === 'attention'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Urgent
                    </button>
                  </div>
                </div>

                {clientBuckets.length > 4 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Filter clients..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B5CAD]"
                    />
                  </div>
                )}
              </div>

              {/* All Clients Overview Row */}
              <button
                type="button"
                onClick={() => handleSelectClient('ALL')}
                className={`w-full text-left px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  effectiveSelectedKey === 'ALL'
                    ? 'bg-[#0B5CAD]/[0.06]'
                    : 'hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 truncate">
                    All Clients Overview
                  </span>
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 shrink-0">
                  {timeframeReports.length} total
                </span>
              </button>

              {/* Ranked Client Rows */}
              <div className="divide-y divide-slate-100 overflow-y-auto max-h-[430px]">
                {visibleClientsList.length === 0 ? (
                  <div className="py-10 px-5 text-center text-xs text-slate-500">
                    No clients match &ldquo;{clientSearch}&rdquo;.
                  </div>
                ) : (
                  visibleClientsList.map((bucket) => {
                    const globalRank =
                      clientBuckets.findIndex((b) => b.key === bucket.key) + 1;
                    const isSelected = effectiveSelectedKey === bucket.key;
                    const relativeBarWidth = Math.max(
                      12,
                      Math.round((bucket.totalVisits / maxClientVisits) * 100)
                    );

                    return (
                      <button
                        key={bucket.key}
                        type="button"
                        onClick={() => handleSelectClient(bucket.key)}
                        className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#0B5CAD]/[0.06]'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="flex items-baseline gap-2.5 min-w-0">
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-400 shrink-0">
                              {String(globalRank).padStart(2, '0')}
                            </span>
                            <span
                              className={`text-xs font-semibold truncate ${
                                isSelected ? 'text-[#0B5CAD]' : 'text-slate-900'
                              }`}
                            >
                              {bucket.displayName}
                            </span>
                          </div>
                          <span className="font-mono text-xs font-bold tabular-nums text-slate-900 whitespace-nowrap shrink-0">
                            {bucket.totalVisits}{' '}
                            <span className="font-sans font-normal text-slate-400">
                              {bucket.totalVisits === 1 ? 'visit' : 'visits'}
                            </span>
                          </span>
                        </div>

                        {/* Unboxed metadata row */}
                        <div className="mt-1 pl-6 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                          <span className={formatAmcColor(bucket.amcStatus)}>
                            {bucket.amcStatus}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {bucket.latestServiceDate || '—'}
                          </span>
                          {bucket.breakdownCount > 0 && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-red-700 font-medium font-mono tabular-nums">
                                {bucket.breakdownCount} breakdown
                                {bucket.breakdownCount === 1 ? '' : 's'}
                              </span>
                            </>
                          )}
                          {bucket.followUpCount > 0 && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-amber-700 font-medium font-mono tabular-nums">
                                {bucket.followUpCount} follow-up
                              </span>
                            </>
                          )}
                        </div>

                        {/* Proportional stacked service-type mix bar */}
                        <div className="mt-2 pl-6">
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full flex rounded-full overflow-hidden transition-all duration-300"
                              style={{ width: `${relativeBarWidth}%` }}
                            >
                              {SERVICE_TYPE_SERIES.map((series) => {
                                const count = bucket.counts[series.key];
                                if (!count) return null;
                                const pct = (count / bucket.totalVisits) * 100;
                                return (
                                  <div
                                    key={series.key}
                                    style={{
                                      width: `${pct}%`,
                                      backgroundColor: series.color,
                                    }}
                                    title={`${series.label}: ${count}`}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
