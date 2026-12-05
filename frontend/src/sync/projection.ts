import type { DashboardStatus, DataSourceId, WidgetType } from '../api/types';

export interface FieldRecord {
  path: string;
  value: unknown;
  version: number;
  seq: number;
}

export interface OutboxOpRecord {
  opId: string;
  workspaceId: string;
  type: 'SET' | 'DELETE';
  path: string;
  value: unknown;
  baseVersion: number;
  baseSeq: number;
  status: 'PENDING' | 'INFLIGHT' | 'REJECTED';
  reason?: string | null;
  createdAt: number;
}

export interface ConflictRecord {
  id: string;
  workspaceId: string;
  deviceId: string;
  opId: string;
  type: string;
  path: string;
  mine: unknown;
  theirs: unknown;
  theirsVersion: number;
  resolvedAt?: string | null;
}

export interface WidgetView {
  id: string;
  exists: boolean;
  type: WidgetType;
  title: string;
  metric: string;
  groupBy: string;
  color: string;
  order: number;
  versions: {
    _exists: number;
    type: number;
    title: number;
    metric: number;
    groupBy: number;
    color: number;
    order: number;
  };
}

export interface DashboardView {
  title: string;
  dataSource: DataSourceId | null;
  status: DashboardStatus;
  widgets: WidgetView[];
  fieldValues: Record<string, unknown>;
  fieldVersions: Record<string, number>;
}

export const WIDGET_COLORS = [
  '#6366f1', // Indigo
  '#0ea5e9', // Sky
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ec4899', // Pink
  '#8b5cf6', // Violet
];

export function computeOrderBetween(prevOrder?: number, nextOrder?: number): number {
  if (prevOrder !== undefined && nextOrder !== undefined) {
    return (prevOrder + nextOrder) / 2;
  }
  if (prevOrder !== undefined) {
    return prevOrder + 1000;
  }
  if (nextOrder !== undefined) {
    return nextOrder - 1000;
  }
  return 1000;
}

export function projectDashboardState(
  confirmedFields: FieldRecord[],
  outboxOps: OutboxOpRecord[] = [],
  openConflicts: ConflictRecord[] = [],
): DashboardView {
  const values: Record<string, unknown> = {};
  const versions: Record<string, number> = {};

  for (const field of confirmedFields) {
    values[field.path] = field.value;
    versions[field.path] = field.version;
  }

  // Rule 1: Overlay unsent outbox ops (INFLIGHT first, then PENDING; never silently drop)
  const activeOps = outboxOps
    .filter((op) => op.status === 'INFLIGHT' || op.status === 'PENDING')
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'INFLIGHT' ? -1 : 1;
      }
      return a.createdAt - b.createdAt;
    });

  for (const op of activeOps) {
    if (op.type === 'DELETE' && op.path.startsWith('widgets/')) {
      const widgetId = op.path.slice('widgets/'.length);
      values[`widgets/${widgetId}/_exists`] = false;
    } else if (op.type === 'SET') {
      values[op.path] = op.value;
    }
  }

  // Rule 1: Overlay open conflicts ("mine" value)
  for (const conflict of openConflicts) {
    if (conflict.resolvedAt) continue;
    if (conflict.type === 'DELETE_ON_EDITED' && conflict.path.startsWith('widgets/')) {
      const widgetId = conflict.path.slice('widgets/'.length);
      values[`widgets/${widgetId}/_exists`] = false;
    } else if (conflict.path.startsWith('widgets/') && conflict.type === 'EDIT_ON_DELETED') {
      const parts = conflict.path.split('/');
      if (parts.length === 3) {
        values[`widgets/${parts[1]}/_exists`] = true;
      }
      values[conflict.path] = conflict.mine;
    } else {
      values[conflict.path] = conflict.mine;
    }
  }

  // Group widget paths
  const widgetIds = new Set<string>();
  for (const path of Object.keys(values)) {
    if (path.startsWith('widgets/')) {
      const parts = path.split('/');
      if (parts.length >= 2 && parts[1]) {
        widgetIds.add(parts[1]);
      }
    }
  }

  const widgets: WidgetView[] = [];
  for (const id of widgetIds) {
    const exists = values[`widgets/${id}/_exists`];
    if (exists !== true) continue;

    const typeVal = values[`widgets/${id}/type`];
    const type: WidgetType =
      typeVal === 'kpi' || typeVal === 'bar' || typeVal === 'line' || typeVal === 'table'
        ? typeVal
        : 'kpi';

    widgets.push({
      id,
      exists: true,
      type,
      title: typeof values[`widgets/${id}/title`] === 'string'
        ? (values[`widgets/${id}/title`] as string)
        : 'Untitled Widget',
      metric: typeof values[`widgets/${id}/metric`] === 'string'
        ? (values[`widgets/${id}/metric`] as string)
        : 'revenue',
      groupBy: typeof values[`widgets/${id}/groupBy`] === 'string'
        ? (values[`widgets/${id}/groupBy`] as string)
        : 'region',
      color: typeof values[`widgets/${id}/color`] === 'string'
        ? (values[`widgets/${id}/color`] as string)
        : WIDGET_COLORS[0],
      order: typeof values[`widgets/${id}/order`] === 'number'
        ? (values[`widgets/${id}/order`] as number)
        : 1000,
      versions: {
        _exists: versions[`widgets/${id}/_exists`] ?? 0,
        type: versions[`widgets/${id}/type`] ?? 0,
        title: versions[`widgets/${id}/title`] ?? 0,
        metric: versions[`widgets/${id}/metric`] ?? 0,
        groupBy: versions[`widgets/${id}/groupBy`] ?? 0,
        color: versions[`widgets/${id}/color`] ?? 0,
        order: versions[`widgets/${id}/order`] ?? 0,
      },
    });
  }

  widgets.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  const rawDs = values['dashboard/dataSource'];
  const dataSource: DataSourceId | null =
    rawDs === 'sales' || rawDs === 'signups' ? rawDs : null;

  const rawStatus = values['dashboard/status'];
  const status: DashboardStatus = rawStatus === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';

  return {
    title:
      typeof values['dashboard/title'] === 'string'
        ? (values['dashboard/title'] as string)
        : 'Untitled Dashboard',
    dataSource,
    status,
    widgets,
    fieldValues: values,
    fieldVersions: versions,
  };
}
