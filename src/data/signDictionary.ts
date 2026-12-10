import {
  buildMotionKeyframes,
  type CompactSignSpec,
  type MotionPatternId,
} from './signMotionTemplates';
import { VOCAB_EVERYDAY } from './vocabEveryday';
import { VOCAB_ADVANCED } from './vocabAdvanced';
import rawExpanded from './lexiconExpanded.json';

export type HandShapeType =
  | 'open'
  | 'flat'
  | 'blade'
  | 'fist'
  | 'point'
  | 'pinch'
  | 'ok'
  | 'peace'
  | 'thumbUp'
  | 'cup';

export type FaceExpression =
  | 'smile'
  | 'joy'
  | 'gentle'
  | 'apologetic'
  | 'earnest'
  | 'question'
  | 'nod'
  | 'neutral';

export type MotionArrowType =
  | 'up'
  | 'down'
  | 'forward'
  | 'bow'
  | 'circle'
  | 'tap'
  | 'wave'
  | 'outward'
  | 'nod';

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export interface HandPose {
  x: number;
  y: number;
  rot: number;
  shape: HandShapeType;
  visible?: boolean;
}

export interface SignKeyframe {
  t: number;
  left: HandPose;
  right: HandPose;
  headTilt?: number;
  headNod?: number;
}

export interface SignEntry {
  id: string;
  word: string;
  reading: string;
  romaji: string;
  english: string;
  category: string;
  cefr: CefrLevel;
  difficulty: 1 | 2 | 3;
  aliases: string[];
  handshapeTip: string;
  motionTip: string;
  nmmTip: string;
  culturalNote: string;
  compoundGloss?: string;
  isCore?: boolean;
  expression: FaceExpression;
  motionArrow: MotionArrowType;
  durationMs: number;
  keyframes: SignKeyframe[];
  localGestureId?: string;
}

type ExpandedTuple = [
  string, // 0: id
  string, // 1: word
  string, // 2: reading
  string, // 3: english
  number, // 4: catIdx
  number, // 5: cefrIdx
  number, // 6: patIdx
  number, // 7: lIdx
  number, // 8: rIdx
  number, // 9: exprIdx
  number, // 10: arrowIdx
  number, // 11: handIdx
  number, // 12: moveIdx
  number, // 13: nmmIdx
  string, // 14: aliases ("a|b")
  string, // 15: compoundGloss ("経済＋学ぶ")
];

interface ExpandedLexiconFile {
  version: number;
  totalExpanded: number;
  pats: MotionPatternId[];
  shapes: HandShapeType[];
  exprs: FaceExpression[];
  arrows: MotionArrowType[];
  cefrs: CefrLevel[];
  cats: string[];
  hands: string[];
  moves: string[];
  nmms: string[];
  items: ExpandedTuple[];
}

// Align legacy core signs cleanly with the 18-unit semantic curriculum layout
const CORE_UNIT_REMAP: Record<string, { cat: string; cefr: CefrLevel }> = {
  // Unit 1: core greetings & basic questions
  gomennasai: { cat: 'u1', cefr: 'A1' },
  nani: { cat: 'u1', cefr: 'A1' },
  // Unit 12: B2 economy / business
  keizai: { cat: 'u12', cefr: 'B2' },
  kigyou: { cat: 'u12', cefr: 'B2' },
  toushi: { cat: 'u12', cefr: 'B2' },
  yosan: { cat: 'u12', cefr: 'B2' },
  keiyaku: { cat: 'u12', cefr: 'B2' },
  shijou: { cat: 'u12', cefr: 'B2' },
  zeikin: { cat: 'u12', cefr: 'B2' },
  // Unit 14: C1 IT / AI / engineering
  algorithm: { cat: 'u14', cefr: 'C1' },
  gijutsu: { cat: 'u14', cefr: 'C1' },
  ml: { cat: 'u14', cefr: 'C1' },
  model: { cat: 'u14', cefr: 'C1' },
  // Unit 15: C1 humanities / philosophy / language
  rinri: { cat: 'u15', cefr: 'C1' },
  tetsugaku: { cat: 'u15', cefr: 'C1' },
  gengogaku: { cat: 'u15', cefr: 'C1' },
  // Unit 16: C2 medicine / neuroscience
  ninchi: { cat: 'u16', cefr: 'C2' },
  // Unit 18: C2 advanced conceptual / scholarly frameworks
  gainen: { cat: 'u18', cefr: 'C2' },
  teigi: { cat: 'u18', cefr: 'C2' },
  kouzou: { cat: 'u18', cefr: 'C2' },
  souzou: { cat: 'u18', cefr: 'C2' },
};

