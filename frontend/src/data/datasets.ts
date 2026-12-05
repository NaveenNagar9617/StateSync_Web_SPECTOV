import type { DataSourceId } from '../api/types';

export interface DatasetMetricDef {
  id: string;
  label: string;
  aggregation: 'sum' | 'avg';
  format: 'currency' | 'number' | 'percent';
}

export interface DatasetGroupDef {
  id: string;
  label: string;
}

export interface DatasetDef {
  id: DataSourceId;
  name: string;
  description: string;
  metrics: DatasetMetricDef[];
  groupBys: DatasetGroupDef[];
  rows: Record<string, string | number>[];
}

export const DATASETS: Record<DataSourceId, DatasetDef> = {
  sales: {
    id: 'sales',
    name: 'Global Sales Telemetry',
    description: 'Regional revenue, order volume, and enterprise pipeline across Q1–Q2.',
    metrics: [
      { id: 'revenue', label: 'Revenue ($)', aggregation: 'sum', format: 'currency' },
      { id: 'orders', label: 'Orders', aggregation: 'sum', format: 'number' },
      { id: 'avgOrderValue', label: 'Avg Order Value ($)', aggregation: 'avg', format: 'currency' },
      { id: 'conversionRate', label: 'Conversion Rate (%)', aggregation: 'avg', format: 'percent' },
    ],
    groupBys: [
      { id: 'region', label: 'Region' },
      { id: 'category', label: 'Segment' },
      { id: 'month', label: 'Month' },
    ],
    rows: [
      { region: 'North America', category: 'Enterprise', month: 'Jan', revenue: 142000, orders: 38, avgOrderValue: 3737, conversionRate: 4.8 },
      { region: 'North America', category: 'SMB', month: 'Feb', revenue: 98500, orders: 74, avgOrderValue: 1331, conversionRate: 5.2 },
      { region: 'North America', category: 'Self-Serve', month: 'Mar', revenue: 64200, orders: 145, avgOrderValue: 443, conversionRate: 6.4 },
      { region: 'Europe', category: 'Enterprise', month: 'Jan', revenue: 118000, orders: 29, avgOrderValue: 4069, conversionRate: 4.1 },
      { region: 'Europe', category: 'SMB', month: 'Feb', revenue: 84000, orders: 61, avgOrderValue: 1377, conversionRate: 4.9 },
      { region: 'Europe', category: 'Self-Serve', month: 'Apr', revenue: 71300, orders: 162, avgOrderValue: 440, conversionRate: 6.1 },
      { region: 'Asia-Pacific', category: 'Enterprise', month: 'Mar', revenue: 129500, orders: 33, avgOrderValue: 3924, conversionRate: 4.5 },
      { region: 'Asia-Pacific', category: 'SMB', month: 'Apr', revenue: 91200, orders: 68, avgOrderValue: 1341, conversionRate: 5.6 },
      { region: 'Asia-Pacific', category: 'Self-Serve', month: 'Jan', revenue: 53400, orders: 120, avgOrderValue: 445, conversionRate: 5.9 },
      { region: 'Latin America', category: 'Enterprise', month: 'Feb', revenue: 62000, orders: 17, avgOrderValue: 3647, conversionRate: 3.9 },
      { region: 'Latin America', category: 'SMB', month: 'Mar', revenue: 49800, orders: 41, avgOrderValue: 1215, conversionRate: 4.6 },
      { region: 'Latin America', category: 'Self-Serve', month: 'Apr', revenue: 39400, orders: 96, avgOrderValue: 410, conversionRate: 5.4 },
    ],
  },
  signups: {
    id: 'signups',
    name: 'Product Signups & Activation',
    description: 'Acquisition channels, trial activation, MRR growth, and churn metrics.',
    metrics: [
      { id: 'signups', label: 'New Signups', aggregation: 'sum', format: 'number' },
      { id: 'activations', label: 'Activated Teams', aggregation: 'sum', format: 'number' },
      { id: 'mrr', label: 'New MRR ($)', aggregation: 'sum', format: 'currency' },
      { id: 'churnRate', label: 'Churn Rate (%)', aggregation: 'avg', format: 'percent' },
    ],
    groupBys: [
      { id: 'channel', label: 'Channel' },
      { id: 'plan', label: 'Plan Tier' },
      { id: 'month', label: 'Month' },
    ],
    rows: [
      { channel: 'Organic', plan: 'Starter', month: 'Jan', signups: 840, activations: 490, mrr: 14700, churnRate: 2.1 },
      { channel: 'Organic', plan: 'Pro', month: 'Feb', signups: 520, activations: 390, mrr: 35100, churnRate: 1.6 },
      { channel: 'Organic', plan: 'Enterprise', month: 'Mar', signups: 145, activations: 128, mrr: 44800, churnRate: 0.9 },
      { channel: 'Referral', plan: 'Starter', month: 'Jan', signups: 410, activations: 295, mrr: 8850, churnRate: 1.8 },
      { channel: 'Referral', plan: 'Pro', month: 'Mar', signups: 380, activations: 310, mrr: 27900, churnRate: 1.2 },
      { channel: 'Referral', plan: 'Enterprise', month: 'Apr', signups: 112, activations: 102, mrr: 35700, churnRate: 0.7 },
      { channel: 'Paid Search', plan: 'Starter', month: 'Feb', signups: 690, activations: 320, mrr: 9600, churnRate: 3.4 },
      { channel: 'Paid Search', plan: 'Pro', month: 'Mar', signups: 415, activations: 260, mrr: 23400, churnRate: 2.5 },
      { channel: 'Paid Search', plan: 'Enterprise', month: 'Apr', signups: 98, activations: 79, mrr: 27650, churnRate: 1.4 },
      { channel: 'Social', plan: 'Starter', month: 'Jan', signups: 530, activations: 240, mrr: 7200, churnRate: 3.8 },
      { channel: 'Social', plan: 'Pro', month: 'Feb', signups: 290, activations: 185, mrr: 16650, churnRate: 2.7 },
      { channel: 'Social', plan: 'Enterprise', month: 'Apr', signups: 64, activations: 51, mrr: 17850, churnRate: 1.5 },
    ],
  },
};

