import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bot, Send, Mic, MicOff, Check, Pencil, Trash2, AlertTriangle, Camera, Brain, ClipboardPaste, Copy, X, Zap, BookmarkPlus, Sparkles } from 'lucide-react';
import { useApp } from '../../app-context';
import { Card, Button, IconButton, Badge, Sheet, NumInput, cx } from '../../components/ui';
import { db, save } from '../../db/db';
import type { Food, MealLog, MealShortcut, Photo } from '../../db/types';
import { mergeFoods } from '../../db/catalog';
import { seedShortcuts } from '../../db/seed';
import { answer, fromFoodItems, frequentFoods, guessMealName, isPartial, parseImport, totalOf, IMPORT_PROMPT, type ChatReply, type MealReply } from '../../lib/diet-chat';
import { parseMealText, toFoodItems, type ParsedItem } from '../../lib/interpreter';
import { readImage } from '../../lib/image';
import { norm, scaleItem, sumLogs } from '../../lib/nutrition';
import { fmtNum, nowTime, parseISO, today } from '../../lib/date';
import { toast } from '../../components/toast';
import { MemorySheet, type PersonalDraft } from './FoodMemory';

interface Msg {
  id: number; from: 'me' | 'bot'; text?: string; image?: string; reply?: ChatReply;
  /** MealLog gravado a partir desta resposta (correções seguintes atualizam o mesmo registro) */
  savedId?: string;
  /** substituída por uma correção mais recente */
  superseded?: boolean;
  /** foto anexada (vai para a tabela photos ao registrar) */
  photoKey?: string;
}

const EXAMPLES = ['1 espeto de frango 1 de carne e 4 colheres de baião de 2', '2 carioquinhas com ovo', 'quanto falta hoje?'];
const KEY = 'dietChat';
const MAX_MSGS = 40;

// Reconhecimento de voz do navegador (Safari/Chrome). Sem suporte → botão de microfone some.
type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
const SpeechRec: (new () => SR) | undefined = typeof window !== 'undefined' ? ((window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => SR) | undefined : undefined;

// A conversa do dia fica no aparelho (sobrevive a fechar e abrir o app). Os registros de refeição ficam no banco.
function load(date: string): Msg[] {
  try { const raw = localStorage.getItem(`${KEY}:${date}`) ?? sessionStorage.getItem(`${KEY}:${date}`); return raw ? JSON.parse(raw) : []; } catch { return []; }
}
function persist(date: string, msgs: Msg[]) {
  try {
    localStorage.setItem(`${KEY}:${date}`, JSON.stringify(msgs.slice(-MAX_MSGS)));
    // limpa conversas com mais de 7 dias
    const old = new Date(parseISO(date).getTime() - 7 * 86400000).toISOString().slice(0, 10);
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k?.startsWith(KEY + ':') && k.slice(KEY.length + 1) < old) localStorage.removeItem(k); }
  } catch { /* sem armazenamento */ }
}
// a chave da API paga usada na versão anterior não é mais necessária
try { localStorage.removeItem('anthropicApiKey'); } catch { /* sem armazenamento */ }

/**
 * Assistente de calorias (100% local, sem custo): o usuário escreve ou fala o que comeu,
 * corrige conversando, usa atalhos, anexa foto ou importa a análise de outro assistente.
 */
