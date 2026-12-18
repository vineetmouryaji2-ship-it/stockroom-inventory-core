import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import type { ImportError, ImportJob, ImportRowReport } from '../types';
import { Empty, Notice, Panel, Table, fmt, label, useLoad } from '../ui';

type Preview = { totalRows: number; validRows: number; errors: ImportError[] };
const TEMPLATE = 'identifier,category,brand,model,sku,location_code,kind,state\n356938035643809,PHONE,Acme,Phone X1,ACM-PX1,WH-MAIN,NEW,IN_STOCK\n';

function statusBadge(status: ImportRowReport['status']) {
  const cls = status === 'loaded' ? 'in_stock' : status === 'corrected' ? 'dispatched' : 'faulty';
  return <span className={`badge ${cls}`}>{status}</span>;
}

export default function DataLoader({ isAdmin, tick }: { isAdmin: boolean; tick: number }) {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('stock.csv');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<ImportJob | null>(null);
  const jobs = useLoad(() => api<ImportJob[]>('/imports'), [tick]);

  // Safety net: refresh while a job is still running.
  const running = jobs.data?.some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(jobs.reload, 3000);
    return () => clearInterval(t);
  }, [running, jobs.reload]);

  // Keep the open report in sync after refresh.
  useEffect(() => {
    if (!selected || !jobs.data) return;
    const fresh = jobs.data.find((j) => j.id === selected.id);
    if (fresh) setSelected(fresh);
  }, [jobs.data, selected?.id]);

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

  async function openReport(job: ImportJob) {
    try {
      const full = await api<ImportJob>(`/imports/${job.id}`);
      setSelected(full);
    } catch (e) { setMsg({ kind: 'error', text: errorText(e) }); }
  }

  function downloadReport(job: ImportJob) {
    const lines = (job.report ?? []).map((r) => `Row ${r.row}\t${r.identifier}\t${r.status}\t${r.message}`);
    const header = `Import report: ${job.fileName}\nTotal: ${job.totalRows}  Loaded: ${job.importedRows}  Corrected: ${job.correctedRows}  Skipped: ${job.skippedRows}\n\nRow\tIdentifier\tStatus\tMessage\n`;
    const blob = new Blob([header + lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-report-${job.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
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
              <button className="primary" onClick={start} disabled={busy || csv.length < 10}>Import file</button>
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
          <Table head={['When', 'File', 'Status', 'Loaded', 'Corrected', 'Skipped', 'Report']}>
            {jobs.data?.map((j) => (
              <tr key={j.id}>
                <td data-label="When">{fmt(j.createdAt)}</td>
                <td data-label="File">{j.fileName}</td>
                <td data-label="Status"><span className={`badge ${j.status.toLowerCase()}`}>{label(j.status)}</span></td>
                <td data-label="Loaded">{j.importedRows}/{j.totalRows}</td>
                <td data-label="Corrected">{j.correctedRows ?? 0}</td>
                <td data-label="Skipped">{j.skippedRows ?? j.errorRows ?? 0}</td>
                <td data-label="Report"><button className="secondary" type="button" onClick={() => openReport(j)}>View</button></td>
              </tr>
            ))}
          </Table>
          {jobs.data && !jobs.data.length && <Empty text="No imports yet." />}
        </Panel>
      </div>

      {selected && (
        <Panel
          title={`Row report: ${selected.fileName}`}
          subtitle={`Total: ${selected.totalRows} | Loaded: ${selected.importedRows} | Corrected: ${selected.correctedRows ?? 0} | Skipped: ${selected.skippedRows ?? 0}. Every data row is listed below.`}
        >
          <div className="actions" style={{ marginBottom: 12 }}>
            <button className="secondary" type="button" onClick={() => downloadReport(selected)}>Download report</button>
            <button className="secondary" type="button" onClick={() => setSelected(null)}>Close</button>
          </div>
          <Table head={['Row', 'Identifier', 'Status', 'Message']}>
            {(selected.report ?? []).map((r, i) => (
              <tr key={i}>
                <td data-label="Row">{r.row}</td>
                <td data-label="Identifier">{r.identifier || '-'}</td>
                <td data-label="Status">{statusBadge(r.status)}</td>
                <td data-label="Message">{r.message}</td>
              </tr>
            ))}
          </Table>
          {(!selected.report || selected.report.length === 0) && <Empty text="No row report available for this job." />}
        </Panel>
      )}
    </>
  );
}
