import { Link, useSearchParams } from 'react-router-dom';
import { api, type ProductDetail } from '../lib/api';
import { useAsync } from '../lib/store';
import { useI18n } from '../i18n';
import { ErrorBox, Loading, NutriScore, Price, RetailerChip, Thumb, unitLabel } from '../components/ui';

/** Side-by-side comparison of up to 4 products (ids in ?ids=1,2). */
export function ComparePage() {
  const [params] = useSearchParams();
  const ids = (params.get('ids') ?? '').split(',').filter((x) => /^\d+$/.test(x)).slice(0, 4);
  const { t, lang, fmtPrice } = useI18n();
  const data = useAsync(() => (ids.length ? api<ProductDetail[]>(`/api/compare?ids=${ids.join(',')}`) : Promise.resolve([])), [ids.join(',')]);
  if (data.loading) return <div className="page"><Loading /></div>;
  if (data.error || !data.data) return <div className="page"><ErrorBox onRetry={data.reload} /></div>;
  const ps = data.data;
  const nut = (k: 'energy_kcal' | 'protein' | 'sugars' | 'fat' | 'salt' | 'fiber') => ps.map((p) => p.facts?.[k] ?? null);
  const rows: [string, (number | null)[], string, 'low' | 'high'][] = [
    ['kcal', nut('energy_kcal'), '', 'low'], [lang === 'nl' ? 'Eiwit' : 'Protein', nut('protein'), 'g', 'high'],
    [lang === 'nl' ? 'Suikers' : 'Sugars', nut('sugars'), 'g', 'low'], [lang === 'nl' ? 'Vet' : 'Fat', nut('fat'), 'g', 'low'],
    [lang === 'nl' ? 'Vezels' : 'Fibre', nut('fiber'), 'g', 'high'], [lang === 'nl' ? 'Zout' : 'Salt', nut('salt'), 'g', 'low'],
  ];
  const best = (vals: (number | null)[], dir: 'low' | 'high') => {
    const v = vals.filter((x): x is number => x != null);
    if (v.length < 2) return null;
    return dir === 'low' ? Math.min(...v) : Math.max(...v);
  };
  return (
    <div className="page">
      <h1>{t('product.compareSide')}</h1>
      <div className="compare" style={{ gridTemplateColumns: `7rem repeat(${ps.length}, minmax(8rem, 1fr))` }}>
        <div />
        {ps.map((p) => <Link key={p.product.id} to={`/p/${p.product.id}`} className="cmp-head"><Thumb src={p.facts?.image_url} alt={p.product.name} size={56} /><span className="small strong">{p.product.name}</span><span className="xsmall muted">{p.product.size_text}</span></Link>)}
        <div className="muted small">{t('nav.search') === 'Zoeken' ? 'Laagste prijs' : 'Lowest price'}</div>
        {ps.map((p) => <div key={p.product.id}><Price cents={p.offers[0]?.price_cents} />{p.offers[0] && <> <RetailerChip id={p.offers[0].retailer_id} small /></>}</div>)}
        <div className="muted small">/kg·l</div>
        {ps.map((p) => <div key={p.product.id} className="small">{p.offers[0]?.unit_price_cents != null ? `${fmtPrice(p.offers[0].unit_price_cents)}/${unitLabel(p.offers[0].unit_basis, lang)}` : '–'}</div>)}
        <div className="muted small">Nutri-Score</div>
        {ps.map((p) => <div key={p.product.id}><NutriScore grade={p.facts?.nutriscore} />{!p.facts?.nutriscore && '–'}</div>)}
        {rows.map(([label, vals, u, dir]) => {
          const b = best(vals, dir);
          return [<div key={label} className="muted small">{label}</div>, ...vals.map((v, i) => <div key={label + i} className={`small${v != null && v === b ? ' strong good' : ''}`}>{v == null ? '–' : `${v}${u ? ' ' + u : ''}`}</div>)];
        })}
      </div>
      <p className="xsmall muted">{t('product.factsSource')} · {t('product.nutrition')}</p>
    </div>
  );
}
