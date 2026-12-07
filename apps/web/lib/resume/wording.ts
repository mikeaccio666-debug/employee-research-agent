import type { ResumeDoc } from './doc';

// Wording on a résumé that reads as generated, found by rules: no model, no cost, the same answer
// every time. The editor's assistant sees these flags with the page and is refused when it writes
// a new one (lib/resume/agent.ts).
//
// What it is for: recruiters object to lines that are vague and interchangeable, not to the use of
// AI. So this flags wording, never scores the person: no "AI probability", because detectors
// misjudge non-native writers (Liang et al. 2023) and many of our users are international
// students. It would rather miss a flag than raise a wrong one:
// - "always" words say little in any résumé line and are flagged the first time;
// - "repeated" words are often the right word once (someone really did lead a project), so they
//   are flagged only when they come back: twice in one entry or three times on the page. A single
//   signal is weak; clustering is the signal (Wikipedia, "Signs of AI writing"; Enhancv).
// - at most two flags per line.
// Sources: Kobak et al. 2024 (excess vocabulary), Liang et al. ICML 2024, Simplify's 2023–2025
// résumé counts, Enhancv's AI-résumé signs, Grammarly's common AI words, Wikipedia's guide; the
// Chinese list is compiled from commentary (CSSN 2026-07-03 and others) and has no quantitative
// study behind it yet: calibrate it on real résumés before trusting it more.
// Overused words change with each model generation, so the lists are versioned and meant to be edited.

export const WORDING_LIST_VERSION = '2026-12-07';

export type WordingFlag = {
  /** Where in the line, as string offsets: text.slice(start, end) === text. */
  start: number;
  end: number;
  text: string;
  /** A few words on why, e.g. "Vague", "Repeats in this entry". */
  reason: string;
  /** What to try instead. Never a made-up number. */
  suggestion: string;
};

type Term = { key: string; re: RegExp; reason: string; suggestion: string };

const en = (key: string, pattern: string, reason: string, suggestion: string): Term => ({ key, re: new RegExp(`\\b(?:${pattern})\\b`, 'gi'), reason, suggestion });
const zh = (word: string, reason: string, suggestion: string): Term => ({ key: word, re: new RegExp(word, 'g'), reason, suggestion });

const ALWAYS: Term[] = [
  en('responsible for', 'responsible for', 'States a duty, not what you did', 'Start with what you did: built, ran, wrote'),
  { key: 'helped', re: /^(?:helped|assisted)(?: (?:with|to|in))?\b/gi, reason: 'Weak opener', suggestion: 'Say your own part: built, tested, wrote' },
  en('various', 'various', 'Vague', 'Name the things'),
  en('successfully', 'successfully', 'Adds nothing', 'Delete it'),
  en('results-driven', 'results[- ]driven', 'Filler', 'Show a result instead'),
  en('passionate about', 'passionate about', 'Filler', 'Show what you did about it'),
  en('synergy', 'synerg(?:y|ies)', 'Buzzword', 'Say who worked together on what'),
  en('game-changer', 'game[- ]chang(?:er|ers|ing)', 'Hype', 'Say what changed'),
  en('cutting-edge', 'cutting[- ]edge|state[- ]of[- ]the[- ]art', 'Hype', 'Name the technology'),
  en('thought leader', 'thought leaders?(?:hip)?', 'Hype', 'Say what you published or presented'),
  en('at the intersection of', 'at the intersection of', 'Stock phrase', 'Say what you worked on'),
  en('seamless', 'seamless(?:ly)?', 'Hype', 'Say what got easier'),
  en('utilize', 'utili[sz](?:e|ed|es|ing|ation)', 'Inflated word', 'use, used, using'),
  en('proven track record', 'proven track record', 'Stock phrase', 'Give the record itself'),
  en('played a key role', 'played an? (?:key|pivotal|crucial|vital|instrumental) role', 'Stock phrase', 'Say what your part was'),
  zh('赋能', '空泛的套话', '写清楚具体帮谁做成了什么'),
  zh('抓手', '空泛的套话', '写具体用了什么办法'),
  zh('闭环', '空泛的套话', '写清楚从哪一步做到了哪一步'),
  zh('底层逻辑', '空泛的套话', '直接写原因或做法'),
  zh('深耕', '空泛的套话', '写做了多久、做了什么'),
  zh('全方位', '空泛', '写具体覆盖了哪些方面'),
  zh('多维度', '空泛', '写具体是哪几个方面'),
  zh('值得注意的是', '套话衔接', '删掉，直接说事'),
  zh('具有重要意义', '空泛的结论', '写具体带来了什么变化'),
  zh('由此可见', '套话衔接', '删掉，直接说事'),
];

