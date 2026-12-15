import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp, useAsync } from '../lib/store';
import { useI18n, type TKey } from '../i18n';
import { ErrorBox, Loading, ProvenanceBadge, RetailerChip } from '../components/ui';

interface Store { id: string; retailer_id: string; retailer_name: string; name: string; street: string | null; city: string; postcode?: string | null; source: string; verification: string; distance_km?: number | null; zone_count?: number; location_count?: number }
interface Zone { id: string; label: string; kind: 'aisle' | 'department' | 'entrance' | 'checkout'; x: number; y: number; w: number; h: number }
interface StoreDetail { store: Store; zones: Zone[]; grid: { w: number; h: number } }
interface Loc { id: string; product_id: number; zone_id: string | null; zone_label: string | null; aisle: string | null; shelf: string | null; confidence: 'high' | 'medium' | 'low'; confirmations: number; disputes: number }
interface Route {
  grid: { w: number; h: number }; zones: Zone[]; start: { x: number; y: number }; end: { x: number; y: number } | null; distance_cells: number;
  route: { step: number; zone: Zone; items: { item_id: string; name: string; aisle: string | null; shelf: string | null; confidence: string }[] }[];
  aisle_only: { item_id: string; name: string; aisle: string | null; shelf: string | null }[];
  unknown: { item_id: string; name: string }[];
}

function StoreSource({ s }: { s: Store }) {
  const { t } = useI18n();
  return s.source === 'community'
    ? <ProvenanceBadge kind="community">{t('stores.unverified')}</ProvenanceBadge>
    : <ProvenanceBadge kind="third_party">{t('stores.fromOverture')}</ProvenanceBadge>;
}

export function StoresPage() {
  const { t } = useI18n();
  const { meta, user, updatePrefs, toast } = useApp();
  const nav = useNavigate();
  const [retailer, setRetailer] = useState('');
  const [q, setQ] = useState('');
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoErr, setGeoErr] = useState(false);
  const stores = useAsync(() => api<Store[]>(`/api/stores?${new URLSearchParams({ ...(retailer ? { retailer } : {}), ...(q ? { q } : {}),
    ...(pos ? { lat: String(pos.lat), lon: String(pos.lon) } : {}), limit: '40' })}`), [retailer, q, pos?.lat, pos?.lon]);
  const nearMe = () => {
    if (!('geolocation' in navigator)) { setGeoErr(true); return; }
    setLocating(true); setGeoErr(false);
    // the position is only sent to our own server to sort branches; it is not stored
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: Math.round(p.coords.latitude * 1000) / 1000, lon: Math.round(p.coords.longitude * 1000) / 1000 }); setLocating(false); },
      () => { setGeoErr(true); setLocating(false); }, { maximumAge: 300_000, timeout: 10_000 });
  };
  const [form, setForm] = useState({ retailer_id: 'ah', name: '', city: '', street: '' });
  const [showForm, setShowForm] = useState(false);
  const add = async () => {
    if (form.name.length < 2 || form.city.length < 2) return;
    const s = await api<StoreDetail>('/api/stores', { method: 'POST', json: { ...form, street: form.street || undefined } });
    setShowForm(false);
    await updatePrefs({ store_id: s.store.id });
    toast(t('stores.thanks'));
    nav(`/stores/${s.store.id}`);
  };
  return (
    <div className="page">
      <h1>{t('stores.title')}</h1>
      <p className="small muted">{t('stores.intro')}</p>
      <div className="toolbar">
        <select value={retailer} onChange={(e) => setRetailer(e.target.value)} aria-label="retailer">
          <option value="">—</option>
          {meta?.retailers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('stores.searchPh')} aria-label={t('stores.searchPh')} />
        <button className={`btn small${pos ? ' primary' : ''}`} onClick={pos ? () => setPos(null) : nearMe} disabled={locating}>📍 {locating ? '…' : t('stores.nearMe')}</button>
      </div>
      {geoErr && <p className="small error">{t('stores.geoErr')}</p>}
      {stores.loading && <Loading />}
      {stores.data?.length === 0 && <p className="empty">{t('stores.none')}</p>}
      <div className="stack">
        {stores.data?.map((s) => (
          <div key={s.id} className="card row-link">
            <Link to={`/stores/${s.id}`} className="grow">
              <div className="strong"><RetailerChip id={s.retailer_id} small /> {s.name}</div>
              <div className="xsmall muted">{s.distance_km != null && <strong>{s.distance_km < 1 ? `${Math.round(s.distance_km * 1000)} m` : `${s.distance_km.toFixed(1)} km`} · </strong>}{[s.street, s.city].filter(Boolean).join(', ')}
                {(s.zone_count || s.location_count) ? ` · ${t('stores.mapped', { z: s.zone_count ?? 0, l: s.location_count ?? 0 })}` : ''} · <StoreSource s={s} /></div>
            </Link>
            {user?.prefs.store_id === s.id ? <span className="chip on">{t('stores.mine')}</span> : <button className="btn small" onClick={() => updatePrefs({ store_id: s.id })}>{t('stores.setMine')}</button>}
          </div>
        ))}
      </div>
      {!showForm ? <button className="btn wide" onClick={() => setShowForm(true)}>＋ {t('stores.add')}</button> : (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <select value={form.retailer_id} onChange={(e) => setForm({ ...form, retailer_id: e.target.value })} aria-label="retailer">
            {meta?.retailers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('stores.name')} aria-label={t('stores.name')} />
          <input required minLength={2} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder={t('stores.city')} aria-label={t('stores.city')} />
          <input value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} placeholder={t('stores.street')} aria-label={t('stores.street')} />
          <div className="actions-row"><button className="btn primary">{t('stores.save')}</button><button type="button" className="btn" onClick={() => setShowForm(false)}>{t('common.cancel')}</button></div>
        </form>
      )}
    </div>
  );
}