function compileCoreSignSpec(spec: CompactSignSpec): SignEntry {
  const leftShape: HandShapeType = spec.L || 'flat';
  const rightShape: HandShapeType = spec.R || 'open';
  const { keyframes, durationMs } = buildMotionKeyframes(spec.pat, leftShape, rightShape);

  const remapped = CORE_UNIT_REMAP[spec.id];
  let category = remapped ? remapped.cat : spec.cat;
  let cefr: CefrLevel = remapped ? remapped.cefr : spec.cefr;
  if (!remapped && spec.cat === 'u12' && spec.cefr === 'C1') {
    category = 'u13';
  }
  const diff: 1 | 2 | 3 = cefr === 'A1' || cefr === 'A2' ? 1 : cefr === 'B1' ? 2 : 3;

  // Split "・"-joined core headwords (e.g. "冷たい・寒い", "思う・考える", "技術・AI") into aliases
  const splitParts = spec.word
    .split('・')
    .map((p) => p.replace(/（[^）]*）/g, '').trim())
    .filter(Boolean);

  const aliases = Array.from(
    new Set([spec.word, ...splitParts, spec.reading, ...(spec.aliases || [])].filter(Boolean))
  );

  return {
    id: spec.id,
    word: spec.word,
    reading: spec.reading,
    romaji: spec.id,
    english: spec.english,
    category,
    cefr,
    difficulty: diff,
    aliases,
    handshapeTip: spec.hand,
    motionTip: spec.move,
    nmmTip: spec.nmm,
    culturalNote: spec.note || `${cefr} 基本手話`,
    isCore: true,
    expression: spec.expr || 'neutral',
    motionArrow: spec.arrow || 'forward',
    durationMs,
    keyframes,
    localGestureId: spec.localGestureId,
  };
}

function compileExpandedTuple(tuple: ExpandedTuple, lex: ExpandedLexiconFile): SignEntry {
  const [
    id,
    word,
    reading,
    english,
    catIdx,
    cefrIdx,
    patIdx,
    lIdx,
    rIdx,
    exprIdx,
    arrowIdx,
    handIdx,
    moveIdx,
    nmmIdx,
    aliasesStr,
    compoundStr,
  ] = tuple;

  const pat = lex.pats[patIdx] || 'presentStatic';
  const leftShape = lex.shapes[lIdx] || 'flat';
  const rightShape = lex.shapes[rIdx] || 'open';
  const cefr = lex.cefrs[cefrIdx] || 'B1';
  const category = lex.cats[catIdx] || 'u1';
  const { keyframes, durationMs } = buildMotionKeyframes(pat, leftShape, rightShape);
  const diff: 1 | 2 | 3 = cefr === 'A1' || cefr === 'A2' ? 1 : cefr === 'B1' ? 2 : 3;

  const extraAliases = aliasesStr ? aliasesStr.split('|').filter(Boolean) : [];
  const aliases = Array.from(new Set([word, reading, ...extraAliases].filter(Boolean)));

  return {
    id,
    word,
    reading,
    romaji: id,
    english,
    category,
    cefr,
    difficulty: diff,
    aliases,
    handshapeTip: lex.hands[handIdx] || '両手を胸前で明瞭に構える',
    motionTip: compoundStr
      ? `【複合】${compoundStr} を連続表現`
      : lex.moves[moveIdx] || '胸前でゆっくり明確に動かす',
    nmmTip: lex.nmms[nmmIdx] || '口型を添えた明快な表情',
    culturalNote: compoundStr ? `複合手話：${compoundStr}` : `${cefr} 語彙`,
    compoundGloss: compoundStr || undefined,
    isCore: false,
    expression: lex.exprs[exprIdx] || 'neutral',
    motionArrow: lex.arrows[arrowIdx] || 'forward',
    durationMs,
    keyframes,
  };
}