export function DietChat({ date, onReview }: { date: string; onReview: (log: Partial<MealLog>) => void }) {
  const { data: d } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>(() => load(date));
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [photo, setPhoto] = useState<{ key: string; thumb: string } | null>(null);
  const [memory, setMemory] = useState<null | { personal?: PersonalDraft; shortcut?: Partial<MealShortcut> }>(null);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const photoData = useRef(new Map<string, string>());
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<SR | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const dbFoods = useLiveQuery(() => db.foods.toArray(), []);
  const foods = useMemo(() => mergeFoods(dbFoods ?? []), [dbFoods]);
  const shortcuts = useLiveQuery(() => db.mealShortcuts.orderBy('order').toArray(), []);
  useEffect(() => {
    void (async () => {
      const all = mergeFoods(await db.foods.toArray());
      await seedShortcuts((t) => toFoodItems(parseMealText(t, all)));
    })().catch(() => undefined);
  }, []);

  useEffect(() => { setMsgs(load(date)); }, [date]);
  useEffect(() => {
    persist(date, msgs);
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, date]);

  const dayLogs = d.mealLogs.filter((l) => l.date === date);
  const eaten = sumLogs(dayLogs);
  const kcalTarget = d.profile.kcalByWeekday[parseISO(date).getDay()];
  const time = date === today() ? nowTime() : '12:00';
  const frequent = useMemo(() => frequentFoods(d.mealLogs.filter((l) => l.source !== 'plan').slice(-200), 10), [d.mealLogs]);

  const nextId = useRef(Date.now());
  const id = () => ++nextId.current;
  const lastMeal = [...msgs].reverse().find((m) => m.reply?.kind === 'meal' && !m.superseded);

  /** Atualiza o registro já gravado (correções não criam refeição duplicada). */
  const syncSaved = async (savedId: string | undefined, r: MealReply) => {
    if (!savedId) return undefined;
    const cur = await db.mealLogs.get(savedId);
    if (!cur) return undefined;
    await save<MealLog>('mealLogs', { ...cur, items: toFoodItems(r.items), asPlanned: false });
    return savedId;
  };

  const pushReply = async (userText: string | undefined, reply: ChatReply) => {
    const meId = id(), botId = id();
    const prev = lastMeal;
    const isCorrection = reply.kind === 'meal' && !!reply.changes && !!prev;
    const savedId = isCorrection ? await syncSaved(prev!.savedId, reply as MealReply) : undefined;
    // a foto anexada vai junto com a próxima refeição
    const photoKey = isCorrection ? prev!.photoKey : reply.kind === 'meal' && photo ? photo.key : undefined;
    if (!isCorrection && photoKey) setPhoto(null);
    setMsgs((m) => [
      ...m.map((x) => (isCorrection && x.id === prev!.id ? { ...x, superseded: true } : x)),
      ...(userText ? [{ id: meId, from: 'me' as const, text: userText }] : []),
      { id: botId, from: 'bot' as const, reply, savedId, photoKey },
    ]);
    if (savedId) toast('Registro atualizado');
  };

  const send = async (raw = text) => {
    const t = raw.trim();
    if (!t) return;
    setText('');
    const last = lastMeal?.reply?.kind === 'meal' ? lastMeal.reply : null;
    await pushReply(t, answer(t, foods, time, last));
  };

  const applyShortcut = (s: MealShortcut) => pushReply(`⚡ ${s.name}`, { kind: 'meal', items: fromFoodItems(s.items), mealName: guessMealName(s.name, time), source: 'shortcut' });

  const attachPhoto = async (file: File) => {
    try {
      const [full, thumb] = await Promise.all([readImage(file, 800, 0.7), readImage(file, 240, 0.6)]);
      const key = 'ph-' + Date.now();
      photoData.current.set(key, full);
      setPhoto({ key, thumb });
      const meId = id(), botId = id();
      setMsgs((m) => [...m, { id: meId, from: 'me', image: thumb }, { id: botId, from: 'bot', reply: { kind: 'photo' } }]);
    } catch { toast('Não foi possível abrir a foto', 'err'); }
  };

  const register = async (msg: Msg) => {
    if (msg.reply?.kind !== 'meal') return;
    const r = msg.reply;
    let photoId: string | null = null;
    const data = msg.photoKey ? photoData.current.get(msg.photoKey) : undefined;
    if (data) {
      try { photoId = (await save<Photo>('photos', { date, pose: 'Refeição', dataUrl: data })).id; } catch { toast('A foto não coube no armazenamento; a refeição foi salva sem ela', 'err'); }
    }
    const userMsg = msgs[msgs.findIndex((m) => m.id === msg.id) - 1];
    const log = await save<MealLog>('mealLogs', { date, time, name: r.mealName, planMealId: null, items: toFoodItems(r.items), asPlanned: false, source: photoId ? 'photo' : r.source, notes: userMsg?.text?.replace(/^⚡ /, ''), photoId });
    setMsgs((m) => m.map((x) => (x.id === msg.id ? { ...x, savedId: log.id } : x)));
    toast(`${r.mealName} registrado · ${fmtNum(totalOf(r.items).kcal)} kcal`);
  };

  /** Ajuste manual de um item (gramas) ou remoção, direto no chat. */
  const editItem = async (msg: Msg, i: number, grams: number | null) => {
    if (msg.reply?.kind !== 'meal') return;
    const items = grams == null ? msg.reply.items.filter((_, j) => j !== i) : msg.reply.items.map((it, j) => (j === i ? { ...it, ...scaleItem(it, grams), note: `${grams} g (ajustado)`, qty: null } : it));
    const reply = { ...msg.reply, items };
    setMsgs((m) => m.map((x) => (x.id === msg.id ? { ...x, reply } : x)));
    if (msg.savedId) await syncSaved(msg.savedId, reply);
  };

  /** "Era coxinha da asa" → passa a entender "coxinha" assim (referência pessoal com prioridade). */
  const learn = async (said: string, foodId: string) => {
    const base = foods.find((f) => f.id === foodId);
    if (!base) return;
    const mine = (dbFoods ?? []).find((f) => f.personal && norm(f.name) === norm(base.name));
    const note = `“${said}” = ${base.name} (${new Date().toLocaleDateString('pt-BR')})`;
    if (mine) await save<Food>('foods', { ...mine, aliases: [...new Set([...(mine.aliases ?? []), said])], corrections: [...(mine.corrections ?? []), note] });
    else {
      const { id: _id, catalog: _c, createdAt: _a, updatedAt: _u, sync: _s, ...rest } = base;
      await save<Food>('foods', { ...rest, aliases: [...new Set([...(base.aliases ?? []), said])], personal: true, custom: true, source: `pessoal: ${note}; valores de ${base.source ?? 'base do app'}`, corrections: [note] });
    }
    toast(`Aprendido: “${said}” = ${base.name}`);
  };

  const rememberItem = (it: ParsedItem) => {
    const base = foods.find((f) => f.id === it.foodId);
    const name = base?.personal ? base.name : `Meu ${it.name.replace(/\s*\(.*\)$/, '').toLowerCase()}`;
    setMemory({ personal: {
      id: base?.personal ? base.id : undefined, name, aliases: [it.alias].filter(Boolean).join(', '), grams: it.grams, kcal: it.kcal, p: it.p, c: it.c, f: it.f,
      ingredients: base?.ingredients ?? '', prep: it.prep ?? base?.prep ?? '', source: `pessoal (baseado em ${base?.name ?? it.name})`,
      spoon: base?.spoon, head: base?.head, includes: base?.includes, corrections: base?.corrections,
    } });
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
  const addChip = (name: string) => setText((t) => (t.trim() ? t.trim().replace(/,?$/, ', ') : '') + name.replace(/\s*\(.*\)$/, '').toLowerCase());

  const left = kcalTarget - eaten.kcal;

  return (
    <Card>
      <div className="flex items-center gap-2 mb-2">
        <Bot size={18} className="text-accent" />
        <div className="font-semibold flex-1">Assistente de calorias</div>
        <IconButton label="Minha memória alimentar" className="!h-8 !w-8" onClick={() => setMemory({})}><Brain size={14} /></IconButton>
        <IconButton label="Importar análise nutricional" className="!h-8 !w-8" onClick={() => setImporting(true)}><ClipboardPaste size={14} /></IconButton>
        {msgs.length > 0 && <IconButton label="Limpar conversa" className="!h-8 !w-8" onClick={() => setMsgs([])}><Trash2 size={14} /></IconButton>}
      </div>

      <div ref={listRef} className="space-y-2 max-h-[420px] overflow-y-auto -mx-1 px-1">
        {msgs.length === 0 && (
          <div className="text-sm text-mute space-y-2">
            <p>Me diga o que você comeu (colheres, gramas, unidades, espetinhos, pratinhos…). Dá para corrigir conversando: “era coxinha da asa”, “acrescenta duas colheres de baião”, “retira a farofa”.</p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((e) => <button key={e} className="rounded-full bg-card2 px-3 py-1.5 text-xs text-fg text-left" onClick={() => send(e)}>{e}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m) => m.from === 'me' ? (
          <div key={m.id} className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent text-accentfg px-3 py-2 text-sm space-y-1.5">
            {m.image && <img src={m.image} alt="Foto do prato" className="rounded-xl max-h-40 object-cover" />}
            {m.text && <div className="whitespace-pre-wrap break-words">{m.text}</div>}
          </div></div>
        ) : (
          <div key={m.id} className="flex"><div className={cx('max-w-[92%] w-full rounded-2xl rounded-bl-md bg-card2 px-3 py-2 text-sm space-y-1.5', m.superseded && 'opacity-50')}>
            {m.reply?.kind === 'meal' && (m.superseded
              ? <div className="text-xs text-mute">Versão anterior · {fmtNum(totalOf(m.reply.items).kcal)} kcal (corrigida abaixo)</div>
              : <MealView m={m} r={m.reply} date={date} editing={editing === m.id} eatenKcal={eaten.kcal} kcalTarget={kcalTarget}
                  onEdit={() => setEditing(editing === m.id ? null : m.id)} onItem={(i, g) => editItem(m, i, g)} onRegister={() => register(m)}
                  onReview={async () => {
                    const r = m.reply as MealReply;
                    const saved = m.savedId ? await db.mealLogs.get(m.savedId) : undefined;
                    onReview(saved ?? { date, time, name: r.mealName, planMealId: null, items: toFoodItems(r.items), source: r.source });
                  }}
                  onRemember={rememberItem} onLearn={learn}
                  onShortcut={() => setMemory({ shortcut: { name: (m.reply as MealReply).mealName, items: toFoodItems((m.reply as MealReply).items) } })} />)}
            {m.reply?.kind === 'photo' && (
              <div className="space-y-1.5">
                <div>Foto anexada. O que tinha no prato? Escreva, toque nos alimentos frequentes ou num atalho. A foto fica salva junto com a refeição quando você registrar.</div>
                {frequent.length > 0 && <div className="flex flex-wrap gap-1.5">{frequent.map((f) => <button key={f} className="rounded-full bg-card px-2.5 py-1 text-xs" onClick={() => addChip(f)}>+ {f.replace(/\s*\(.*\)$/, '')}</button>)}</div>}
                <div className="text-[11px] text-mute">O app não identifica alimentos pela imagem: os modelos gratuitos que rodam no iPhone não reconhecem pratos brasileiros com segurança.</div>
              </div>
            )}
            {m.reply?.kind === 'summary' && (
              <div>
                Hoje você registrou <b>{fmtNum(eaten.kcal)} kcal</b> de {fmtNum(kcalTarget)} kcal ({dayLogs.length} {dayLogs.length === 1 ? 'refeição' : 'refeições'}).{' '}
                {left > 0 ? <>Faltam <b>{fmtNum(left)} kcal</b></> : <>Você passou <b>{fmtNum(-left)} kcal</b> da meta</>}.
                <div className="text-[11px] text-mute tabular mt-1">Proteína {fmtNum(eaten.p)}/{d.profile.proteinTarget} g · Carbo {fmtNum(eaten.c)} g · Gordura {fmtNum(eaten.f)} g</div>
              </div>
            )}
            {m.reply?.kind === 'help' && <div>Escreva o que comeu, por exemplo “1 espeto de frango, 1 de carne e 4 colheres de baião”. Entendo colheres (sopa, chá, servir, rasa ou cheia), gramas, conchas, fatias, unidades, espetinhos, pratinhos e nomes regionais. Para corrigir: “era…”, “acrescenta…”, “retira…”, “na verdade foram dois”. Pergunte “quanto falta?” para ver o saldo do dia.</div>}
            {m.reply?.kind === 'empty' && <div>Não identifiquei alimentos nessa frase. Tente algo como “2 colheres de arroz e 1 ovo”.</div>}
            {m.reply?.kind === 'info' && <div className="text-warn flex gap-1"><AlertTriangle size={14} className="shrink-0 mt-0.5" />{m.reply.text}</div>}
          </div></div>
        ))}
      </div>

      <div className="mt-3 space-y-2">
        {!!shortcuts?.length && (
          <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-0.5">
            {shortcuts.map((s) => <button key={s.id} className="shrink-0 rounded-full bg-card2 px-3 py-1.5 text-xs flex items-center gap-1" onClick={() => applyShortcut(s)}><Zap size={12} className="text-accent" />{s.name}</button>)}
          </div>
        )}
        {photo && (
          <div className="flex items-center gap-2 text-xs text-mute"><img src={photo.thumb} alt="" className="h-8 w-8 rounded-lg object-cover" />Foto anexada à próxima refeição
            <button aria-label="Remover foto" className="ml-auto p-1" onClick={() => { photoData.current.delete(photo.key); setPhoto(null); }}><X size={14} /></button></div>
        )}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attachPhoto(f); }} />
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <IconButton type="button" label="Anexar foto do prato" className="!h-11 !w-11 shrink-0" onClick={() => fileRef.current?.click()}><Camera size={18} /></IconButton>
          <input className="field flex-1 min-w-0" value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? 'Ouvindo…' : 'O que você comeu?'} enterKeyHint="send" />
          {SpeechRec && <IconButton type="button" label={listening ? 'Parar de ouvir' : 'Falar'} className={cx('!h-11 !w-11 shrink-0', listening && '!bg-bad/20 text-bad')} onClick={toggleMic}>{listening ? <MicOff size={18} /> : <Mic size={18} />}</IconButton>}
          <IconButton type="submit" label="Enviar" className="!h-11 !w-11 shrink-0 !bg-accent text-accentfg" disabled={!text.trim()}><Send size={18} /></IconButton>
        </form>
      </div>
      <div className="text-[11px] text-mute mt-1.5 flex items-center gap-1"><Badge color="var(--warn)">estimativa</Badge>Calculado no aparelho (TACO + base regional), sem internet e sem custo.</div>

      {memory && <MemorySheet initial={memory} onClose={() => setMemory(null)} />}
      {importing && <ImportSheet foods={foods} time={time} onClose={() => setImporting(false)} onImport={(r) => { setImporting(false); void pushReply('📋 Análise nutricional importada', r); }} />}
    </Card>
  );
}

