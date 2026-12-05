import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DataSourceId } from '../api/types';
import { computeWidgetData, formatMetricValue, DATASETS } from '../data/datasets';
import type { WidgetView } from '../sync/projection';

interface WidgetRendererProps {
  widget: WidgetView;
  dataSource: DataSourceId | null;
  draftOverride?: {
    title?: string;
    metric?: string;
    groupBy?: string;
    color?: string;
  };
  isSelected?: boolean;
  onSelect?: () => void;
}

export function WidgetRenderer({
  widget,
  dataSource,
  draftOverride,
  isSelected,
  onSelect,
}: WidgetRendererProps) {
  const title = draftOverride?.title ?? widget.title;
  const metric = draftOverride?.metric ?? widget.metric;
  const groupBy = draftOverride?.groupBy ?? widget.groupBy;
  const color = draftOverride?.color ?? widget.color;

  const computed = computeWidgetData(dataSource, metric, groupBy);
  const ds = dataSource ? DATASETS[dataSource] : undefined;
  const metricFormat = ds?.metrics.find((m) => m.id === metric)?.format ?? 'number';

  return (
    <div
      id={`widget-card-${widget.id}`}
      onClick={onSelect}
      className={`rounded-2xl border p-5 transition-all ${
        onSelect ? 'cursor-pointer' : ''
      } ${
        isSelected
          ? 'border-indigo-400 bg-slate-900/95 ring-2 ring-indigo-500/30'
          : 'border-slate-800 bg-slate-900/75 hover:border-slate-700'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span
            className="inline-block h-2 w-6 rounded-full"
            style={{ backgroundColor: color }}
          />
          <h3 className="mt-1.5 text-base font-semibold text-white">{title}</h3>
          <p className="text-xs text-slate-400">
            {computed.metricLabel}
            {widget.type !== 'kpi' ? ` · by ${computed.groupLabel}` : ''}
          </p>
        </div>
        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider text-slate-300">
          {widget.type}
        </span>
      </div>

      {computed.incompatibleReason && (
        <p className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
          {computed.incompatibleReason}
        </p>
      )}

      <div className="mt-4">
        {widget.type === 'kpi' && (
          <div className="py-4">
            <div className="text-4xl font-bold tracking-tight" style={{ color }}>
              {computed.formattedKpi}
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Aggregated across {computed.series.length} {computed.groupLabel.toLowerCase()} segments
            </p>
          </div>
        )}

        {widget.type === 'bar' && (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={computed.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="group" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="value" fill={color} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {widget.type === 'line' && (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={computed.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="group" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#f8fafc',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke={color}
                  strokeWidth={3}
                  dot={{ r: 4, fill: color }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {widget.type === 'table' && (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/70 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">{computed.groupLabel}</th>
                  <th className="px-3 py-2 text-right">{computed.metricLabel}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {computed.series.map((row) => (
                  <tr key={row.group} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-medium text-slate-200">{row.group}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-100">
                      {formatMetricValue(row.value, metricFormat)}
                    </td>
                  </tr>
                ))}
                {computed.series.length === 0 && (
                  <tr>
                    <td colSpan={2} className="px-3 py-4 text-center text-slate-500">
                      No data rows available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
