let ctx: AudioContext | null = null;
/** Precisa ser chamado após um toque do usuário (exigência do iOS). */
export function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctx && AC) ctx = new AC();
    if (ctx?.state === 'suspended') void ctx.resume();
  } catch { /* sem áudio */ }
}
export function beep(times = 3) {
  try {
    if (!ctx) unlockAudio();
    if (!ctx) return;
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.type = 'sine';
      const t0 = ctx.currentTime + i * 0.3;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 0.22);
    }
  } catch { /* ignora */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* iOS não suporta vibração via web */ }
}
