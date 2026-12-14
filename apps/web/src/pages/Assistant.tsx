import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useApp } from '../lib/store';
import { useI18n } from '../i18n';
import { Price } from '../components/ui';

interface Msg { role: 'user' | 'assistant'; content: string; products?: { id: number; name: string; size_text: string | null; price_cents: number | null }[]; list_id?: string }

const PROMPTS = {
  nl: ['Gezond diner voor 2 onder €10', 'Goedkoopste eiwitrijke ontbijt', 'Lactosevrije alternatieven voor melk', 'Havermelk onder €2'],
  en: ['Healthy dinner for two under €10', 'Cheapest high-protein breakfast', 'Lactose-free alternatives to milk', 'Oat milk under €2'],
};

export function AssistantPage() {
  const { t, lang } = useI18n();
  const { meta, refreshLists } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>(() => JSON.parse(sessionStorage.getItem('mandje.chat') ?? '[]'));
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sessionStorage.setItem('mandje.chat', JSON.stringify(msgs.slice(-20))); endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  const send = async (text: string) => {
    const v = text.trim(); if (!v || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', content: v }];
    setMsgs(next); setInput(''); setBusy(true);
    try {
      const r = await api<{ text: string; products: Msg['products']; list_id?: string }>('/api/assistant', {
        method: 'POST', json: { lang, messages: next.slice(-12).map(({ role, content }) => ({ role, content })) },
      });
      setMsgs([...next, { role: 'assistant', content: r.text, products: r.products, list_id: r.list_id }]);
      if (r.list_id) refreshLists();
    } catch (e) {
      setMsgs([...next, { role: 'assistant', content: e instanceof ApiError && e.code === 'daily_limit' ? 'Daily limit reached / Daglimiet bereikt.' : t('common.error') }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="page assistant">
      <h1>{t('assistant.title')}</h1>
      <p className="xsmall muted">{meta?.assistant === 'claude' ? t('assistant.ai') : t('assistant.local')}</p>
      <div className="chat">
        {msgs.length === 0 && (
          <div className="chips-row wrap">{PROMPTS[lang].map((p) => <button key={p} className="chip" onClick={() => send(p)}>{p}</button>)}</div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            <div className="bubble-text">{m.content}</div>
            {m.products && m.products.length > 0 && (
              <div className="bubble-products">
                {m.products.slice(0, 8).map((p) => (
                  <Link key={p.id} to={`/p/${p.id}`} className="mini-product"><span className="small">{p.name}</span> <span className="muted xsmall">{p.size_text}</span> <Price cents={p.price_cents} className="small" /></Link>
                ))}
              </div>
            )}
            {m.list_id && <Link className="btn small" to={`/lists/${m.list_id}`}>{t('assistant.openList')} →</Link>}
          </div>
        ))}
        {busy && <div className="bubble assistant"><span className="spinner" /> {t('assistant.thinking')}</div>}
        <div ref={endRef} />
      </div>
      <form className="inline-form chat-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('assistant.placeholder')} aria-label={t('assistant.placeholder')} />
        <button className="btn primary" disabled={busy}>{t('assistant.send')}</button>
      </form>
    </div>
  );
}
