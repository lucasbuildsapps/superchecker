import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PriceDrops } from '../components/PriceDrops';
import { api, type ProductSummary, type SearchResult } from '../lib/api';
import { useApp } from '../lib/store';
import { useI18n } from '../i18n';
import { AddToListSheet, ErrorBox, Loading, ProductCard, RetailerChip } from '../components/ui';

const EXAMPLES = {
  nl: ['halfvolle melk', 'eiwitrijke yoghurt onder €2', 'havermelk', 'lactosevrije melk bij Jumbo', 'pindakaas', 'koffiebonen'],
  en: ['oat milk', 'high-protein yoghurt under €2', 'peanut butter', 'lactose-free milk at Jumbo', 'Heinz ketchup', 'eggs'],
};

export function SearchPage() {
  const { t, lang, fmtDate } = useI18n();
  const { meta, user } = useApp();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const sort = (params.get('sort') ?? 'relevance') as 'relevance' | 'price' | 'unit_price';
  const onlyMine = params.get('mine') === '1';
  const cat = params.get('cat') ?? '';
  const active = Boolean(q || cat);
  const [cats, setCats] = useState<{ id: string; nl: string; en: string; count: number }[]>([]);
  const [input, setInput] = useState(q);
  const [res, setRes] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [adding, setAdding] = useState<ProductSummary | null>(null);
  const [suggestions, setSuggestions] = useState<{ id: number; name: string; size_text: string | null }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const myRetailers = user?.prefs.retailers ?? [];

  useEffect(() => setInput(q), [q]);
  useEffect(() => {
    api<{ categories: { id: string; nl: string; en: string; count: number }[] }>('/api/categories').then((d) => setCats(d.categories)).catch(() => setCats([]));
  }, []);
  const catQ = cat ? `&category=${encodeURIComponent(cat)}` : '';
  useEffect(() => {
    if (!active) { setRes(null); return; }
    let alive = true;
    setLoading(true); setError(false);
    const r = onlyMine && myRetailers.length ? `&retailers=${myRetailers.join(',')}` : '';
    api<SearchResult>(`/api/search?q=${encodeURIComponent(q)}&sort=${sort}&limit=24${r}${catQ}`)
      .then((d) => alive && setRes(d)).catch(() => alive && setError(true)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, cat, sort, onlyMine, myRetailers.join(',')]);

  // autocomplete
  useEffect(() => {
    if (!input || input === q || input.length < 2) { setSuggestions([]); return; }
    const h = window.setTimeout(() => {
      api<{ id: number; name: string; size_text: string | null }[]>(`/api/suggest?q=${encodeURIComponent(input)}`).then(setSuggestions).catch(() => setSuggestions([]));
    }, 160);
    return () => window.clearTimeout(h);
  }, [input, q]);

  const submit = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value); else next.delete('q');
    setParams(next);
    setSuggestions([]);
    inputRef.current?.blur();
  };
  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v == null) next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  const loadMore = async () => {
    if (!res) return;
    const r = onlyMine && myRetailers.length ? `&retailers=${myRetailers.join(',')}` : '';
    const more = await api<SearchResult>(`/api/search?q=${encodeURIComponent(q)}&sort=${sort}&limit=24&offset=${res.items.length}${r}${catQ}`);
    setRes({ ...res, items: [...res.items, ...more.items] });
  };

  const priceSource = meta?.sources.find((s) => s.id === 'checkjebon');
  const storesWithPrices = meta?.retailers.filter((r) => r.coverage_status === 'prices').length ?? 0;

  return (
    <div className="page">
      <header className={`hero${active ? ' compact' : ''}`}>
        {!active && <><div className="brand"><img src="/icon.svg" alt="" width={36} height={36} /> <span>Mandje</span></div>
          <h1>{t('home.title')}</h1></>}
        <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); submit(input.trim()); }}>
          <input ref={inputRef} type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('nav.search')} autoComplete="off" enterKeyHint="search" />
          <button type="submit" className="btn primary">{t('nav.search')}</button>
          {suggestions.length > 0 && (
            <ul className="suggest" role="listbox">
              {suggestions.map((s) => (
                <li key={s.id}><Link to={`/p/${s.id}`} onClick={() => setSuggestions([])}>{s.name} <span className="muted small">{s.size_text}</span></Link></li>
              ))}
            </ul>
          )}
        </form>
      </header>

      {!active && (
        <section>
          <p className="muted small">{t('search.examples')}:</p>
          <div className="chips-row wrap">
            {EXAMPLES[lang].map((ex) => <button key={ex} className="chip" onClick={() => submit(ex)}>{ex}</button>)}
          </div>
          {cats.length > 0 && <>
            <p className="muted small">{t('home.categories')}:</p>
            <div className="chips-row wrap categories">
              {cats.map((c) => <button key={c.id} className="chip" onClick={() => setParam('cat', c.id)}>{c[lang]}</button>)}
            </div>
          </>}
          <PriceDrops retailers={onlyMine ? myRetailers : undefined} />
          {priceSource?.data_as_of && (
            <div className="card info-card">
              <p>{t('home.data', { n: storesWithPrices, date: fmtDate(priceSource.data_as_of) })}</p>
              <div className="chips-row wrap">{meta?.retailers.filter((r) => r.coverage_status === 'prices').map((r) => <RetailerChip key={r.id} id={r.id} small />)}</div>
              <Link to="/data" className="small">{t('home.dataLink')} →</Link>
            </div>
          )}
        </section>
      )}

      {active && (
        <section>
          {cat && (
            <div className="chips-row wrap">
              <span className="chip soft">{t('search.category')}: {cats.find((c) => c.id === cat)?.[lang] ?? cat}
                <button className="chip-x" aria-label={t('common.remove')} onClick={() => setParam('cat', null)}>×</button></span>
              <span className="muted small">{t('search.categoryHint')}</span>
            </div>
          )}
          <div className="toolbar">
            <select value={sort} onChange={(e) => setParam('sort', e.target.value === 'relevance' ? null : e.target.value)} aria-label="sort">
              <option value="relevance">{t('search.sort.relevance')}</option>
              <option value="price">{t('search.sort.price')}</option>
              <option value="unit_price">{t('search.sort.unit_price')}</option>
            </select>
            {myRetailers.length > 0 && (
              <label className="toggle"><input type="checkbox" checked={onlyMine} onChange={(e) => setParam('mine', e.target.checked ? '1' : null)} /> {t('opt.retailers')}</label>
            )}
            {res && <span className="muted small">{t('search.results', { n: res.total })}</span>}
          </div>
          {res && res.parsed.interpretation.length > 0 && (
            <div className="chips-row wrap interp">
              <span className="muted small">{t('search.understood')}:</span>
              {res.parsed.interpretation.map((i, k) => <span key={k} className="chip soft">{i.kind === 'retailer' ? <RetailerChip id={i.value} small /> : i.value}</span>)}
            </div>
          )}
          {loading && !res && <Loading />}
          {error && <ErrorBox />}
          {res && res.relaxed && <p className="muted small">{t('search.relaxed')}</p>}
          {res && res.items.length === 0 && <p className="empty">{t('search.none')}</p>}
          <div className={`results${loading ? ' dim' : ''}`}>
            {res?.items.map((p) => <ProductCard key={p.id} p={p} onAdd={setAdding} />)}
          </div>
          {res && res.items.length < res.total && <button className="btn wide" onClick={loadMore}>{t('search.loadmore')}</button>}
        </section>
      )}
      {adding && <AddToListSheet productId={adding.id} productName={adding.name} onClose={() => setAdding(null)} />}
    </div>
  );
}
