import { useState } from 'react';
import { Search, Type, ScanLine, Camera, Barcode, X, Plus, Loader2, AlertTriangle } from 'lucide-react';
import { useApp } from '../../app-context';
import { Sheet, Field, Input, NumInput, Button, Segmented, IconButton, Badge, Card, cx } from '../../components/ui';
import type { FoodItem, MealLog, Food } from '../../db/types';
import { itemFromFood, sumItems, scaleItem, parseNutritionLabel, norm } from '../../lib/nutrition';
import { parseMealText, toFoodItems, buildIndex, type ParsedItem } from '../../lib/interpreter';
import { mergeFoods } from '../../db/catalog';
import { db, save, remove } from '../../db/db';
import { ocrImage } from '../../lib/ocr';
import { fmtNum, nowTime } from '../../lib/date';
import { toast } from '../../components/toast';

export function ItemRow({ it, onChange, onRemove }: { it: FoodItem; onChange: (i: FoodItem) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl bg-card2 p-2.5">
      <div className="flex items-center gap-2">
        <button className="flex-1 min-w-0 text-left" onClick={() => setOpen(!open)}>
          <div className="text-sm font-medium truncate">{it.name}</div>
          <div className="text-xs text-mute tabular">{fmtNum(it.kcal)} kcal · P {fmtNum(it.p, 1)} · C {fmtNum(it.c, 1)} · G {fmtNum(it.f, 1)}{it.estimated ? ' · estimativa' : ''}</div>
          {it.note && <div className="text-[11px] text-mute truncate">{it.note}</div>}
        </button>
        <div className="w-20"><NumInput value={it.grams} min={0} max={5000} decimals={false} className="!py-2 text-center" onChange={(v) => v != null && onChange(scaleItem(it, v))} /></div>
        <span className="text-xs text-mute">g</span>
        <IconButton label="Remover item" onClick={onRemove} className="!h-8 !w-8"><X size={14} /></IconButton>
      </div>
      {open && (
        <div className="grid grid-cols-5 gap-1.5 mt-2">
          <Field label="Nome" className="col-span-5"><Input value={it.name} onChange={(e) => onChange({ ...it, name: e.target.value })} /></Field>
          <Field label="kcal"><NumInput value={it.kcal} min={0} max={10000} className="!px-2" onChange={(v) => onChange({ ...it, kcal: v ?? 0, estimated: false })} /></Field>
          <Field label="Prot."><NumInput value={it.p} min={0} max={500} className="!px-2" onChange={(v) => onChange({ ...it, p: v ?? 0, estimated: false })} /></Field>
          <Field label="Carb."><NumInput value={it.c} min={0} max={1000} className="!px-2" onChange={(v) => onChange({ ...it, c: v ?? 0, estimated: false })} /></Field>
          <Field label="Gord."><NumInput value={it.f} min={0} max={500} className="!px-2" onChange={(v) => onChange({ ...it, f: v ?? 0, estimated: false })} /></Field>
          <Field label="Estim."><button className={cx('field !px-2 text-xs', it.estimated && 'text-warn')} onClick={() => onChange({ ...it, estimated: !it.estimated })}>{it.estimated ? 'sim' : 'não'}</button></Field>
        </div>
      )}
    </div>
  );
}

type Mode = 'search' | 'text' | 'label' | 'barcode' | 'photo';

export function FoodAdder({ onAdd }: { onAdd: (items: FoodItem[]) => void }) {
  const [mode, setMode] = useState<Mode>('search');
  return (
    <div className="space-y-2">
      <Segmented value={mode} onChange={setMode} options={[
        { value: 'search', label: <Search size={16} /> }, { value: 'text', label: <Type size={16} /> }, { value: 'label', label: <ScanLine size={16} /> },
        { value: 'barcode', label: <Barcode size={16} /> }, { value: 'photo', label: <Camera size={16} /> },
      ]} />
      <div className="text-xs text-mute px-1">{{ search: 'Buscar na base de alimentos', text: 'Descrever em linguagem natural', label: 'Foto do rótulo nutricional', barcode: 'Código de barras', photo: 'Foto do prato' }[mode]}</div>
      {mode === 'search' && <SearchAdd onAdd={onAdd} />}
      {mode === 'text' && <TextAdd onAdd={onAdd} />}
      {mode === 'label' && <LabelAdd onAdd={onAdd} />}
      {mode === 'barcode' && <BarcodeAdd onAdd={onAdd} />}
      {mode === 'photo' && (
        <Card className="!bg-card2 text-sm space-y-2">
          <div className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} className="text-warn" />Reconhecimento de pratos por foto</div>
          <p className="text-mute">O app não identifica pratos pela imagem: os modelos gratuitos que rodam no iPhone não reconhecem comida brasileira com segurança. No <b>Assistente de calorias</b> (câmera do chat) você anexa a foto ao registro e escolhe os alimentos com poucos toques.</p>
          <p className="text-mute">Também dá para descrever o prato em texto (ícone “T”), buscar na base ou importar a análise de outro assistente (ícone 📋 do chat).</p>
        </Card>
      )}
    </div>
  );
}