const EXPANDED_DATA = rawExpanded as unknown as ExpandedLexiconFile;
const RAW_CORE_SPECS: CompactSignSpec[] = [...VOCAB_EVERYDAY, ...VOCAB_ADVANCED];

const seenIds = new Set<string>();
export const SIGN_DICTIONARY: SignEntry[] = [];

// 1. Register 322 hand-crafted core JSL signs first (highest priority)
for (const spec of RAW_CORE_SPECS) {
  if (seenIds.has(spec.id)) continue;
  seenIds.add(spec.id);
  SIGN_DICTIONARY.push(compileCoreSignSpec(spec));
}

// 2. Register 6,678 JMdict/JLPT-verified expanded signs -> 7,000 total!
for (const tuple of EXPANDED_DATA.items) {
  const id = tuple[0];
  if (seenIds.has(id)) continue;
  seenIds.add(id);
  SIGN_DICTIONARY.push(compileExpandedTuple(tuple, EXPANDED_DATA));
}

export const SIGN_BY_ID = new Map<string, SignEntry>();
export const SIGNS_BY_CATEGORY = new Map<string, SignEntry[]>();
export const SIGNS_BY_CEFR = new Map<CefrLevel, SignEntry[]>();

for (const sign of SIGN_DICTIONARY) {
  SIGN_BY_ID.set(sign.id, sign);

  let catArr = SIGNS_BY_CATEGORY.get(sign.category);
  if (!catArr) {
    catArr = [];
    SIGNS_BY_CATEGORY.set(sign.category, catArr);
  }
  catArr.push(sign);

  let cefrArr = SIGNS_BY_CEFR.get(sign.cefr);
  if (!cefrArr) {
    cefrArr = [];
    SIGNS_BY_CEFR.set(sign.cefr, cefrArr);
  }
  cefrArr.push(sign);
}

// Helper JSL negation sign so negative sentences NEVER invert polarity!
const NEGATION_KF = buildMotionKeyframes('sweepOut', 'flat', 'open');
const JSL_NEGATION_SIGN: SignEntry = {
  id: 'jsl_negation',
  word: 'ない（否定）',
  reading: 'ない',
  romaji: 'nai',
  english: 'Not / No',
  category: 'u2',
  cefr: 'A1',
  difficulty: 1,
  aliases: ['ない'],
  handshapeTip: '右手ひらを胸前で立てる',
  motionTip: '外側へキッパリ払って否定を示す',
  nmmTip: '軽く首を横に振る（必須NMM）',
  culturalNote: 'JSLでは否定の首振りNMMと払う動きで打ち消す',
  expression: 'neutral',
  motionArrow: 'outward',
  durationMs: NEGATION_KF.durationMs,
  keyframes: NEGATION_KF.keyframes,
};

// Complete digit signs 6-9 so years/times/quantities like "2026年" or "60分" never drop digits
function buildExtraDigitSign(digit: string, reading: string, en: string, tip: string, shape: HandShapeType): SignEntry {
  const kf = buildMotionKeyframes('presentStatic', 'flat', shape);
  return {
    id: `num_${digit}`,
    word: digit,
    reading,
    romaji: `num_${digit}`,
    english: en,
    category: 'u2',
    cefr: 'A1',
    difficulty: 1,
    aliases: [digit],
    handshapeTip: tip,
    motionTip: '胸前ではっきり静止提示する',
    nmmTip: '明快な表情',
    culturalNote: '片手数字（6〜9は親指を立てて組み合わせ）',
    expression: 'neutral',
    motionArrow: 'up',
    durationMs: kf.durationMs,
    keyframes: kf.keyframes,
  };
}

