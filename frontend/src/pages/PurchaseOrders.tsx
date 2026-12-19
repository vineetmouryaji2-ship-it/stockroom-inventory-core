import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorText } from '../api';
import type { Product, PurchaseOrder } from '../types';
import { Empty, Field, Notice, Panel, Table, useLoad } from '../ui';

export default function PurchaseOrders({ isAdmin }: { isAdmin: boolean }) {
  const products = useLoad(() => api<Product[]>('/items/products'));
  const orders = useLoad(() => api<PurchaseOrder[]>('/purchase-orders'));

  const [form, setForm] = useState({
    reference: '',
    supplier: '',
    productId: '',
    orderedQuantity: '5',
  });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  async function createOrder(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/purchase-orders', {
        body: {
          reference: form.reference,
          supplier: form.supplier,
          items: [{
            productId: form.productId,
            orderedQuantity: Number(form.orderedQuantity),
          }],
        },
      });

      setMsg({ kind: 'success', text: 'Purchase Order created successfully.' });
      setForm({ reference: '', supplier: '', productId: '', orderedQuantity: '5' });
      orders.reload();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    }
  }

  return (
    <>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      {isAdmin && (
        <Panel title="Create Purchase Order" subtitle="Create an order for a product and its required quantity.">
          <form className="form inline" onSubmit={createOrder}>
            <Field label="PO Reference">
              <input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} required />
            </Field>

            <Field label="Supplier">
              <input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} required />
            </Field>

            <Field label="Product">
              <select value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} required>
                <option value="">Select a product</option>
                {products.data?.map((p) => (
                  <option key={p.id} value={p.id}>{p.brand} {p.model} ({p.sku})</option>
                ))}
              </select>
            </Field>

            <Field label="Ordered quantity">
              <input
                type="number"
                min="1"
                step="1"
                value={form.orderedQuantity}
                onChange={(e) => setForm({ ...form, orderedQuantity: e.target.value })}
                required
              />
            </Field>

            <button className="primary" disabled={!products.data?.length}>Create Purchase Order</button>
          </form>
        </Panel>
      )}

      <Panel title="Purchase Orders" subtitle="Track ordered and received quantities.">
        {orders.error && <Notice kind="error">{orders.error}</Notice>}
        <Table head={['Reference', 'Supplier', 'Product', 'Ordered', 'Received', 'Remaining', 'Status']}>
          {orders.data?.map((po) => (
            po.items.map((item) => (
              <tr key={item.id}>
                <td data-label="Reference">{po.reference}</td>
                <td data-label="Supplier">{po.supplier}</td>
                <td data-label="Product">{item.product.brand} {item.product.model}</td>
                <td data-label="Ordered">{item.orderedQuantity}</td>
                <td data-label="Received">{item.receivedQuantity}</td>
                <td data-label="Remaining">{item.orderedQuantity - item.receivedQuantity}</td>
                <td data-label="Status">{po.status}</td>
              </tr>
            ))
          ))}
        </Table>
        {orders.data && !orders.data.length && <Empty text="No purchase orders created yet." />}
      </Panel>
    </>
  );
}