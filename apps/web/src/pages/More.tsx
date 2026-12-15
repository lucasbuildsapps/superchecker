import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, type ProductSummary } from '../lib/api';
import { useApp, useAsync } from '../lib/store';
import { useI18n, type TKey } from '../i18n';
import { Loading, ProductCard, RetailerChip } from '../components/ui';

export function MorePage() {
  const { t, lang, setLang } = useI18n();
  return (
    <div className="page">
      <h1>{t('nav.more')}</h1>
      <div className="stack">
        <Link className="card row-link" to="/stores"><span>🗺 {t('more.stores')}</span><span>›</span></Link>
        <Link className="card row-link" to="/recipes"><span>🍲 {t('more.recipes')}</span><span>›</span></Link>
        <Link className="card row-link" to="/favourites"><span>☆ {t('more.favourites')}</span><span>›</span></Link>
        <Link className="card row-link" to="/account"><span>👤 {t('more.account')}</span><span>›</span></Link>
        <Link className="card row-link" to="/data"><span>ⓘ {t('more.data')}</span><span>›</span></Link>
      </div>
      <div className="card">
        <div className="strong">{t('account.language')}</div>
        <div className="segmented" role="radiogroup">
          <button role="radio" aria-checked={lang === 'nl'} className={lang === 'nl' ? 'on' : ''} onClick={() => setLang('nl')}>Nederlands</button>
          <button role="radio" aria-checked={lang === 'en'} className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button>
        </div>
      </div>
    </div>
  );
}

export function AccountPage() {
  const { t } = useI18n();
  const { user, refreshUser, refreshLists, meta, updatePrefs } = useApp();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setErr(null);
    try {
      await api(`/api/auth/${mode}`, { method: 'POST', json: { email, password } });
      await refreshUser(); await refreshLists();
      setPassword('');
    } catch (e) {
      setErr(e instanceof ApiError && (e.code === 'email_taken' || e.code === 'invalid_credentials') ? t(`account.error.${e.code}` as TKey) : t('common.error'));
    }
  };
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }); await refreshUser(); await refreshLists(); };
  const mine = user?.prefs.retailers ?? [];
  return (
    <div className="page">
      <Link to="/more" className="link-btn">← {t('nav.more')}</Link>
      <h1>{t('account.title')}</h1>
      {user?.email ? (
        <div className="card"><p>{t('account.loggedIn', { e: user.email })}</p><button className="btn" onClick={logout}>{t('account.logout')}</button></div>
      ) : (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <p className="small muted">{t('account.anon')}</p>
          <div className="segmented">
            <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>{t('account.register')}</button>
            <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>{t('account.login')}</button>
          </div>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('account.email')} aria-label={t('account.email')} />
          <input type="password" required minLength={8} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('account.password')} aria-label={t('account.password')} />
          {err && <p className="error small" role="alert">{err}</p>}
          <button className="btn primary">{mode === 'register' ? t('account.register') : t('account.login')}</button>
        </form>
      )}
      <div className="card">
        <div className="strong">{t('account.retailers')}</div>
        <p className="xsmall muted">{t('account.retailersHint')}</p>
        <div className="chips-row wrap">
          {meta?.retailers.filter((r) => r.coverage_status === 'prices').map((r) => {
            const on = mine.includes(r.id);
            return <button key={r.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => updatePrefs({ retailers: on ? mine.filter((x) => x !== r.id) : [...mine, r.id] })}>{r.name}</button>;
          })}
        </div>
      </div>
    </div>
  );
}

