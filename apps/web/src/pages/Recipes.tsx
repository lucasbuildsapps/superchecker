import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp, useAsync } from '../lib/store';
import { useI18n } from '../i18n';
import { ErrorBox, Loading, Price, ProvenanceBadge, RetailerChip } from '../components/ui';

interface RecipeSummary { id: string; name: string; servings: number; item_count: number; updated_at: string }
interface Match { product_id: number; name: string; size_text: string | null; price_cents: number; packs: number; picked: boolean }
interface RecipeDetail {
  id: string; name: string; servings: number; instructions: string | null;
  items: { id: string; text: string; product_id: number | null; packs: number; query: string; per_retailer: Record<string, Match | null> }[];
  totals: { retailer_id: string; name: string; total_cents: number; found: number; missing: number; per_serving_cents: number }[];
}

export function RecipesPage() {
  const { t } = useI18n();
  const nav = useNavigate();
  const { refreshLists } = useApp();
  const { data, loading, error, reload } = useAsync(() => api<RecipeSummary[]>('/api/recipes'), []);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const plan = async () => {
    setBusy(true);
    try {
      const r = await api<{ list_id: string }>('/api/recipes/plan', { method: 'POST', json: { recipe_ids: picked, name: t('recipes.weekName') } });
      await refreshLists();
      nav(`/lists/${r.list_id}`);
    } finally { setBusy(false); }
  };
  return (
    <div className="page">
      <Link to="/more" className="link-btn">← {t('nav.more')}</Link>
      <h1>{t('recipes.title')}</h1>
      <p className="muted small">{t('recipes.intro')}</p>
      <Link to="/recipes/new" className="btn primary">{t('recipes.new')}</Link>
      {loading && <Loading />}
      {error && <ErrorBox onRetry={reload} />}
      {data && data.length === 0 && <p className="empty">{t('recipes.empty')}</p>}
      {data && data.length > 1 && <p className="xsmall muted">{t('recipes.planHint')}</p>}
      <div className="stack">
        {data?.map((r) => (
          <div key={r.id} className="card row-link">
            {data.length > 1 && <input type="checkbox" aria-label={t('recipes.pick', { name: r.name })} checked={picked.includes(r.id)}
              onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} />}
            <Link to={`/recipes/${r.id}`} className="grow">
              <div className="strong">{r.name}</div><div className="muted small">{t('recipes.meta', { n: r.item_count, s: r.servings })}</div>
            </Link>
            <span aria-hidden>›</span>
          </div>
        ))}
      </div>
      {picked.length > 0 && <button className="btn primary wide" disabled={busy} onClick={plan}>{t('recipes.plan', { n: picked.length })}</button>}
    </div>
  );
}

export function RecipeEditPage() {
  const { t } = useI18n();
  const { id } = useParams();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [servings, setServings] = useState(2);
  const [ingredients, setIngredients] = useState('');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const [kept, setKept] = useState<Record<string, { product_id: number | null; packs: number }>>({});

  useEffect(() => {
    if (!id) return;
    api<RecipeDetail>(`/api/recipes/${id}`).then((r) => {
      setName(r.name); setServings(r.servings); setInstructions(r.instructions ?? '');
      setIngredients(r.items.map((i) => i.text).join('\n'));
      setKept(Object.fromEntries(r.items.map((i) => [i.text, { product_id: i.product_id, packs: i.packs }])));
    }).catch(() => setErr(true));
  }, [id]);

  const save = async () => {
    setBusy(true); setErr(false);
    try {
      const items = ingredients.split('\n').map((l) => l.trim()).filter(Boolean).map((text) => ({ text, ...(kept[text] ?? {}) }));
      const body = { name: name.trim() || t('recipes.untitled'), servings, instructions: instructions.trim() || null, items };
      const r = await api<RecipeDetail>(id ? `/api/recipes/${id}` : '/api/recipes', { method: id ? 'PUT' : 'POST', json: body });
      nav(`/recipes/${r.id}`, { replace: true });
    } catch { setErr(true); } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <Link to={id ? `/recipes/${id}` : '/recipes'} className="link-btn">← {t('recipes.title')}</Link>
      <h1>{id ? t('recipes.edit') : t('recipes.new')}</h1>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field">{t('recipes.name')}<input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('recipes.namePh')} maxLength={120} /></label>
        <label className="field">{t('recipes.servings')}<input type="number" min={1} max={50} value={servings} onChange={(e) => setServings(Number(e.target.value) || 1)} /></label>
        <label className="field">{t('recipes.ingredients')}
          <textarea rows={8} value={ingredients} onChange={(e) => setIngredients(e.target.value)} placeholder={t('recipes.ingredientsPh')} />
        </label>
        <p className="muted small">{t('recipes.ingredientsHint')}</p>
        <label className="field">{t('recipes.instructions')}<textarea rows={5} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></label>
        {err && <ErrorBox />}
        <button className="btn primary" disabled={busy}>{busy ? '…' : t('recipes.save')}</button>
      </form>
    </div>
  );
}