const EXTRA_DIGIT_SIGNS: Record<string, SignEntry> = {
  '6': buildExtraDigitSign('6', 'ろく', 'Six', '親指と人差し指を立てる（片手6）', 'thumbUp'),
  '7': buildExtraDigitSign('7', 'なな', 'Seven', '親指・人差し指・中指の3本（片手7）', 'open'),
  '8': buildExtraDigitSign('8', 'はち', 'Eight', '親指＋3指の4本を立てる（片手8）', 'open'),
  '9': buildExtraDigitSign('9', 'きゅう', 'Nine', '5指を立てて軽く曲げる（片手9）', 'cup'),
};

export interface FingerspellEntry {
  kana: string;
  romaji: string;
  tip: string;
  shape: HandShapeType;
}

export const FINGERSPELLING_TABLE: FingerspellEntry[] = [
  { kana: 'あ', romaji: 'a', tip: '握りこぶしで親指を横へ', shape: 'thumbUp' },
  { kana: 'い', romaji: 'i', tip: '小指だけを立てる', shape: 'point' },
  { kana: 'う', romaji: 'u', tip: '人差し指と中指をそろえて立てる', shape: 'peace' },
  { kana: 'え', romaji: 'e', tip: '指先を曲げて親指に添える', shape: 'cup' },
  { kana: 'お', romaji: 'o', tip: '5指を丸く合わせる', shape: 'ok' },
  { kana: 'か', romaji: 'ka', tip: 'V字の間に親指を挟む', shape: 'peace' },
  { kana: 'き', romaji: 'ki', tip: '親指・人差し指・小指を立てる', shape: 'open' },
  { kana: 'く', romaji: 'ku', tip: '人差し指を「く」の字に曲げる', shape: 'cup' },
  { kana: 'け', romaji: 'ke', tip: '3指を前へ軽く開く', shape: 'open' },
  { kana: 'こ', romaji: 'ko', tip: '親指と4指で「コ」の形', shape: 'cup' },
  { kana: 'さ', romaji: 'sa', tip: 'こぶしの前に親指を重ねる', shape: 'fist' },
  { kana: 'し', romaji: 'shi', tip: '人差し指を曲げる', shape: 'point' },
  { kana: 'す', romaji: 'su', tip: '人差し指を横へ伸ばす', shape: 'point' },
  { kana: 'せ', romaji: 'se', tip: '4指をそろえて前へ', shape: 'flat' },
  { kana: 'そ', romaji: 'so', tip: '人差し指を下向きに立てる', shape: 'point' },
  { kana: 'た', romaji: 'ta', tip: '人差し指と中指の間から親指', shape: 'fist' },
  { kana: 'ち', romaji: 'chi', tip: '親指と人差し指で輪', shape: 'ok' },
  { kana: 'つ', romaji: 'tsu', tip: '3指を下向きに軽く曲げる', shape: 'cup' },
  { kana: 'て', romaji: 'te', tip: '手のひらをパーに開く', shape: 'open' },
  { kana: 'と', romaji: 'to', tip: '人差し指と中指をクロス', shape: 'peace' },
  { kana: 'な', romaji: 'na', tip: '2指をそろえて下向き', shape: 'peace' },
  { kana: 'に', romaji: 'ni', tip: '2指を横へ伸ばす', shape: 'peace' },
  { kana: 'ぬ', romaji: 'nu', tip: '親指と2指でつまむ', shape: 'pinch' },
  { kana: 'ね', romaji: 'ne', tip: '2指を下へ開き親指を添える', shape: 'peace' },
  { kana: 'の', romaji: 'no', tip: '人差し指で「の」を描く', shape: 'point' },
  { kana: 'は', romaji: 'ha', tip: '2指をハの字に下げる', shape: 'peace' },
  { kana: 'ひ', romaji: 'hi', tip: '人差し指を横1本に伸ばす', shape: 'point' },
  { kana: 'ふ', romaji: 'fu', tip: 'L字を軽く傾ける', shape: 'cup' },
  { kana: 'へ', romaji: 'he', tip: '手のひらを山型「へ」に', shape: 'flat' },
  { kana: 'ほ', romaji: 'ho', tip: '5指を開いて立てる', shape: 'open' },
  { kana: 'ま', romaji: 'ma', tip: '3指を下向きにそろえる', shape: 'flat' },
  { kana: 'み', romaji: 'mi', tip: '3指を横向きにそろえる', shape: 'flat' },
  { kana: 'む', romaji: 'mu', tip: 'こぶしを前へ', shape: 'fist' },
  { kana: 'め', romaji: 'me', tip: '親指と人差し指で目の形', shape: 'ok' },
  { kana: 'も', romaji: 'mo', tip: '親指と人差し指を合わせる', shape: 'pinch' },
  { kana: 'や', romaji: 'ya', tip: '親指と小指を立てる', shape: 'thumbUp' },
  { kana: 'ゆ', romaji: 'yu', tip: '親指・人差し指・小指を立てる', shape: 'open' },
  { kana: 'よ', romaji: 'yo', tip: '4指を横へそろえる', shape: 'flat' },
  { kana: 'ら', romaji: 'ra', tip: '人差し指と中指を交差', shape: 'peace' },
  { kana: 'り', romaji: 'ri', tip: '2指で「り」を描く', shape: 'peace' },
  { kana: 'る', romaji: 'ru', tip: '親指と人差し指でL字', shape: 'point' },
  { kana: 'れ', romaji: 're', tip: '人差し指を斜め上へ', shape: 'point' },
  { kana: 'ろ', romaji: 'ro', tip: '2指を軽く曲げる', shape: 'peace' },
  { kana: 'わ', romaji: 'wa', tip: '3指を開いてWの形', shape: 'open' },
  { kana: 'を', romaji: 'wo', tip: '「お」の形から手前へ引く', shape: 'ok' },
  { kana: 'ん', romaji: 'n', tip: '人差し指で「ん」を描く', shape: 'point' },
  { kana: 'ー', romaji: 'long', tip: '人差し指を横へスッと引く（長音）', shape: 'point' },
];

