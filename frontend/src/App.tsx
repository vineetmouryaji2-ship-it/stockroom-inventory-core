import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Boxes, Building2, Package, BookOpen, PackageCheck, Truck, ClipboardCheck, FileUp, RadioTower, LayoutDashboard, Menu, X, LogOut, ClipboardList,
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import { connectSocket } from './socket';
import type { LedgerEntry, LiveEvent, User } from './types';
import { label } from './ui';
import Auth from './pages/Auth';
import Overview from './pages/Overview';
import Organisation from './pages/Organisation';
import ItemMaster from './pages/ItemMaster';
import Ledger from './pages/Ledger';
import Receiving from './pages/Receiving';
import PurchaseOrders from './pages/PurchaseOrders';
import Transfers from './pages/Transfers';
import Counts from './pages/Counts';
import DataLoader from './pages/DataLoader';
import LiveUpdates from './pages/LiveUpdates';

const NAV = [
  { id: 'overview', name: 'Overview', icon: LayoutDashboard },
  { id: 'organisation', name: 'Organisation', icon: Building2 },
  { id: 'item-master', name: 'Item Master', icon: Package },
  { id: 'ledger', name: 'Ledger', icon: BookOpen },
  { id: 'receiving', name: 'Receiving', icon: PackageCheck },
  { id: 'purchase-orders', name: 'Purchase Orders', icon: ClipboardList },
  { id: 'transfers', name: 'Transfers', icon: Truck },
  { id: 'counts', name: 'Counts', icon: ClipboardCheck },
  { id: 'data-loader', name: 'Data Loader', icon: FileUp },
  { id: 'live-updates', name: 'Live Updates', icon: RadioTower },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [page, setPage] = useState(() => location.hash.slice(1) || 'overview');
  const [navOpen, setNavOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const eventId = useRef(0);

  const logout = useCallback(() => {
    setToken('');
    setUser(null);
    setEvents([]);
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    api<{ user: User }>('/auth/me').then((r) => setUser(r.user)).catch(() => setToken('')).finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    window.addEventListener('stockroom:unauthorised', logout);
    return () => window.removeEventListener('stockroom:unauthorised', logout);
  }, [logout]);

  useEffect(() => {
    const onHash = () => setPage(location.hash.slice(1) || 'overview');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Live updates: one socket for the whole app, joined to this organisation's room by the server.
  useEffect(() => {
    if (!user) return;
    const socket = connectSocket(getToken());
    const push = (text: string) => setEvents((prev) => [{ id: ++eventId.current, at: new Date().toISOString(), text }, ...prev].slice(0, 100));
    socket.on('connect', () => setConnected(true));
    socket.on('stock:ping', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('ledger:new', (entries: LedgerEntry[]) => {
      entries.slice(-20).forEach((e) => push(`${label(e.type)}: ${e.identifier}${e.note ? ` - ${e.note}` : ''}`));
    });
    // Explicit stock event: every open tab refreshes its stock numbers without a page refresh.
    socket.on('stock:changed', (p: { reason?: string }) => push(`Stock changed: ${p.reason || 'movement'}`));
    socket.on('import:progress', (p: { importedRows: number; errorRows: number; totalRows: number }) =>
      push(`Import in progress: ${p.importedRows} imported, ${p.errorRows} errors of ${p.totalRows} rows`));
    socket.on('import:done', (p: { status: string; importedRows: number; errorRows: number }) =>
      push(`Import ${p.status.toLowerCase()}: ${p.importedRows} imported, ${p.errorRows} errors`));
    return () => {
      socket.disconnect();
      setConnected(false);
    };
  }, [user]);

  const go = (id: string) => {
    location.hash = id;
    setPage(id);
    setNavOpen(false);
  };

  if (checking) return <div className="center-screen">Loading...</div>;
  if (!user) return <Auth onLogin={setUser} />;

  const tick = events.length ? events[0].id : 0;
  const isAdmin = user.role === 'ADMIN';
  const current = NAV.find((n) => n.id === page) || NAV[0];

  return (
    <div className="app-shell">
      {navOpen && <div className="backdrop" onClick={() => setNavOpen(false)} />}
      <aside className={`sidebar ${navOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div className="brand">
          <div className="brand-mark"><Boxes size={22} /></div>
          <div><b>StockRoom</b><small>Inventory Core</small></div>
          <button className="icon-button close-nav" onClick={() => setNavOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="nav-label">Phase 1 modules</div>
        {NAV.map(({ id, name, icon: Icon }) => (
          <button key={id} className={`nav-item ${current.id === id ? 'selected' : ''}`} onClick={() => go(id)}>
            <Icon size={18} /> {name}
          </button>
        ))}
        <div className="sidebar-bottom">
          <span className={`dot ${connected ? 'on' : ''}`} /> {connected ? 'Live connection on' : 'Live connection off'}
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button className="icon-button menu-btn" onClick={() => setNavOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="topbar-title">
            <span className="eyebrow">LogicVeda Phase 1</span>
            <h1>{current.name}</h1>
          </div>
          <div className="user-box">
            <div className="user-text"><b>{user.name}</b><small>{label(user.role)}</small></div>
            <button className="icon-button" onClick={logout} title="Log out" aria-label="Log out"><LogOut size={16} /></button>
          </div>
        </header>
        {current.id === 'overview' && <Overview tick={tick} go={go} />}
        {current.id === 'organisation' && <Organisation isAdmin={isAdmin} />}
        {current.id === 'item-master' && <ItemMaster isAdmin={isAdmin} tick={tick} />}
        {current.id === 'ledger' && <Ledger tick={tick} />}
        {current.id === 'receiving' && <Receiving />}
        {current.id === 'purchase-orders' && <PurchaseOrders isAdmin={isAdmin} />}
        {current.id === 'transfers' && <Transfers tick={tick} />}
        {current.id === 'counts' && <Counts />}
        {current.id === 'data-loader' && <DataLoader isAdmin={isAdmin} tick={tick} />}
        {current.id === 'live-updates' && <LiveUpdates events={events} connected={connected} />}
      </main>
    </div>
  );
}
