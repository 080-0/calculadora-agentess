import { useEffect, useRef, useState } from 'react';
import { Bot, Send, Mic, MicOff, Check, Pencil, Trash2, AlertTriangle } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Button, IconButton, Badge, cx } from '../../components/ui';
import { db, save } from '../../db/db';
import type { MealLog } from '../../db/types';
import { answer, toFoodItems, type ChatReply } from '../../lib/diet-chat';
import { sumLogs } from '../../lib/nutrition';
import { fmtNum, nowTime, parseISO, today } from '../../lib/date';
import { toast } from '../../components/toast';

interface Msg { id: number; from: 'me' | 'bot'; text?: string; reply?: ChatReply; savedId?: string }

const EXAMPLES = ['comi 3 colheres de arroz e 100g de frango', '2 colheres de sopa de pasta de amendoim', 'quanto falta hoje?'];
const KEY = 'dietChat';

// Reconhecimento de voz do navegador (Safari/Chrome). Sem suporte → botão de microfone some.
type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
const SpeechRec: (new () => SR) | undefined = typeof window !== 'undefined' ? ((window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => SR) | undefined : undefined;

function load(date: string): Msg[] {
  try { const raw = sessionStorage.getItem(`${KEY}:${date}`); return raw ? JSON.parse(raw) : []; } catch { return []; }
}

/**
 * Assistente de calorias: o usuário escreve (ou fala) o que comeu, com colheres, gramas, unidades…
 * e o app estima calorias e macros pela base de alimentos, podendo registrar como refeição.
 */
export function DietChat({ date, onReview }: { date: string; onReview: (log: Partial<MealLog>) => void }) {
  const { data: d } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>(() => load(date));
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const recRef = useRef<SR | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMsgs(load(date)); }, [date]);
  useEffect(() => {
    try { sessionStorage.setItem(`${KEY}:${date}`, JSON.stringify(msgs.slice(-30))); } catch { /* sem armazenamento */ }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, date]);

  const dayLogs = d.mealLogs.filter((l) => l.date === date);
  const eaten = sumLogs(dayLogs);
  const kcalTarget = d.profile.kcalByWeekday[parseISO(date).getDay()];
  const time = date === today() ? nowTime() : '12:00';

  const send = async (raw = text) => {
    const t = raw.trim();
    if (!t) return;
    setText('');
    const reply = answer(t, await db.foods.toArray(), time);
    setMsgs((m) => [...m, { id: Date.now(), from: 'me', text: t }, { id: Date.now() + 1, from: 'bot', reply }]);
  };

  const register = async (msg: Msg) => {
    if (msg.reply?.kind !== 'meal') return;
    const r = msg.reply;
    const log = await save<MealLog>('mealLogs', { date, time, name: r.mealName, planMealId: null, items: toFoodItems(r.items), asPlanned: false, source: 'text', notes: msgs.find((m) => m.id === msg.id - 1)?.text });
    setMsgs((m) => m.map((x) => (x.id === msg.id ? { ...x, savedId: log.id } : x)));
    toast(`${r.mealName} registrado · ${fmtNum(r.total.kcal)} kcal`);
  };

  const toggleMic = () => {
    if (!SpeechRec) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SpeechRec();
    rec.lang = 'pt-BR'; rec.interimResults = false; rec.continuous = false;
    rec.onresult = (e) => { const said = Array.from(e.results).map((r) => r[0].transcript).join(' '); setText((t) => (t ? t + ' ' : '') + said); };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); toast('Não foi possível usar o microfone', 'err'); };
    recRef.current = rec; setListening(true); rec.start();
  };

  const left = kcalTarget - eaten.kcal;

  return (
    <Card>
      <div className="flex items-center gap-2 mb-2">
        <Bot size={18} className="text-accent" />
        <div className="font-semibold flex-1">Assistente de calorias</div>
        {msgs.length > 0 && <IconButton label="Limpar conversa" className="!h-8 !w-8" onClick={() => setMsgs([])}><Trash2 size={14} /></IconButton>}
      </div>

      <div ref={listRef} className="space-y-2 max-h-[380px] overflow-y-auto -mx-1 px-1">
        {msgs.length === 0 && (
          <div className="text-sm text-mute space-y-2">
            <p>Me diga o que você comeu, em colheres, gramas ou unidades, que eu calculo as calorias.</p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((e) => <button key={e} className="rounded-full bg-card2 px-3 py-1.5 text-xs text-fg text-left" onClick={() => send(e)}>{e}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m) => m.from === 'me' ? (
          <div key={m.id} className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent text-accentfg px-3 py-2 text-sm">{m.text}</div></div>
        ) : (
          <div key={m.id} className="flex"><div className="max-w-[92%] w-full rounded-2xl rounded-bl-md bg-card2 px-3 py-2 text-sm space-y-1.5">
            {m.reply?.kind === 'meal' && (() => {
              const r = m.reply;
              return (
                <>
                  {r.items.map((it, i) => (
                    <div key={i} className="flex justify-between gap-2">
                      <div className="min-w-0"><div className="font-medium truncate">{it.name}</div><div className="text-[11px] text-mute">{it.note} · {it.grams} g</div></div>
                      <div className="text-right shrink-0"><div className="tabular font-semibold">{fmtNum(it.kcal)} kcal</div><div className="text-[11px] text-mute tabular">P {fmtNum(it.p, 1)} g</div></div>
                    </div>
                  ))}
                  {r.unknown.length > 0 && (
                    <div className="text-xs text-warn flex gap-1"><AlertTriangle size={13} className="shrink-0 mt-0.5" />Não encontrei na base: {r.unknown.join(', ')}. Toque em “Revisar” para buscar ou cadastrar.</div>
                  )}
                  {r.items.length > 0 && (
                    <>
                      <div className="border-t border-line pt-1.5 flex justify-between font-semibold tabular"><span>Total</span><span>{fmtNum(r.total.kcal)} kcal</span></div>
                      <div className="text-[11px] text-mute tabular">P {fmtNum(r.total.p)} g · C {fmtNum(r.total.c)} g · G {fmtNum(r.total.f)} g · valores estimados</div>
                    </>
                  )}
                  {m.savedId ? (
                    <div className="text-xs text-ok flex items-center gap-1"><Check size={13} />Registrado como {r.mealName}. Hoje: {fmtNum(eaten.kcal)} de {fmtNum(kcalTarget)} kcal.</div>
                  ) : (
                    <div className="pt-1 space-y-1.5">
                    <div className="text-[11px] text-mute">Será salvo como “{r.mealName}” em {date === today() ? 'hoje' : date.split('-').reverse().join('/')}. Use “Revisar” para mudar nome, horário ou quantidades.</div>
                    <div className="flex gap-2">
                      {r.items.length > 0 && <Button size="sm" variant="primary" className="flex-1" icon={<Check size={14} />} onClick={() => register(m)}>Registrar</Button>}
                      <Button size="sm" icon={<Pencil size={14} />} className={cx(!r.items.length && 'flex-1')} onClick={() => onReview({ date, time, name: r.mealName, planMealId: null, items: toFoodItems(r.items), source: 'text' })}>Revisar</Button>
                    </div>
                    </div>
                  )}
                </>
              );
            })()}
            {m.reply?.kind === 'summary' && (
              <div>
                Hoje você registrou <b>{fmtNum(eaten.kcal)} kcal</b> de {fmtNum(kcalTarget)} kcal ({dayLogs.length} {dayLogs.length === 1 ? 'refeição' : 'refeições'}).{' '}
                {left > 0 ? <>Faltam <b>{fmtNum(left)} kcal</b></> : <>Você passou <b>{fmtNum(-left)} kcal</b> da meta</>}.
                <div className="text-[11px] text-mute tabular mt-1">Proteína {fmtNum(eaten.p)}/{d.profile.proteinTarget} g · Carbo {fmtNum(eaten.c)} g · Gordura {fmtNum(eaten.f)} g</div>
              </div>
            )}
            {m.reply?.kind === 'help' && <div>Escreva o que comeu, por exemplo “3 colheres de arroz, 1 concha de feijão e 120 g de frango”. Entendo colher de sopa, chá, sobremesa e servir (rasa ou cheia), gramas, ml, conchas, xícaras, fatias e unidades. Pergunte “quanto falta?” para ver o saldo do dia.</div>}
            {m.reply?.kind === 'empty' && <div>Não identifiquei alimentos nessa frase. Tente algo como “2 colheres de arroz e 1 ovo”.</div>}
          </div></div>
        ))}
      </div>

      <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="field flex-1 min-w-0" value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? 'Ouvindo…' : 'O que você comeu?'} enterKeyHint="send" />
        {SpeechRec && <IconButton type="button" label={listening ? 'Parar de ouvir' : 'Falar'} className={cx('!h-11 !w-11 shrink-0', listening && '!bg-bad/20 text-bad')} onClick={toggleMic}>{listening ? <MicOff size={18} /> : <Mic size={18} />}</IconButton>}
        <IconButton type="submit" label="Enviar" className="!h-11 !w-11 shrink-0 !bg-accent text-accentfg" disabled={!text.trim()}><Send size={18} /></IconButton>
      </form>
      <div className="text-[11px] text-mute mt-1.5 flex items-center gap-1"><Badge color="var(--warn)">estimativa</Badge>Calculado no aparelho com a base de alimentos (TACO/medidas caseiras).</div>
    </Card>
  );
}