export interface TranslatedSignToken {
  type: 'sign' | 'fingerspell';
  text: string;
  sign?: SignEntry;
  fingerspell?: FingerspellEntry;
}

// Length-preserving 1:1 normalization (handles full-width ASCII/digits & ASCII uppercase without Unicode length desync like 'İ')
function normalizeLookupText(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c >= 0x41 && c <= 0x5a) {
      // ASCII A-Z -> a-z
      out += String.fromCharCode(c + 32);
    } else if (c >= 0xff10 && c <= 0xff19) {
      // Full-width ０-９ -> 0-9
      out += String.fromCharCode(c - 0xfee0);
    } else if (c >= 0xff21 && c <= 0xff3a) {
      // Full-width Ａ-Ｚ -> a-z
      out += String.fromCharCode(c - 0xfee0 + 32);
    } else if (c >= 0xff41 && c <= 0xff5a) {
      // Full-width ａ-ｚ -> a-z
      out += String.fromCharCode(c - 0xfee0);
    } else {
      out += str[i];
    }
  }
  return out;
}

// --- O(1) Hash-Window Longest-Match Index across 7,000+ words & inflected verb stems ---
const SURFACE_MAP = new Map<string, SignEntry>();
const FIRST_CHAR_MAX_LEN = new Map<string, number>();
const KANJI_TEST = /[\u4E00-\u9FAF]/;

function registerSurface(rawKey: string, sign: SignEntry, overwrite = false): void {
  const key = normalizeLookupText(rawKey.trim());
  if (!key || key.length > 16) return;
  if (!overwrite && SURFACE_MAP.has(key)) return;
  SURFACE_MAP.set(key, sign);
  const first = key[0];
  const prevMax = FIRST_CHAR_MAX_LEN.get(first) || 0;
  if (key.length > prevMax) FIRST_CHAR_MAX_LEN.set(first, key.length);
}

