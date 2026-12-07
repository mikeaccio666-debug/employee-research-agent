import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptySpec } from '@/lib/portrait/spec';
import { groundsFor, runResumeTool, stateBlock, type ToolContext } from '@/lib/resume/agent';
import { copiedRequest, docWordingFlags, wordingFlags } from '@/lib/resume/wording';
import { defaultStyle, emptyLetter, exampleDoc, type ResumeDoc } from '@/lib/resume/doc';

// Rewrite quality for the résumé assistant: the person's message is an instruction, not words to
// paste; numbers nobody gave (spelled out or as placeholders) stay off the page; and wording that
// reads as generated is flagged on the page and refused when the assistant writes it.
// All résumé text here is made up.

const experience = (doc: ResumeDoc) => doc.sections.find((s) => s.kind === 'experience')!;
const ctx = (said: string[] = [], doc: ResumeDoc = exampleDoc()): ToolContext => ({
  doc,
  style: defaultStyle(),
  letter: emptyLetter(),
  grounds: groundsFor(doc, emptySpec(), said, []),
  request: said.at(-1),
});
const call = (c: ToolContext, name: string, args: unknown) => runResumeTool(name, JSON.stringify(args), c);
const firstBullet = (c: ToolContext) => experience(c.doc).entries[0]!.bullets[0]!;

/** The example résumé with the experience entry's bullets replaced. */
function withBullets(texts: string[]): ResumeDoc {
  const doc = exampleDoc();
  return {
    ...doc,
    sections: doc.sections.map((s) =>
      s.kind === 'experience' ? { ...s, entries: s.entries.map((e, i) => (i === 0 ? { ...e, bullets: texts.map((text, j) => ({ id: `blt_test000${j}`, text })) } : e)) } : s,
    ),
  };
}

describe('wording that reads as generated', () => {
  it('flags always-flag words and patterns with where, why and what to try', () => {
    const text = 'Successfully built a cutting-edge pipeline for various teams — fast.';
    const flags = wordingFlags(text);
    assert.ok(flags.length >= 1 && flags.length <= 2, 'at most two per line');
    for (const f of flags) {
      assert.equal(text.slice(f.start, f.end), f.text);
      assert.ok(f.reason.length > 0 && f.reason.length <= 40, f.reason);
      assert.ok(f.suggestion.length > 0);
    }
    assert.equal(flags[0]!.text.toLowerCase(), 'successfully');
    assert.ok(wordingFlags('Responsible for the weekly report.').some((f) => f.text === 'Responsible for'));
    assert.ok(wordingFlags('Helped with onboarding docs.').some((f) => /helped/i.test(f.text)));
    assert.ok(wordingFlags('Utilized SQL to check data.').some((f) => /use/.test(f.suggestion)));
    assert.ok(wordingFlags('Ran the survey, not only on time but also under budget.').some((f) => /not only/i.test(f.text)));
    assert.ok(wordingFlags('Wrote the guide — then taught it.').some((f) => f.text === '—'));
    assert.ok(wordingFlags('Rebuilt the export, resulting in happier users.').some((f) => /resulting in/i.test(f.text)));
  });

  it('leaves plain lines alone, and a tacked-on result that states a number', () => {
    assert.deepEqual(wordingFlags('Built and checked weekly metrics from event data for three product teams.'), []);
    assert.deepEqual(wordingFlags('Rebuilt the export, resulting in a 30% drop in support tickets.'), []);
    // One strong verb on its own is fine; the research says only repetition is a signal.
    assert.deepEqual(wordingFlags('Spearheaded the move to a shared data dictionary.'), []);
  });

  it('flags Chinese tells: always-flag at once, the others only when repeated', () => {
    assert.ok(wordingFlags('通过数据看板赋能业务团队。').some((f) => f.text === '赋能'));
    assert.ok(wordingFlags('值得注意的是，报表延迟下降了。').some((f) => f.text === '值得注意的是'));
    assert.ok(wordingFlags('不仅完成了迁移，更整理了文档。').some((f) => f.text.startsWith('不仅')));
    assert.deepEqual(wordingFlags('助力销售团队按周复盘。'), []);
    const doc = withBullets(['助力销售团队按周复盘。', '助力客服整理工单。']);
    const flags = docWordingFlags(doc);
    assert.ok(flags.get('blt_test0000')?.some((f) => f.text === '助力'));
    assert.ok(flags.get('blt_test0001')?.some((f) => f.text === '助力'));
  });

  it('flags a strong verb once it repeats within an entry', () => {
    const doc = withBullets(['Streamlined the intake form.', 'Streamlined the weekly report.', 'Wrote the onboarding guide.']);
    const flags = docWordingFlags(doc);
    assert.ok(flags.get('blt_test0000')?.some((f) => /repeat/i.test(f.reason)));
    assert.ok(!flags.has('blt_test0002'));
  });

  it('shows the assistant which lines read as generated', () => {
    const doc = withBullets(['Responsible for various dashboards.', 'Wrote the onboarding guide.']);
    const block = stateBlock(doc, defaultStyle(), emptyLetter(), { name: 'Default', target: '', fit: { onePage: true, overflowLines: null, size: 10.5 } });
    const at = block.indexOf('[blt_test0000]');
    const next = block.indexOf('[blt_test0001]');
    assert.ok(at >= 0 && next > at);
    assert.match(block.slice(at, next), /reads as generated/i);
    assert.match(block.slice(at, next), /Responsible for/);
    assert.doesNotMatch(block.slice(next), /reads as generated/i);
  });
});

