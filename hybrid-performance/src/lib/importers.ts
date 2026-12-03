// Importação de atividades a partir de arquivos (GPX, TCX, FIT, CSV) e texto extraído de prints (OCR).
// Somente valores efetivamente presentes no arquivo são retornados — campos ausentes ficam null.
import { parseDuration } from './date';

export interface ImportedActivity {
  date: string | null; time: string | null;
  distanceKm: number | null; durationSec: number | null;
  avgHr: number | null; maxHr: number | null; calories: number | null;
  elevationM: number | null; cadence: number | null; powerW: number | null;
  sportHint: string | null; title: string | null;
}
export const emptyImport = (): ImportedActivity => ({ date: null, time: null, distanceKm: null, durationSec: null, avgHr: null, maxHr: null, calories: null, elevationM: null, cadence: null, powerW: null, sportHint: null, title: null });

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

function haversine(a: [number, number], b: [number, number]) {
  const R = 6371e3, toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]), dLon = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function parseGPX(xml: string): ImportedActivity {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Arquivo GPX inválido.');
  const out = emptyImport();
  const pts = Array.from(doc.getElementsByTagName('trkpt'));
  if (!pts.length) throw new Error('Nenhum ponto de trajeto encontrado no GPX.');
  let dist = 0, gain = 0, prevEle: number | null = null;
  const hrs: number[] = [], cads: number[] = [];
  let prev: [number, number] | null = null;
  for (const p of pts) {
    const ll: [number, number] = [parseFloat(p.getAttribute('lat')!), parseFloat(p.getAttribute('lon')!)];
    if (prev) dist += haversine(prev, ll);
    prev = ll;
    const ele = p.getElementsByTagName('ele')[0]?.textContent;
    if (ele) { const e = parseFloat(ele); if (prevEle != null && e > prevEle) gain += e - prevEle; prevEle = e; }
    for (const el of Array.from(p.getElementsByTagName('*'))) {
      const n = el.localName.toLowerCase();
      if (n === 'hr') hrs.push(parseFloat(el.textContent || ''));
      if (n === 'cad') cads.push(parseFloat(el.textContent || ''));
    }
  }
  const times = pts.map((p) => p.getElementsByTagName('time')[0]?.textContent).filter(Boolean) as string[];
  if (times.length >= 2) {
    const t0 = new Date(times[0]), t1 = new Date(times[times.length - 1]);
    out.durationSec = Math.round((t1.getTime() - t0.getTime()) / 1000);
    out.date = localDate(t0); out.time = localTime(t0);
  }
  out.distanceKm = r2(dist / 1000);
  out.elevationM = prevEle != null ? Math.round(gain) : null;
  const vh = hrs.filter(isFinite);
  if (vh.length) { out.avgHr = Math.round(vh.reduce((a, b) => a + b, 0) / vh.length); out.maxHr = Math.max(...vh); }
  const vc = cads.filter(isFinite);
  if (vc.length) out.cadence = Math.round(vc.reduce((a, b) => a + b, 0) / vc.length);
  out.title = doc.getElementsByTagName('name')[0]?.textContent ?? null;
  out.sportHint = doc.getElementsByTagName('type')[0]?.textContent ?? null;
  return out;
}

export function parseTCX(xml: string): ImportedActivity {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Arquivo TCX inválido.');
  const out = emptyImport();
  const laps = Array.from(doc.getElementsByTagName('Lap'));
  if (!laps.length) throw new Error('Nenhuma volta (Lap) encontrada no TCX.');
  const val = (el: Element, tag: string) => { const x = el.getElementsByTagName(tag)[0]; return x ? parseFloat(x.textContent || '') : NaN; };
  let time = 0, dist = 0, cal = 0, hrW = 0, maxHr = 0, hasCal = false, hasHr = false;
  for (const l of laps) {
    const t = val(l, 'TotalTimeSeconds'); if (isFinite(t)) time += t;
    const d = val(l, 'DistanceMeters'); if (isFinite(d)) dist += d;
    const c = val(l, 'Calories'); if (isFinite(c)) { cal += c; hasCal = true; }
    const a = l.getElementsByTagName('AverageHeartRateBpm')[0]; if (a && isFinite(val(a, 'Value'))) { hrW += val(a, 'Value') * (isFinite(t) ? t : 0); hasHr = true; }
    const m = l.getElementsByTagName('MaximumHeartRateBpm')[0]; if (m && isFinite(val(m, 'Value'))) maxHr = Math.max(maxHr, val(m, 'Value'));
  }
  const start = laps[0].getAttribute('StartTime') || doc.getElementsByTagName('Id')[0]?.textContent;
  if (start) { const d = new Date(start); if (!isNaN(d.getTime())) { out.date = localDate(d); out.time = localTime(d); } }
  out.durationSec = time ? Math.round(time) : null;
  out.distanceKm = dist ? r2(dist / 1000) : null;
  out.calories = hasCal ? Math.round(cal) : null;
  out.avgHr = hasHr && time ? Math.round(hrW / time) : null;
  out.maxHr = maxHr || null;
  // elevação a partir dos pontos
  const alts = Array.from(doc.getElementsByTagName('AltitudeMeters')).map((e) => parseFloat(e.textContent || '')).filter(isFinite);
  if (alts.length > 1) { let g = 0; for (let i = 1; i < alts.length; i++) if (alts[i] > alts[i - 1]) g += alts[i] - alts[i - 1]; out.elevationM = Math.round(g); }
  out.sportHint = doc.getElementsByTagName('Activity')[0]?.getAttribute('Sport') ?? null;
  return out;
}

