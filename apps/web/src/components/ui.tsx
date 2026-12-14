import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, type ListDetail, type ProductSummary } from '../lib/api';
import { useApp } from '../lib/store';
import { useI18n } from '../i18n';

export const RETAILER_COLORS: Record<string, [string, string]> = {
  ah: ['#00a0e2', '#fff'], jumbo: ['#ffd600', '#222'], lidl: ['#0050aa', '#fff'], aldi: ['#00005f', '#fff'], plus: ['#5baa33', '#fff'],
  dirk: ['#e30613', '#fff'], vomar: ['#1a3d8f', '#fff'], hoogvliet: ['#0067b1', '#fff'], spar: ['#00843d', '#fff'],
  dekamarkt: ['#c4001a', '#fff'], poiesz: ['#0e7c3a', '#fff'], picnic: ['#e1171e', '#fff'], ekoplaza: ['#6a9a2f', '#fff'],
};
const SHORT: Record<string, string> = { ah: 'AH', jumbo: 'Jumbo', lidl: 'Lidl', aldi: 'Aldi', plus: 'PLUS', dirk: 'Dirk', vomar: 'Vomar', hoogvliet: 'Hoogvliet', spar: 'SPAR', dekamarkt: 'Deka', poiesz: 'Poiesz', picnic: 'Picnic', ekoplaza: 'Ekoplaza' };

export function RetailerChip({ id, small }: { id: string; small?: boolean }) {
  const [bg, fg] = RETAILER_COLORS[id] ?? ['#666', '#fff'];
  return <span className={`chip-retailer${small ? ' small' : ''}`} style={{ background: bg, color: fg }}>{SHORT[id] ?? id}</span>;
}

export function Price({ cents, className }: { cents: number | null | undefined; className?: string }) {
  const { fmtPrice } = useI18n();
  return <span className={`price ${className ?? ''}`}>{fmtPrice(cents)}</span>;
}

export function unitLabel(basis: string | null | undefined, lang: string) {
  if (basis === 'kg') return 'kg';
  if (basis === 'l') return lang === 'nl' ? 'liter' : 'litre';
  if (basis === 'piece') return lang === 'nl' ? 'stuk' : 'piece';
  return '';
}

export function Thumb({ src, alt, size = 64 }: { src: string | null | undefined; alt: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <div className="thumb placeholder" style={{ width: size, height: size }} aria-hidden>{alt.slice(0, 1).toUpperCase()}</div>;
  }
  return <img className="thumb" src={src} alt="" loading="lazy" width={size} height={size} onError={() => setFailed(true)} />;
}

export function NutriScore({ grade }: { grade: string | null | undefined }) {
  if (!grade) return null;
  return <span className={`nutri nutri-${grade}`} title={`Nutri-Score ${grade.toUpperCase()}`}>{grade.toUpperCase()}</span>;
}

export function ProductCard({ p, onAdd }: { p: ProductSummary; onAdd?: (p: ProductSummary) => void }) {
  const { t, lang, fmtPrice } = useI18n();
  const stores = p.offers.length;
  return (
    <div className="card product-card">
      <Link to={`/p/${p.id}`} className="product-link">
        <Thumb src={p.image_url} alt={p.name} />
        <div className="product-main">
          <div className="product-name">{p.name}</div>
          <div className="muted small">{p.size_text ?? ''}{p.unit_price_cents != null && p.unit_basis ? ` · ${fmtPrice(p.unit_price_cents)}/${unitLabel(p.unit_basis, lang)}` : ''}</div>
          <div className="chips-row">
            {p.offers.slice(0, 4).map((o) => <RetailerChip key={o.retailer_id} id={o.retailer_id} small />)}
            {stores > 4 && <span className="muted small">+{stores - 4}</span>}
            <NutriScore grade={p.nutriscore} />
          </div>
        </div>
        <div className="product-price">
          <Price cents={p.price_cents} />
          <div className="muted xsmall">{stores === 1 ? t('search.atStore') : t('search.atStores', { n: stores })}</div>
        </div>
      </Link>
      {onAdd && <button className="icon-btn add-btn" aria-label={t('product.addToList')} onClick={() => onAdd(p)}>＋</button>}
    </div>
  );
}

/** Bottom sheet to pick a list (or create one) and add a product to it. */
export function AddToListSheet({ productId, productName, onClose }: { productId: number; productName: string; onClose: () => void }) {
  const { t } = useI18n();
  const { lists, refreshLists, toast } = useApp();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { refreshLists().catch(() => undefined); }, [refreshLists]);
  const add = async (listId: string, listName: string) => {
    setBusy(true);
    try {
      await api<ListDetail>(`/api/lists/${listId}/items`, { method: 'POST', json: { product_id: productId } });
      await refreshLists();
      toast(t('product.added', { list: listName }));
      onClose();
    } finally { setBusy(false); }
  };
  const create = async () => {
    const n = name.trim() || (lists.length ? `${t('lists.new')} ${lists.length + 1}` : 'Boodschappen');
    const l = await api<ListDetail>('/api/lists', { method: 'POST', json: { name: n } });
    await add(l.id, l.name);
  };
  return (
    <Sheet onClose={onClose} title={t('product.addToList')}>
      <p className="muted small">{productName}</p>
      <div className="list-picker">
        {lists.map((l) => (
          <button key={l.id} className="row-btn" disabled={busy} onClick={() => add(l.id, l.name)}>
            <span>{l.name}</span><span className="muted small">{t('lists.items', { n: l.item_count })}</span>
          </button>
        ))}
      </div>
      <div className="inline-form">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('lists.namePlaceholder')} aria-label={t('lists.new')} />
        <button className="btn primary" disabled={busy} onClick={create}>{t('lists.create')}</button>
      </div>
    </Sheet>
  );
}

export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function Loading() {
  const { t } = useI18n();
  return <div className="loading" role="status"><span className="spinner" />{t('common.loading')}</div>;
}

export function ErrorBox({ onRetry }: { onRetry?: () => void }) {
  const { t } = useI18n();
  return <div className="card error-box">{t('common.error')} {onRetry && <button className="btn" onClick={onRetry}>{t('common.retry')}</button>}</div>;
}

export function ProvenanceBadge({ kind, children }: { kind: 'third_party' | 'verified' | 'community' | 'estimate' | 'unknown'; children: ReactNode }) {
  return <span className={`prov prov-${kind}`}>{children}</span>;
}
