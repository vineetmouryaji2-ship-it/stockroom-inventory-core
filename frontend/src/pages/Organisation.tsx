import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorText } from '../api';
import type { Location, LocationType, Org, OrgUser } from '../types';
import { Field, Notice, Panel, Table, fmt, label, useLoad } from '../ui';

export default function Organisation({ isAdmin }: { isAdmin: boolean }) {
  const org = useLoad(() => api<Org>('/organisation'));
  const locations = useLoad(() => api<Location[]>('/organisation/locations'));
  const users = useLoad(() => api<OrgUser[]>('/organisation/users'));
  const [name, setName] = useState('');
  const [loc, setLoc] = useState({ name: '', code: '', type: 'WAREHOUSE' as LocationType });
  const [usr, setUsr] = useState({ name: '', email: '', password: '', role: 'STAFF' });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => { if (org.data) setName(org.data.name); }, [org.data]);

  async function run(action: () => Promise<unknown>, done: string, after: () => void) {
    try { await action(); setMsg({ kind: 'success', text: done }); after(); } catch (e) { setMsg({ kind: 'error', text: errorText(e) }); }
  }

  return (
    <>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="grid2">
        <Panel title="Organisation" subtitle="All data in StockRoom belongs to one organisation and is never shared with another.">
          <form className="form" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api('/organisation', { method: 'PATCH', body: { name } }), 'Organisation name saved', org.reload); }}>
            <Field label="Organisation name"><input value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} required minLength={2} /></Field>
            {isAdmin && <button className="primary">Save name</button>}
          </form>
        </Panel>
        <Panel title="Locations" subtitle="Warehouses, stores and service centres">
          <Table head={['Name', 'Code', 'Type', 'Status']}>
            {locations.data?.map((l) => (
              <tr key={l.id}>
                <td data-label="Name">{l.name}</td><td data-label="Code">{l.code}</td><td data-label="Type">{label(l.type)}</td>
                <td data-label="Status">
                  {isAdmin ? <button className="link" onClick={() => run(() => api(`/organisation/locations/${l.id}`, { method: 'PATCH', body: { active: !l.active } }), 'Location updated', locations.reload)}>{l.active ? 'Active (deactivate)' : 'Inactive (activate)'}</button> : l.active ? 'Active' : 'Inactive'}
                </td>
              </tr>
            ))}
          </Table>
          {isAdmin && (
            <form className="form inline" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api('/organisation/locations', { body: loc }), 'Location added', () => { setLoc({ name: '', code: '', type: 'WAREHOUSE' }); locations.reload(); }); }}>
              <Field label="Name"><input value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} required minLength={2} /></Field>
              <Field label="Code"><input value={loc.code} onChange={(e) => setLoc({ ...loc, code: e.target.value })} required minLength={2} placeholder="e.g. WH-2" /></Field>
              <Field label="Type">
                <select value={loc.type} onChange={(e) => setLoc({ ...loc, type: e.target.value as LocationType })}>
                  <option value="WAREHOUSE">Warehouse</option><option value="STORE">Store</option><option value="SERVICE_CENTRE">Service centre</option>
                </select>
              </Field>
              <button className="primary">Add location</button>
            </form>
          )}
        </Panel>
      </div>
      <Panel title="Team members" subtitle="Admins manage setup and imports. Staff handle daily stock work.">
        <Table head={['Name', 'Email', 'Role', 'Joined']}>
          {users.data?.map((u) => <tr key={u.id}><td data-label="Name">{u.name}</td><td data-label="Email">{u.email}</td><td data-label="Role">{label(u.role)}</td><td data-label="Joined">{fmt(u.createdAt)}</td></tr>)}
        </Table>
        {isAdmin && (
          <form className="form inline" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => api('/organisation/users', { body: usr }), 'Team member added', () => { setUsr({ name: '', email: '', password: '', role: 'STAFF' }); users.reload(); }); }}>
            <Field label="Name"><input value={usr.name} onChange={(e) => setUsr({ ...usr, name: e.target.value })} required minLength={2} /></Field>
            <Field label="Email"><input type="email" value={usr.email} onChange={(e) => setUsr({ ...usr, email: e.target.value })} required /></Field>
            <Field label="Password" hint="At least 8 characters"><input type="password" value={usr.password} onChange={(e) => setUsr({ ...usr, password: e.target.value })} required minLength={8} /></Field>
            <Field label="Role"><select value={usr.role} onChange={(e) => setUsr({ ...usr, role: e.target.value })}><option value="STAFF">Staff</option><option value="ADMIN">Admin</option></select></Field>
            <button className="primary">Add member</button>
          </form>
        )}
      </Panel>
    </>
  );
}