/** Leitor mínimo de arquivos FIT (Garmin): extrai a mensagem "session" (resumo da atividade). */
export function parseFIT(buf: ArrayBuffer): ImportedActivity {
  const dv = new DataView(buf);
  const headerSize = dv.getUint8(0);
  const sig = String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11));
  if (sig !== '.FIT') throw new Error('Arquivo FIT inválido.');
  const dataSize = dv.getUint32(4, true);
  const end = Math.min(headerSize + dataSize, buf.byteLength);
  const defs: Record<number, { little: boolean; global: number; fields: { num: number; size: number; base: number }[]; devSize: number }> = {};
  let p = headerSize;
  let session: Record<number, number> | null = null;
  let sport: number | null = null;
  const readField = (off: number, size: number, base: number, little: boolean): number | null => {
    const t = base & 0x1f;
    let v: number;
    switch (t) {
      case 0: case 2: case 10: case 13: v = dv.getUint8(off); return v === 0xff ? null : v;
      case 1: v = dv.getInt8(off); return v === 0x7f ? null : v;
      case 3: v = dv.getInt16(off, little); return v === 0x7fff ? null : v;
      case 4: case 11: v = dv.getUint16(off, little); return v === 0xffff ? null : v;
      case 5: v = dv.getInt32(off, little); return v === 0x7fffffff ? null : v;
      case 6: case 12: v = dv.getUint32(off, little); return v === 0xffffffff ? null : v;
      default: return size === 1 ? dv.getUint8(off) : null;
    }
  };
  while (p < end) {
    const h = dv.getUint8(p++);
    if (h & 0x80) { // compressed timestamp header → mensagem de dados
      const local = (h >> 5) & 0x3;
      const d = defs[local]; if (!d) break;
      p += d.fields.reduce((a, f) => a + f.size, 0) + d.devSize;
      continue;
    }
    const local = h & 0x0f;
    if (h & 0x40) { // definição
      const hasDev = !!(h & 0x20);
      p++; // reservado
      const little = dv.getUint8(p++) === 0;
      const global = dv.getUint16(p, little); p += 2;
      const n = dv.getUint8(p++);
      const fields = [];
      for (let i = 0; i < n; i++) { fields.push({ num: dv.getUint8(p), size: dv.getUint8(p + 1), base: dv.getUint8(p + 2) }); p += 3; }
      let devSize = 0;
      if (hasDev) { const nd = dv.getUint8(p++); for (let i = 0; i < nd; i++) { devSize += dv.getUint8(p + 1); p += 3; } }
      defs[local] = { little, global, fields, devSize };
    } else {
      const d = defs[local]; if (!d) throw new Error('Estrutura FIT não suportada.');
      const rec: Record<number, number> = {};
      for (const f of d.fields) {
        const v = f.size <= 4 ? readField(p, f.size, f.base, d.little) : null;
        if (v != null) rec[f.num] = v;
        p += f.size;
      }
      p += d.devSize;
      if (d.global === 18 && !session) session = rec;
      if (d.global === 12 && rec[0] != null) sport = rec[0];
    }
  }
  if (!session) throw new Error('Resumo da atividade (session) não encontrado no FIT.');
  const out = emptyImport();
  const FIT_EPOCH = 631065600; // 1989-12-31 UTC
  if (session[2] != null) { const d = new Date((session[2] + FIT_EPOCH) * 1000); out.date = localDate(d); out.time = localTime(d); }
  if (session[8] != null) out.durationSec = Math.round(session[8] / 1000); else if (session[7] != null) out.durationSec = Math.round(session[7] / 1000);
  if (session[9] != null) out.distanceKm = r2(session[9] / 100 / 1000);
  if (session[11] != null) out.calories = session[11];
  if (session[16] != null) out.avgHr = session[16];
  if (session[17] != null) out.maxHr = session[17];
  if (session[18] != null) out.cadence = session[18];
  if (session[20] != null) out.powerW = session[20];
  if (session[22] != null) out.elevationM = session[22];
  const sp = session[5] ?? sport;
  out.sportHint = sp === 1 ? 'running' : sp === 2 ? 'cycling' : sp != null ? String(sp) : null;
  return out;
}

function splitCSVLine(line: string, sep: string) {
  const out: string[] = []; let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === sep && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}
