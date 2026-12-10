import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorText } from '../api';
import type { Location, Transfer } from '../types';
import { Empty, Field, LocationSelect, Notice, Panel, Table, fmt, label, lines, locName, useLoad } from '../ui';

export default function Transfers({ tick }: { tick: number }) {
  const locations = useLoad(() => api<Location[]>('/organisation/locations'));
  const transfers = useLoad(() => api<Transfer[]>('/transfers'), [tick]);
  const [f, setF] = useState({ from: '', to: '', identifiers: '' });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const count = lines(f.identifiers).length;

  async function dispatch(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/transfers', { body: { fromLocationId: f.from, toLocationId: f.to, identifiers: lines(f.identifiers) } });
      setMsg({ kind: 'success', text: 'Transfer dispatched. The units are now in transit.' });
      setF({ ...f, identifiers: '' });
      transfers.reload();
    } catch (err) { setMsg({ kind: 'error', text: errorText(err) }); }
  }

  async function step(id: string, action: 'receive' | 'cancel') {
    try {
      await api(`/transfers/${id}/${action}`, { method: 'POST', body: {} });
      setMsg({ kind: 'success', text: action === 'receive' ? 'Transfer received' : 'Transfer cancelled, units returned to the origin' });
      transfers.reload();
    } catch (err) { setMsg({ kind: 'error', text: errorText(err) }); }
  }

  return (
    <div className="grid2">
      <Panel title="Dispatch a transfer" subtitle="Faulty units can only go to a service centre. Units at a service centre can only return to a warehouse or store.">
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        <form className="form" onSubmit={dispatch}>
          <Field label="From"><LocationSelect value={f.from} onChange={(v) => setF({ ...f, from: v })} locations={locations.data || []} /></Field>
          <Field label="To"><LocationSelect value={f.to} onChange={(v) => setF({ ...f, to: v })} locations={locations.data || []} /></Field>
          <Field label={`Serial numbers / IMEIs (${count})`} hint="One per line"><textarea rows={6} value={f.identifiers} onChange={(e) => setF({ ...f, identifiers: e.target.value })} required /></Field>
          <button className="primary" disabled={!count}>Dispatch {count || ''} unit{count === 1 ? '' : 's'}</button>
        </form>
      </Panel>
      <Panel title="Transfers">
        <Table head={['Created', 'From', 'To', 'Units', 'Status', '']}>
          {transfers.data?.map((t) => (
            <tr key={t.id}>
              <td data-label="Created">{fmt(t.createdAt)}</td>
              <td data-label="From">{locName(locations.data, t.fromLocationId)}</td>
              <td data-label="To">{locName(locations.data, t.toLocationId)}</td>
              <td data-label="Units">{t._count.items}</td>
              <td data-label="Status"><span className={`badge ${t.status.toLowerCase()}`}>{label(t.status)}</span></td>
              <td data-label="Actions">
                {t.status === 'DISPATCHED' && (
                  <div className="actions">
                    <button className="secondary" onClick={() => step(t.id, 'receive')}>Receive</button>
                    <button className="secondary danger" onClick={() => step(t.id, 'cancel')}>Cancel</button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
        {transfers.data && !transfers.data.length && <Empty text="No transfers yet." />}
      </Panel>
    </div>
  );
}