const REPEATED: Term[] = [
  en('spearheaded', 'spearhead(?:ed|ing|s)?', 'Overused verb', 'led, started'),
  en('leveraged', 'leverag(?:e|ed|es|ing)', 'Overused verb', 'used'),
  en('orchestrated', 'orchestrat(?:e|ed|es|ing)', 'Overused verb', 'ran, coordinated'),
  en('honed', 'hon(?:e|ed|es|ing)', 'Overused verb', 'improved, practised'),
  en('streamlined', 'streamlin(?:e|ed|es|ing)', 'Overused verb', 'cut, simplified'),
  en('showcasing', 'showcas(?:e|ed|es|ing)', 'Overused word', 'showed'),
  en('fostering', 'foster(?:ed|ing|s)?', 'Overused word', 'built, grew'),
  en('underscore', 'underscor(?:e|ed|es|ing)', 'Overused word', 'showed'),
  en('pivotal', 'pivotal', 'Overused word', 'Say what it changed'),
  en('meticulous', 'meticulous(?:ly)?', 'Overused word', 'Say what you checked'),
  en('robust', 'robust', 'Overused word', 'Say what it handles'),
  en('innovative', 'innovative', 'Overused word', 'Say what was new'),
  en('transformative', 'transformative', 'Overused word', 'Say what changed'),
  zh('助力', '用得太多', '写具体做了什么'),
  zh('显著提升', '用得太多', '写提升了什么、提升多少（用你自己的数字）'),
  zh('高效', '用得太多', '写快在哪里'),
  zh('有效推动', '用得太多', '写推动了什么'),
  zh('积极参与', '用得太多', '写你负责的那部分'),
  zh('致力于', '用得太多', '写你做了什么'),
];

type Pattern = { re: RegExp; reason: string; suggestion: string; skip?: (match: string) => boolean };

const PATTERNS: Pattern[] = [
  { re: /\bnot only\b[^.;]*?\bbut also\b/gi, reason: 'Formula sentence', suggestion: 'Say the two things plainly' },
  { re: /不仅[^。；;]*?(?:更|还|也|而且)/g, reason: '公式化句式', suggestion: '把两件事分开直接说' },
  { re: /——|—|\s--\s/g, reason: 'Dash reads as generated', suggestion: 'Use a comma or two sentences' },
  {
    // A result tacked on the end with an -ing phrase; fine when it states a number.
    re: /,\s*(?:resulting in|leading to|showcasing|demonstrating|highlighting|reflecting|underscoring|ensuring|enabling|contributing to)\b[^.;]*/gi,
    reason: 'Tacked-on result',
    suggestion: 'State the result as its own fact, or drop it',
    skip: (m) => /\d/.test(m),
  },
];

// Résumé lines leave out the pronoun; a cover letter keeps it.
// "I" only where it starts a clause, so "Calculus I" and "I/O" pass; 自我 isn't a pronoun.
const FIRST_PERSON: Pattern = { re: /(?<=^|[.;:,]\s*)I(?= [a-z])|\b[Mm]y\b|(?<!自)我们?/g, reason: 'Résumé lines skip I/my', suggestion: 'Start with the verb' };

type Hit = WordingFlag & { key: string | null; always: boolean };

function hits(text: string, terms: Term[], always: boolean): Hit[] {
  const out: Hit[] = [];
  for (const t of terms) {
    for (const m of text.matchAll(t.re)) {
      out.push({ start: m.index, end: m.index + m[0].length, text: m[0], reason: t.reason, suggestion: t.suggestion, key: t.key, always });
    }
  }
  return out;
}