const n = (s: string | undefined) => {
  if (!s || s === '--') return null;
  const v = parseFloat(s.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return isFinite(v) ? v : null;
};

/** CSV genérico (ex.: exportação do Garmin Connect / Strava). Cada linha vira uma atividade. */
export function parseCSV(text: string): ImportedActivity[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('CSV sem linhas de dados.');
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const head = splitCSVLine(lines[0], sep).map((h) => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  const find = (...keys: string[]) => head.findIndex((h) => keys.some((k) => h === k || h.includes(k)));
  const col = {
    date: find('data', 'date', 'activity date'), dist: find('distancia', 'distance'), time: find('tempo', 'time', 'duracao', 'duration', 'elapsed time', 'moving time'),
    avgHr: find('fc media', 'avg hr', 'average heart rate', 'frequencia cardiaca media'), maxHr: find('fc maxima', 'max hr', 'max heart rate'),
    cal: find('calorias', 'calories'), elev: find('ganho de elevacao', 'elevation gain', 'total ascent', 'subida total'), cad: find('cadencia', 'cadence'),
    type: find('tipo de atividade', 'activity type', 'tipo', 'type'), title: find('titulo', 'title', 'activity name', 'nome'),
  };
  return lines.slice(1).map((l) => {
    const c = splitCSVLine(l, sep);
    const o = emptyImport();
    if (col.date >= 0 && c[col.date]) {
      const raw = c[col.date];
      const br = raw.match(/(\d{2})\/(\d{2})\/(\d{4})/);
      const d = br ? new Date(+br[3], +br[2] - 1, +br[1], 12) : new Date(raw);
      if (!isNaN(d.getTime())) { o.date = localDate(d); const tm = raw.match(/(\d{1,2}):(\d{2})/); o.time = tm ? `${pad(+tm[1])}:${tm[2]}` : null; }
    }
    o.distanceKm = col.dist >= 0 ? n(c[col.dist]) : null;
    o.durationSec = col.time >= 0 && c[col.time] ? (c[col.time].includes(':') ? parseDuration(c[col.time]) : n(c[col.time])) : null;
    o.avgHr = col.avgHr >= 0 ? n(c[col.avgHr]) : null;
    o.maxHr = col.maxHr >= 0 ? n(c[col.maxHr]) : null;
    o.calories = col.cal >= 0 ? n(c[col.cal]) : null;
    o.elevationM = col.elev >= 0 ? n(c[col.elev]) : null;
    o.cadence = col.cad >= 0 ? n(c[col.cad]) : null;
    o.sportHint = col.type >= 0 ? c[col.type] : null;
    o.title = col.title >= 0 ? c[col.title] : null;
    return o;
  });
}

/** Extrai métricas de texto obtido via OCR de prints (Garmin, Strava, TrainingPeaks, esteira). */
export function parseActivityText(raw: string): ImportedActivity {
  const t = raw.replace(/ /g, ' ').replace(/[|]/g, ' ');
  const low = t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const o = emptyImport();
  const km = low.match(/(\d{1,3}[.,]\d{1,2})\s*km\b/) ?? low.match(/dist[a-z]*\D{0,15}(\d{1,3}[.,]\d{1,2})/);
  if (km) o.distanceKm = parseFloat(km[1].replace(',', '.'));
  const dur = low.match(/(?:tempo|time|duracao|duration|tempo total|elapsed|moving)[^\d]{0,20}(\d{1,2}:\d{2}(?::\d{2})?)/) ?? low.match(/\b(\d{1,2}:\d{2}:\d{2})\b/);
  if (dur) o.durationSec = parseDuration(dur[1]);
  const avg = low.match(/(?:fc media|freq[a-z.]* card[a-z.]* media|avg hr|average heart rate|fc med)[^\d]{0,20}(\d{2,3})/) ?? low.match(/(\d{2,3})\s*bpm\s*(?:media|avg)/);
  if (avg) o.avgHr = +avg[1];
  const max = low.match(/(?:fc maxima|fc max|max hr|max heart rate|frequencia cardiaca maxima)[^\d]{0,20}(\d{2,3})/);
  if (max) o.maxHr = +max[1];
  const cal = low.match(/(\d{2,4})\s*(?:kcal|cal)\b/) ?? low.match(/calorias[^\d]{0,15}(\d{2,4})/);
  if (cal) o.calories = +cal[1];
  const elev = low.match(/(?:ganho de elevacao|elevation gain|elev[a-z]* gain|subida total|elevacao)[^\d]{0,20}(\d{1,4})\s*m?/);
  if (elev) o.elevationM = +elev[1];
  const cad = low.match(/(?:cadencia|cadence)[^\d]{0,20}(\d{2,3})/);
  if (cad) o.cadence = +cad[1];
  const pw = low.match(/(?:potencia media|avg power|potencia)[^\d]{0,20}(\d{2,4})\s*w/);
  if (pw) o.powerW = +pw[1];
  return o;
}