function SearchAdd({ onAdd }: { onAdd: (i: FoodItem[]) => void }) {
  const [q, setQ] = useState('');
  const [foods, setFoods] = useState<Food[]>([]);
  const [sel, setSel] = useState<Food | null>(null);
  const [grams, setGrams] = useState<number | null>(100);
  const [custom, setCustom] = useState(false);
  const [cf, setCf] = useState({ name: '', kcal: null as number | null, p: null as number | null, c: null as number | null, f: null as number | null });
  const search = async (v: string) => {
    setQ(v);
    if (!v.trim()) return setFoods([]);
    // base do app + pessoais + TACO + regional; primeiro quem contém o texto, depois a busca aproximada
    const all = mergeFoods(await db.foods.toArray());
    const n = norm(v).trim();
    const rank = (f: Food) => (f.personal ? 0 : f.catalog === 'regional' ? 1 : f.catalog === 'taco' ? 3 : 2);
    const direct = all.filter((f) => norm(f.name).includes(n) || f.aliases?.some((a) => norm(a).includes(n)))
      .sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length);
    const fuzzy = n.length >= 3 ? buildIndex(all).fuse.search(n, { limit: 10 }).map((r) => r.item.f) : [];
    setFoods([...new Set([...direct, ...fuzzy])].slice(0, 15));
  };
  if (custom) return (
    <div className="space-y-2">
      <Field label="Nome do alimento"><Input value={cf.name} onChange={(e) => setCf({ ...cf, name: e.target.value })} /></Field>
      <div className="text-xs text-mute">Valores por 100 g (do rótulo):</div>
      <div className="grid grid-cols-4 gap-2">
        <Field label="kcal"><NumInput value={cf.kcal} min={0} max={1000} onChange={(v) => setCf({ ...cf, kcal: v })} /></Field>
        <Field label="Prot."><NumInput value={cf.p} min={0} max={100} onChange={(v) => setCf({ ...cf, p: v })} /></Field>
        <Field label="Carb."><NumInput value={cf.c} min={0} max={100} onChange={(v) => setCf({ ...cf, c: v })} /></Field>
        <Field label="Gord."><NumInput value={cf.f} min={0} max={100} onChange={(v) => setCf({ ...cf, f: v })} /></Field>
      </div>
      <div className="flex gap-2"><Button className="flex-1" onClick={() => setCustom(false)}>Voltar</Button><Button variant="primary" className="flex-1" onClick={async () => {
        if (!cf.name.trim() || cf.kcal == null) return toast('Informe nome e kcal', 'err');
        const f = await save<Food>('foods', { name: cf.name.trim(), aliases: [], kcal: cf.kcal, p: cf.p ?? 0, c: cf.c ?? 0, f: cf.f ?? 0, custom: true, unitGrams: 100, unitName: 'porção' });
        setCustom(false); setSel(f); setQ(f.name); toast('Alimento salvo na sua base');
      }}>Salvar alimento</Button></div>
    </div>
  );
  return (
    <div className="space-y-2">
      <Input placeholder="Ex.: arroz, frango, banana…" value={q} onChange={(e) => { void search(e.target.value); setSel(null); }} />
      {sel ? (
        <div className="flex items-end gap-2">
          <Field label={`${sel.name} — gramas`} className="flex-1" hint={sel.unitName && sel.unitGrams ? `1 ${sel.unitName} ≈ ${sel.unitGrams} g` : undefined}><NumInput value={grams} min={1} max={5000} decimals={false} onChange={setGrams} autoFocus /></Field>
          <Button variant="primary" className="mb-[18px]" onClick={() => { if (grams) { onAdd([itemFromFood(sel, grams, !sel.custom)]); setSel(null); setQ(''); setFoods([]); } }}>Adicionar</Button>
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto divide-y divide-line/50">
          {foods.map((f) => (
            <button key={f.id} className="w-full text-left py-2" onClick={() => { setSel(f); setGrams(f.unitGrams && f.unitGrams >= 20 ? f.unitGrams : 100); }}>
              <div className="text-sm">{f.name}</div><div className="text-xs text-mute">{f.kcal} kcal · P {f.p} g /100 g{f.personal ? ' · minha referência' : f.catalog === 'taco' ? ' · TACO' : f.catalog === 'regional' ? ' · regional' : ''}</div>
            </button>
          ))}
          {q && <button className="w-full text-left py-2 text-sm text-accent" onClick={() => { setCustom(true); setCf({ ...cf, name: q }); }}>+ Cadastrar “{q}” manualmente</button>}
        </div>
      )}
    </div>
  );
}