const ZONE_COLORS: Record<Zone['kind'], string> = { aisle: '#d9e7df', department: '#f6e3cf', entrance: '#cfe3f6', checkout: '#ead1e6' };

export function StorePage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const listId = params.get('list');
  const { t } = useI18n();
  const { lists, user, updatePrefs } = useApp();
  const data = useAsync(() => api<StoreDetail>(`/api/stores/${id}`), [id]);
  const [selectedList, setSelectedList] = useState(listId ?? '');
  const route = useAsync(() => (selectedList ? api<Route>(`/api/stores/${id}/route?list=${selectedList}`) : Promise.resolve(null)), [id, selectedList, data.data?.zones.length]);
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [zoneForm, setZoneForm] = useState<{ label: string; kind: Zone['kind'] }>({ label: '', kind: 'aisle' });
  const [editing, setEditing] = useState(false);

  if (data.loading && !data.data) return <div className="page"><Loading /></div>;
  if (data.error || !data.data) return <div className="page"><ErrorBox onRetry={data.reload} /></div>;
  const { store, zones, grid } = data.data;

  const saveZone = async () => {
    if (!draft || !zoneForm.label) return;
    data.setData(await api<StoreDetail>(`/api/stores/${store.id}/zones`, { method: 'POST', json: { ...draft, ...zoneForm } }));
    setDraft(null); setZoneForm({ label: '', kind: 'aisle' });
  };
  const deleteZone = async (zid: string) => data.setData(await api<StoreDetail>(`/api/stores/${store.id}/zones/${zid}`, { method: 'DELETE' }));

  return (
    <div className="page">
      <Link to="/stores" className="link-btn">← {t('stores.title')}</Link>
      <h1><RetailerChip id={store.retailer_id} /> {store.name}</h1>
      <p className="xsmall muted">{[store.street, store.postcode, store.city].filter(Boolean).join(', ')} · <StoreSource s={store} /></p>
      {user?.prefs.store_id !== store.id && <button className="btn small" onClick={() => updatePrefs({ store_id: store.id })}>{t('stores.setMine')}</button>}

      <section className="card">
        <div className="toolbar">
          <label className="small">{t('stores.route')}: <select value={selectedList} onChange={(e) => setSelectedList(e.target.value)}>
            <option value="">—</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select></label>
          <button className={`btn small${editing ? ' active' : ''}`} onClick={() => setEditing(!editing)}>✎ {t('stores.zones')}</button>
        </div>
        {zones.length === 0 && <p className="small muted">{t('stores.noZones')}</p>}
        <StoreMap grid={grid} zones={zones} route={route.data} editing={editing} draft={draft} onDraft={setDraft} />
        {editing && <p className="xsmall muted">{t('stores.drawHint')}</p>}
        {editing && draft && (
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); saveZone(); }}>
            <input autoFocus value={zoneForm.label} onChange={(e) => setZoneForm({ ...zoneForm, label: e.target.value })} placeholder={t('stores.zoneLabel')} aria-label={t('stores.zoneLabel')} />
            <select value={zoneForm.kind} onChange={(e) => setZoneForm({ ...zoneForm, kind: e.target.value as Zone['kind'] })} aria-label="kind">
              {(['aisle', 'department', 'entrance', 'checkout'] as const).map((k) => <option key={k} value={k}>{t(`stores.kind.${k}` as TKey)}</option>)}
            </select>
            <button className="btn primary">{t('stores.save')}</button>
          </form>
        )}
        {editing && zones.length > 0 && (
          <ul className="xsmall zone-list">{zones.map((z) => <li key={z.id}>{z.label} <span className="muted">({t(`stores.kind.${z.kind}` as TKey)})</span> <button className="link-btn danger" onClick={() => deleteZone(z.id)}>✕</button></li>)}</ul>
        )}
      </section>

      {route.data && (
        <section className="card">
          <h2>{t('stores.route')}</h2>
          <ol className="route">
            {route.data.route.map((s) => (
              <li key={s.step}><strong>{s.zone.label}</strong>
                <ul>{s.items.map((i) => <li key={i.item_id} className="small">{i.name}{i.shelf ? ` · ${i.shelf}` : ''} <span className={`conf conf-${i.confidence}`}>{t(`stores.confidence.${i.confidence}` as TKey)}</span></li>)}</ul>
              </li>
            ))}
          </ol>
          {route.data.aisle_only.length > 0 && <><h3>{t('stores.routeAisleOnly')}</h3><ul className="small">{route.data.aisle_only.map((i) => <li key={i.item_id}>{i.name}: {t('stores.aisle')} {i.aisle}</li>)}</ul></>}
          {route.data.unknown.length > 0 && <><h3>{t('stores.routeUnknown')}</h3><ul className="small muted">{route.data.unknown.map((i) => <li key={i.item_id}>{i.name}</li>)}</ul></>}
        </section>
      )}
    </div>
  );
}

