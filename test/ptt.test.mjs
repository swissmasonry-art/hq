// Plain node check of push-to-talk in HQ: the tool's arguments, the note parser, how a take ends, the corrections.
// node test/ptt.test.mjs
import assert from 'node:assert/strict';
import { applyCorrections, parseCorrections, pttArgs, readNote, takeResult } from '../src/main/ptt.js';

// A take ends only when he stops it: no time limit, no 12 s stop, the recogniser and the device restart.
const args = pttArgs('/tmp/stop');
const flag = (name) => args[args.indexOf(name) + 1];
assert.equal(flag('--stop-file'), '/tmp/stop');
assert.equal(flag('--max-seconds'), '0', 'no time limit');
assert.equal(flag('--no-speech-seconds'), '0', 'no stop for a quiet start');
assert.equal(flag('--silence-seconds'), '0', 'a pause never ends a take');
for (const f of ['--until-stop', '--chunk-grace', '--tail-fallback', '--cloud']) assert.ok(args.includes(f), f);
assert.ok(flag('--vocab').endsWith('mods/push-to-talk/vocab.txt'));
assert.ok(!args.includes('600') && !args.includes('300'), 'no leftover cap');

// Notes become numbers for hq.log; anything else leaves the stats alone.
let stats = {};
for (const note of ['whisper 12.5 s per 30 s window at load1 44.0', 'whisper chunks 4/5', 'whisper-cli took over 11 s; kept Apple\'s text', 'recogniser restarted', 'recogniser restarted', 'input device changed; listening again', 'whisper missed the open tail; kept Apple\'s text from 80 s', 'something else entirely']) stats = readNote(stats, note);
assert.deepEqual(stats, { perWindow: 12.5, load1: 44, kept: 4, sent: 5, timeouts: 1, restarts: 2, deviceChanges: 1, tailFallback: true });
assert.deepEqual(readNote({}, "sf-ondevice+context+lm gives no word times; kept Apple's whole text"), { fellBack: true });
// The cloud pass and the microphone: counts and the sample rate, never the device name.
stats = {};
for (const note of ['input 48000 Hz, MacBook Pro Microphone', 'cloud over 5 s; whisper reads the chunk', 'cloud chunks 3/4', 'input device changed; listening again', 'input 16000 Hz, AirPods Pro']) stats = readNote(stats, note);
assert.deepEqual(stats, { inputHz: 16000, cloudFails: 1, cloudRead: 3, cloudSent: 4, deviceChanges: 1 });

// How a take ends.
const rules = parseCorrections('Rosa => Rose\nacme builders => Acme Builders\n');
const base = { partial: '', final: null, error: '', reason: '', cancelled: false };
assert.deepEqual(takeResult({ ...base, final: 'ask rosa about acme builders', reason: 'stop' }, 0, rules), { phase: 'done', text: 'ask Rose about Acme Builders', reason: 'stop' });
assert.deepEqual(takeResult({ ...base, cancelled: true, final: 'x' }, null, rules), { phase: 'done', text: '', cancelled: true });
// The tool died after hearing words: the live words come back, marked failed, so the window puts them in the field.
assert.deepEqual(takeResult({ ...base, partial: 'tell rosa the plan', error: '' }, 1, rules), { phase: 'done', text: 'tell Rose the plan', reason: 'failed' });
assert.equal(takeResult({ ...base, error: 'could not start audio engine' }, 7, rules).phase, 'failed');
assert.match(takeResult({ ...base, error: 'microphone not allowed for this terminal' }, 3, rules).note, /Privacy & Security/);
assert.match(takeResult({ ...base, error: 'speech recognition not allowed for this terminal' }, 2, rules).note, /Speech Recognition/);

// The shipped corrections: whole words only, ordinary words untouched.
const shipped = parseCorrections('Rosa => Rose\nH Q => HQ\nnight life => Nightlife\nnightlyfe => Nightlife');
assert.equal(applyCorrections('Rosa, we need a doctor', shipped), 'Rose, we need a doctor');
assert.equal(applyCorrections('Rosalind and Rosamund stay', shipped), 'Rosalind and Rosamund stay');
assert.equal(applyCorrections('the night life emails and the nightlyfe site', shipped), 'the Nightlife emails and the Nightlife site');
assert.equal(applyCorrections('open H Q now', shipped), 'open HQ now');
assert.equal(applyCorrections('a rose garden', shipped), 'a rose garden');

// A sample vocabulary with one annotated entry.
const vocab = 'Rose\nHQ\nNightlife\nemails\nAcme Builders\nExample Jewelry\nExample Lab\nExample Properties\nTrading\nInvoicing | invoices'.split('\n').map((line) => line.split('|')[0].trim());
for (const term of ['Rose', 'HQ', 'Nightlife', 'emails', 'Acme Builders', 'Example Jewelry', 'Example Lab', 'Example Properties', 'Trading', 'Invoicing']) assert.ok(vocab.includes(term), term);

console.log('ptt ok');