function TextAdd({ onAdd }: { onAdd: (i: FoodItem[]) => void }) {
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ParsedItem[] | null>(null);
  return (
    <div className="space-y-2">
      <textarea className="field min-h-20" placeholder="Ex.: Hoje almocei 200 g de arroz, dois pedaços pequenos de frango e cenoura." value={text} onChange={(e) => setText(e.target.value)} />
      <Button className="w-full" onClick={async () => setParsed(parseMealText(text, mergeFoods(await db.foods.toArray())))} disabled={!text.trim()}>Interpretar</Button>
      {parsed && (
        <div className="space-y-2">
          <div className="text-xs text-warn flex gap-1"><AlertTriangle size={14} className="shrink-0" />Sugestão automática com valores ESTIMADOS. Confira e ajuste antes de confirmar.</div>
          {parsed.some((p) => !p.matched) && <div className="text-xs text-bad">Itens não encontrados ficam de fora: cadastre-os pela busca (lupa) para não perder as calorias.</div>}
          {parsed.map((p, i) => (
            <div key={i} className="rounded-xl bg-card2 p-2.5 text-sm">
              <div className="flex justify-between gap-2"><b className="truncate">{p.name}</b><Badge color={p.confidence === 'alta' ? 'var(--ok)' : p.confidence === 'média' ? 'var(--warn)' : 'var(--bad)'}>confiança {p.confidence}</Badge></div>
              {p.included ? <div className="text-xs text-mute">{p.note}</div> : p.matched ? <div className="text-xs text-mute tabular">{p.grams} g · {p.kcal} kcal · P {p.p} g — {p.note}</div> : <div className="text-xs text-bad">{p.note}</div>}
            </div>
          ))}
          <Button variant="primary" className="w-full" disabled={!parsed.some((p) => p.matched)} onClick={() => { onAdd(toFoodItems(parsed)); setParsed(null); setText(''); }}>Confirmar itens reconhecidos</Button>
        </div>
      )}
    </div>
  );
}