function registerInflectedStems(word: string, sign: SignEntry): void {
  if (!KANJI_TEST.test(word) || word.length < 2) return;
  const last = word[word.length - 1];
  const base = word.slice(0, -1);

  if (last === 'る') {
    if (base.length >= 2) registerSurface(base, sign); // 食べ, 考え, 調べ
    registerSurface(`${base}り`, sign);
    registerSurface(`${base}っ`, sign);
    registerSurface(`${base}ら`, sign); // 分から, 終わら, 走ら
  } else if (last === 'く') {
    registerSurface(`${base}き`, sign);
    registerSurface(`${base}い`, sign);
    registerSurface(`${base}か`, sign); // 行か, 書か, 聞か
    if (word === '行く') registerSurface('行っ', sign);
  } else if (last === 'ぐ') {
    registerSurface(`${base}ぎ`, sign);
    registerSurface(`${base}い`, sign);
    registerSurface(`${base}が`, sign);
  } else if (last === 'す') {
    registerSurface(`${base}し`, sign);
    registerSurface(`${base}さ`, sign); // 話さ, 出さ
  } else if (last === 'つ') {
    registerSurface(`${base}ち`, sign);
    registerSurface(`${base}っ`, sign);
    registerSurface(`${base}た`, sign); // 待た, 立た, 持た
  } else if (last === 'む') {
    registerSurface(`${base}み`, sign);
    registerSurface(`${base}ん`, sign);
    registerSurface(`${base}ま`, sign); // 読ま, 飲ま, 住ま
  } else if (last === 'ぶ') {
    registerSurface(`${base}び`, sign);
    registerSurface(`${base}ん`, sign);
    registerSurface(`${base}ば`, sign); // 選ば, 学ば, 遊ば
  } else if (last === 'う') {
    registerSurface(`${base}い`, sign);
    registerSurface(`${base}っ`, sign);
    registerSurface(`${base}わ`, sign); // 買わ, 使わ, 思わ, 会わ
  } else if (last === 'い' && word.length >= 3) {
    registerSurface(`${base}く`, sign); // 新しく, 美しく, 冷たく
    registerSurface(`${base}かっ`, sign); // 新しかっ, 寒かっ
  }
}

// Pass 0: Extra digits 6-9 (0-5 come from core signs)
for (const [d, s] of Object.entries(EXTRA_DIGIT_SIGNS)) {
  registerSurface(d, s);
}

// Pass 1: Core exact surface forms (highest priority)
for (const sign of SIGN_DICTIONARY) {
  if (!sign.isCore) continue;
  registerSurface(sign.word, sign);
  const isPureKanaWord = !KANJI_TEST.test(sign.word) && !/[0-9０-９]/.test(sign.word);
  for (const alias of sign.aliases) {
    if (alias === sign.word) continue;
    if (KANJI_TEST.test(alias) || /[a-z0-9]/i.test(alias) || alias.length >= 3 || isPureKanaWord) {
      registerSurface(alias, sign);
    }
  }
  // Allow simple English word lookup for core signs (e.g., "Hello", "Thank you")
  for (const enPart of sign.english.split('/')) {
    const cleanEn = enPart.trim();
    if (/^[a-zA-Z ]{3,16}$/.test(cleanEn)) {
      registerSurface(cleanEn, sign);
    }
  }
}

// Pass 2: Expanded exact word forms (prefer kanji/word over homophone readings)
for (const sign of SIGN_DICTIONARY) {
  if (sign.isCore) continue;
  registerSurface(sign.word, sign);
}

// Pass 3: Expanded aliases & readings (only >= 3 char kana readings; never override exact kanji/core)
for (const sign of SIGN_DICTIONARY) {
  if (sign.isCore) continue;
  for (const alias of sign.aliases) {
    if (KANJI_TEST.test(alias) ? alias.length >= 2 : alias.length >= 3) {
      registerSurface(alias, sign);
    }
  }
}

// Pass 4: Inflected verb/adjective stems (for all words + split parts of core "・" headwords)
for (const sign of SIGN_DICTIONARY) {
  registerInflectedStems(sign.word, sign);
  if (sign.isCore && sign.word.includes('・')) {
    for (const part of sign.word.split('・')) {
      registerInflectedStems(part.trim(), sign);
    }
  }
}

// 2-char ichidan verbs (見る/寝る/出る/来る/着る) whose 1-kanji stem is only matched right before verb auxiliaries
const TWO_CHAR_ICHIDAN: Map<string, SignEntry> = new Map();
for (const [kanji, dictWord] of [
  ['見', '見る'],
  ['寝', '寝る'],
  ['出', '出る'],
  ['来', '来る'],
  ['着', '着る'],
]) {
  const hit = SURFACE_MAP.get(dictWord);
  if (hit) TWO_CHAR_ICHIDAN.set(kanji, hit);
}

