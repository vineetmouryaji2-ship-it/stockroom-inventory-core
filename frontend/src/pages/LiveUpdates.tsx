import type { LiveEvent } from '../types';
import { Empty, Notice, Panel, fmt } from '../ui';

export default function LiveUpdates({ events, connected }: { events: LiveEvent[]; connected: boolean }) {
  return (
    <Panel title="Live activity" subtitle="Stock movements and imports from your organisation appear here instantly. Other organisations never see them.">
      <Notice kind={connected ? 'success' : 'error'}>{connected ? 'Connected. Waiting for activity.' : 'Disconnected. Reconnecting automatically...'}</Notice>
      {events.length ? (
        <ul className="plain-list live">{events.map((e) => <li key={e.id}><span>{e.text}</span><small>{fmt(e.at)}</small></li>)}</ul>
      ) : <Empty text="No activity yet. Receive, transfer or import stock and it will show up here." />}
    </Panel>
  );
}
