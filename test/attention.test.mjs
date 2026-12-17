// tidyItem: what the Needs list shows of a now.md line (no owner tag, no name, no markdown).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeItemIn, isMine, itemId, parseNow, tidyItem } from '../src/main/attention.js';

process.env.HQ_OWNER = 'Taylor';
const cases = [
  ['TAYLOR: Play submit click (Step 3, `code/docs/x.md`) once the screenshots land', 'Play submit click (Step 3, code/docs/x.md) once the screenshots land'],
  ['Claude, by 2026-11-26: Play screenshots 1080x1920 dark', 'Play screenshots 1080x1920 dark'],
  ['Taylor, Payment summary: Acme Builders paid', 'Payment summary: Acme Builders paid'],
  ['Post the two videos (Taylor 2026-11-08 "Post both"): captions', 'Post the two videos: captions'],
  ['Alex Rivera (Taylor\'s cousin, local rep, alex@example.com): packet sent', 'Alex Rivera: packet sent'],
  ['**6th listing live**: moissanite', '6th listing live: moissanite'],
  ['Cabinet dealer accounts (free, Taylor\'s go): being opened', 'Cabinet dealer accounts: being opened'],
  ['Taylorville calls: 3 to call back', 'Taylorville calls: 3 to call back'], // a name that only starts like an owner stays
  ['Landbank: 42 Example Street opened', 'Landbank: 42 Example Street opened'],
  ['Claude, in `code/`: `core/hq_new.py` strips a date', 'core/hq_new.py strips a date'],
  ['TAYLOR, yes given: buy it', 'Yes given: buy it'],
];
for (const [line, want] of cases) assert.equal(tidyItem(line), want, line);
for (const line of ['TAYLOR pastes its seed', 'Run it on Taylor\'s card']) assert.doesNotMatch(tidyItem(line), /taylor/i);

// His steps on the phone: his name first (after a date and time), or his name in capitals anywhere.
for (const line of ['Taylor, night 11-25: callback by Fri', 'TAYLOR: Black Friday yes/no', '**Taylor** review the stills', '07:12 **Pat answered** 4 of 5. TAYLOR: yes/no on the boot', 'Taylor/Jamie review: Higgsfield library']) assert.ok(isMine(line), line);
for (const line of ['Bids in build: quotes 12-02', 'Jamie covers estimates while Taylor is away', 'Claude, by 2026-11-26: screenshots']) assert.ok(!isMine(line), line);

// Closing an item from the phone: that line leaves now.md, a dated line opens log.md, nothing else changes.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-close-'));
const now = path.join(dir, 'now.md');
const log = path.join(dir, 'log.md');
const NOW = '# Room: now\n\nOpen items, newest first.\n- [ ] TAYLOR: call back (202) 555-0142 by Fri\n- [ ] Bids in build: quotes 12-02\n- 2026-11-24 07:12 **Pat answered**\n';
fs.writeFileSync(now, NOW);
fs.writeFileSync(log, '# Room: log\n\nOne line per change, newest first.\n\n- 2026-11-23 older entry -> x\n');
const [first, second] = parseNow(NOW);
assert.deepEqual(closeItemIn(now, log, itemId(second), new Date(2026, 10, 26, 9)), { ok: true, show: 'Bids in build: quotes 12-02' });
assert.equal(fs.readFileSync(now, 'utf8'), NOW.replace('- [ ] Bids in build: quotes 12-02\n', ''));
assert.equal(fs.readFileSync(log, 'utf8'), '# Room: log\n\nOne line per change, newest first.\n\n- 2026-11-26 Closed from the phone: Bids in build: quotes 12-02 -> now.md\n- 2026-11-23 older entry -> x\n');
assert.deepEqual(closeItemIn(now, log, itemId(second)), { ok: false, note: 'That item changed on the Mac: nothing was closed.' }, 'a second tap closes nothing');
fs.writeFileSync(now, NOW.replace('by Fri', 'by Sat'));
assert.equal(closeItemIn(now, log, itemId(first)).ok, false, 'a line edited since the phone read it stays');
fs.rmSync(log);
assert.equal(closeItemIn(now, log, itemId(parseNow(fs.readFileSync(now, 'utf8'))[0]), new Date(2026, 10, 26)).ok, true);
assert.match(fs.readFileSync(log, 'utf8'), /^# Log\n\n- 2026-11-26 Closed from the phone: Call back \(202\) 555-0142 by Sat -> now\.md$/, 'a room without log.md gets one');
assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.hq-tmp')));
fs.rmSync(dir, { recursive: true });
// The owner's name is configurable (config.js): another person's steps are theirs, not Taylor's.
process.env.HQ_OWNER = 'Sam';
assert.ok(isMine('Sam: sign the lease') && !isMine('Taylor: sign the lease'), 'HQ_OWNER names whose steps are whose');
assert.equal(tidyItem('Sam: sign the lease (Sam 2026-12-16)'), 'Sign the lease');
delete process.env.HQ_OWNER;
console.log(`attention: ${cases.length + 2} ok, phone items ok`);
