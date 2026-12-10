import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import type { LedgerEntry, Location } from '../types';
import { Empty, Notice, Panel, StateBadge, Table, fmt, label, locName, qs, useLoad } from '../ui';

const TYPES = ['RECEIVED', 'IMPORTED', 'TRANSFER_DISPATCHED', 'TRANSFER_RECEIVED', 'TRANSFER_CANCELLED', 'FAULT_REPORTED', 'SOLD', 'COUNT_MISSING'];
type Page = { items: LedgerEntry[]; nextCursor: string | null };

export default function Ledger({ tick }: { tick: number }) {
  const [identifier, setIdentifier] = useState('');
  const [type, setType] = useState('');
  const [rows, setRows] = useState<LedgerEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState('');
  const locations = useLoad(() => api<Location[]>('/organisation/locations'));
  const query = (cursor?: string) => qs({ take: '50', identifier, type, cursor: cursor ?? '' });

  async function load(cursor?: string) {
    try {
      const page = await api<Page>(`/ledger?${query(cursor)}`);
      setRows((prev) => (cursor ? [...prev, ...page.items] : page.items));
      setNext(page.nextCursor);
      setError('');
    } catch (e) { setError(errorText(e)); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [identifier, type, tick]);

  return (
    <Panel title="Stock ledger" subtitle="Every movement, newest first. Entries are permanent: they cannot be edited or deleted.">
      <div className="toolbar">
        <input placeholder="Search serial / IMEI" value={identifier} onChange={(e) => setIdentifier(e.target.value)} aria-label="Search ledger" />
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by movement type">
          <option value="">All movements</option>
          {TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
        </select>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      <Table head={['When', 'Movement', 'Serial / IMEI', 'From', 'To', 'State change', 'Note']}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td data-label="When">{fmt(r.createdAt)}</td>
            <td data-label="Movement">{label(r.type)}</td>
            <td data-label="Serial / IMEI"><b>{r.identifier}</b></td>
            <td data-label="From">{locName(locations.data, r.fromLocationId)}</td>
            <td data-label="To">{locName(locations.data, r.toLocationId)}</td>
            <td data-label="State change">{r.fromState ? <StateBadge state={r.fromState} /> : '-'} {'->'} {r.toState ? <StateBadge state={r.toState} /> : '-'}</td>
            <td data-label="Note">{r.note}</td>
          </tr>
        ))}
      </Table>
      {!rows.length && <Empty text="No ledger entries yet." />}
      {next && <button className="secondary" onClick={() => load(next)}>Load more</button>}
    </Panel>
  );
}