function StoreMap({ grid, zones, route, editing, draft, onDraft }: { grid: { w: number; h: number }; zones: Zone[]; route: Route | null; editing: boolean; draft: { x: number; y: number; w: number; h: number } | null; onDraft: (d: { x: number; y: number; w: number; h: number } | null) => void }) {
  const C = 20;
  const svgRef = useRef<SVGSVGElement>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const cell = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(grid.w - 1, Math.floor(((e.clientX - r.left) / r.width) * grid.w))), y: Math.max(0, Math.min(grid.h - 1, Math.floor(((e.clientY - r.top) / r.height) * grid.h))) };
  };
  const path = useMemo(() => {
    if (!route || !route.route.length) return '';
    const pts = [route.start, ...route.route.map((s) => ({ x: s.zone.x + s.zone.w / 2, y: s.zone.y + s.zone.h / 2 })), ...(route.end ? [route.end] : [])];
    // Manhattan polyline
    let d = `M${pts[0].x * C},${pts[0].y * C}`;
    for (let i = 1; i < pts.length; i++) d += ` H${pts[i].x * C} V${pts[i].y * C}`;
    return d;
  }, [route]);
  return (
    <svg ref={svgRef} className={`store-map${editing ? ' editing' : ''}`} viewBox={`0 0 ${grid.w * C} ${grid.h * C}`} role="img" aria-label="store map"
      onPointerDown={(e) => { if (!editing) return; (e.target as Element).setPointerCapture?.(e.pointerId); const c = cell(e); startRef.current = c; onDraft({ ...c, w: 1, h: 1 }); }}
      onPointerMove={(e) => { if (!editing || !startRef.current) return; const c = cell(e), s = startRef.current; onDraft({ x: Math.min(s.x, c.x), y: Math.min(s.y, c.y), w: Math.abs(c.x - s.x) + 1, h: Math.abs(c.y - s.y) + 1 }); }}
      onPointerUp={() => { startRef.current = null; }}>
      <defs><pattern id="g" width={C} height={C} patternUnits="userSpaceOnUse"><path d={`M ${C} 0 L 0 0 0 ${C}`} fill="none" stroke="#e8e2d8" strokeWidth="1" /></pattern></defs>
      <rect width={grid.w * C} height={grid.h * C} fill="url(#g)" />
      {zones.map((z) => {
        const stop = route?.route.find((s) => s.zone.id === z.id);
        return (
          <g key={z.id}>
            <rect x={z.x * C + 1} y={z.y * C + 1} width={z.w * C - 2} height={z.h * C - 2} rx={4} fill={ZONE_COLORS[z.kind]} stroke={stop ? '#f2994a' : '#b9c7bf'} strokeWidth={stop ? 3 : 1} />
            <text x={(z.x + z.w / 2) * C} y={(z.y + z.h / 2) * C} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(12, z.w * 5 + 4)}>{z.label}</text>
            {stop && <g><circle cx={z.x * C + 10} cy={z.y * C + 10} r={9} fill="#1f4d3a" /><text x={z.x * C + 10} y={z.y * C + 11} fill="#fff" fontSize="11" textAnchor="middle" dominantBaseline="middle">{stop.step}</text></g>}
          </g>
        );
      })}
      {path && <path d={path} fill="none" stroke="#f2994a" strokeWidth={3} strokeDasharray="6 4" />}
      {draft && <rect x={draft.x * C} y={draft.y * C} width={draft.w * C} height={draft.h * C} fill="rgba(31,77,58,0.2)" stroke="#1f4d3a" strokeDasharray="4 3" />}
    </svg>
  );
}

