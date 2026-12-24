import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorText } from '../api';
import type { CountSession, Location } from '../types';
import { Empty, Field, LocationSelect, Notice, Panel, StateBadge, Table, fmt, label, lines, locName, useLoad } from '../ui';

export default function Counts() {
  const locations = useLoad(() => api<Location[]>('/organisation/locations'));
  const sessions = useLoad(() => api<CountSession[]>('/counts'));
  const [locationId, setLocationId] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [scan, setScan] = useState('');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const current = sessions.data?.find((s) => s.id === openId) || null;

  async function run(action: () => Promise<unknown>, done?: string) {
    try { await action(); if (done) setMsg({ kind: 'success', text: done }); await sessions.reload(); } catch (e) { setMsg({ kind: 'error', text: errorText(e) }); }
  }

  const start = (e: FormEvent) => { e.preventDefault(); run(async () => { const s = await api<CountSession>('/counts', { body: { locationId } }); setOpenId(s.id); }, 'Count started'); };
  const add = (e: FormEvent) => { e.preventDefault(); run(async () => { await api(`/counts/${openId}/scan`, { body: { identifiers: lines(scan) } }); setScan(''); }, 'Scanned units saved'); };

  return (
    <>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="grid2">
        <Panel title="Start a physical count" subtitle="Count the units at one location, then compare them with the system.">
          <form className="form" onSubmit={start}>
            <Field label="Location"><LocationSelect value={locationId} onChange={setLocationId} locations={locations.data || []} /></Field>
            <button className="primary">Start count</button>
          </form>
          <Table head={['Started', 'Location', 'Status', '']}>
            {sessions.data?.map((s) => (
              <tr key={s.id} className={`clickable ${s.id === openId ? 'active' : ''}`} onClick={() => setOpenId(s.id)}>
                <td data-label="Started">{fmt(s.createdAt)}</td><td data-label="Location">{locName(locations.data, s.locationId)}</td>
                <td data-label="Status">{label(s.status)}</td><td data-label="Scanned">{s.scanned.length} scanned</td>
              </tr>
            ))}
          </Table>
          {sessions.data && !sessions.data.length && <Empty text="No counts yet." />}
        </Panel>
        <Panel title="Count session" subtitle={current ? `${locName(locations.data, current.locationId)} - ${label(current.status)}` : 'Select or start a count'}>
          {!current && <Empty text="No count selected." />}
          {current?.status === 'OPEN' && (
            <>
              <form className="form" onSubmit={add}>
                <Field label="Scanned serial numbers / IMEIs" hint={`${current.scanned.length} saved so far. One per line.`}><textarea rows={6} value={scan} onChange={(e) => setScan(e.target.value)} required /></Field>
                <button className="primary">Save scanned units</button>
              </form>
              <button className="secondary" onClick={() => run(() => api(`/counts/${current.id}/complete`, { method: 'POST', body: {} }), 'Count completed')}>Complete and compare</button>
            </>
          )}
          {current?.status === 'PENDING_APPROVAL' && (
            <div className="result">
              <p>Count has differences. Stock has not changed yet.</p>
              <button className="primary" onClick={() => run(() => api(`/counts/${current.id}/approve`, { method: 'POST', body: {} }), 'Count approved and adjustment recorded')}>Approve adjustment</button>
            </div>
          )}
          {current?.status === 'APPROVED' && (
            <div className="result"><p>Count approved. Adjustment movements are in the ledger.</p></div>
          )}
          {current?.result && (
            <div className="result">
              <div className="cards small">
                <div className="card"><span>Expected</span><b>{current.result.expected}</b></div>
                <div className="card"><span>Scanned</span><b>{current.result.scanned}</b></div>
                <div className="card"><span>Matched</span><b>{current.result.matched}</b></div>
                <div className="card"><span>Missing</span><b>{current.result.missing.length}</b></div>
              </div>
              {current.result.missing.length > 0 && (
                <><h4>Missing from the location</h4><ul className="plain-list">{current.result.missing.map((m) => <li key={m.identifier}><b>{m.identifier}</b><StateBadge state={m.state} /></li>)}</ul></>
              )}
              {current.result.unexpected.length > 0 && (
                <><h4>Scanned but not expected here</h4><ul className="plain-list">{current.result.unexpected.map((u) => <li key={u.identifier}><b>{u.identifier}</b><span>{u.reason === 'UNKNOWN' ? 'Unknown unit' : `Recorded at ${locName(locations.data, u.recordedLocationId ?? null)} (${label(u.state || '')})`}</span></li>)}</ul></>
              )}
              {current.records && current.records.length > 0 && (
                <><h4>Pending / approved differences</h4><Table head={['Item', 'Counted', 'System', 'Diff', 'Status']}>
                  {current.records.map((r) => (
                    <tr key={r.id}>
                      <td data-label="Item">{r.itemId === 'UNKNOWN' ? 'Unknown' : r.itemId}</td>
                      <td data-label="Counted">{r.countedQuantity}</td>
                      <td data-label="System">{r.systemQuantity}</td>
                      <td data-label="Diff">{r.difference}</td>
                      <td data-label="Status">{label(r.status)}</td>
                    </tr>
                  ))}
                </Table></>
              )}
              <small>When there is a difference, the count waits for approval. Only approval creates an adjustment in the ledger; unit states are not changed automatically.</small>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