const ICHIDAN_FOLLOWERS = [
  'ていません', 'ていました', 'ていなかった', 'ていない', 'ています', 'ていた', 'ている',
  'ませんでした', 'ません', 'ました', 'ます', 'なかった', 'ない', 'たい', 'たく', 'て', 'た', 'よう', 'られ',
];

// Negative auxiliaries (longest first) -> MUST preserve negative polarity in JSL!
const JSL_NEG_AUX = [
  'していません', 'していませんでした', 'していなかった', 'していない',
  'ていませんでした', 'ていません', 'ていなかった', 'ていない',
  'でいませんでした', 'でいません', 'でいなかった', 'でいない',
  'ませんでした', 'しませんでした', 'ありませんでした',
  'しません', 'ありません', 'いません', 'ません',
  'なかった', 'ではない', 'じゃない', 'くない', 'ない',
];

// Affirmative / neutral auxiliaries & particles (checked BEFORE kana-reading homophones after a sign!)
const JSL_AFFIRM_AUX = [
  'していました', 'しています', 'していた', 'している',
  'ていました', 'ています', 'ていた', 'ている',
  'でいました', 'でいます', 'でいた', 'でいる',
  'ありました', 'あります', 'しました', 'します',
  'でしょう', 'でした', 'ました', 'ながら',
  'される', 'された', 'したい', 'したく', 'した', 'して', 'する',
  'です', 'ます', 'たい', 'たく', 'から', 'まで', 'には', 'では',
  'とは', 'への', 'より', 'など', 'だけ', 'ほど', 'ので', 'のに', 'けど',
];

const JSL_SKIP_SINGLE = new Set([
  'は', 'が', 'を', 'に', 'で', 'へ', 'と', 'の', 'も', 'や', 'て', 'た', 'だ', 'な', 'か', 'ね', 'よ',
]);

const FS_MAP = new Map(FINGERSPELLING_TABLE.map((f) => [f.kana, f]));
const BASE_KANA: Record<string, string> = {
  が: 'か', ぎ: 'き', ぐ: 'く', げ: 'け', ご: 'こ',
  ざ: 'さ', じ: 'し', ず: 'す', ぜ: 'せ', ぞ: 'そ',
  だ: 'た', ぢ: 'ち', づ: 'つ', ど: 'と', で: 'て',
  ば: 'は', び: 'ひ', ぶ: 'ふ', べ: 'へ', ぼ: 'ほ',
  ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ',
  ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お',
  ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', っ: 'つ', ヴ: 'う', ゔ: 'う',
};

function isKanaChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 0x3040 && c <= 0x309f) || (c >= 0x30a0 && c <= 0x30ff);
}

