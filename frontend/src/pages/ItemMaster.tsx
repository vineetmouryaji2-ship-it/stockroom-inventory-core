import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorText } from '../api';
import type { Category, Location, Product, Unit, UnitDetail } from '../types';
import { Empty, Field, Notice, Panel, StateBadge, Table, fmt, label, locName, qs, useLoad } from '../ui';

const STATES = ['IN_STOCK', 'FAULTY', 'AT_SERVICE_CENTRE', 'IN_TRANSIT', 'SOLD'];

export default function ItemMaster({ isAdmin, tick }: { isAdmin: boolean; tick: number }) {
  const [state, setState] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [form, setForm] = useState({ category: 'PHONE' as Category, brand: '', model: '', sku: '' });
  const products = useLoad(() => api<Product[]>('/items/products'));
  const locations = useLoad(() => api<Location[]>('/organisation/locations'));
  const units = useLoad(() => api<Unit[]>(`/items/units?${qs({ state, q })}`), [state, q, tick]);
  const detail = useLoad<UnitDetail | null>(() => (selected ? api<UnitDetail>(`/items/units/${selected}`) : Promise.resolve(null)), [selected, tick]);

  async function addProduct(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/items/products', { body: form });
      setForm({ category: 'PHONE', brand: '', model: '', sku: '' });
      setMsg({ kind: 'success', text: 'Product added' });
      products.reload();
    } catch (err) { setMsg({ kind: 'error', text: errorText(err) }); }
  }

  async function act(path: string, body: object, done: string) {
    try {
      await api(`/items/units/${selected}/${path}`, { body });
      setMsg({ kind: 'success', text: done });
      detail.reload();
      units.reload();
    } catch (err) { setMsg({ kind: 'error', text: errorText(err) }); }
  }

  const u = detail.data;
  return (
    <>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <Panel title="Products" subtitle="A product is a model. Each physical phone, laptop or television is a separate unit with its own serial number or IMEI.">
        <Table head={['Category', 'Brand', 'Model', 'SKU']}>
          {products.data?.map((p) => <tr key={p.id}><td data-label="Category">{label(p.category)}</td><td data-label="Brand">{p.brand}</td><td data-label="Model">{p.model}</td><td data-label="SKU">{p.sku}</td></tr>)}
        </Table>
        {!products.data?.length && <Empty text="No products yet." />}
        {isAdmin && (
          <form className="form inline" onSubmit={addProduct}>
            <Field label="Category"><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}><option value="PHONE">Phone</option><option value="LAPTOP">Laptop</option><option value="TELEVISION">Television</option></select></Field>
            <Field label="Brand"><input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} required /></Field>
            <Field label="Model"><input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required /></Field>
            <Field label="SKU"><input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required /></Field>
            <button className="primary">Add product</button>
          </form>
        )}
      </Panel>

      <div className="grid2 wide-left">
        <Panel title="Units" subtitle="Search by serial number or IMEI">
          <div className="toolbar">
            <input placeholder="Search serial / IMEI" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search units" />
            <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Filter by state">
              <option value="">All states</option>
              {STATES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </select>
          </div>
          {units.error && <Notice kind="error">{units.error}</Notice>}
          <Table head={['Serial / IMEI', 'Product', 'Kind', 'State', 'Location']}>
            {units.data?.map((x) => (
              <tr key={x.id} className={`clickable ${selected === x.id ? 'active' : ''}`} onClick={() => setSelected(x.id)}>
                <td data-label="Serial / IMEI"><b>{x.identifier}</b></td>
                <td data-label="Product">{x.product.brand} {x.product.model}</td>
                <td data-label="Kind">{label(x.kind)}</td>
                <td data-label="State"><StateBadge state={x.state} /></td>
                <td data-label="Location">{locName(locations.data, x.locationId)}</td>
              </tr>
            ))}
          </Table>
          {units.data && !units.data.length && <Empty text="No units match. Receive stock or import a CSV file." />}
        </Panel>

        <Panel title="Unit details" subtitle={u ? u.identifier : 'Select a unit to see its history'}>
          {u ? (
            <>
              <p className="detail-line"><StateBadge state={u.state} /> {label(u.kind)} unit at {locName(locations.data, u.locationId)}</p>
              <div className="actions">
                <button className="secondary" disabled={u.state !== 'IN_STOCK'} onClick={() => { const note = prompt('What is wrong with this unit?') ?? ''; act('report-fault', { note }, 'Unit reported as faulty'); }}>Report fault</button>
                <button className="secondary" disabled={u.state !== 'IN_STOCK'} onClick={() => act('sell', { saleType: u.kind }, `Sold as ${u.kind.toLowerCase()}`)}>Sell as {u.kind.toLowerCase()}</button>
                {u.kind === 'DEMO' && u.state === 'IN_STOCK' && (
                  <button className="secondary danger" onClick={() => act('sell', { saleType: 'NEW' }, 'Sold')}>Try selling as new</button>
                )}
              </div>
              <ol className="timeline">
                {u.history.map((h) => (
                  <li key={h.id}><b>{label(h.type)}</b><span>{h.note}</span><small>{fmt(h.createdAt)}</small></li>
                ))}
              </ol>
            </>
          ) : <Empty text="No unit selected." />}
        </Panel>
      </div>
    </>
  );
}