function patternHits(text: string, letter: boolean): Hit[] {
  const out: Hit[] = [];
  for (const p of letter ? PATTERNS : [...PATTERNS, FIRST_PERSON]) {
    for (const m of text.matchAll(p.re)) {
      if (p.skip?.(m[0])) continue;
      const lead = m[0].length - m[0].trimStart().length;
      const body = m[0].trim();
      out.push({ start: m.index + lead, end: m.index + lead + body.length, text: body, reason: p.reason, suggestion: p.suggestion, key: null, always: true });
    }
  }
  return out;
}

/** Keys of the repeated-tier words in a line (a word counts once per line). */
export function repeatedKeys(text: string): string[] {
  return [...new Set(hits(text, REPEATED, false).map((h) => h.key!))];
}

function finish(found: Hit[]): WordingFlag[] {
  // No overlapping marks; always-flag ones first, then by position; two per line at most.
  const kept: Hit[] = [];
  for (const h of [...found].sort((a, b) => Number(b.always) - Number(a.always) || a.start - b.start)) {
    if (kept.length >= 2) break;
    if (kept.some((k) => h.start < k.end && k.start < h.end)) continue;
    kept.push(h);
  }
  return kept.sort((a, b) => a.start - b.start).map(({ start, end, text, reason, suggestion }) => ({ start, end, text, reason, suggestion }));
}

/**
 * The wording in one line that reads as generated. `repeats` names the repeated-tier words
 * (by key) that come back elsewhere in its entry or on the page; without it they aren't flagged.
 */
export function wordingFlags(
  text: string,
  opts: { repeats?: ReadonlySet<string>; letter?: boolean; ignore?: (wording: string) => boolean } = {},
): WordingFlag[] {
  const again = hits(text, REPEATED, false)
    .filter((h) => opts.repeats?.has(h.key!))
    .map((h) => ({ ...h, reason: h.key && /[一-鿿]/.test(h.key) ? '重复出现' : 'Repeats in this entry', suggestion: h.suggestion }));
  const found = [...hits(text, ALWAYS, true), ...patternHits(text, opts.letter ?? false), ...again];
  // `ignore` drops hits before the two-per-line limit, so ignored wording can't use up both slots.
  return finish(opts.ignore ? found.filter((h) => !opts.ignore!(h.text)) : found);
}

/** Repeated-tier words that come back: twice in one group of lines, or three times in all. */
function repeatsIn(groups: string[][]): Map<number, Set<string>> {
  const total = new Map<string, number>();
  const per = groups.map((lines) => {
    const count = new Map<string, number>();
    for (const line of lines) for (const k of repeatedKeys(line)) count.set(k, (count.get(k) ?? 0) + 1);
    for (const [k, n] of count) total.set(k, (total.get(k) ?? 0) + n);
    return count;
  });
  return new Map(per.map((count, i) => [i, new Set([...count].filter(([k, n]) => n >= 2 || (total.get(k) ?? 0) >= 3).map(([k]) => k))]));
}

/** Flags for every line on the page, by bullet id (and by entry id for an entry's text line). */
export function docWordingFlags(doc: ResumeDoc): Map<string, WordingFlag[]> {
  const entries = doc.sections.filter((s) => !s.hidden).flatMap((s) => s.entries);
  const groups = entries.map((e) => [e.text, ...e.bullets.map((b) => b.text)].filter(Boolean));
  const repeats = repeatsIn(groups);
  const out = new Map<string, WordingFlag[]>();
  entries.forEach((e, i) => {
    const r = repeats.get(i)!;
    const add = (id: string, text: string) => {
      const flags = wordingFlags(text, { repeats: r });
      if (flags.length) out.set(id, flags);
    };
    if (e.text) add(e.id, e.text);
    for (const b of e.bullets) add(b.id, b.text);
  });
  return out;
}

/**
 * The wording a line the assistant wrote would newly put on the page: flags whose words the line
 * didn't already have (rewording the rest of a line isn't blocked by what the person wrote), and
 * repeated-tier words that would now come back in the entry (`entry`, the entry's other lines) or
 * the page (`page`, every other line).
 */