/** Shown on a product page: where this product is in the user's chosen store, with community reporting. */
export function LocationPanel({ productId, productName }: { productId: number; productName: string }) {
  const { t } = useI18n();
  const { user, toast } = useApp();
  const storeId = user?.prefs.store_id;
  const store = useAsync(() => (storeId ? api<StoreDetail>(`/api/stores/${storeId}`) : Promise.resolve(null)), [storeId]);
  const locs = useAsync(() => (storeId ? api<Loc[]>(`/api/stores/${storeId}/locations?products=${productId}`) : Promise.resolve([])), [storeId, productId]);
  const [reporting, setReporting] = useState(false);
  const [form, setForm] = useState({ zone_id: '', aisle: '', shelf: '' });
  if (!storeId) return <section className="card"><h2>{t('product.inStore')}</h2><p className="small muted">{t('stores.intro')}</p><Link to="/stores" className="btn small">{t('stores.title')} →</Link></section>;
  if (!store.data) return null;
  const submit = async () => {
    await api(`/api/stores/${storeId}/locations`, { method: 'POST', json: { product_id: productId, zone_id: form.zone_id || null, aisle: form.aisle || undefined, shelf: form.shelf || undefined } });
    setReporting(false); toast(t('stores.thanks')); locs.reload();
  };
  const vote = async (id: string, v: 1 | -1) => { await api(`/api/locations/${id}/vote`, { method: 'POST', json: { vote: v } }); toast(t('stores.thanks')); locs.reload(); };
  return (
    <section className="card">
      <h2>{t('product.inStore')}: {store.data.store.name}</h2>
      {locs.data && locs.data.length === 0 && <p className="small"><ProvenanceBadge kind="unknown">?</ProvenanceBadge> {t('product.locationUnknown', { store: store.data.store.name })}</p>}
      {locs.data?.slice(0, 2).map((l) => (
        <div key={l.id} className="loc">
          <div className="strong">{l.zone_label ?? `${t('stores.aisle')} ${l.aisle}`}{l.shelf ? ` · ${l.shelf}` : ''}</div>
          <div className="xsmall"><ProvenanceBadge kind="community">{t(`stores.confidence.${l.confidence}` as TKey)}</ProvenanceBadge> ✓{l.confirmations} ✕{l.disputes}
            <button className="link-btn" onClick={() => vote(l.id, 1)}>{t('stores.confirm')}</button> <button className="link-btn danger" onClick={() => vote(l.id, -1)}>{t('stores.dispute')}</button></div>
        </div>
      ))}
      {!reporting ? <button className="btn small" onClick={() => setReporting(true)}>📍 {t('product.addLocation')}</button> : (
        <form className="form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <p className="xsmall muted">{t('stores.locate')} {productName}</p>
          {store.data.zones.length > 0 && (
            <select value={form.zone_id} onChange={(e) => setForm({ ...form, zone_id: e.target.value })} aria-label={t('stores.zones')}>
              <option value="">—</option>
              {store.data.zones.filter((z) => z.kind === 'aisle' || z.kind === 'department').map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
            </select>
          )}
          <input value={form.aisle} onChange={(e) => setForm({ ...form, aisle: e.target.value })} placeholder={t('stores.aisle')} aria-label={t('stores.aisle')} />
          <input value={form.shelf} onChange={(e) => setForm({ ...form, shelf: e.target.value })} placeholder={t('stores.shelf')} aria-label={t('stores.shelf')} />
          <div className="actions-row"><button className="btn primary" disabled={!form.zone_id && !form.aisle}>{t('stores.save')}</button><button type="button" className="btn" onClick={() => setReporting(false)}>{t('common.cancel')}</button></div>
        </form>
      )}
    </section>
  );
}