function MealView({ m, r, date, editing, eatenKcal, kcalTarget, onEdit, onItem, onRegister, onReview, onRemember, onLearn, onShortcut }: {
  m: Msg; r: MealReply; date: string; editing: boolean; eatenKcal: number; kcalTarget: number;
  onEdit: () => void; onItem: (i: number, grams: number | null) => void; onRegister: () => void; onReview: () => void;
  onRemember: (it: ParsedItem) => void; onLearn: (said: string, foodId: string) => void; onShortcut: () => void;
}) {
  const total = totalOf(r.items);
  const partial = isPartial(r.items);
  const unknown = r.items.filter((i) => !i.matched);
  const [learned, setLearned] = useState(false);
  const any = r.items.some((i) => i.matched && !i.included);
  return (
    <>
      {r.source === 'import' && <div className="text-[11px] text-accent flex items-center gap-1"><ClipboardPaste size={12} />Análise importada: confira os valores</div>}
      {r.source === 'shortcut' && <div className="text-[11px] text-accent flex items-center gap-1"><Zap size={12} />Atalho: toque em “Ajustar” para mudar as quantidades</div>}
      {r.changes && <div className="text-xs text-ok space-y-0.5">{r.changes.map((c, i) => <div key={i}>✓ {c}</div>)}</div>}
      {m.photoKey && <div className="text-[11px] text-mute flex items-center gap-1"><Camera size={12} />com foto</div>}
      {r.items.map((it, i) => (
        <div key={i} className={cx('flex justify-between gap-2', !it.matched && 'text-warn', it.included && 'opacity-60')}>
          <div className="min-w-0 flex-1">
            <div className="font-medium truncate">{!it.matched && '⚠ '}{it.name}</div>
            <div className="text-[11px] text-mute">{it.matched && !it.included ? `${it.note} · ${it.grams} g` : it.note}</div>
            {editing && it.matched && !it.included && (
              <div className="flex items-center gap-1.5 mt-1">
                <div className="w-20"><NumInput value={it.grams} min={1} max={5000} decimals={false} className="!py-1.5 text-center" onChange={(v) => v && onItem(i, v)} /></div><span className="text-xs text-mute">g</span>
                <button className="text-xs text-accent flex items-center gap-1 ml-1" onClick={() => onRemember(it)}><BookmarkPlus size={13} />Lembrar como meu</button>
              </div>
            )}
          </div>
          <div className="text-right shrink-0 flex items-start gap-1">
            {it.matched && !it.included && <div><div className="tabular font-semibold">{fmtNum(it.kcal)} kcal</div><div className="text-[11px] text-mute tabular">P {fmtNum(it.p, 1)} g</div></div>}
            {it.included && <div className="text-[11px] text-mute">incluso</div>}
            {editing && <button aria-label={`Remover ${it.name}`} className="p-1 text-mute" onClick={() => onItem(i, null)}><X size={14} /></button>}
          </div>
        </div>
      ))}
      {unknown.length > 0 && (
        <div className="text-xs text-warn flex gap-1"><AlertTriangle size={13} className="shrink-0 mt-0.5" />{r.source === 'import' ? 'Sem calorias no texto' : 'Não encontrei na base'}: {unknown.map((u) => u.name).join(', ')}. {unknown.length === 1 ? 'Esse item NÃO está' : 'Esses itens NÃO estão'} no total. Use “Revisar” para informar os valores ou cadastre na sua memória (🧠).</div>
      )}
      {r.learn && !learned && (
        <button className="text-xs text-accent flex items-center gap-1 text-left" onClick={() => { onLearn(r.learn!.said, r.learn!.foodId); setLearned(true); }}><Sparkles size={13} className="shrink-0" />Sempre entender “{r.learn.said}” como {r.learn.foodName}</button>
      )}
      {any && (
        <>
          <div className="border-t border-line pt-1.5 flex justify-between font-semibold tabular"><span>{partial ? 'Total parcial' : 'Total'}</span><span>{fmtNum(total.kcal)} kcal{partial && ' + ?'}</span></div>
          <div className="text-[11px] text-mute tabular">P {fmtNum(total.p)} g · C {fmtNum(total.c)} g · G {fmtNum(total.f)} g · valores estimados</div>
          {r.statedTotal != null && Math.abs(r.statedTotal - total.kcal) > Math.max(20, r.statedTotal * 0.05) && (
            <div className="text-[11px] text-warn">O texto importado dizia {fmtNum(r.statedTotal)} kcal no total; a soma dos itens dá {fmtNum(total.kcal)} kcal.</div>
          )}
        </>
      )}
      {m.savedId ? (
        <div className="space-y-1.5">
          <div className="text-xs text-ok flex items-center gap-1"><Check size={13} className="shrink-0" />Registrado como {r.mealName}. Hoje: {fmtNum(eatenKcal)} de {fmtNum(kcalTarget)} kcal. Correções aqui atualizam o mesmo registro.</div>
          <div className="flex gap-2">
            <Button size="sm" className="flex-1" icon={<Pencil size={14} />} onClick={onEdit}>{editing ? 'Concluir' : 'Ajustar'}</Button>
            <Button size="sm" className="flex-1" onClick={onReview}>Revisar</Button>
            <Button size="sm" className="flex-1" icon={<Zap size={14} />} onClick={onShortcut}>Atalho</Button>
          </div>
        </div>
      ) : (
        <div className="pt-1 space-y-1.5">
          <div className="text-[11px] text-mute">Será salvo como “{r.mealName}” em {date === today() ? 'hoje' : date.split('-').reverse().join('/')}.</div>
          {any && <Button size="sm" variant="primary" className="w-full" icon={<Check size={14} />} onClick={onRegister}>Registrar</Button>}
          <div className="flex gap-2">
            <Button size="sm" className="flex-1" icon={<Pencil size={14} />} onClick={onEdit}>{editing ? 'Concluir' : 'Ajustar'}</Button>
            <Button size="sm" className="flex-1" onClick={onReview}>Revisar</Button>
            <Button size="sm" className="flex-1" icon={<Zap size={14} />} onClick={onShortcut}>Atalho</Button>
          </div>
        </div>
      )}
    </>
  );
}