export function newWording(text: string, kept: string, context: { entry: string[]; page: string[]; letter?: boolean }): WordingFlag[] {
  const keptLower = kept.toLowerCase();
  const old = (wording: string) => keptLower.includes(wording.toLowerCase());
  const repeats = new Set<string>();
  const others = (lines: string[]) => lines.flatMap(repeatedKeys);
  const inEntry = others(context.entry);
  const inPage = others(context.page);
  for (const k of repeatedKeys(text)) {
    if (repeatedKeys(kept).includes(k)) continue;
    if (inEntry.includes(k) || inPage.filter((x) => x === k).length >= 2) repeats.add(k);
  }
  // Wording the line already had is dropped before the two-flag limit: otherwise two old flags
  // ("Responsible for", "various") fill both slots and hide a new "cutting-edge".
  return wordingFlags(text, { repeats, letter: context.letter, ignore: old });
}

// ——— The person's message is an instruction, not text for the page. ———

/** Words as tokens: Latin words and digits, and each Chinese character on its own. */
const tokens = (text: string) => text.toLowerCase().match(/[一-鿿]|[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];

// Words that make a run of the message an instruction or chat rather than a fact: "add that",
// "I also", "please", "you", "帮我加上"... A fact the person wrote in their own words ("built
// a Flask API for the library", "a cache that can serve requests", "编写数据处理脚本并改进报告流程")
// may be used as they wrote it, so ordinary words ("can", "make", "that") and single Chinese
// characters that also sit inside fact words (写 in 编写, 改 in 改进, 加 in 增加) don't count.
// Chinese asking wording is matched as whole phrases on the run's text.
// In a cover letter "I" and "my" are normal, so only the asking words count there.
const ASKING_WORDS = ['you', 'your', 'please', 'pls', 'add', 'adding', 'mention', "let's"];
const ASKING_PHRASES_ZH = ['帮我', '帮忙', '请帮', '请把', '请你', '麻烦', '你', '吧', '加上', '加入', '加一', '写上', '写进', '补上', '改成', '改为', '改一下'];
const ASKING_LETTER = new Set(ASKING_WORDS);
const ASKING = new Set([...ASKING_WORDS, 'i', "i'm", 'im', "i've", 'ive', 'my', 'me', 'we', 'our', 'too']);
const ASKING_ZH_FIRST_PERSON = ['我', '咱'];

// Wording the person quoted, or dictated after "to:" / "改成：", is theirs to use as given.
const QUOTED = /“[^”]*”|"[^"]*"|「[^」]*」|『[^』]*』|‘[^’]*’|(?:\bto|\bread|\bsay|改成|改为|写成|换成)\s*[:：][^\n]*/gi;

const RUN = 6;

/**
 * The part of the person's latest message a line copies word for word, when that part is an
 * instruction rather than a fact ("add that I also used Postgres indexes"); null when it doesn't.
 * Six tokens in a row (a Chinese character counts as one) with an instruction or first-person word
 * among them. Runs the line already had, and wording the person quoted, don't count.
 */
export function copiedRequest(text: string, request: string | undefined, kept: string, letter = false): string | null {
  const asking = letter ? ASKING_LETTER : ASKING;
  if (!request) return null;
  const said = tokens(request.replace(QUOTED, ' | '));
  if (said.length < RUN) return null;
  const line = ` ${tokens(text).join(' ')} `;
  const before = ` ${tokens(kept).join(' ')} `;
  let best: string[] | null = null;
  for (let start = 0; start + RUN <= said.length; start++) {
    let end = start + RUN;
    if (!line.includes(` ${said.slice(start, end).join(' ')} `)) continue;
    while (end < said.length && line.includes(` ${said.slice(start, end + 1).join(' ')} `)) end++;
    const run = said.slice(start, end);
    if (before.includes(` ${run.join(' ')} `)) continue;
    const zh = run.filter((t) => /[一-鿿]/.test(t)).join('');
    const zhAsking = ASKING_PHRASES_ZH.some((p) => zh.includes(p)) || (!letter && ASKING_ZH_FIRST_PERSON.some((p) => zh.includes(p)));
    if (!zhAsking && !run.some((t) => asking.has(t))) continue;
    if (!best || run.length > best.length) best = run;
  }
  if (!best) return null;
  return best.join(' ').replace(/(?<=[一-鿿]) (?=[一-鿿])/g, '');
}
