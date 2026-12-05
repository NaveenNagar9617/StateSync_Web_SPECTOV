import { describe, expect, it } from 'vitest';
import { computeWidgetData } from '../data/datasets';
import { computeOrderBetween, projectDashboardState } from './projection';

describe('Phase 1 projection & datasets', () => {
  it('computes midpoint ordering cleanly', () => {
    expect(computeOrderBetween(undefined, undefined)).toBe(1000);
    expect(computeOrderBetween(1000, undefined)).toBe(2000);
    expect(computeOrderBetween(undefined, 1000)).toBe(0);
    expect(computeOrderBetween(1000, 2000)).toBe(1500);
  });

  it('projects dashboard fields and sorted widgets', () => {
    const view = projectDashboardState([
      { path: 'dashboard/title', value: 'Q1 Sales', version: 1, seq: 1 },
      { path: 'dashboard/dataSource', value: 'sales', version: 1, seq: 2 },
      { path: 'widgets/w2/_exists', value: true, version: 1, seq: 3 },
      { path: 'widgets/w2/type', value: 'bar', version: 1, seq: 3 },
      { path: 'widgets/w2/title', value: 'Second', version: 1, seq: 3 },
      { path: 'widgets/w2/order', value: 2000, version: 1, seq: 3 },
      { path: 'widgets/w1/_exists', value: true, version: 1, seq: 4 },
      { path: 'widgets/w1/type', value: 'kpi', version: 1, seq: 4 },
      { path: 'widgets/w1/title', value: 'First', version: 1, seq: 4 },
      { path: 'widgets/w1/order', value: 1000, version: 1, seq: 4 },
    ]);

    expect(view.title).toBe('Q1 Sales');
    expect(view.dataSource).toBe('sales');
    expect(view.widgets.map((w) => w.id)).toEqual(['w1', 'w2']);
  });

  it('aggregates built-in sales and signups datasets', () => {
    const sales = computeWidgetData('sales', 'revenue', 'region');
    expect(sales.series.length).toBe(4);
    expect(sales.kpiValue).toBeGreaterThan(0);

    const signups = computeWidgetData('signups', 'signups', 'channel');
    expect(signups.series.length).toBe(4);
    expect(signups.kpiValue).toBeGreaterThan(0);
  });
});
