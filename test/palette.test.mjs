import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fuzzyMatch, highlightMatch, paletteGroups } from '../src/renderer/palette.js';

test('fuzzy search finds subsequences and favors word starts and consecutive letters', () => {
  assert.deepEqual(fuzzyMatch('Acme Builders', 'abu').indices, [0, 5, 6]);
  assert.deepEqual(fuzzyMatch('Foobar Bar', 'bAr').indices, [7, 8, 9]);
  assert.ok(fuzzyMatch('Dexter', 'dex').score > fuzzyMatch('Daeax', 'dex').score);
  assert.equal(fuzzyMatch('Codex', 'xdo'), null);
});

test('highlights use the same character offsets as scoring', () => {
  assert.deepEqual(highlightMatch('☕️ 🧱 Masonry', fuzzyMatch('☕️ 🧱 Masonry', 'mas').indices), [
    { text: '☕️ 🧱 ', highlight: false },
    { text: 'Mas', highlight: true },
    { text: 'onry', highlight: false },
  ]);
  assert.deepEqual(highlightMatch('<a>', [1]), [
    { text: '<', highlight: false }, { text: 'a', highlight: true }, { text: '>', highlight: false },
  ]);
});

const row = (label, id = label) => ({ id, label });
const recent = Array.from({ length: 8 }, (_, i) => row(`Chat ${i}`));
const actions = [row('Chat overview'), row('New chat')];
const source = {
  recent, actions,
  chats: [row('Acme builders chat'), row('Chat notes')],
  rooms: [row('Chat room')],
  engines: [row('Chat engine')],
};

test('empty query shows at most six recent chats followed by actions', () => {
  assert.deepEqual(paletteGroups(source, '  '), [['Recent', recent.slice(0, 6)], ['Actions', actions]]);
  assert.deepEqual(paletteGroups({ ...source, recent: [] }, ''), [['Actions', actions]]);
});

test('query orders groups, ranks titles first and deduplicates body hits', () => {
  const bodyHit = row('Room notes');
  const titleHit = row('Chat');
  const groups = paletteGroups(source, 'chat', [bodyHit, source.chats[0], titleHit, bodyHit]);
  assert.deepEqual(groups.map(([group]) => group), ['Chats', 'Rooms', 'Engines', 'Actions']);
  assert.deepEqual(groups[0][1].map(({ label }) => label), ['Chat', 'Chat notes', 'Acme builders chat', 'Room notes']);
  assert.equal(groups[0][1][3].indices, undefined);
  assert.deepEqual(paletteGroups(source, 'zzz'), []);
});
