import { StrictMode, lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider, useI18n } from './i18n';
import { AppProvider, useApp } from './lib/store';
import { Loading } from './components/ui';
import { SearchPage } from './pages/Search';
import { ProductPage } from './pages/Product';
import { ListsPage, ListPage } from './pages/Lists';
import { MorePage, AccountPage, DataPage, FavouritesPage } from './pages/More';
import { AssistantPage } from './pages/Assistant';
import { StoresPage, StorePage } from './pages/Stores';
import { ComparePage } from './pages/Compare';
import { RecipesPage, RecipePage, RecipeEditPage } from './pages/Recipes';
import './styles.css';

const ScanPage = lazy(() => import('./pages/Scan'));

function Shell() {
  const { t } = useI18n();
  const { toastMsg } = useApp();
  const loc = useLocation();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const tabs = [
    { to: '/', label: t('nav.search'), icon: '⌕', end: true },
    { to: '/lists', label: t('nav.lists'), icon: '☰' },
    { to: '/scan', label: t('nav.scan'), icon: '▥' },
    { to: '/assistant', label: t('nav.assistant'), icon: '✦' },
    { to: '/more', label: t('nav.more'), icon: '⋯' },
  ];
  return (
    <div className="app">
      {!online && <div className="offline-bar">{t('common.offline')}</div>}
      <main className="main">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<SearchPage />} />
            <Route path="/p/:id" element={<ProductPage />} />
            <Route path="/lists" element={<ListsPage />} />
            <Route path="/lists/:id" element={<ListPage />} />
            <Route path="/scan" element={<ScanPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/more" element={<MorePage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/favourites" element={<FavouritesPage />} />
            <Route path="/data" element={<DataPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/recipes" element={<RecipesPage />} />
            <Route path="/recipes/new" element={<RecipeEditPage />} />
            <Route path="/recipes/:id" element={<RecipePage />} />
            <Route path="/recipes/:id/edit" element={<RecipeEditPage />} />
            <Route path="/stores" element={<StoresPage />} />
            <Route path="/stores/:id" element={<StorePage />} />
            <Route path="*" element={<SearchPage />} />
          </Routes>
        </Suspense>
      </main>
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
      <nav className="tabbar" aria-label="Main">
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => `tab${isActive ? ' active' : ''}`}>
            <span className="tab-icon" aria-hidden>{tab.icon}</span>
            <span className="tab-label">{tab.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <AppProvider>
        <BrowserRouter>
          <Shell />
        </BrowserRouter>
      </AppProvider>
    </I18nProvider>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}
