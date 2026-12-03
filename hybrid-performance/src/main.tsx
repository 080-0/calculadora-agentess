import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { seedIfEmpty, addNewSeedFoods } from './db/seed';
import { db } from './db/db';

async function boot() {
  // pede ao navegador para não apagar os dados locais (persistência)
  try { await navigator.storage?.persist?.(); } catch { /* sem suporte */ }
  await seedIfEmpty();
  try { await addNewSeedFoods(); } catch { /* não impede abrir o app */ }
  const p = await db.profile.get('me');
  document.documentElement.dataset.theme = p?.theme ?? 'dark';
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}
boot().catch((e) => {
  document.getElementById('root')!.innerHTML = `<div style="padding:24px;font-family:sans-serif;color:#fff">Não foi possível abrir o banco de dados local.<br><small>${String(e?.message ?? e)}</small><br><br>Verifique se o Safari não está em modo privado.</div>`;
});
