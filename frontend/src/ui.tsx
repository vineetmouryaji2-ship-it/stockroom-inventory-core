import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { errorText } from './api';
import type { Location } from './types';

export const label = (v: string) => v.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const fmt = (d: string) => new Date(d).toLocaleString();
export const lines = (text: string) => text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fn());
      setError('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, loading, reload };
}

export function Panel(props: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h3>{props.title}</h3>
          {props.subtitle && <p>{props.subtitle}</p>}
        </div>
        {props.action}
      </div>
      {props.children}
    </section>
  );
}

export function Notice(props: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  return <div className={`notice ${props.kind || 'info'}`} role={props.kind === 'error' ? 'alert' : 'status'}>{props.children}</div>;
}

export function Empty(props: { text: string }) {
  return <div className="empty">{props.text}</div>;
}

export function StateBadge({ state }: { state: string }) {
  return <span className={`badge ${state.toLowerCase()}`}>{label(state)}</span>;
}

export function Table(props: { head: string[]; children: ReactNode }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{props.head.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>{props.children}</tbody>
      </table>
    </div>
  );
}

export function Field(props: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      {props.children}
      {props.hint && <small>{props.hint}</small>}
    </label>
  );
}

export function LocationSelect(props: { value: string; onChange: (v: string) => void; locations: Location[]; placeholder?: string }) {
  return (
    <select value={props.value} onChange={(e) => props.onChange(e.target.value)} required>
      <option value="">{props.placeholder || 'Select a location'}</option>
      {props.locations.filter((l) => l.active).map((l) => <option key={l.id} value={l.id}>{l.name} ({label(l.type)})</option>)}
    </select>
  );
}

export const locName = (locations: Location[] | null | undefined, id: string | null) =>
  id ? locations?.find((l) => l.id === id)?.name ?? 'Unknown location' : '-';

export const qs = (o: Record<string, string>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();
