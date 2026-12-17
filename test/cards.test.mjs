// Plain node check of question cards: the shape the windows get (previews included) and what the model gets back
// for each way of answering: an option, Other (typed), Skip for now, Dismiss all. node test/cards.test.mjs
import assert from 'node:assert/strict';
import { answerCounts, questionsOf } from '../src/main/cards.js';
import { Engine } from '../src/main/engine.js';

const input = { questions: [
  { question: 'Approve the emails?', header: 'Emails', multiSelect: false, options: [{ label: 'Approve', description: 'Send as written', preview: 'Subject: hello\n\nBody' }, { label: 'Not yet', description: 'Hold' }] },
  { question: 'Which rooms?', multiSelect: true, options: [{ label: 'Nightlife' }, { label: 'Example Lab', preview: 'x'.repeat(9000) }] },
  { question: 'Anything else?', options: [{ label: 'No' }] },
] };

// The card keeps every option, its description and its preview (capped); options without one get none.
const qs = questionsOf(input);
assert.equal(qs.length, 3);
assert.deepEqual(qs[0].options[0], { label: 'Approve', description: 'Send as written', preview: 'Subject: hello\n\nBody' });
assert.equal('preview' in qs[0].options[1], false);
assert.equal(qs[1].options[1].preview.length, 8000);
assert.equal(qs[1].multiSelect, true);
assert.equal(qs[2].multiSelect, false);
assert.deepEqual(questionsOf({}), []);
assert.deepEqual(answerCounts({ a: 'skipped', b: 'Approve', c: 'my own words' }), { answered: 3, skipped: 1 });

// Through the engine: the card a window gets, then what the model receives for each kind of answer.
const events = [];
const engine = new Engine({ emit: (channel, payload) => events.push({ channel, payload }), notify: () => {}, isFocused: () => true, speak: () => {} });
engine.emitConv = () => {};
const conv = engine.conv('HQ-TEST-MARKER-cards', 'home', false, 'test');
const ask = () => {
  const done = engine.onPermission(conv, 'AskUserQuestion', input, {});
  const card = events.filter((e) => e.channel === 'card:new').at(-1).payload;
  return { done, card };
};

let { done, card } = ask();
assert.equal(card.kind, 'question');
assert.equal(card.questions[0].options[0].preview, 'Subject: hello\n\nBody', 'the preview reaches the window');
const answers = { 'Approve the emails?': 'skipped', 'Which rooms?': 'Nightlife, Example Lab', 'Anything else?': 'Send them after lunch' };
assert.equal(engine.answer({ cardId: card.cardId, decision: 'allow', answers }), true);
let result = await done;
assert.equal(result.behavior, 'allow', 'Skip for now is an answer, not a denial');
assert.deepEqual(result.updatedInput.answers, answers, 'skipped and Other reach the model as answers');
assert.deepEqual(result.updatedInput.questions, input.questions, 'the original questions go back untouched');

({ done, card } = ask());
engine.answer({ cardId: card.cardId, decision: 'deny' });
result = await done;
assert.equal(result.behavior, 'deny', 'Dismiss all still declines the whole card');
assert.equal(engine.answer({ cardId: card.cardId, decision: 'allow', answers }), false, 'a card is answered once');

// Full mode: a leftover Bash ask is allowed at once, no card; a question still shows one (2026-12-01).
conv.mode = 'full';
const before = events.filter((e) => e.channel === 'card:new').length;
result = await engine.onPermission(conv, 'Bash', { command: 'rm -f x/*.txt' }, {});
assert.equal(result.behavior, 'allow', 'full mode answers a Bash ask itself');
assert.equal(events.filter((e) => e.channel === 'card:new').length, before, 'and shows no card');
({ done, card } = ask());
assert.equal(card.kind, 'question', 'questions still reach him in full mode');
engine.answer({ cardId: card.cardId, decision: 'deny' });
await done;
conv.mode = 'default';
engine.onPermission(conv, 'Bash', { command: 'ls' }, {});
assert.equal(events.filter((e) => e.channel === 'card:new').at(-1).payload.kind, 'approval', 'Cards mode still asks');

console.log('cards ok');
