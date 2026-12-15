import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../lib/store';
import { useI18n } from '../i18n';
import { Price, RetailerChip } from './ui';

interface Drop { retailer_id: string; product_id: number; name: string; size_text: string | null; now_cents: number; before_cents: number; pct: number; changed_on: string | null }

/** "Cheaper this week": real shelf-price drops from the price history, labelled as such. */
export function PriceDrops({ retailers, limit = 8 }: { retailers?: string[]; limit?: number }) {
  const { t, fmtDate } = useI18n();
  const r = retailers?.length ? `&retailers=${retailers.join(',')}` : '';
  const { data } = useAsync(() => api<{ since: string | null; as_of: string | null; items: Drop[] }>(`/api/price-drops?limit=${limit}${r}`), [r, limit]);
  if (!data?.items.length) return null;
  return (
    <section className="drops">
      <h2>{t('drops.title')}</h2>
      <p className="xsmall muted">{t('drops.hint', { from: fmtDate(data.since!), to: fmtDate(data.as_of!) })}</p>
      <div className="drops-row">
        {data.items.map((d) => (
          <Link key={`${d.retailer_id}-${d.product_id}`} to={`/p/${d.product_id}`} className="card drop">
            <div className="row-between"><RetailerChip id={d.retailer_id} small /><span className="drop-pct">−{d.pct}%</span></div>
            <div className="small strong drop-name">{d.name}</div>
            <div className="xsmall muted">{d.size_text ?? ''}</div>
            <div><s className="muted small"><Price cents={d.before_cents} /></s> <Price cents={d.now_cents} /></div>
          </Link>
        ))}
      </div>
    </section>
  );
}
