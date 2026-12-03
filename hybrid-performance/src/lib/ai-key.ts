/** Chave da API da Anthropic: guardada SOMENTE neste aparelho (localStorage), fora do backup e da sincronização. */
const KEY = 'anthropicApiKey';

export function getApiKey(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}
export function setApiKey(k: string) {
  try { if (k.trim()) localStorage.setItem(KEY, k.trim()); else localStorage.removeItem(KEY); } catch { /* sem armazenamento */ }
}
export const hasApiKey = () => !!getApiKey();
