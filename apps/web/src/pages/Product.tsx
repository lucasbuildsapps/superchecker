import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type Alternative, type ProductDetail } from '../lib/api';
import { useApp, useAsync } from '../lib/store';
import { useI18n, type TKey } from '../i18n';
import { AddToListSheet, ErrorBox, Loading, NutriScore, Price, ProvenanceBadge, RetailerChip, RETAILER_COLORS, Thumb, unitLabel } from '../components/ui';
import { LocationPanel } from './Stores';

export function ProductPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { t, lang, fmtPrice, fmtDate } = useI18n();
  const { favourites, toggleFavourite } = useApp();
  const pid = Number(id);
  const detail = useAsync(() => api<ProductDetail>(`/api/products/${pid}`), [pid]);
  const alts = useAsync(() => api<{ items: Alternative[] }>(`/api/products/${pid}/alternatives`), [pid]);
  const [adding, setAdding] = useState(false);

  if (detail.loading) return <div className="page"><Loading /></div>;
  if (detail.error || !detail.data) return <div className="page"><ErrorBox onRetry={detail.reload} /></div>;
  const d = detail.data;
  const p = d.product;
  const f = d.facts;
  const best = d.offers[0]?.price_cents;
  const isFav = favourites.has(pid);

  return (
    <div className="page product-page">
      <button className="link-btn" onClick={() => nav(-1)}>← {t('common.back')}</button>
      <div className="product-head">
        <Thumb src={f?.image_url} alt={p.name} size={112} />
        <div>
          <h1>{p.name}</h1>
          <div className="muted">{p.size_text}</div>
          <div className="chips-row"><NutriScore grade={f?.nutriscore} />{p.own_brand && <span className="chip soft">{t('reason.own_brand')}</span>}</div>
          <div className="big-price"><Price cents={best} /></div>
        </div>
      </div>
      <div className="actions-row">
        <button className="btn primary" onClick={() => setAdding(true)}>＋ {t('product.addToList')}</button>
        <button className={`btn${isFav ? ' active' : ''}`} onClick={() => toggleFavourite(pid)} aria-pressed={isFav}>{isFav ? t('product.unfavourite') : `☆ ${t('product.favourite')}`}</button>
      </div>

      <section className="card">
        <h2>{t('product.sameProduct')}</h2>
        <table className="offers">
          <tbody>
            {d.offers.map((o) => (
              <tr key={o.id} className={o.price_cents === best ? 'best' : ''}>
                <td><RetailerChip id={o.retailer_id} /></td>
                <td>
                  <div className="small">{o.name}{o.size_text ? <span className="muted"> · {o.size_text}</span> : null}</div>
                  <div className="xsmall muted">
                    <ProvenanceBadge kind="third_party">{t('product.thirdParty')}</ProvenanceBadge> {t('product.observed', { date: fmtDate(o.observed_at) })}
                    {o.price_source_note ? ` · ${o.price_source_note}` : ''}
                  </div>
                </td>
                <td className="num">
                  <Price cents={o.price_cents} />
                  {o.unit_price_cents != null && <div className="xsmall muted">{fmtPrice(o.unit_price_cents)}/{unitLabel(o.unit_basis, lang)}</div>}
                  {o.url && <a className="xsmall" href={o.url} target="_blank" rel="noopener noreferrer">{t('product.viewAtRetailer')} ↗</a>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="xsmall muted">{t('product.promoUnknown')}</p>
        {d.retailers_without_data.length > 0 && (
          <p className="xsmall muted">{t('product.noDataStores', { list: d.retailers_without_data.map((r) => r.name).join(', ') })}</p>
        )}
      </section>

      {d.pack_sizes && d.pack_sizes.length > 0 && (() => {
        const mine = p.min_unit_price_cents ?? null;
        const best = Math.min(...d.pack_sizes.map((x) => x.unit_price_cents), mine ?? Infinity);
        return (
          <section className="card">
            <h2>{t('product.packSizes')}</h2>
            <table className="offers"><tbody>
              <tr className={mine === best ? 'best' : ''}><td className="small strong">{p.size_text ?? '—'} · {t('product.thisOne')}</td>
                <td><Price cents={p.min_price_cents} /></td><td className="xsmall muted">{mine != null ? `${fmtPrice(mine)}/${unitLabel(p.unit_basis, lang)}` : ''}</td></tr>
              {d.pack_sizes.map((x) => (
                <tr key={x.id} className={x.unit_price_cents === best ? 'best' : ''}>
                  <td className="small"><Link to={`/p/${x.id}`}>{x.size_text ?? x.name}</Link> <span className="xsmall muted">{x.name}</span></td>
                  <td><Price cents={x.price_cents} /></td>
                  <td className="xsmall muted">{fmtPrice(x.unit_price_cents)}/{unitLabel(x.unit_basis, lang)}</td>
                </tr>))}
            </tbody></table>
            <p className="xsmall muted">{t('product.packSizesHint')}</p>
          </section>
        );
      })()}

      {d.history.length > 1 && <PriceHistory history={d.history} />}

      <LocationPanel productId={pid} productName={p.name} />

      <section className="card">
        <div className="row-link"><h2>{t('product.alternatives')}</h2>
          {alts.data && alts.data.items.length > 0 && <Link className="btn small" to={`/compare?ids=${[pid, ...alts.data.items.slice(0, 2).map((a) => a.id)].join(',')}`}>⇆ {t('product.compareSide')}</Link>}</div>
        {alts.loading && <Loading />}
        {alts.data && alts.data.items.length === 0 && <p className="muted">{t('product.noAlternatives')}</p>}
        <div className="alt-list">
          {alts.data?.items.map((a) => (
            <Link key={a.id} to={`/p/${a.id}`} className="alt">
              <Thumb src={a.image_url} alt={a.name} size={48} />
              <div className="alt-main">
                <div className="small strong">{a.name} <span className="muted">{a.size_text}</span></div>
                <div className="chips-row wrap">
                  {a.offers.slice(0, 3).map((o) => <RetailerChip key={o.retailer_id} id={o.retailer_id} small />)}
                  {a.reasons.filter((r) => r.code !== 'pricier_per_unit').map((r, i) => (
                    <span key={i} className={`reason reason-${r.code}`}>{t(`reason.${r.code}` as TKey, { d: r.detail ?? '' })}</span>
                  ))}
                </div>
              </div>
              <div className="num">
                <Price cents={a.price_cents} />
                {a.unit_price_cents != null && <div className="xsmall muted">{fmtPrice(a.unit_price_cents)}/{unitLabel(a.unit_basis, lang)}</div>}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>{t('product.nutrition')}</h2>
        {!f && <p className="muted">{t('product.noFacts')}</p>}
        {f && (
          <>
            <table className="nutrition">
              <tbody>
                {([['kcal', f.energy_kcal, ''], [lang === 'nl' ? 'Vet' : 'Fat', f.fat, 'g'], [lang === 'nl' ? '  waarvan verzadigd' : '  of which saturated', f.saturated_fat, 'g'],
                  [lang === 'nl' ? 'Koolhydraten' : 'Carbohydrates', f.carbs, 'g'], [lang === 'nl' ? '  waarvan suikers' : '  of which sugars', f.sugars, 'g'],
                  [lang === 'nl' ? 'Vezels' : 'Fibre', f.fiber, 'g'], [lang === 'nl' ? 'Eiwit' : 'Protein', f.protein, 'g'], [lang === 'nl' ? 'Zout' : 'Salt', f.salt, 'g']] as [string, number | null, string][])
                  .filter(([, v]) => v != null).map(([k, v, u]) => <tr key={k}><td className={k.startsWith('  ') ? 'indent' : ''}>{k.trim()}</td><td className="num">{v}{u ? ` ${u}` : ''}</td></tr>)}
              </tbody>
            </table>
            {f.ingredients && <><h3>{t('product.ingredients')}</h3><p className="small">{f.ingredients}</p></>}
            {f.allergens && <><h3>{t('product.allergens')}</h3><p className="small">{f.allergens}</p></>}
            {f.traces && <><h3>{t('product.traces')}</h3><p className="small">{f.traces}</p></>}
            <p className="xsmall muted">
              {t('product.factsSource')} (<a href={`https://world.openfoodfacts.org/product/${f.code}`} target="_blank" rel="noopener noreferrer">{f.code}</a>), {
                f.match_method === 'brand_name_size_exact' ? t('product.factsMatchExact') : f.match_method === 'brand_name_size_tokens' ? t('product.factsMatchTokens') : t('product.factsMatchName')}.
            </p>
          </>
        )}
      </section>
      {adding && <AddToListSheet productId={pid} productName={p.name} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Small multi-series step chart of observed prices per retailer. */
function PriceHistory({ history }: { history: ProductDetail['history'] }) {
  const { t, fmtPrice, fmtDate } = useI18n();
  const series = useMemo(() => {
    const by = new Map<string, { d: string; c: number }[]>();
    for (const h of history) {
      if (!by.has(h.retailer_id)) by.set(h.retailer_id, []);
      by.get(h.retailer_id)!.push({ d: h.observed_on, c: h.price_cents });
    }
    return by;
  }, [history]);
  const dates = history.map((h) => h.observed_on).sort();
  const start = new Date(dates[0]).getTime();
  const end = Math.max(new Date(dates[dates.length - 1]).getTime(), Date.now());
  const prices = history.map((h) => h.price_cents);
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const W = 320, H = 120, P = 8;
  const x = (d: string) => P + ((new Date(d).getTime() - start) / Math.max(1, end - start)) * (W - 2 * P);
  const y = (c: number) => (hi === lo ? H / 2 : H - P - ((c - lo) / (hi - lo)) * (H - 2 * P));
  const changed = Array.from(series.values()).some((s) => s.length > 1);
  return (
    <section className="card">
      <h2>{t('product.history')}</h2>
      <svg viewBox={`0 0 ${W} ${H}`} className="history" role="img" aria-label={t('product.history')}>
        {Array.from(series.entries()).map(([r, pts]) => {
          let dpath = '';
          pts.forEach((p, i) => { dpath += i === 0 ? `M${x(p.d)},${y(p.c)}` : `H${x(p.d)}V${y(p.c)}`; });
          dpath += `H${W - P}`;
          return <path key={r} d={dpath} fill="none" stroke={RETAILER_COLORS[r]?.[0] ?? '#666'} strokeWidth={2} />;
        })}
      </svg>
      <div className="xsmall muted">{fmtDate(dates[0])} – {fmtDate(new Date(end).toISOString())} · {fmtPrice(lo)} – {fmtPrice(hi)}{!changed ? ' · =' : ''}</div>
      <div className="chips-row wrap">{Array.from(series.keys()).map((r) => <RetailerChip key={r} id={r} small />)}</div>
    </section>
  );
}