/** Colar a resposta de outro assistente (ChatGPT, Claude, Gemini…) — sem API, sem custo. */
function ImportSheet({ onClose, onImport, foods, time }: { onClose: () => void; onImport: (r: MealReply) => void; foods: Food[]; time: string }) {
  const [raw, setRaw] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(IMPORT_PROMPT); toast('Prompt copiado. Cole no assistente junto com a foto ou a descrição.'); }
    catch { toast('Não foi possível copiar; selecione o texto em “Ver o prompt”', 'err'); }
  };
  return (
    <Sheet open onClose={onClose} title="Importar análise nutricional" footer={
      <Button variant="primary" size="lg" className="w-full" disabled={!raw.trim()} onClick={() => {
        const r = parseImport(raw, foods, time);
        if (!r) return toast('Não encontrei alimentos com valores no texto colado', 'err');
        onImport(r);
      }}>Ler análise</Button>}>
      <div className="space-y-3 text-sm">
        <p className="text-mute">1. Copie o prompt e cole no assistente que você já usa (ChatGPT, Claude, Gemini…), com a foto ou a descrição da refeição.<br />2. Copie a resposta e cole aqui. Aceito JSON, tabela ou lista.</p>
        <Button className="w-full" icon={<Copy size={16} />} onClick={copy}>Copiar prompt para análise de refeição</Button>
        <details className="text-xs text-mute"><summary>Ver o prompt</summary><pre className="whitespace-pre-wrap mt-1 select-all">{IMPORT_PROMPT}</pre></details>
        <textarea className="field min-h-40 text-xs" placeholder="Cole aqui a resposta do assistente…" value={raw} onChange={(e) => setRaw(e.target.value)} />
        <p className="text-[11px] text-mute">Nada é enviado pela internet: o texto é lido no aparelho. Itens sem calorias ficam marcados e fora do total.</p>
      </div>
    </Sheet>
  );
}
