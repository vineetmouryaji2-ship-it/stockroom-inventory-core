import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorText } from '../api';
import type { Location, Product, PurchaseOrder, Receiving as ReceivingRow } from '../types';
import { Empty, Field, LocationSelect, Notice, Panel, Table, fmt, lines, locName, useLoad } from '../ui';

export default function Receiving() {
  const locations = useLoad(() => api<Location[]>('/organisation/locations'));
  const products = useLoad(() => api<Product[]>('/items/products'));
  const history = useLoad(() => api<ReceivingRow[]>('/receiving'));
  const purchaseOrders = useLoad(() => api<PurchaseOrder[]>('/purchase-orders'));

  const empty = { locationId: '', reference: '', supplier: '', productId: '', purchaseOrderId: '', kind: 'NEW', damaged: false, identifiers: '' };
  const [f, setF] = useState(empty);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const warehouses = (locations.data || []).filter((l) => l.type !== 'SERVICE_CENTRE');
  const count = lines(f.identifiers).length;
  const selectedOrder = purchaseOrders.data?.find((po) => po.id === f.purchaseOrderId);

  const availableProducts = selectedOrder
    ? products.data?.filter((p) =>
        selectedOrder.items.some((item) =>
          item.productId === p.id && item.receivedQuantity < item.orderedQuantity
        )
      )
    : products.data;

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/receiving', {
        body: {
          locationId: f.locationId,
          reference: f.reference,
          supplier: f.supplier,
          ...(f.purchaseOrderId ? { purchaseOrderId: f.purchaseOrderId } : {}),
          items: lines(f.identifiers).map((identifier) => ({
            productId: f.productId,
            identifier,
            kind: f.kind,
            damaged: f.damaged
          })),
        },
      });
      setMsg({ kind: 'success', text: `${count} unit(s) received` });
      setF({ ...empty, locationId: f.locationId });
      history.reload();
      purchaseOrders.reload();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    }
  }

  return (
    <div className="grid2">
      <Panel title="Receive a delivery" subtitle="Enter one serial number or IMEI per line. All lines use the same product.">
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        <form className="form" onSubmit={submit}>
          <Field label="Receiving location">
            <LocationSelect value={f.locationId} onChange={(v) => setF({ ...f, locationId: v })} locations={warehouses} />
          </Field>

          <Field label="Purchase Order (optional)">
            <select
              value={f.purchaseOrderId}
              onChange={(e) => setF({ ...f, purchaseOrderId: e.target.value, productId: '' })}
            >
              <option value="">Receive without a Purchase Order</option>
              {purchaseOrders.data?.filter((po) => po.status !== 'RECEIVED' && po.status !== 'CANCELLED').map((po) => (
                <option key={po.id} value={po.id}>{po.reference} — {po.supplier} ({po.status})</option>
              ))}
            </select>
          </Field>

          {selectedOrder && (
            <Notice kind="success">
              {selectedOrder.items.map((item) => (
                <div key={item.id}>
                  {item.product.brand} {item.product.model}: {item.orderedQuantity - item.receivedQuantity} remaining of {item.orderedQuantity}
                </div>
              ))}
            </Notice>
          )}

          <Field label="Delivery note / reference">
            <input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} required />
          </Field>

          <Field label="Supplier (optional)">
            <input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
          </Field>

          <Field label="Product">
            <select value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })} required>
              <option value="">Select a product</option>
              {availableProducts?.map((p) => (
                <option key={p.id} value={p.id}>{p.brand} {p.model} ({p.sku})</option>
              ))}
            </select>
          </Field>

          <Field label="Kind">
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              <option value="NEW">New</option>
              <option value="DEMO">Demo</option>
            </select>
          </Field>

          <label className="check">
            <input type="checkbox" checked={f.damaged} onChange={(e) => setF({ ...f, damaged: e.target.checked })} />
            Damaged on arrival (units are recorded as faulty)
          </label>

          <Field label={`Serial numbers / IMEIs (${count})`}>
            <textarea rows={6} value={f.identifiers} onChange={(e) => setF({ ...f, identifiers: e.target.value })} required />
          </Field>

          <button className="primary" disabled={!count}>
            Receive {count || ''} unit{count === 1 ? '' : 's'}
          </button>
        </form>
      </Panel>

      <Panel title="Recent deliveries">
        <Table head={['When', 'Reference', 'Location', 'Units']}>
          {history.data?.map((r) => (
            <tr key={r.id}>
              <td data-label="When">{fmt(r.createdAt)}</td>
              <td data-label="Reference">{r.reference}</td>
              <td data-label="Location">{locName(locations.data, r.locationId)}</td>
              <td data-label="Units">{r._count.units}</td>
            </tr>
          ))}
        </Table>
        {history.data && !history.data.length && <Empty text="No deliveries received yet." />}
      </Panel>
    </div>
  );
}