export function translateTextToSignsLocal(input: string): TranslatedSignToken[] {
  const normalized = input.trim();
  if (!normalized) return [];
  const lowerFull = normalizeLookupText(normalized);

  const tokens: TranslatedSignToken[] = [];
  let cursor = 0;
  let afterSign = false;
  let afterParticle = false;

  while (cursor < normalized.length) {
    const ch = normalized[cursor];
    if (/[\s、。！？,.!?\n・／/「」『』（）()【】]/.test(ch)) {
      cursor += 1;
      afterSign = false;
      afterParticle = false;
      continue;
    }

    // 1. After a sign (or particle like 「質問が」), check grammatical auxiliaries BEFORE kana homophones
    //    (prevents "勉強したい" -> "死体", "勉強しています" -> "指定", "食べません" -> affirmative!)
    if ((afterSign || afterParticle) && isKanaChar(ch) && normalized.length >= 3) {
      let matchedNeg = false;
      for (const neg of JSL_NEG_AUX) {
        if (lowerFull.startsWith(neg, cursor)) {
          tokens.push({ type: 'sign', text: JSL_NEGATION_SIGN.word, sign: JSL_NEGATION_SIGN });
          cursor += neg.length;
          afterSign = false;
          afterParticle = false;
          matchedNeg = true;
          break;
        }
      }
      if (matchedNeg) continue;

      let matchedAux = false;
      for (const aux of JSL_AFFIRM_AUX) {
        if (lowerFull.startsWith(aux, cursor)) {
          cursor += aux.length;
          afterSign = false;
          afterParticle = false;
          matchedAux = true;
          break;
        }
      }
      if (matchedAux) continue;
    }

    // 2. Longest-match O(1) hash-window lookup against 7,000-word dictionary + stems
    const lowerCh = lowerFull[cursor];
    const maxLen = Math.min(FIRST_CHAR_MAX_LEN.get(lowerCh) || 0, normalized.length - cursor);
    let matched = false;

    for (let len = maxLen; len >= 1; len--) {
      const sub = lowerFull.slice(cursor, cursor + len);
      const hit = SURFACE_MAP.get(sub);
      if (hit) {
        // Avoid matching Latin substring in the middle of a longer English word
        if (/^[a-z]/.test(sub)) {
          const nextCh = lowerFull[cursor + len] || '';
          if (/[a-z]/.test(nextCh)) continue;
        }
        tokens.push({ type: 'sign', text: hit.word, sign: hit });
        cursor += len;
        afterSign = true;
        afterParticle = false;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // 3. Handle 2-char ichidan verb stems (見ました / 寝ている / 出たい) safely before verb auxiliaries
    const ichidanHit = TWO_CHAR_ICHIDAN.get(ch);
    if (ichidanHit && cursor + 1 < normalized.length) {
      const restStartsWithVerbEnding = ICHIDAN_FOLLOWERS.some((f) =>
        lowerFull.startsWith(f, cursor + 1)
      );
      if (restStartsWithVerbEnding) {
        tokens.push({ type: 'sign', text: ichidanHit.word, sign: ichidanHit });
        cursor += 1;
        afterSign = true;
        afterParticle = false;
        continue;
      }
    }

    // 4. Single grammatical particle after a sign (resets afterSign so consecutive kana are NEVER eaten!)
    if (afterSign && normalized.length >= 3 && JSL_SKIP_SINGLE.has(ch)) {
      cursor += 1;
      afterSign = false;
      afterParticle = true;
      continue;
    }

    // 5. Fallback: fingerspell unknown kana (proper nouns, katakana loanwords, single kana)
    const code = ch.charCodeAt(0);
    const hira = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : ch;
    const fs = FS_MAP.get(BASE_KANA[hira] || hira);
    if (fs) {
      tokens.push({
        type: 'fingerspell',
        text: ch,
        fingerspell: { ...fs, kana: ch },
      });
      afterSign = false;
      afterParticle = false;
    } else if (KANJI_TEST.test(ch)) {
      // Unmatched kanji content char: treat following particle like 「の」 as grammatical
      afterSign = true;
      afterParticle = false;
    } else {
      afterSign = false;
      afterParticle = false;
    }
    cursor += 1;
  }

  return tokens;
}

export function createFingerspellSignEntry(fs: FingerspellEntry): SignEntry {
  return {
    id: `fs_${fs.romaji}`,
    word: `指文字「${fs.kana}」`,
    reading: fs.kana,
    romaji: fs.romaji,
    english: fs.kana,
    category: 'u1',
    cefr: 'A1',
    difficulty: 1,
    aliases: [fs.kana],
    handshapeTip: fs.tip,
    motionTip: '胸前で1秒はっきり示す',
    nmmTip: '口型を合わせる',
    culturalNote: '固有名詞や専門語に使用',
    expression: 'smile',
    motionArrow: 'up',
    durationMs: 1050,
    keyframes: [
      { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: 'flat' }, right: { x: 0.24, y: 0.28, rot: 0, shape: fs.shape } },
      { t: 0.5, left: { x: -0.44, y: 0.62, rot: 0, shape: 'flat' }, right: { x: 0.26, y: 0.22, rot: 3, shape: fs.shape } },
      { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: 'flat' }, right: { x: 0.24, y: 0.26, rot: 0, shape: fs.shape } },
    ],
  };
}
