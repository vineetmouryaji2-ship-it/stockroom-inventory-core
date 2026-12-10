import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import type { ImportError, ImportJob } from '../types';
import { Empty, Notice, Panel, Table, fmt, label, useLoad } from '../ui';

type Preview = { totalRows: number; validRows: number; errors: ImportError[] };
const TEMPLATE = 'identifier,category,brand,model,sku,location_code,kind,state\n356938035643809,PHONE,Acme,Phone X1,ACM-PX1,WH-MAIN,NEW,IN_STOCK\n';

export default function DataLoader({ isAdmin, tick }: { isAdmin: boolean; tick: number }) {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('stock.csv');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const jobs = useLoad(() => api<ImportJob[]>('/imports'), [tick]);

  // Safety net: refresh while a job is still running.
  const running = jobs.data?.some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(jobs.reload, 3000);
    return () => clearInterval(t);
  }, [running, jobs.reload]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setCsv(await file.text());
    setPreview(null);
  }

  async function check() {
    setBusy(true);
    try { setPreview(await api<Preview>('/imports/preview', { body: { csv } })); setMsg(null); } catch (e) { setMsg({ kind: 'error', text: errorText(e) }); } finally { setBusy(false); }
  }

  async function start() {
    setBusy(true);
    try {
      await api('/imports', { body: { fileName, csv } });
      setMsg({ kind: 'success', text: 'Import queued. Progress appears below.' });
      setCsv(''); setPreview(null);
      jobs.reload();
    } catch (e) { setMsg({ kind: 'error', text: errorText(e) }); } finally { setBusy(false); }
  }

  if (!isAdmin) return <Notice kind="info">Only admins can import stock files.</Notice>;
  return (
    <>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="grid2">
        <Panel title="Import a stock file (CSV)" subtitle="Required columns: identifier, category, brand, model, sku, location_code. Optional: kind (NEW or DEMO), state.">
          <div className="form">
            <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Choose a CSV file" />
            <textarea rows={8} placeholder="...or paste CSV text here" value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); }} />
            <div className="actions">
              <button className="secondary" onClick={() => setCsv(TEMPLATE)} type="button">Use example</button>
              <button className="secondary" onClick={check} disabled={busy || csv.length < 10}>Check file</button>
              <button className="primary" onClick={start} disabled={busy || !preview || preview.validRows === 0}>Import {preview ? preview.validRows : ''} valid rows</button>
            </div>
          </div>
          {preview && (
            <div className="result">
              <p><b>{preview.validRows}</b> of {preview.totalRows} rows are valid. Rows with errors are skipped and reported.</p>
              {preview.errors.length > 0 && <ul className="plain-list">{preview.errors.slice(0, 20).map((e, i) => <li key={i}><span>Row {e.row}{e.identifier ? ` (${e.identifier})` : ''}</span><span>{e.message}</span></li>)}</ul>}
            </div>
          )}
        </Panel>
        <Panel title="Import history">
          <Table head={['When', 'File', 'Status', 'Imported', 'Errors']}>
            {jobs.data?.map((j) => (
              <tr key={j.id}>
                <td data-label="When">{fmt(j.createdAt)}</td><td data-label="File">{j.fileName}</td>
                <td data-label="Status"><span className={`badge ${j.status.toLowerCase()}`}>{label(j.status)}</span></td>
                <td data-label="Imported">{j.importedRows}/{j.totalRows}</td>
                <td data-label="Errors">{j.errorRows}{j.errors && j.errors.length > 0 && <small className="block">{j.errors[0].row ? `Row ${j.errors[0].row}: ` : ''}{j.errors[0].message}</small>}</td>
              </tr>
            ))}
          </Table>
          {jobs.data && !jobs.data.length && <Empty text="No imports yet." />}
        </Panel>
      </div>
    </>
  );
}