function LabelAdd({ onAdd }: { onAdd: (i: FoodItem[]) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [v, setV] = useState<{ name: string; portion: number | null; kcal: number | null; p: number | null; c: number | null; f: number | null; eaten: number | null } | null>(null);
  return (
    <div className="space-y-2">
      <label className="flex h-11 items-center justify-center gap-2 rounded-xl bg-card2 font-semibold cursor-pointer"><Camera size={16} />Fotografar / escolher rótulo
        <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
          try {
            setBusy('Lendo rótulo… 0%');
            const text = await ocrImage(f, (p) => setBusy(`Lendo rótulo… ${Math.round(p * 100)}%`));
            const r = parseNutritionLabel(text);
            setV({ name: '', portion: r.portionG, kcal: r.kcal, p: r.protein, c: r.carbs, f: r.fat, eaten: r.portionG });
            const found = [r.kcal, r.protein, r.carbs, r.fat].filter((x) => x != null).length;
            toast(found ? `${found} valor(es) reconhecido(s) — confira` : 'Não foi possível ler os valores. Preencha manualmente.', found ? 'info' : 'err');
          } catch (err) { toast('Falha ao ler imagem: ' + (err as Error).message, 'err'); setV({ name: '', portion: null, kcal: null, p: null, c: null, f: null, eaten: null }); }
          finally { setBusy(null); }
        }} />
      </label>
      {busy && <div className="text-xs text-mute flex items-center gap-2"><Loader2 size={14} className="animate-spin" />{busy}</div>}
      <p className="text-[11px] text-mute">A leitura acontece no aparelho (Tesseract OCR). Na 1ª vez é preciso internet para baixar o idioma. Campos não encontrados ficam vazios.</p>
      {v && (
        <div className="space-y-2">
          <Field label="Produto"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Nome do produto" /></Field>
          <div className="grid grid-cols-5 gap-1.5">
            <Field label="Porção g"><NumInput value={v.portion} min={0} max={2000} className="!px-2" onChange={(x) => setV({ ...v, portion: x })} /></Field>
            <Field label="kcal"><NumInput value={v.kcal} min={0} max={5000} className="!px-2" onChange={(x) => setV({ ...v, kcal: x })} /></Field>
            <Field label="Prot."><NumInput value={v.p} min={0} max={500} className="!px-2" onChange={(x) => setV({ ...v, p: x })} /></Field>
            <Field label="Carb."><NumInput value={v.c} min={0} max={500} className="!px-2" onChange={(x) => setV({ ...v, c: x })} /></Field>
            <Field label="Gord."><NumInput value={v.f} min={0} max={500} className="!px-2" onChange={(x) => setV({ ...v, f: x })} /></Field>
          </div>
          <Field label="Quanto você consumiu (g)"><NumInput value={v.eaten} min={0} max={5000} onChange={(x) => setV({ ...v, eaten: x })} /></Field>
          <Button variant="primary" className="w-full" onClick={() => {
            if (!v.portion || v.kcal == null || !v.eaten) return toast('Informe porção, kcal e quantidade consumida', 'err');
            const k = v.eaten / v.portion;
            onAdd([{ name: v.name || 'Produto (rótulo)', grams: v.eaten, kcal: Math.round(v.kcal * k), p: +((v.p ?? 0) * k).toFixed(1), c: +((v.c ?? 0) * k).toFixed(1), f: +((v.f ?? 0) * k).toFixed(1), estimated: false, note: 'valores do rótulo' }]);
            setV(null);
          }}>Adicionar</Button>
        </div>
      )}
    </div>
  );
}