export interface AggregatedPoint {
  group: string;
  value: number;
  count: number;
}

export interface ComputedWidgetResult {
  kpiValue: number;
  formattedKpi: string;
  metricLabel: string;
  groupLabel: string;
  series: AggregatedPoint[];
  incompatibleReason?: string;
}

export function formatMetricValue(value: number, format: DatasetMetricDef['format']): string {
  if (format === 'currency') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(value);
  }
  if (format === 'percent') {
    return `${value.toFixed(1)}%`;
  }
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
}

export function computeWidgetData(
  dataSource: DataSourceId | null | undefined,
  metricId: string,
  groupById: string,
): ComputedWidgetResult {
  const ds = dataSource ? DATASETS[dataSource] : undefined;
  if (!ds) {
    return {
      kpiValue: 0,
      formattedKpi: '—',
      metricLabel: metricId || 'No metric',
      groupLabel: groupById || 'No grouping',
      series: [],
      incompatibleReason: 'Select a dataset in Step 1 to populate this widget.',
    };
  }

  const metricDef = ds.metrics.find((m) => m.id === metricId) ?? ds.metrics[0];
  const groupDef = ds.groupBys.find((g) => g.id === groupById) ?? ds.groupBys[0];
  const incompatible =
    !ds.metrics.some((m) => m.id === metricId) ||
    !ds.groupBys.some((g) => g.id === groupById);

  const buckets = new Map<string, { sum: number; count: number }>();
  let totalSum = 0;
  for (const row of ds.rows) {
    const key = String(row[groupDef.id] ?? 'Other');
    const val = Number(row[metricDef.id] ?? 0);
    totalSum += val;
    const prev = buckets.get(key) ?? { sum: 0, count: 0 };
    buckets.set(key, { sum: prev.sum + val, count: prev.count + 1 });
  }

  const series: AggregatedPoint[] = Array.from(buckets.entries()).map(([group, agg]) => ({
    group,
    value:
      metricDef.aggregation === 'avg'
        ? Number((agg.sum / agg.count).toFixed(2))
        : Number(agg.sum.toFixed(2)),
    count: agg.count,
  }));

  const kpiValue =
    metricDef.aggregation === 'avg'
      ? Number((totalSum / ds.rows.length).toFixed(2))
      : Number(totalSum.toFixed(2));

  return {
    kpiValue,
    formattedKpi: formatMetricValue(kpiValue, metricDef.format),
    metricLabel: metricDef.label,
    groupLabel: groupDef.label,
    series,
    incompatibleReason: incompatible
      ? `Configured fields (${metricId}/${groupById}) differ from ${ds.name}; previewing ${metricDef.label} by ${groupDef.label}.`
      : undefined,
  };
}
