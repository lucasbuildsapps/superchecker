import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, type Facts } from '../lib/api';
import { useI18n } from '../i18n';
import { NutriScore, Price, Thumb } from '../components/ui';

interface BarcodeResult { facts: Facts; products: { id: number; name: string; size_text: string | null; min_price_cents: number | null; retailer_count: number }[] }

/**
 * Barcode scanning: native BarcodeDetector where available (Chrome/Android, Safari 17+ partially),
 * otherwise ZXing in the browser. Manual entry always works.
 */
export default function ScanPage() {
  const { t } = useI18n();
  const nav = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<() => void>(() => undefined);
  const [scanning, setScanning] = useState(false);
  const [camError, setCamError] = useState(false);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<BarcodeResult | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);

  useEffect(() => () => stopRef.current(), []);

  const lookup = async (c: string) => {
    const clean = c.replace(/\D/g, '');
    if (clean.length < 6) return;
    setNotFound(null); setResult(null); setCode(clean);
    try {
      const r = await api<BarcodeResult>(`/api/barcode/${clean}`);
      if (r.products.length === 1) { nav(`/p/${r.products[0].id}`); return; }
      setResult(r);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(clean); else throw e;
    }
  };

  const start = async () => {
    setCamError(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      setScanning(true);
      let stopped = false;
      const stopStream = () => { stopped = true; stream.getTracks().forEach((tr) => tr.stop()); setScanning(false); };
      const found = (text: string) => { if (stopped) return; stopStream(); navigator.vibrate?.(60); lookup(text); };

      const BD = (window as unknown as { BarcodeDetector?: new (o: object) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (BD) {
        const det = new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        const tick = async () => {
          if (stopped) return;
          try { const codes = await det.detect(video); if (codes[0]?.rawValue) return found(codes[0].rawValue); } catch { /* frame not ready */ }
          window.setTimeout(tick, 180);
        };
        tick();
        stopRef.current = stopStream;
      } else {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoElement(video, (res) => { if (res) { controls.stop(); found(res.getText()); } });
        stopRef.current = () => { controls.stop(); stopStream(); };
      }
    } catch {
      setCamError(true);
      setScanning(false);
    }
  };

  return (
    <div className="page">
      <h1>{t('scan.title')}</h1>
      <div className={`scanner${scanning ? ' on' : ''}`}>
        <video ref={videoRef} playsInline muted />
        {scanning && <div className="scan-frame" aria-hidden />}
      </div>
      <div className="actions-row">
        {!scanning ? <button className="btn primary" onClick={start}>📷 {t('scan.start')}</button> : <button className="btn" onClick={() => stopRef.current()}>{t('scan.stop')}</button>}
      </div>
      {camError && <p className="muted">{t('scan.noCamera')}</p>}
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); lookup(code); }}>
        <input inputMode="numeric" pattern="[0-9]*" value={code} onChange={(e) => setCode(e.target.value)} placeholder="8710398527707" aria-label={t('scan.manual')} />
        <button className="btn">{t('scan.lookup')}</button>
      </form>
      <p className="xsmall muted">{t('scan.manual')}</p>

      {notFound && <p className="card">{t('scan.notFound', { c: notFound })}</p>}
      {result && (
        <section className="card">
          <div className="product-head">
            <Thumb src={result.facts.image_url} alt={result.facts.name} size={96} />
            <div>
              <h2>{result.facts.name}</h2>
              <div className="muted small">{result.facts.brands} · {result.facts.quantity}</div>
              <NutriScore grade={result.facts.nutriscore} />
            </div>
          </div>
          {result.products.length === 0 ? (
            <>
              <p className="small">{t('scan.noPrice')}</p>
              <Link className="btn" to={`/?q=${encodeURIComponent(`${(result.facts.brands ?? '').split(',')[0]} ${result.facts.name}`.trim())}`}>{t('scan.searchSimilar')}</Link>
            </>
          ) : (
            <div className="list-picker">
              {result.products.map((p) => (
                <Link key={p.id} to={`/p/${p.id}`} className="row-btn"><span className="small">{p.name} <span className="muted">{p.size_text}</span></span><Price cents={p.min_price_cents} className="small" /></Link>
              ))}
            </div>
          )}
          {result.facts.allergens && <p className="small"><strong>{t('product.allergens')}:</strong> {result.facts.allergens}</p>}
        </section>
      )}
    </div>
  );
}
