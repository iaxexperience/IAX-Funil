import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

/* Mostra um aviso quando uma nova versão do sistema é publicada.
   Compara o arquivo principal (assets/index-XXXX.js) desta página com o da versão no servidor. */

const ENTRY = /\/assets\/index-[\w-]+\.js/;
const CHECK_EVERY = 2 * 60_000;

function currentEntry() {
  for (const el of document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[rel="modulepreload"][href]')) {
    const url = 'src' in el && el.src ? el.src : (el as HTMLLinkElement).href;
    const m = url?.match(ENTRY);
    if (m) return m[0];
  }
  return null;
}

export function UpdateBanner() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    const loaded = currentEntry();
    if (!loaded) return;
    let stop = false;
    async function check() {
      if (stop || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/?versao=${Date.now()}`, { cache: 'no-store', headers: { Accept: 'text/html' } });
        if (!res.ok) return;
        const latest = (await res.text()).match(ENTRY)?.[0];
        if (latest && latest !== loaded) setAvailable(true);
      } catch {
        /* sem conexão: tenta na próxima */
      }
    }
    const timer = setInterval(() => void check(), CHECK_EVERY);
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  if (!available || dismissed) return null;
  return (
    <div className="update-banner" role="status">
      <RefreshCw size={16} />
      <span><b>Nova versão do sistema disponível.</b> Atualize para ver as novidades.</span>
      <button type="button" className="update-banner-go" onClick={() => window.location.reload()}>Atualizar agora</button>
      <button type="button" className="update-banner-x" aria-label="Fechar aviso" onClick={() => setDismissed(true)}><X size={15} /></button>
    </div>
  );
}
