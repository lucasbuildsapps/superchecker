import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type ListDetail, type ProductSummary, type SearchResult } from '../lib/api';
import { useApp, useAsync } from '../lib/store';
import { useI18n } from '../i18n';
import { applyPending, enqueue, flush, isOffline, pending } from '../lib/offline';
import { ErrorBox, Loading, Price, RetailerChip, Sheet, Thumb } from '../components/ui';

export function ListsPage() {
  const { t } = useI18n();
  const { lists, refreshLists } = useApp();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const create = async () => {
    const l = await api<ListDetail>('/api/lists', { method: 'POST', json: { name: name.trim() || t('lists.new') } });
    setName('');
    await refreshLists();
    nav(`/lists/${l.id}`);
  };
  return (
    <div className="page">
      <h1>{t('lists.title')}</h1>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); create(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('lists.namePlaceholder')} aria-label={t('lists.new')} />
        <button className="btn primary">{t('lists.create')}</button>
      </form>
      {lists.length === 0 && <p className="empty">{t('lists.empty')}</p>}
      <div className="stack">
        {lists.map((l) => (
          <Link key={l.id} to={`/lists/${l.id}`} className="card row-link">
            <div><div className="strong">{l.name}</div><div className="muted small">{t('lists.items', { n: l.item_count })}{l.checked_count ? ` · ${l.checked_count} ✓` : ''}</div></div>
            <span aria-hidden>›</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

interface Optimization {
  items: { item_id: string; name: string; quantity: number; prices: Record<string, { cents: number; product_id: number; name: string; equivalent: boolean }> }[];
  equivalents: boolean;
  unpriced: { id: string; name: string }[];
  per_store: { retailer_id: string; name: string; total_cents: number; available: number; equivalents: number; missing: string[] }[];
  best_single: { retailer_id: string; total_cents: number; available: number } | null;
  best_split: { retailers: string[]; total_cents: number; available: number; assignment: Record<string, string> } | null;
  extra_trip_cents: number;
  advice: { code: string; savings_cents?: number };
}

export function ListPage() {
  const { id } = useParams();
  const { t, fmtPrice } = useI18n();
  const { refreshLists, user, updatePrefs, meta } = useApp();
  const nav = useNavigate();
  const list = useAsync(() => api<ListDetail>(`/api/lists/${id}`), [id]);
  const [text, setText] = useState('');
  const [opt, setOpt] = useState<Optimization | null>(null);
  const [locating, setLocating] = useState(false);
  const [nearInfo, setNearInfo] = useState<string | null>(null);
  const [linking, setLinking] = useState<{ itemId: string; text: string } | null>(null);
  const [queued, setQueued] = useState(() => pending().length);
  useEffect(() => {
    const sync = async () => { if (pending().length && (await flush()) > 0) { setQueued(pending().length); list.reload(); } };
    sync();
    window.addEventListener('online', sync);
    const timer = window.setInterval(sync, 30_000);
    return () => { window.removeEventListener('online', sync); window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (list.loading && !list.data) return <div className="page"><Loading /></div>;
  if (list.error || !list.data) return <div className="page"><ErrorBox onRetry={list.reload} /></div>;
  const l = applyPending(list.data);
  const set = (d: ListDetail) => { list.setData(d); setOpt(null); refreshLists(); };

  const addFree = async () => {
    const v = text.trim(); if (!v) return;
    setText('');
    // Try to link straight to the best search match; otherwise keep as free text.
    const r = await api<SearchResult>(`/api/search?q=${encodeURIComponent(v)}&limit=1`).catch(() => null);
    const body = r?.items[0] && !r.relaxed ? { free_text: v, product_id: r.items[0].id } : { free_text: v };
    set(await api<ListDetail>(`/api/lists/${l.id}/items`, { method: 'POST', json: body }));
  };
  const patch = async (itemId: string, body: { checked?: boolean; quantity?: number; product_id?: number | null }) => {
    try {
      set(await api<ListDetail>(`/api/lists/${l.id}/items/${itemId}`, { method: 'PATCH', json: body }));
    } catch (e) {
      if (!isOffline(e) || body.product_id !== undefined) throw e;
      // no connection (e.g. in the shop): keep the change and send it later
      enqueue({ listId: l.id, itemId, body: { checked: body.checked, quantity: body.quantity } });
      setQueued(pending().length);
      list.setData(list.data!);
    }
  };
  const del = async (itemId: string) => set(await api<ListDetail>(`/api/lists/${l.id}/items/${itemId}`, { method: 'DELETE' }));
  const optimize = async (retailers?: string[], trip?: number, eq?: boolean) => {
    const rs = retailers ?? user?.prefs.retailers ?? [];
    const tc = trip ?? user?.prefs.extra_trip_cents ?? 250;
    const e = eq ?? opt?.equivalents ?? true;
    setOpt(await api<Optimization>(`/api/lists/${l.id}/optimize?extra_trip_cents=${tc}&equivalents=${e ? 1 : 0}${rs.length ? `&retailers=${rs.join(',')}` : ''}`));
  };
  const removeList = async () => {
    if (!window.confirm(t('lists.deleteConfirm'))) return;
    await api(`/api/lists/${l.id}`, { method: 'DELETE' });
    await refreshLists();
    nav('/lists');
  };
  const total = l.items.reduce((s, i) => s + (i.min_price_cents ?? 0) * i.quantity, 0);
  const storeId = user?.prefs.store_id;

  return (
    <div className="page">
      <Link to="/lists" className="link-btn">← {t('lists.title')}</Link>
      <h1>{l.name}</h1>
      {queued > 0 && <p className="small offline-note">{t('lists.offlineQueued', { n: queued })}</p>}
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); addFree(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('lists.addFree')} aria-label={t('lists.addFree')} />
        <button className="btn primary">{t('lists.add')}</button>
      </form>
      <ul className="list-items">
        {l.items.map((i) => (
          <li key={i.id} className={i.checked ? 'checked' : ''}>
            <input type="checkbox" checked={!!i.checked} onChange={(e) => patch(i.id, { checked: e.target.checked })} aria-label="check" />
            <Thumb src={i.image_url} alt={i.product_name ?? i.free_text ?? '?'} size={40} />
            <div className="grow">
              {i.product_id ? <Link to={`/p/${i.product_id}`} className="small strong">{i.product_name}</Link> : <span className="small strong">{i.free_text}</span>}
              <div className="xsmall muted">
                {i.product_id ? <>{i.size_text} · {t('search.atStores', { n: i.retailer_count ?? 0 })}</> : <button className="link-btn xsmall" onClick={() => setLinking({ itemId: i.id, text: i.free_text ?? '' })}>{t('lists.unlinked')}: {t('lists.findProduct')}</button>}
              </div>
            </div>
            <div className="qty">
              <button className="icon-btn" aria-label="-" onClick={() => (i.quantity > 1 ? patch(i.id, { quantity: i.quantity - 1 }) : del(i.id))}>−</button>
              <span>{i.quantity}</span>
              <button className="icon-btn" aria-label="+" onClick={() => patch(i.id, { quantity: i.quantity + 1 })}>+</button>
            </div>
            <Price cents={i.min_price_cents != null ? i.min_price_cents * i.quantity : null} className="small" />
          </li>
        ))}
      </ul>
      {l.items.length > 0 && <div className="list-total muted small">≈ {fmtPrice(total)} ({t("lists.totalHint")})</div>}

      <div className="actions-row">
        <button className="btn primary" disabled={!l.items.length} onClick={() => optimize()}>{t('lists.optimize')}</button>
        {storeId && <Link className="btn" to={`/stores/${storeId}?list=${l.id}`}>🗺 {t('stores.route')}</Link>}
      </div>

      {opt && (
        <section className="card">
          <h2>{t('opt.perStore')}</h2>
          <div className="chips-row wrap">
            <span className="muted small">{t('opt.retailers')}:</span>
            {meta?.retailers.filter((r) => r.coverage_status === 'prices').map((r) => {
              const on = (user?.prefs.retailers ?? []).includes(r.id);
              return <button key={r.id} className={`chip${on ? ' on' : ''}`} onClick={async () => {
                const cur = user?.prefs.retailers ?? [];
                const next = on ? cur.filter((x) => x !== r.id) : [...cur, r.id];
                await updatePrefs({ retailers: next });
                optimize(next);
              }}>{r.name}</button>;
            })}
          </div>
          <div className="chips-row wrap">
            <button className="btn small" disabled={locating} onClick={() => {
              if (!('geolocation' in navigator)) { setNearInfo(t('stores.geoErr')); return; }
              setLocating(true);
              navigator.geolocation.getCurrentPosition(async (p) => {
                try {
                  const lat = Math.round(p.coords.latitude * 1000) / 1000, lon = Math.round(p.coords.longitude * 1000) / 1000;
                  const near = await api<{ retailer_id: string; distance_km: number }[]>(`/api/stores/chains-near?lat=${lat}&lon=${lon}&km=3`);
                  const priced = new Set(meta?.retailers.filter((r) => r.coverage_status === 'prices').map((r) => r.id));
                  const ids = near.map((n) => n.retailer_id).filter((id) => priced.has(id));
                  setNearInfo(ids.length ? t('opt.nearFound', { list: near.filter((n) => priced.has(n.retailer_id)).map((n) => `${meta?.retailers.find((r) => r.id === n.retailer_id)?.name ?? n.retailer_id} ${n.distance_km < 1 ? `${Math.round(n.distance_km * 1000)} m` : `${n.distance_km.toFixed(1)} km`}`).join(', ') }) : t('opt.nearNone'));
                  if (ids.length) { await updatePrefs({ retailers: ids }); optimize(ids); }
                } finally { setLocating(false); }
              }, () => { setNearInfo(t('stores.geoErr')); setLocating(false); }, { maximumAge: 300_000, timeout: 10_000 });
            }}>📍 {locating ? '…' : t('opt.nearMe')}</button>
            {nearInfo && <span className="xsmall muted">{nearInfo}</span>}
          </div>
          <label className="small">{t('opt.tripCost')}: <select value={opt.extra_trip_cents} onChange={async (e) => { const v = Number(e.target.value); await updatePrefs({ extra_trip_cents: v }); optimize(undefined, v); }}>
            {[0, 100, 250, 500, 1000].map((c) => <option key={c} value={c}>{fmtPrice(c)}</option>)}
          </select></label>
          <label className="toggle"><input type="checkbox" checked={opt.equivalents} onChange={(e) => optimize(undefined, undefined, e.target.checked)} /> {t('opt.equivalents')}</label>
          <p className="advice">{t(`opt.${opt.advice.code}` as 'opt.single_store', { s: fmtPrice(opt.advice.savings_cents ?? 0), t: fmtPrice(opt.extra_trip_cents) })}</p>
          <table className="offers">
            <tbody>
              {opt.per_store.filter((s) => s.available > 0).map((s, idx) => (
                <tr key={s.retailer_id} className={idx === 0 ? 'best' : ''}>
                  <td><RetailerChip id={s.retailer_id} /></td>
                  <td className="small">{s.available}/{opt.items.length}{s.missing.length ? <span className="muted"> · {t('opt.missing', { n: s.missing.length })}</span> : null}{s.equivalents ? <span className="muted"> · {t('opt.eqCount', { n: s.equivalents })}</span> : null}</td>
                  <td className="num"><Price cents={s.total_cents} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {opt.best_split && (
            <div className="split">
              <h3>{t('opt.split')}: {opt.best_split.retailers.map((r) => <RetailerChip key={r} id={r} small />)} <Price cents={opt.best_split.total_cents} /></h3>
              <ul className="xsmall">
                {opt.items.filter((i) => opt.best_split!.assignment[i.item_id]).map((i) => {
                  const r = opt.best_split!.assignment[i.item_id]; const pr = i.prices[r];
                  return <li key={i.item_id}><RetailerChip id={r} small /> {pr.equivalent ? <><Link to={`/p/${pr.product_id}`}>{pr.name}</Link> <span className="reason">{t('opt.instead', { name: i.name })}</span></> : i.name} ×{i.quantity} · {fmtPrice(pr.cents)}</li>;
                })}
              </ul>
            </div>
          )}
          {opt.unpriced.length > 0 && <p className="xsmall muted">{t('opt.unpriced', { n: opt.unpriced.length })}</p>}
          <p className="xsmall muted">{t('opt.disclaimer')}</p>
        </section>
      )}
      <button className="link-btn danger small" onClick={removeList}>{t('lists.delete')}</button>
      {linking && <LinkSheet text={linking.text} onClose={() => setLinking(null)} onPick={async (p) => { await patch(linking.itemId, { product_id: p.id }); setLinking(null); }} />}
    </div>
  );
}

function LinkSheet({ text, onPick, onClose }: { text: string; onPick: (p: ProductSummary) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState(text);
  const res = useAsync(() => (q ? api<SearchResult>(`/api/search?q=${encodeURIComponent(q)}&limit=10`) : Promise.resolve(null)), [q]);
  return (
    <Sheet title={t('lists.findProduct')} onClose={onClose}>
      <input defaultValue={text} onKeyDown={(e) => e.key === 'Enter' && setQ((e.target as HTMLInputElement).value)} aria-label={t('nav.search')} />
      {res.loading && <Loading />}
      <div className="list-picker">
        {res.data?.items.map((p) => (
          <button key={p.id} className="row-btn" onClick={() => onPick(p)}>
            <span className="small">{p.name} <span className="muted">{p.size_text}</span></span><Price cents={p.price_cents} className="small" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}