export function RecipePage() {
  const { t } = useI18n();
  const { id } = useParams();
  const nav = useNavigate();
  const { lists, refreshLists } = useApp();
  const { data: r, loading, error, reload } = useAsync(() => api<RecipeDetail>(`/api/recipes/${id}`), [id]);
  const [store, setStore] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading && !r) return <div className="page"><Loading /></div>;
  if (error || !r) return <div className="page"><ErrorBox onRetry={reload} /></div>;
  const best = r.totals.find((x) => x.missing === 0) ?? r.totals[0];
  const shown = store ?? best?.retailer_id ?? null;

  const toList = async () => {
    setBusy(true);
    try {
      const res = await api<{ list_id: string }>(`/api/recipes/${r.id}/to-list`, { method: 'POST', json: { list_id: target || undefined, retailer: shown ?? undefined } });
      await refreshLists();
      nav(`/lists/${res.list_id}`);
    } finally { setBusy(false); }
  };
  const remove = async () => {
    await api(`/api/recipes/${r.id}`, { method: 'DELETE' });
    nav('/recipes', { replace: true });
  };

  return (
    <div className="page">
      <Link to="/recipes" className="link-btn">← {t('recipes.title')}</Link>
      <h1>{r.name}</h1>
      <p className="muted small">{t('recipes.servingsN', { s: r.servings })} · <Link to={`/recipes/${r.id}/edit`}>{t('recipes.edit')}</Link></p>

      <section className="card">
        <div className="strong">{t('recipes.cost')}</div>
        <p className="small"><ProvenanceBadge kind="estimate">{t('recipes.estimate')}</ProvenanceBadge> {t('recipes.estimateHint')}</p>
        <table className="table">
          <thead><tr><th>{t('recipes.store')}</th><th>{t('recipes.total')}</th><th>{t('recipes.perServing')}</th><th /></tr></thead>
          <tbody>
            {r.totals.map((x) => (
              <tr key={x.retailer_id} className={x.retailer_id === shown ? 'sel' : ''} onClick={() => setStore(x.retailer_id)} style={{ cursor: 'pointer' }}>
                <td><RetailerChip id={x.retailer_id} small /></td>
                <td><Price cents={x.total_cents} /></td>
                <td><Price cents={x.per_serving_cents} /></td>
                <td className="muted small">{x.missing ? t('recipes.missing', { n: x.missing }) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>{t('recipes.ingredients')}{shown && <> · <RetailerChip id={shown} small /></>}</h2>
        <div className="stack">
          {r.items.map((it) => {
            const m = shown ? it.per_retailer[shown] : null;
            return (
              <div key={it.id} className="card">
                <div className="strong">{it.text}</div>
                {m ? (
                  <div className="row-between small">
                    <Link to={`/p/${m.product_id}`}>{m.packs > 1 ? `${m.packs}× ` : ''}{m.name} <span className="muted">{m.size_text ?? ''}</span></Link>
                    <span><Price cents={m.price_cents} /> {!m.picked && <span className="muted">· {t('recipes.matched')}</span>}</span>
                  </div>
                ) : <div className="muted small">{t('recipes.notFound')}</div>}
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <div className="strong">{t('recipes.toList')}</div>
        <div className="inline-form">
          <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label={t('recipes.toList')}>
            <option value="">{t('recipes.newList')}</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <button className="btn primary" onClick={toList} disabled={busy}>{t('recipes.add')}</button>
        </div>
      </section>

      {r.instructions && <section className="card"><div className="strong">{t('recipes.instructions')}</div><p style={{ whiteSpace: 'pre-wrap' }}>{r.instructions}</p></section>}
      <button className="btn danger" onClick={remove}>{t('recipes.delete')}</button>
    </div>
  );
}