export function FavouritesPage() {
  const { t } = useI18n();
  const { fmtPrice } = useI18n();
  const favs = useAsync(() => api<(ProductSummary & { price_changes: { retailer_id: string; now_cents: number; before_cents: number }[] })[]>('/api/favourites'), []);
  return (
    <div className="page">
      <Link to="/more" className="link-btn">← {t('nav.more')}</Link>
      <h1>{t('account.favourites')}</h1>
      {favs.loading && <Loading />}
      {favs.data?.length === 0 && <p className="empty">☆</p>}
      {favs.data && favs.data.length > 0 && <p className="xsmall muted">{t('fav.changesHint')}</p>}
      <div className="results">{favs.data?.map((p) => (
        <div key={p.id}>
          <ProductCard p={{ ...p, offers: [], own_brand: null, nutriscore: null, max_price_cents: null, unit_price_cents: null, unit_basis: null }} />
          {p.price_changes.length > 0 && <div className="chips-row wrap" style={{ marginTop: 4 }}>
            {p.price_changes.map((c) => (
              <span key={c.retailer_id} className={`price-change ${c.now_cents < c.before_cents ? 'down' : 'up'}`}>
                <RetailerChip id={c.retailer_id} small /> {c.now_cents < c.before_cents ? '↓' : '↑'} {fmtPrice(c.before_cents)} → {fmtPrice(c.now_cents)}
              </span>))}
          </div>}
        </div>))}
      </div>
    </div>
  );
}

export function DataPage() {
  const { t, fmtDate, lang } = useI18n();
  const { meta } = useApp();
  if (!meta) return <div className="page"><Loading /></div>;
  const nl = lang === 'nl';
  return (
    <div className="page prose">
      <Link to="/more" className="link-btn">← {t('nav.more')}</Link>
      <h1>{t('data.title')}</h1>
      <h2>{t('data.prices')}</h2>
      <table className="offers">
        <tbody>
          {meta.retailers.map((r) => (
            <tr key={r.id}>
              <td><RetailerChip id={r.id} /></td>
              <td className="small">{r.coverage_status === 'prices' ? `${t('data.status.prices')} (${r.offer_count.toLocaleString()})` : t('data.status.no_data')}
                {r.coverage_note && <div className="xsmall muted">{r.coverage_note}</div>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {meta.sources.map((s) => (
        <div key={s.id} className="card">
          <div className="strong"><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></div>
          <div className="xsmall muted">{s.license}{s.data_as_of ? ` · ${nl ? 'data van' : 'data as of'} ${fmtDate(s.data_as_of)}` : ''}{s.record_count ? ` · ${s.record_count.toLocaleString()}` : ''}</div>
          <p className="small">{s.description}</p>
        </div>
      ))}
      <h2>{nl ? 'Wat je moet weten' : 'What to know'}</h2>
      <ul className="small">
        {nl ? <>
          <li>Prijzen zijn de online schapprijzen zoals supermarktwebsites ze publiceren, dagelijks verzameld door het open-sourceproject Checkjebon. Prijzen in je eigen filiaal kunnen afwijken.</li>
          <li>Bij elke prijs staat de datum waarop hij gezien is. We tonen nooit geschatte prijzen als echte prijzen.</li>
          <li>Aanbiedingen en bonuskaartprijzen zitten nog niet in de bron.</li>
          <li>We koppelen hetzelfde product tussen winkels alleen bij een bekend merk, dezelfde naam en dezelfde verpakkingsgrootte. Huismerken worden nooit als identiek gezien; die verschijnen als alternatief.</li>
          <li>Ingrediënten, allergenen en voedingswaarden komen van Open Food Facts (vrijwilligersdatabase). Controleer bij allergieën altijd de verpakking.</li>
          <li>Productlocaties in winkels komen van gebruikers en zijn niet door supermarkten geverifieerd.</li>
        </> : <>
          <li>Prices are the online shelf prices published on supermarket websites, collected daily by the open-source Checkjebon project. In-store prices at your branch may differ.</li>
          <li>Every price shows the date it was observed. We never show estimated prices as real prices.</li>
          <li>Promotions and loyalty-card prices are not in the source yet.</li>
          <li>We only link the same product across stores when it has a known brand, the same name and the same pack size. Own-brand products are never treated as identical; they appear as alternatives.</li>
          <li>Ingredients, allergens and nutrition come from Open Food Facts (a volunteer database). Always check the pack if you have allergies.</li>
          <li>In-store product locations come from users and are not verified by supermarkets.</li>
        </>}
      </ul>
    </div>
  );
}