describe('the assistant’s rewrites', () => {
  const request = 'can you add that I also used Postgres indexes to speed up the slow queries';

  it('refuses a line that pastes the person’s message, and takes the fact written as a résumé line', () => {
    const c = ctx([request]);
    const id = firstBullet(c).id;
    const pasted = call(c, 'rewrite', { id, field: 'text', text: 'Built weekly metrics for three product teams, add that I also used Postgres indexes to speed up the slow queries.' });
    assert.match(pasted.output, /^Not done: .*word for word/);
    assert.equal(pasted.doc, c.doc);
    const written = call(c, 'rewrite', { id, field: 'text', text: 'Built weekly metrics for three product teams; added Postgres indexes to speed up the slow queries.' });
    assert.match(written.output, /^Done/);
  });

  it('refuses a pasted Chinese request', () => {
    const c = ctx(['帮我加上我也用了 Redis 做缓存']);
    const id = firstBullet(c).id;
    const pasted = call(c, 'rewrite', { id, field: 'text', text: 'Built weekly metrics for three product teams, 帮我加上我也用了 Redis 做缓存.' });
    assert.match(pasted.output, /^Not done: .*word for word/);
  });

  it('takes a fact the person wrote plainly, even with everyday words or Chinese verbs in it', () => {
    // 写 in 编写 and 改 in 改进 are part of the fact; "that can" is not asking anything.
    assert.equal(copiedRequest('负责报表：编写数据处理脚本并改进报告流程。', '编写数据处理脚本并改进报告流程', ''), null);
    assert.equal(copiedRequest('Built a cache that can serve requests without hitting Postgres.', 'I built a cache that can serve requests without hitting Postgres', ''), null);
    assert.notEqual(copiedRequest('负责报表，帮我加上编写数据处理脚本。', '帮我加上编写数据处理脚本', ''), null);
  });

  it('uses wording the person quoted or dictated as given', () => {
    const c = ctx(['Change the first bullet to: "Built weekly metrics in SQL for three product teams and checked them by hand"']);
    const out = call(c, 'rewrite', { id: firstBullet(c).id, field: 'text', text: 'Built weekly metrics in SQL for three product teams and checked them by hand.' });
    assert.match(out.output, /^Done/);
  });

  it('refuses numbers nobody gave when spelled out or left as a placeholder', () => {
    const c = ctx();
    const id = firstBullet(c).id;
    assert.match(call(c, 'rewrite', { id, field: 'text', text: 'Built weekly metrics for three product teams, cutting reporting time by forty percent.' }).output, /^Not done: 40/);
    assert.match(call(c, 'rewrite', { id, field: 'text', text: 'Built weekly metrics for three product teams, cutting reporting time by X%.' }).output, /^Not done: .*placeholder/);
    assert.match(call(c, 'rewrite', { id, field: 'text', text: 'Built weekly metrics for [number] product teams.' }).output, /^Not done: .*placeholder/);
    const told = ctx(['it cut reporting time by about forty percent']);
    assert.match(call(told, 'rewrite', { id: firstBullet(told).id, field: 'text', text: 'Built weekly metrics for three product teams, cutting reporting time about 40%.' }).output, /^Done/);
  });

  it('refuses wording that reads as generated, unless the line already had it', () => {
    const c = ctx();
    const id = firstBullet(c).id;
    const bad = call(c, 'rewrite', { id, field: 'text', text: 'Successfully built cutting-edge weekly metrics for three product teams.' });
    assert.match(bad.output, /^Not done: .*(successfully|cutting-edge)/i);
    assert.match(bad.output, /try/i);
    assert.match(call(c, 'rewrite', { id, field: 'text', text: 'Built weekly metrics for three product teams — checked by hand.' }).output, /^Not done/);
    // Rewording other parts of a line that already says it isn't blocked by it.
    const had = ctx([], withBullets(['Responsible for weekly metrics for three product teams.']));
    assert.match(call(had, 'rewrite', { id: 'blt_test0000', field: 'text', text: 'Responsible for weekly metrics and their checks for three product teams.' }).output, /^Done/);
    // Two old flags don't use up both slots and let new generated wording through.
    const two = ctx([], withBullets(['Responsible for various dashboards.']));
    assert.match(call(two, 'rewrite', { id: 'blt_test0000', field: 'text', text: 'Responsible for various cutting-edge dashboards.' }).output, /^Not done: .*cutting-edge/i);
  });

  it('lets a cover letter say I, and still refuses hype in it', () => {
    const letter = (paragraphs: string[]) => ({ date: '', to: 'Hiring team, Acme Corp', greeting: 'Dear hiring team,', paragraphs, closing: 'Sincerely,' });
    const c = ctx(['write a letter saying I want to join Acme because I like untangling messy data']);
    assert.match(call(c, 'write_letter', letter(['I want to join Acme because I like untangling messy data.'])).output, /^Done/);
    assert.match(call(c, 'write_letter', letter(['I would bring cutting-edge analysis to Acme.'])).output, /^Not done: .*cutting-edge/);
  });

  it('refuses a strong verb a second time in the same entry', () => {
    const c = ctx([], withBullets(['Streamlined the intake form.', 'Wrote the onboarding guide.']));
    const out = call(c, 'rewrite', { id: 'blt_test0001', field: 'text', text: 'Streamlined the onboarding guide.' });
    assert.match(out.output, /^Not done: .*streamlined/i);
    assert.match(call(c, 'rewrite', { id: 'blt_test0001', field: 'text', text: 'Rewrote the onboarding guide.' }).output, /^Done/);
  });
});
