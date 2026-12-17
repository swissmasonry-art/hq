// Background tasks keep a chat's process alive, and their progress reaches the window. node test/tasks.test.mjs
import assert from 'node:assert/strict';
import { Engine } from '../src/main/engine.js';

const events = [];
const engine = new Engine({ emit: (channel, payload) => events.push({ channel, payload }), notify: () => {}, isFocused: () => true, speak: () => {} });
engine.emitConv = () => {};
const conv = engine.conv('HQ-TEST-MARKER-tasks', 'home', false, 'test');
const lastTasks = () => events.findLast((e) => e.channel === 'conv:tasks').payload.tasks;

// A workflow starts, reports progress, then the set changes: rows follow it, progress survives the set swap.
engine.onMessage(conv, { type: 'system', subtype: 'task_started', task_id: 'w1', description: 'nightlife-stadiums', task_type: 'local_workflow', workflow_name: 'nightlife' });
engine.onMessage(conv, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'w1', description: 'nightlife-stadiums', task_type: 'local_workflow' }, { task_id: 'x', description: 'watcher', task_type: 'monitor', ambient: true }] });
engine.onMessage(conv, { type: 'system', subtype: 'task_progress', task_id: 'w1', description: 'nightlife-stadiums', usage: { total_tokens: 10, tool_uses: 7, duration_ms: 5000 }, summary: 'Build phase' });
assert.equal(lastTasks().length, 1, 'ambient tasks are not activity');
assert.equal(lastTasks()[0].tools, 7);
assert.equal(lastTasks()[0].summary, 'Build phase');
engine.onMessage(conv, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'w1', description: 'nightlife-stadiums', task_type: 'local_workflow' }] });
assert.equal(lastTasks()[0].tools, 7, 'a set swap keeps the progress already seen');

// A foreground agent's task_started edge never joins the set: it would pin the process open forever.
engine.onMessage(conv, { type: 'system', subtype: 'task_started', task_id: 'fg', description: 'foreground agent', task_type: 'local_agent', is_backgrounded: false });
assert.deepEqual([...conv.tasks.keys()], ['w1'], 'only the background level counts');

// The idle timer never closes the process while a task runs; it closes once the last task is gone.
let closed = 0;
conv.q = { close: () => { closed += 1; } };
conv.input = { end: () => {} };
const realSetTimeout = globalThis.setTimeout;
const timers = [];
globalThis.setTimeout = (fn) => { timers.push(fn); return timers.length; };
engine.armIdle(conv);
timers.shift()();
assert.equal(closed, 0, 'no idle-close while a background task runs');
assert.equal(timers.length, 1, 'the idle clock is re-armed instead');
engine.onMessage(conv, { type: 'system', subtype: 'background_tasks_changed', tasks: [] });
assert.equal(lastTasks().length, 0);
timers.at(-1)();
assert.equal(closed, 1, 'idle-close once nothing runs');
globalThis.setTimeout = realSetTimeout;
clearTimeout(conv.idleTimer);
console.log('tasks.test: ok');