function BarcodeAdd({ onAdd }: { onAdd: (i: FoodItem[]) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [prod, setProd] = useState<{ name: string; kcal: number; p: number; c: number; f: number } | null>(null);
  const [grams, setGrams] = useState<number | null>(100);
  const hasDetector = typeof (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector !== 'undefined';
  const lookup = async (c: string) => {
    if (!/^\d{8,14}$/.test(c)) return toast('Código inválido (8 a 14 dígitos)', 'err');
    const local = await db.foods.where('barcode').equals(c).first();
    if (local) { setProd(local); return; }
    if (!navigator.onLine) return toast('Sem conexão para consultar o código', 'err');
    setBusy(true);
    try {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${c}.json?fields=product_name,nutriments`);
      const j = await r.json();
      const n = j?.product?.nutriments;
      if (!j?.product || n?.['energy-kcal_100g'] == null) { toast('Produto não encontrado no Open Food Facts. Use o rótulo ou cadastro manual.', 'err'); return; }
      const p = { name: j.product.product_name || `Produto ${c}`, kcal: +n['energy-kcal_100g'], p: +(n.proteins_100g ?? 0), c: +(n.carbohydrates_100g ?? 0), f: +(n.fat_100g ?? 0) };
      setProd(p);
      await save<Food>('foods', { ...p, aliases: [], barcode: c, custom: true, unitGrams: 100, unitName: 'porção' });
    } catch { toast('Falha na consulta. Verifique a conexão.', 'err'); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input inputMode="numeric" placeholder="Digite o código (EAN)" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        <Button variant="primary" onClick={() => lookup(code)} disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : 'Buscar'}</Button>
      </div>
      {hasDetector && (
        <label className="flex h-11 items-center justify-center gap-2 rounded-xl bg-card2 font-semibold cursor-pointer"><Camera size={16} />Ler código pela câmera
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
            try {
              const BD = (window as unknown as { BarcodeDetector: new (o: unknown) => { detect: (b: ImageBitmap) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
              const res = await new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }).detect(await createImageBitmap(f));
              if (res[0]) { setCode(res[0].rawValue); void lookup(res[0].rawValue); } else toast('Código não reconhecido na imagem', 'err');
            } catch { toast('Leitura de código não suportada neste navegador', 'err'); }
          }} />
        </label>
      )}
      <p className="text-[11px] text-mute">Consulta a base pública Open Food Facts (sem chave de API). {hasDetector ? '' : 'O Safari do iPhone ainda não oferece leitura de código de barras via web — digite os números abaixo do código.'}</p>
      {prod && (
        <div className="flex items-end gap-2">
          <Field label={`${prod.name} (${prod.kcal} kcal/100 g) — gramas`} className="flex-1"><NumInput value={grams} min={1} max={5000} decimals={false} onChange={setGrams} /></Field>
          <Button variant="primary" className="mb-0" onClick={() => { if (grams) { onAdd([itemFromFood(prod, grams, false, 'Open Food Facts')]); setProd(null); setCode(''); } }}>Adicionar</Button>
        </div>
      )}
    </div>
  );
}

export function MealLogEditor({ log, onClose, title }: { log: Partial<MealLog>; onClose: () => void; title?: string }) {
  const { data } = useApp();
  const [m, setM] = useState<Partial<MealLog>>(log);
  const items = m.items ?? [];
  const tot = sumItems(items);
  const planned = m.planMealId ? data.dietMeals.find((x) => x.id === m.planMealId) : undefined;
  const setItems = (its: FoodItem[]) => setM((x) => ({ ...x, items: its }));
  const submit = async () => {
    if (!m.name?.trim()) return toast('Informe o nome da refeição', 'err');
    if (!items.length) return toast('Adicione pelo menos um alimento', 'err');
    const same = planned ? JSON.stringify(planned.items.map((i) => [i.name, i.grams])) === JSON.stringify(items.map((i) => [i.name, i.grams])) : false;
    await save<MealLog>('mealLogs', { ...(m as MealLog), name: m.name.trim(), time: m.time || nowTime(), asPlanned: same, items });
    toast('Refeição registrada'); onClose();
  };
  return (
    <Sheet open onClose={onClose} title={title ?? (m.id ? 'Editar refeição' : 'Registrar refeição')} footer={
      <div className="flex gap-2">{m.id && <Button variant="danger" onClick={async () => { await remove('mealLogs', m.id!); toast('Registro removido'); onClose(); }}>Excluir</Button>}<Button variant="primary" size="lg" className="flex-1" onClick={submit}>Salvar · {fmtNum(tot.kcal)} kcal</Button></div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-[1fr_110px] gap-2">
          <Field label="Refeição"><Input value={m.name ?? ''} onChange={(e) => setM({ ...m, name: e.target.value })} placeholder="Ex.: Lanche pós-treino" /></Field>
          <Field label="Horário"><Input type="time" value={m.time ?? ''} onChange={(e) => setM({ ...m, time: e.target.value })} /></Field>
        </div>
        {planned && <div className="text-xs text-mute">Planejado: {planned.items.map((i) => `${i.name} ${i.grams} g`).join(', ')}</div>}
        <div className="text-sm tabular rounded-xl bg-card p-3 flex justify-between"><span><b>{fmtNum(tot.kcal)}</b> kcal</span><span>P {fmtNum(tot.p)} g</span><span>C {fmtNum(tot.c)} g</span><span>G {fmtNum(tot.f)} g</span></div>
        <div className="space-y-2">
          {items.map((it, i) => <ItemRow key={i} it={it} onChange={(n) => setItems(items.map((x, j) => (j === i ? n : x)))} onRemove={() => setItems(items.filter((_, j) => j !== i))} />)}
          {!items.length && <p className="text-sm text-mute text-center py-2">Nenhum alimento ainda.</p>}
        </div>
        <div className="font-semibold flex items-center gap-2"><Plus size={16} />Adicionar / substituir alimentos</div>
        <FoodAdder onAdd={(its) => setItems([...items, ...its])} />
        <Field label="Observações"><Input value={m.notes ?? ''} onChange={(e) => setM({ ...m, notes: e.target.value })} /></Field>
      </div>
    </Sheet>
  );
}
