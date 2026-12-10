import { api } from '../api';
import type { Summary } from '../types';
import { Empty, Notice, Panel, StateBadge, fmt, label, useLoad } from '../ui';

const STATES = ['IN_STOCK', 'FAULTY', 'AT_SERVICE_CENTRE', 'IN_TRANSIT', 'SOLD'];

export default function Overview({ tick, go }: { tick: number; go: (id: string) => void }) {
  const { data, error } = useLoad(() => api<Summary>('/summary'), [tick]);
  const count = (s: string) => data?.byState.find((x) => x.state === s)?.count ?? 0;
  const total = data?.byState.reduce((a, b) => a + b.count, 0) ?? 0;
  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="hero">
        <div>
          <h2>Inventory at a glance</h2>
          <p>Every phone, laptop and television is tracked unit by unit. A unit is in one place and one state at a time.</p>
        </div>
        <div className="hero-number"><b>{total}</b><span>units tracked</span></div>
      </div>
      <div className="cards">
        {STATES.map((s) => (
          <div className="card" key={s}><StateBadge state={s} /><b>{count(s)}</b></div>
        ))}
      </div>
      <div className="grid2">
        <Panel title="Units by location" subtitle="Units in transit or sold have no location">
          {data?.byLocation.length ? (
            <ul className="plain-list">
              {data.byLocation.map((l) => <li key={l.locationId}><span>{l.name} <small>{label(l.type)}</small></span><b>{l.count}</b></li>)}
            </ul>
          ) : <Empty text="No stock yet. Receive a delivery or import a CSV file to get started." />}
        </Panel>
        <Panel title="Recent movements" action={<button className="link" onClick={() => go('ledger')}>Open ledger</button>}>
          {data?.recent.length ? (
            <ul className="plain-list">
              {data.recent.map((e) => <li key={e.id}><span>{label(e.type)}: <b>{e.identifier}</b><small>{fmt(e.createdAt)}</small></span></li>)}
            </ul>
          ) : <Empty text="No movements recorded yet." />}
        </Panel>
      </div>
    </>
  );
}
