// Atualização do app instalado (PWA). Os dados ficam no IndexedDB e NÃO são tocados aqui:
// só os arquivos do app (cache do service worker) são renovados.
declare const __APP_BUILD__: string;
export const APP_BUILD: string = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev';

let registration: ServiceWorkerRegistration | undefined;
export function setRegistration(r: ServiceWorkerRegistration | undefined) { registration = r; }

/** Pergunta ao servidor se há versão nova (barato: baixa só o sw.js). */
export async function checkForUpdate() {
  if (!navigator.onLine) return;
  try { await registration?.update(); } catch { /* offline ou servidor indisponível */ }
}

/**
 * Força a versão mais recente: remove o service worker e os caches de arquivos do app
 * e recarrega. Histórico, treinos, cargas e demais dados (IndexedDB) são mantidos.
 */
export async function forceUpdate() {
  if (!navigator.onLine) throw new Error('Sem internet. Conecte-se para buscar a atualização.');
  const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
  await Promise.all(regs.map((r) => r.unregister()));
  if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
  location.reload();
}
