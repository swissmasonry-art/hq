import { addMascotActs } from './mascot-acts.js';
import { PERPLEXITY_SPRITES } from './perplexity-sprite.js';
import { LOCAL_SPRITES } from './local-sprite.js';
import { codexStudentSprites } from './codex-student-sprite.js';

export const SPRITES = {
  ...PERPLEXITY_SPRITES,
  ...LOCAL_SPRITES,
  // Claude's engine is Clawd, Claude Code's little guy (2026-12-11): m-claude is his idle; clawd-* are what he does
  // while Claude works (clawd.js walks him between them). Drawn by scratch gen.py: body 12x8, eyes, side arms, four legs.
  'm-claude': { fps: 3, palette: {'a':  '#d97757',  'b':  '#c4664a',  'c':  '#9c4a2f',  'd':  '#1a0e0a'}, frames: [
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '................'],
  ] },
  'clawd-walk': { fps: 6, palette: {'a':  '#d97757',  'b':  '#c4664a',  'c':  '#9c4a2f',  'd':  '#1a0e0a'}, frames: [
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', 'aaaaaaaaaaaaaa..', 'aaaadaaaaaadaa..', '..aadaaaaaadaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaaaa', '..bbbbbbbbbbbbaa', '...c.c....c.c...', '...c......c.....', '................'],
    ['................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c......c.....', '................', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaaaa', '..aadaaaaaadaaaa', '..aadaaaaaadaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', 'aaaaaaaaaaaaaa..', 'aabbbbbbbbbbbb..', '...c.c....c.c...', '.....c......c...', '................'],
    ['................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '.....c......c...', '................', '................'],
  ] },
  'clawd-type': { fps: 8, palette: {'a':  '#d97757',  'b':  '#c4664a',  'd':  '#1a0e0a',  'e':  '#3b3f47',  'f':  '#22252b',  'g':  '#ffd27a'}, frames: [
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', 'aaaadaaaaaadaa..', 'aaaeeeeeeeeeea..', '..aeeeeeeeeeeaaa', '..beeeeegeeeebaa', '...eeeeeeeeee...', '..ffffffffffff..', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaaaa', '..aeeeeeeeeeeaaa', 'aaaeeeeeeeeeea..', 'aabeeeeegeeeeb..', '...eeeeeeeeee...', '..ffffffffffff..', '................'],
  ] },
  'clawd-jump': { fps: 5, palette: {'a':  '#d97757',  'b':  '#c4664a',  'c':  '#9c4a2f',  'd':  '#1a0e0a'}, frames: [
    ['................', '................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', 'aaaaaaaaaaaaaaaa', 'aabbbbbbbbbbbbaa', '...c.c....c.c...', '................'],
    ['................', 'aa............aa', 'aaaaaaaaaaaaaaaa', '.aaaaaaaaaaaaaa.', '..aadaaaaaadaa..', '..adadaaaadada..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '................', '................', '................', '................', '................'],
    ['aa............aa', 'aaaaaaaaaaaaaaaa', '.aaaaaaaaaaaaaa.', '..aadaaaaaadaa..', '..adadaaaadada..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '................', '................', '................', '................', '................', '................'],
    ['................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................', '................'],
  ] },
  'clawd-wave': { fps: 4, palette: {'a':  '#d97757',  'b':  '#c4664a',  'c':  '#9c4a2f',  'd':  '#1a0e0a'}, frames: [
    ['................', '................', '................', '................', '..............aa', '..aaaaaaaaaaaaaa', '..aaaaaaaaaaaaa.', '..aadaaaaaadaa..', '..adadaaaadada..', 'aaaaaaaaaaaaaa..', 'aaaaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaaaa', '..aadaaaaaadaaaa', '..adadaaaadada..', 'aaaaaaaaaaaaaa..', 'aaaaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
  ] },
  'clawd-look': { fps: 2, palette: {'a':  '#d97757',  'b':  '#c4664a',  'c':  '#9c4a2f',  'd':  '#1a0e0a'}, frames: [
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..adaaaaaadaaa..', '..adaaaaaadaaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaadaaaaaada..', '..aaadaaaaaada..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
  ] },
  'clawd-think': { fps: 3, palette: {'a':  '#d97757',  'b':  '#c4664a',  'c':  '#9c4a2f',  'd':  '#1a0e0a',  'g':  '#ffd27a'}, frames: [
    ['................', '................', '..........g.....', '................', '................', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', '..aaaaaaaaaaaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '............g...', '..........g.....', '................', '................', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', '..aaaaaaaaaaaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['..............g.', '............g...', '..........g.....', '................', '................', '..aaaaaaaaaaaa..', '..aadaaaaaadaa..', '..aadaaaaaadaa..', '..aaaaaaaaaaaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
  ] },
  'clawd-cheer': { fps: 4, palette: {'a':  '#d97757',  'b':  '#c4664a',  'c':  '#9c4a2f',  'd':  '#1a0e0a',  'g':  '#ffd27a'}, frames: [
    ['..g..........g..', '................', '................', '................', 'aa............aa', 'aaaaaaaaaaaaaaaa', '.aaaaaaaaaaaaaa.', '..aadaaaaaadaa..', '..adadaaaadada.g', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['................', '.g..............', '..............g.', '................', '..aaaaaaaaaaaa..', 'aaaaaaaaaaaaaaaa', 'aaaadaaaaaadaaaa', '..adadaaaadada..', '..aaaaaaaaaaaa..', 'g.aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................', '................'],
  ] },

  'home': { fps: 3, palette: { a: '#c17b48', b: '#fff4be', c: '#77402b', d: '#c7954c', e: '#ffd269', f: '#663d32' }, frames: [
    ['................', '................', '..........cc....', '.......c..ca....',
     '......cac.ca....', '.....caabcac....', '....caababbc....', '...caabaaaabc...',
     '..ccaaaaaaaaacc.', '...ccccccccccc..', '....affafffa....', '....aeeafffa....',
     '....aeeafffa....', '....aaaaaaaa....', '...ccccccccccc..', '................'],
    ['................', '................', '..........cc....', '.......c..ca....',
     '......cac.ca....', '.....caabcac....', '....caababbc....', '...caabaaaabc...',
     '..ccaaaaaaaaacc.', '...ccccccccccc..', '....affafffa....', '....addafffa....',
     '....addafffa....', '....aaaaaaaa....', '...ccccccccccc..', '................'],
    ['................', '................', '..........cc....', '.......c..ca....',
     '......cac.ca....', '.....caabcac....', '....caababbc....', '...caabaaaabc...',
     '..ccaaaaaaaaacc.', '...ccccccccccc..', '....affafffa....', '....abeafffa....',
     '....aeeafffa....', '....aaaaaaaa....', '...ccccccccccc..', '................'],
  ] },

  'construction': { fps: 3, palette: { a: '#c0392b', b: '#e96d51', c: '#86362c', d: '#e8d5c4' }, frames: [
    ['................', '......dddd......', '......baac......', '......caac......',
     '................', '................', '..dddd....ddddd.', '..baac....baaac.',
     '..caac....caaac.', '..ddddddddddddd.', '..bcdbaaacdbaac.', '..acdcaacdcaaac.',
     '..ddddddddddddd.', '..baaacdbaaadbc.', '..caaadcaacdac..', '................'],
    ['................', '................', '................', '......dddd......',
     '......baac......', '......caac......', '..dddd....ddddd.', '..baac....baaac.',
     '..caac....caaac.', '..ddddddddddddd.', '..bcdbaaacdbaac.', '..acdcaacdcaaac.',
     '..ddddddddddddd.', '..baaacdbaaadbc.', '..caaadcaacdac..', '................'],
    ['................', '................', '................', '................',
     '................', '................', '..ddddddddddddd.', '..baacbaacbaaac.',
     '..caaccaaccaaac.', '..ddddddddddddd.', '..bcdbaaacdbaac.', '..acdcaacdcaaac.',
     '..ddddddddddddd.', '..baaacdbaaadbc.', '..caaadcaacdac..', '................'],
  ] },

  'jewelry': { fps: 3, palette: { a: '#c8cdd4', b: '#fff5db', c: '#69737e', d: '#d4af37', e: '#8c5967', f: '#f6d979' }, frames: [
    ['................', '................', '................', '................',
     '................', '....cccccccc....', '...cbbaaaaaac...', '...caaaaaaaac...',
     '....cccccccc....', '....deeeeeed....', '...defffeeed....', '...defbbfeed....',
     '...deffffeed....', '....dddddddd....', '................', '................'],
    ['................', '................', '................', '............b...',
     '...........bbb..', '....ccccccccb...', '...cbbfffaaac...', '...caaaaafffc...',
     '....cccccccc....', '....deeeeeed....', '...defffeeed....', '...defbbfeed....',
     '...deffffeed....', '....dddddddd....', '................', '................'],
    ['................', '................', '.....b..........', '....bbb.........',
     '.....b..........', '....cccccccc....', '...cffdddfffc...', '...cfffdddddc...',
     '....cccccccc....', '....deeeeeed....', '...defffeeed....', '...defbbfeed....',
     '...deffffeed....', '....dddddddd....', '................', '................'],
  ] },

  'lab': { fps: 4, palette: { a: '#5ec8e5', b: '#d9f8ff', c: '#74a3ba', d: '#2288ab', e: '#426279' }, frames: [
    ['................', '................', '.....bbbbbb.....', '.....caaaae.....',
     '......baae......', '......baae......', '......baae......', '.....baaaae.....',
     '.....baaaae.....', '....bcddcce.....', '...bcaabddce....', '...baaaaadce....',
     '..bcaddaaacee...', '..bbaaaaaacde...', '...eeeeeeeee....', '................'],
    ['................', '................', '.....bbbbbb.....', '.....caaaae.....',
     '......baae......', '......baae......', '......baae......', '.....baaaae.....',
     '.....babaae.....', '....bcbbcce.....', '...bcaaadbce....', '...baaaaaace....',
     '..bcaaaaaacee...', '..bbaaaaaacde...', '...eeeeeeeee....', '................'],
    ['................', '................', '.....bbbbbb.....', '.....caaaae.....',
     '......baae......', '......bdae......', '......bbae......', '.....baabae.....',
     '.....baaaae.....', '....bcddcce.....', '...bcaaaddce....', '...baaaaaace....',
     '..bcaaaaaacee...', '..bbaaaaaacde...', '...eeeeeeeee....', '................'],
  ] },

  'agency': { fps: 3, palette: { a: '#9b7bff', b: '#d8c9ff', c: '#574093', d: '#fff5ff' }, frames: [
    ['................', '................', '................', '....cccccccc....',
     '...cbbbbbbbbcc..', '..cbaaaaaaaaaac.', '..cbaaaaaaaaaac.', '..caddaaaaaaaac.',
     '..caddaaaaaaaac.', '..ccaaaaaaaaacc.', '...ccaaaaaaacc..', '....caacccccc...',
     '....cac.........', '....cc..........', '................', '................'],
    ['................', '................', '................', '....cccccccc....',
     '...cbbbbbbbbcc..', '..cbaaaaaaaaaac.', '..cbaaaaaaaaaac.', '..caddaddaaaaac.',
     '..caddaddaaaaac.', '..ccaaaaaaaaacc.', '...ccaaaaaaacc..', '....caacccccc...',
     '....cac.........', '....cc..........', '................', '................'],
    ['................', '................', '................', '....cccccccc....',
     '...cbbbbbbbbcc..', '..cbaaaaaaaaaac.', '..cbaaaaaaaaaac.', '..caddaddaddaac.',
     '..caddaddaddaac.', '..ccaaaaaaaaacc.', '...ccaaaaaaacc..', '....caacccccc...',
     '....cac.........', '....cc..........', '................', '................'],
  ] },

  'nightlife': { fps: 4, palette: { a: '#f1dbe8', b: '#ffacd3', c: '#94657f', d: '#ff5fa2', e: '#ffe7f2', f: '#a8d36a' }, frames: [
    ['................', '................', '...........ffa..', '..........adffa.',
     '..aaaaaaaaaaaaa.', '..abbdddddddbac.', '...abddddddbac..', '....addedddac...',
     '.....aebddac....', '......addac.....', '.......abc......', '.......abc......',
     '.......abc......', '.....aabbbcc....', '....ccccccccc...', '................'],
    ['................', '................', '...........ffa..', '..........adffa.',
     '..aaaaaaaaaaaaa.', '..abbdddddddbac.', '...abdeddddbac..', '....adddeddac...',
     '.....adbddac....', '......addac.....', '.......abc......', '.......abc......',
     '.......abc......', '.....aabbbcc....', '....ccccccccc...', '................'],
    ['................', '................', '...........ffa..', '......e...adffa.',
     '..aaabaaaaaaaaa.', '..abbdddedddbac.', '...abddddddbac..', '....addddddac...',
     '.....addddac....', '......addac.....', '.......abc......', '.......abc......',
     '.......abc......', '.....aabbbcc....', '....ccccccccc...', '................'],
  ] },

  'supply': { fps: 3, palette: { a: '#b8c2ce', b: '#f39c12', c: '#ffd879', d: '#875116', e: '#546173', f: '#748398' }, frames: [
    ['................', '.....aaaaaaaa...', '.....bfefefaa...', '......e....ee...',
     '.....fa....fe...', '.....aff...ee...', '......aa...fe...', '...cbbbbbcdee...',
     '...cbaeabcdfe...', '...cbaaeacdee...', '...cbbeabcdfe...', '...cdddddddee...',
     '...........fe...', '...........ee...', '..........eeee..', '................'],
    ['................', '.....aaaaaaaa...', '.....bfefefaa...', '......e....ee...',
     '......e....fe...', '.....fa....ee...', '.....aff...fe...', '......aa...ee...',
     '...cbbbbbcdfe...', '...cbaeabcdee...', '...cbaaeacdfe...', '...cbbeabcdee...',
     '...cdddddddfe...', '...........ee...', '..........eeee..', '................'],
    ['................', '.....aaaaaaaa...', '.....bfefefaa...', '......e....ee...',
     '......e....fe...', '......e....ee...', '.....fa....fe...', '.....aff...ee...',
     '......aa...fe...', '...cbbbbbcdee...', '...cbaeabcdfe...', '...cbaaeacdee...',
     '...cbbeabcdfe...', '...cdddddddee...', '..........eeee..', '................'],
  ] },

  'brokerage': { fps: 4, palette: { a: '#cd7f32', b: '#f5c285', c: '#75482f', d: '#ffe0a3' }, frames: [
    ['................', '................', '.......bb.......', '.......ba.......',
     '...baaaaadaaaa..', '...c...ac....c..', '...b...ac....b..', '..c.c..ac...c.c.',
     '..baa..ac...baa.', '..ccc..ac...ccc.', '.......ac.......', '.......ac.......',
     '......bbac......', '.....baaaac.....', '....cccccccc....', '................'],
    ['................', '................', '.......bb.......', '.......ba..baa..',
     '.......baaa.cc..', '....baada..c.c..', '...baa.ac..baa..', '...c...ac..ccc..',
     '...b...ac.......', '..c.c..ac.......', '..baa..ac.......', '..ccc..ac.......',
     '......bbac......', '.....baaaac.....', '....cccccccc....', '................'],
    ['................', '................', '.......bb.......', '..baa..ba.......',
     '..cc.aaab.......', '..c.c..adbaa....', '..baa..ac..baa..', '..ccc..ac....c..',
     '.......ac....b..', '.......ac...c.c.', '.......ac...baa.', '.......ac...ccc.',
     '......bbac......', '.....baaaac.....', '....cccccccc....', '................'],
  ] },

  'real-estate': { fps: 3, palette: { a: '#2ecc71', b: '#abf3bc', c: '#236847', d: '#ffd486', e: '#728b73', f: '#452f2c' }, frames: [
    ['................', '................', '................', '.......c........',
     '......cac.......', '.....cabac......', '....caabaac.....', '...caabaaaac....',
     '..ccaaaaaaaaacc.', '...ccccccccccc..', '....eeeeeeee....', '....ebbdaaaa....',
     '....ebbdaaba....', '....eeedaaaa....', '...ccccccccccc..', '................'],
    ['................', '................', '................', '.......c........',
     '......cac.......', '.....cabac......', '....caabaac.....', '...caabaaaac....',
     '..ccaaaaaaaaacc.', '...ccccccccccc..', '....eeeeaaff....', '....ebbdabff....',
     '....ebbdaaff....', '....eeedcaff....', '...ccccccccccc..', '................'],
    ['................', '................', '................', '.......c........',
     '......cac.......', '.....cabac......', '....caabaac.....', '...caabaaaac....',
     '..ccaaaaaaaaacc.', '...ccccccccccc..', '....eeeeeeee....', '....ebbdffde....',
     '....ebbdffde....', '....eeedffde....', '...ccccccccccc..', '................'],
  ] },

  'trading': { fps: 5, palette: { a: '#22c55e', b: '#ef4444', c: '#caffdc', d: '#566078', e: '#96263c', f: '#252c3a' }, frames: [
    ['................', '................', '..d.............', '..d.............',
     '..d..........aa.', '..d.....f....aa.', '..d.fffff...aa..', '..d....a...aa...',
     '..d...aabeaa....', '..d..aa.bee.....', '..d.cc..bbe.....', '..dccc.......ff.',
     '..dac...........', '..ddddddddddddd.', '..fffffffffffff.', '................'],
    ['................', '................', '..d.............', '..d.............',
     '..d..........aa.', '..d.....f....aa.', '..d.fffff...aa..', '..d...cc...aa...',
     '..d..cccbeaa....', '..d..ac.bee.....', '..d.aa..bbe.....', '..daa........ff.',
     '..da............', '..ddddddddddddd.', '..fffffffffffff.', '................'],
    ['................', '................', '..d.............', '..d.............',
     '..d..........aa.', '..d.....f....aa.', '..d.fffff...aa..', '..d....a...aa...',
     '..d...aabeaa....', '..d..aa.bce.....', '..d.aa..ccc.....', '..daa....c...ff.',
     '..da............', '..ddddddddddddd.', '..fffffffffffff.', '................'],
    ['................', '................', '..d.............', '..d..........c..',
     '..d.........ccc.', '..d.....f....ca.', '..d.fffff...aa..', '..d....a...aa...',
     '..d...aabeaa....', '..d..aa.bee.....', '..d.aa..bbe.....', '..daa........ff.',
     '..da............', '..ddddddddddddd.', '..fffffffffffff.', '................'],
  ] },

  'invoicing': { fps: 4, palette: { a: '#e9eff7', b: '#bbcee7', c: '#526581', d: '#6b9ce0', e: '#a0b6d2', f: '#3b82f6' }, frames: [
    ['................', '................', '....cccccc......', '...caaaaacbc....',
     '...caadaacbbc...', '...caadaaccccc..', '...cadddaaaabc..', '...caadaeaabbc..',
     '...caaaaaaabbc..', '...caeeeeaabbc..', '...caaaaaaabbc..', '...caeeeaaabbc..',
     '...caaaaaaabbc..', '...cbbbbbbbbbc..', '....ccccccccc...', '................'],
    ['................', '................', '....cccccc......', '...caaaaacbc....',
     '...caadaacbbc...', '...caadaaccccc..', '...cadddaaaabc..', '...caadaeaabbc..',
     '...caaaaaaabbc..', '...caeeeeaabbc..', '...caaafaaabbc..', '...caeeffaabbc..',
     '...caaaaaaabbc..', '...cbbbbbbbbbc..', '....ccccccccc...', '................'],
    ['................', '................', '....cccccc......', '...caaaaacbc....',
     '...caadaacbbc...', '...caadaaccccc..', '...cadddaaaabc..', '...caadaeaabbc..',
     '...caaaaaaabbc..', '...caeeeeaabbc..', '...caaafaaabbc..', '...caeeffaabbc..',
     '...caaaaffabbc..', '...cbbbbbbbbbc..', '....ccccccccc...', '................'],
    ['................', '................', '....cccccc......', '...caaaaacbc....',
     '...caadaacbbc...', '...caadaaccccc..', '...cadddaaaabc..', '...caadaeaabbc..',
     '...caaaaaaabbf..', '...caeeeeaabff..', '...caaafaaaffc..', '...caeeff.ffbc..',
     '...caaaafffbbc..', '...cbbbbbbbbbc..', '....ccccccccc...', '................'],
  ] },

  'resale': { fps: 5, palette: { a: '#c69c6d', b: '#efc996', c: '#b88a5a', d: '#755235', e: '#f5c518', f: '#ffe3a1' }, frames: [
    ['................', '................', '................', '................',
     '................', '................', '.....bbbbbbb....', '....bbaafbbbc...',
     '...bbaafbbbccc..', '...dbbbbddcece..', '...daaafadeecc..', '...daaafadccdc..',
     '...daaabaddcdc..', '...ddddddddddd..', '.....ddddd......', '................'],
    ['................', '................', '................', '................',
     '................', '.....bbbbbbb....', '....bbaafbbbc...', '...bbaafbbbece..',
     '...dbbbbddeecc..', '...daaafadccdc..', '...daaafadacdc..', '...daaabaddcdc..',
     '...ddddddddddd..', '................', '......ddd.......', '................'],
    ['................', '................', '................', '................',
     '.....bbbbbbb....', '....bbaafbbbce..', '...bbaafbbbece..', '...dbbbbddcecc..',
     '...daaafadacdc..', '...daaafadacdc..', '...daaabaddcdc..', '...ddddddddddd..',
     '................', '................', '.......d........', '................'],
    ['................', '................', '................', '................',
     '................', '................', '.....bbbbbbb....', '....bbaafbbbc...',
     '...bbaafbbeccc..', '...dbbbbddceec..', '...daaafadaccc..', '...daaafadacdc..',
     '...daaabaddcdc..', '...ddddddddddd..', '.....ddddd......', '................'],
  ] },

  'history': { fps: 4, palette: { a: '#e9d8a6', b: '#f9efca', c: '#8f6844', d: '#d4af37', e: '#2b2b2b', f: '#fff7dd' }, frames: [
    ['................', '................', '................', '................',
     '....cbbbbffbcc..', '...cbaaafeeacbc.', '...cbaafeefacdc.', '...caafeefaaacc.',
     '....caeffaaaac..', '....caedaaaaac..', '....ceeaaaaaac..', '....caaaaaaaac..',
     '...cbbbbbbbbcc..', '...cdaadaddadbc.', '....cccccccccc..', '................'],
    ['................', '................', '................', '................',
     '....cbbbbbbffc..', '...cbaaaaafeebc.', '...cbaaaafeefdc.', '...caaaafeefacc.',
     '....caaaeffaac..', '....caaaedaaac..', '....caeeeaaaac..', '....caaaaaaaac..',
     '...cbbbbbbbbcc..', '...cdaadaddadbc.', '....cccccccccc..', '................'],
    ['................', '................', '................', '................',
     '....cbbbbbbbcff.', '...cbaaaaaaafee.', '...cbaaaaaafeef.', '...caaaaaafeefc.',
     '....caaaaaeffc..', '....caaaaaedac..', '....caeeeeeaac..', '....caaaaaaaac..',
     '...cbbbbbbbbcc..', '...cdaadaddadbc.', '....cccccccccc..', '................'],
  ] },

  'news': { fps: 4, palette: { a: '#22d3ee', b: '#c5fcff', c: '#203c53', d: '#526481', e: '#f4be75' }, frames: [
    ['................', '................', '................', '.....dddddd.....',
     '...ddbbaaaddd...', '..dbaacccdaddd..', '..daacbcacdaad..', '.daabdcccdcaadd.',
     '.dacbbcccdebadd.', '.daccbbcccccaad.', '.dacccbbbcccaad.', '..dccccbbccccd..',
     '..dddddddddddd..', '....dddddddd....', '................', '................'],
    ['................', '................', '................', '.....dddddd.....',
     '...ddbbaaaddd...', '..dbaacbcdaddd..', '..daacbbbcdaad..', '.daacdcbbdcaadd.',
     '.daccdcbadebadd.', '.daccccbacccaad.', '.daccccbbcccaad.', '..dccccbbccccd..',
     '..dddddddddddd..', '....dddddddd....', '................', '................'],
    ['................', '................', '................', '.....dddddd.....',
     '...ddbbaaaddd...', '..dbaacccdaddd..', '..daacbcacdbad..', '.daacdcccdbbadd.',
     '.daccdcccbabadd.', '.dacccccbaccaad.', '.daccccbbcccaad.', '..dccccbbccccd..',
     '..dddddddddddd..', '....dddddddd....', '................', '................'],
  ] },

  'creators': { fps: 4, palette: { a: '#79538f', b: '#e040fb', c: '#49345e', d: '#a478c5', e: '#ffcef8', f: '#fff8ff' }, frames: [
    ['................', '................', '................', '................',
     '.....cccc.......', '....caaaaac.bbb.', '..ccaaaaacccccc.', '..cbbbbbbaaaacc.',
     '..cbaaceeccfacc.', '..caaceddcaaccc.', '..caacedbcaaccc.', '..caacdddcaaccc.',
     '..caaacccaaaccc.', '..ccccccccccccc.', '................', '................'],
    ['................', '............e...', '..........e.b.e.', '...........ebe..',
     '.....ccccebbfbe.', '....caaaaacebeb.', '..ccaaaaacccecc.', '..cbbbbbbaaaacc.',
     '..cbaaceeccfacc.', '..caaceddcaaccc.', '..caacedbcaaccc.', '..caacdddcaaccc.',
     '..caaacccaaaccc.', '..ccccccccccccc.', '................', '................'],
    ['................', '................', '............e...', '...........ebe..',
     '.....cccc...b...', '....caaaaac.bbb.', '..ccaaaaacccccc.', '..cbbbbbbaaaacc.',
     '..cbaaceeccfacc.', '..caaceddcaaccc.', '..caacedbcaaccc.', '..caacdddcaaccc.',
     '..caaacccaaaccc.', '..ccccccccccccc.', '................', '................'],
  ] },

  'finance': { fps: 5, palette: { a: '#ffc83d', b: '#ffe6a0', c: '#8d5226', d: '#d69227' }, frames: [
    ['................', '................', '......cccc......', '....ccbbbbcc....',
     '...cbbbaaaacc...', '...cbbaacaaac...', '..cbbaacbaaacc..', '..cbaacbbbaacc..',
     '..cbaacbcbaccc..', '..cbaacbaaaccc..', '...caacaaaacc...', '...caaaaaaccc...',
     '....cccccccc....', '......cccc......', '................', '................'],
    ['................', '................', '.......ccc......', '......cbbcc.....',
     '......cbaac.....', '......cbaac.....', '......cbaac.....', '......caaac.....',
     '......caaac.....', '......caaac.....', '......caaac.....', '......ccaac.....',
     '......ccccc.....', '.......ccc......', '................', '................'],
    ['................', '................', '......cccc......', '....ccbbbbcc....',
     '...cbbbaaaacc...', '...cbbaaadaac...', '..cbbaababaacc..', '..cbaabaaaabcc..',
     '..cbaabadaaacc..', '..cbaabaaaabcc..', '...caababaacc...', '...caaadaaccc...',
     '....cccccccc....', '......cccc......', '................', '................'],
    ['................', '................', '......ccc.......', '.....cbbac......',
     '.....cbbaac.....', '.....cbaaac.....', '.....cbaaaac....', '.....caaacac....',
     '.....caaacac....', '.....caaaaac....', '......caaaac....', '......ccaaac....',
     '.......cccc.....', '........cc......', '................', '................'],
  ] },

  'personal': { fps: 4, palette: { a: '#93c5fd', b: '#e4f1ff', c: '#42638c', d: '#576fa1' }, frames: [
    ['................', '................', '................', '................',
     '................', '..........bb....', '......bbbbc.....', '...bbbaaac......',
     '.bbbaaaaac......', '..cddaaacac.....', '....caaacc......', '..d..caac.......',
     '.dd..cac........', '...aacc.........', '................', '................'],
    ['................', '................', '................', '................',
     '...........bb...', '.......bbbbc....', '....bbbaaac.....', '..bbbaaaaac.....',
     '...cddaaacac....', '.....caaacc.....', '......caac......', '...a..cac.......',
     '..d...cc........', '....a...........', '................', '................'],
    ['................', '................', '............bb..', '........bbbbc...',
     '.....bbbaaac....', '...bbbaaaaac....', '....cddaaacac...', '......caaacc....',
     '.......caac.....', '....a..cac......', '...d...cc.......', '..d.............',
     '.d..............', '................', '................', '................'],
    ['................', '................', '................', '...........bb...',
     '.......bbbbc....', '....bbbaaac.....', '..bbbaaaaac.....', '...cddaaacac....',
     '.....caaacc.....', '......caac......', '....a.cac.......', '...d..cc........',
     '..d.............', '.d..............', '................', '................'],
  ] },

  'library': { fps: 4, palette: { a: '#f59e0b', b: '#ffde9a', c: '#865322', d: '#c38848' }, frames: [
    ['................', '................', '................', '................',
     '................', '...ccc....ccc...', '..cbbbc..cbbbc..', '.cbbbbccccbbbbc.',
     '.cbddbbcbbddbbc.', '.cbbbbbcbbbbbbc.', '.cbddbbcbbddbbc.', '.cbbbbbcbbbbbbc.',
     '.caaabacabaacac.', '..ccccccaccccc..', '.......ccc......', '................'],
    ['................', '................', '.........dd.....', '........dbb.....',
     '........dbbb....', '...ccc.cbbbbc...', '..cbbbccbbbcbc..', '.cbbbbccbbbcbbc.',
     '.cbddbbcbbcdbbc.', '.cbbbbbccbbbbbc.', '.cbddbbcbbddbbc.', '.cbbbbbcbbbbbbc.',
     '.caaabacabaacac.', '..ccccccaccccc..', '.......ccc......', '................'],
    ['................', '................', '.....dd.........', '.....bbd........',
     '.....bbbd.......', '...cccbbbdccc...', '..cbbbbbbcdbbc..', '.cbbbbbbcdbbbbc.',
     '.cbddbbbcdddbbc.', '.cbbbbbccbbbbbc.', '.cbddbbcbbddbbc.', '.cbbbbbcbbbbbbc.',
     '.caaabacabaacac.', '..ccccccaccccc..', '.......ccc......', '................'],
    ['................', '................', '................', '................',
     '................', '...ccc....ccc...', '..cbbbc..cbbbc..', '.cbbbbccccbbbbc.',
     '.cbddbbcbdddbbc.', '.cbbbbbcbbbddbc.', '.cbddbbcbdddbbc.', '.cbbbbbcbbbbbbc.',
     '.caaabacabaacac.', '..ccccccaccccc..', '.......ccc......', '................'],
  ] },

  'os': { fps: 5, palette: { a: '#9ca3af', b: '#dee5ed', c: '#525965', d: '#d97757' }, frames: [
    ['................', '................', '....bbc..bbc....', '....baabbaac....',
     '....baaaaaac....', '....baaccaac....', '.bbbaacddcaabbc.', '.baaacddddcaaac.',
     '.baaacddddcaaac.', '.cccaacddcaaccc.', '....baaccaac....', '....baaaaaac....',
     '....baaccaac....', '....ccc..ccc....', '................', '................'],
    ['................', '.......c........', '.....cbac.......', '......baac.bc...',
     '..c..baaaabaac..', '..bbbaaccaaac...', '.caaaacddcaac...', '..caacddddcac...',
     '...bacddddcaac..', '...baacddcaaaac.', '...baaaccaaccc..', '..caacaaaac..c..',
     '...cc.caac......', '.......cacc.....', '........c.......', '................'],
    ['................', '........c.......', '.......babc.....', '...bc.baac......',
     '..caabaaaac..c..', '...baaaccaabbc..', '...baacddcaaaac.', '...bacddddcaac..',
     '..baacddddcac...', '.caaaacddcaac...', '..bccaaccaaac...', '..c..caaaacaac..',
     '......baac.cc...', '.....ccac.......', '.......c........', '................'],
  ] },
};

// The centerpiece has a 24px stage so the 16px mascot has room for props and jumps.
const standing = SPRITES['m-claude'].frames[0];
const jumping = SPRITES['clawd-jump'].frames;
const walking = SPRITES['clawd-walk'].frames;
const palette = { ...SPRITES['m-claude'].palette, e: '#ffe6bd', f: '#6bbcc0', g: '#ffd27a', h: '#b09bed', k: '#a04432', w: '#fff0dc', q: '#FFB547', r: '#E8383F' };
function stage(body, dx = 0, dy = 0, ...props) {
  const pixels = Array.from({ length: 24 }, () => Array(24).fill('.'));
  for (const [left, top, rows] of [[4 + dx, 2 + dy, body], ...props]) {
    rows.forEach((row, y) => [...row].forEach((color, x) => {
      if (color !== '.') pixels[top + y][left + x] = color;
    }));
  }
  return pixels.map((row) => row.join(''));
}
const pose = (...props) => stage(standing, 0, 0, ...props);
const prop = (x, y, rows) => [x, y, rows.split(' ')];
const star = (x, y, c = 'g') => prop(x, y, `.${c}. ${c}w${c} .${c}.`);
const smile = prop(11, 12, '.d. kdk');
const blink = prop(8, 9, 'aaaaaaaa aaaaaaaa d......d');
const closed = prop(7, 9, 'aaa....aaa ddd....ddd');
const mouth = prop(10, 12, '.dd. dddd .kk.');
const reading = prop(7, 12, 'f........f feee..eeef feeeffeeef ffeeffeeff .ffffffff.');
const pageTurn = prop(9, 10, '..e. .ee. eeee .eee ..ee');
const butterfly = (x, y, folded = false) => prop(x, y, folded ? '.h. fdf .h.' : 'h...h fhahf .h.h.');
const board = (x) => prop(x, 16, 'f..........f fffffffffff .d........d');
const sleepy = (x, y) => prop(x, y, 'hhh ..h .h. h.. hhh');
const wide = prop(7, 9, 'dd....dd dd....dd'); // eyes wide open
const alarm = prop(20, 3, '.r. .r. .r. ... .r.'); // a red exclamation mark
const startle = prop(2, 5, '.w. w.w .w.');
const profile = '.....aaaaaa..... .....aaaaaa..... .....adaaaa..... .....adaaaa..... ...aaaaaaaa..... ...aaaaaaaa..... .....aaaaaa..... .....bbbbbb..... ......c..c...... ......c..c......'.split(' ');
const stages = [
  ['idle', 3, [pose(), pose(), stage(standing, 0, -1), stage(standing, 0, -1), pose(), pose(blink), pose(), pose(), pose()]],
  ['flip', 7, [stage(jumping[0]), stage(jumping[1], 0, -1), stage(standing.map((row, y) => [...row].map((_, x) => standing[15 - x][y]).join('')), 0, -2),
    stage([...standing].reverse(), 0, -1), stage(standing.map((row, y) => [...row].map((_, x) => standing[x][15 - y]).join('')), 0, -2), stage(jumping[3])]],
  ['dance', 6, [stage(walking[0], -2, 0, prop(3, 5, '.h. hh. .h.')), stage(walking[1], -1, 0, smile),
    stage(walking[2], 2, 0, prop(19, 4, '..f .ff ..f')), stage(walking[3], 1, 0, smile)]],
  ['juggle', 6, [pose(star(2, 7), star(10, 1, 'h'), star(19, 5, 'f')),
    pose(star(4, 3, 'f'), star(15, 2), star(19, 9, 'h')), pose(star(2, 6, 'h'), star(8, 1, 'f'), star(18, 5)),
    pose(star(3, 9), star(12, 1, 'h'), star(18, 3, 'f'))]],
  ['yawn', 4, [pose(closed), pose(closed, mouth, prop(4, 5, 'aa a. a. a. a. a. a. a.')),
    pose(closed, mouth, prop(18, 4, '.aa ..a ..a ..a ..a ..a ..a ..a')), pose(blink)]],
  ['read', 3, [pose(reading), pose(reading, pageTurn), pose(reading), pose(reading, blink)]],
  ['sneeze', 6, [pose(closed, mouth), pose(closed, mouth), stage(jumping[0], -2, 0, prop(17, 8, '.....f. ...w... .ff...f .w..... ...f..w')),
    stage(standing, -1, 0, prop(18, 6, '...f. ..... ....w ..... ...f.')), pose(blink)]],
  ['chase', 6, [stage(walking[2], -3, 0, butterfly(17, 4)), stage(walking[3], 2, 0, butterfly(19, 1, true)),
    stage(walking[0], 3, 0, butterfly(1, 4)), stage(walking[1], -2, 0, butterfly(1, 1, true))]],
  ['skate', 6, [stage(standing, -4, -2, board(2)), stage(standing, -1, -2, board(5)),
    stage(standing, 3, -2, board(9)), stage(walking[2], 4, -2, board(10)),
    stage(standing, 1, -2, board(7)), stage(standing, -2, -2, board(4))]],
  ['spin', 7, [pose(), stage([], 0, 0, [4, 7, profile]), pose(prop(8, 9, 'aaaaaaaa aaaaaaaa')),
    stage([], 0, 0, [4, 7, profile.map((row) => [...row].reverse().join(''))])]],
  ['confetti', 6, [stage(jumping[1], 0, 0, star(2, 4), star(18, 4, 'f'), star(11, 0, 'h')),
    stage(jumping[2], 0, 0, prop(2, 1, 'h....f..........g f...g...........h .....h...f........ ...w.......g.....w .....f.......w...')),
    stage(jumping[3], 0, 0, prop(1, 4, 'g.................h. ...f..............h. f.....h..........f.. ....f.............w. g.................g.')),
    pose(smile, prop(1, 14, 'f....................h ..h................g.. f....................w')), pose(smile)]],
  ['nap', 2, [pose(closed), pose(closed, sleepy(16, 2)), pose(closed, sleepy(18, 0)), pose(closed)]],
  ['point', 3, [pose(prop(2, 11, 'aa. aaa .aa ..a ..a')), pose(prop(2, 11, 'aa. aaa .aa ..a ..a g.. .g.'))]],
  ['talk', 12, [pose(), pose(prop(11, 13, 'dd')), pose(mouth), stage(standing, 0, -1, prop(10, 11, '.dd. dddd .kk.'))]],
  // walking in place while the mascot glides from one spot to the other (style.css moves it)
  ['march', 8, [stage(walking[0]), stage(walking[1]), stage(walking[2]), stage(walking[3])]],
  // a run ended in an error: wide eyes, a startle, the red mark
  ['startle', 6, [pose(wide, alarm), stage(standing, 1, 1, wide, alarm, startle), stage(standing, -1, 0, wide, alarm), pose(closed, alarm), pose(blink)]],
];
for (const [name, fps, frames] of stages) SPRITES[`clawd-${name}`] = { fps, palette, frames };

// <cast-art> generated from ~/HQ/os/runs/2026-12-12_hq-mascots/art by merge-art.mjs
// engine: codex
Object.assign(SPRITES, {
  'm-codex': { fps: 3, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020' }, frames: [
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '........bb......', '........ca......', '........cc......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbbbbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'codex-move': { fps: 8, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020' }, frames: [
    ['................', '................', '........bb......', '........cac.....', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '..a.ccccccccc...', 'c..cabcdabccac..', '....ccaccaccc...', '................'],
    ['................', '................', '.........bb.....', '........cca.....', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '.aa.ccccccccc...', '..ccabcabcadac..', '....caccacccc...', '................'],
    ['................', '................', '........bb......', '........cac.....', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', 'a...ccccccccc...', 'ca.cadabcabcac..', '....ccaccaccc...', '................'],
    ['................', '................', '.........bb.....', '........cca.....', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....ccccccccc...', '.cccadabccabac..', '....caccacccc...', '................'],
  ] },
  'codex-work': { fps: 8, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#77ffe1', 'h': '#aca8dc' }, frames: [
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cdcedddddccc.', '..ccdcddddddac..', '..cbdcdeeeddcc..', '..cadcddddddca..', '..bcdceededdab..', '..ababbbbbbaba..', '....baabaabbc...', '..hchehchchch...', '...cchhhhccc....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cdcdeeeddccc.', '..ccdcddddddac..', '..cbdceededdcc..', '..cadcddddddca..', '..ccdcdddeedab..', '..baabbbbbbaba..', '....b.abaaabb...', '..hchchchcech...', '...cchhhhccc....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cdceededdccc.', '..ccdcddddddac..', '..cbdcdddeedcc..', '..cadcddddddca..', '..bcdceededdac..', '..ababbbbbbaab..', '....bbabaabbc...', '..hchehchchch...', '...cchhhhccc....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cdcdddeedccc.', '..ccdcddddddac..', '..cbdceededdcc..', '..cadcddddddca..', '..bcdcedddddab..', '..ababbbbbbaba..', '....bbabab.ac...', '..hchchcechch...', '...cchhhhccc....', '................'],
  ] },
  'codex-compile': { fps: 5, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'f': '#ffd381', 'F': '#735649' }, frames: [
    ['............ff..', '............ffff', '........bb.ffdfF', '........ca.Ffff.', '.....ccccccc.ff.', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdcccdccdcc..', '..cadffFFFFdca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['............f.f.', '...........fffff', '........bb..fdf.', '........ca.fffff', '.....cccccccf.f.', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdcccdccdcc..', '..cadfffFFFdca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['.............ff.', '...........ffff.', '........bb.ffdfF', '........ca..ffff', '.....cccccccff..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdcccdccdcc..', '..cadffffFFdca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['............f.f.', '...........fffff', '........bb..fdf.', '........ca.fffff', '.....cccccccf.f.', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdcccdccdcc..', '..cadfffffFdca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['.............f..', '............fff.', '........bb.ffdfF', '........ca..fff.', '.....ccccccc.F..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdcccdccdcc..', '..cadffffffdca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'codex-scan': { fps: 5, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#60e9ff', 'f': '#5193d9' }, frames: [
    ['.......eee......', '......e...e.....', '.....e..ee.e....', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccaddddddaac..', '..cbadecccdacc..', '..caadedacdaca..', '..ccaddddddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['...ee.....ee....', '...e.......e....', '...e....ee..e...', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccaddddddaac..', '..cbadceccdacc..', '..caadceacdaca..', '..ccaddddddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['.e............e.', '.e............e.', '..e.....ee...e..', '...e....ca..e...', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccaddddddaac..', '..cbadccecdacc..', '..caadcdecdaca..', '..ccaddddddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', 'f..............f', 'f.......ee.....f', '.f......ca....f.', '..f..ccccccc.f..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccaddddddaac..', '..cbadcccedacc..', '..caadcdaedaca..', '..ccaddddddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'codex-debug': { fps: 4, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#74d7fb', 'f': '#ec628c', 'g': '#ffb0c0' }, frames: [
    ['................', '................', '.......bb.......', '.......ca.bbb...', '....cccccbddeb..', '...cbbbbbbeddb..', '..cbbbbbbbdeeb..', '.ccadbbbbbbbba..', '.cbabdbbbbaccac.', '.caadbbbbbaca.a.', '.ccabbbddbaac...', '..cabbbbbbaaf.f.', '...caabaaaac.g..', '....ccccccc.fgf.', '....ac...ac.f.f.', '................'],
    ['................', '................', '.......bb.......', '.......ca.......', '....ccccccc.....', '...cbbbbbbbbb...', '..cbbbbbbbddeb..', '.ccadbbbbbeddb..', '.cbabdbbbbdeeb..', '.caadbbbbbbbba..', '.ccabbbddbaacac.', '..cabbbbbbaacfaf', '...caabaaaac..g.', '....ccccccc..fgf', '....ac...ac..f.f', '................'],
    ['................', '................', '.......bb.......', '.......ca.......', '....ccccccc.....', '...cbbbbbbbc....', '..cbbbbbbbaccc..', '.ccadbbbbbaac...', '.cbabdbbbbbbb...', '.caadbbbbbddeb..', '.ccabbbddbeddb..', '..cabbbbbbdeebf.', '...caabaaabbba..', '....ccccccc.fac.', '....ac...ac.f.a.', '................'],
    ['................', '................', '.......bb.......', '.......ca.......', '....ccccccc.....', '...cbbbbbbbc....', '..cbbbbbbbaccc..', '.ccadbbbbbaac...', '.cbabdbbbbacc...', '.caadbbbbbacbbb.', '.ccabbbddbabbddb', '..cabbbbbbaabbba', '...caabaaaac..ac', '....ccccccc.fgf.', '....ac...ac.....', '................'],
    ['................', '................', '.......bb.......', '.......ca.......', '....ccccccc.....', '...cbbbbbbbc....', '..cbbbbbbbaccc..', '.ccabdbbdbaac...', '.cbabbbbbbacc...', '.caadbbbdbaca...', '.ccabdddbbaac...', '..cabbbbbbaac...', '...caabaaaac....', '....cccccccf.f.g', '....ac...ac.f.f.', '................'],
  ] },
  'codex-ship': { fps: 5, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#ffd381', 'f': '#ff8289', 'g': '#dc8b58' }, frames: [
    ['................', '................', '.......bb.......', '.......ca.......', '....ccccccc.....', '...cbbbbbbbc....', '..cbbbbbbbaccc..', '.ccadbbbbbaac...', '.cbabdbbbbaccf..', '.caadbbbbbacaf..', '.ccabbbddbaafbf.', '..cabbbbbbaabdb.', '...caabaaaacaba.', '....cccccccfcbcf', '....ac...ac..e..', '................'],
    ['................', '................', '.......bb.......', '.......ca.......', '....ccccccc.....', '...cbbbbbbbc....', '..cbbbbbbbaccc..', '.ccadbbbbbaacf..', '.cbabdbbbbaccf..', '.caadbbbbbacfbf.', '.ccabbbddbaabdb.', '..cabbbbbbaaaba.', '...caabaaaafcbcf', '....ccccccc.geg.', '....ac...ac..g..', '................'],
    ['................', '................', '.......bb.......', '.......ca.......', '....ccccccc..f..', '...cbbbbbbbc.f..', '..cbbbbbbbacfbf.', '.ccadbbbbbaabdb.', '.cbabdbbbbacaba.', '.caadbbbbbafcbcf', '.ccabbbddbaageg.', '..cabbbbbbaace..', '...caabaaaac.g..', '....ccccccc...g.', '....ac...ac.....', '................'],
    ['.............f..', '.............f..', '.......bb...fbf.', '.......ca...bdb.', '....ccccccc.aba.', '...cbbbbbbbfcbcf', '..cbbbbbbbacgeg.', '.ccadbbbbbaace..', '.cbabdbbbbaccg..', '.caadbbbbbaca.g.', '.ccabbbddbaac..g', '..cabbbbbbaac...', '...caabaaaac....', '....ccccccc.....', '....ac...ac.....', '................'],
    ['..............g.', '.............e..', '.......bb....g..', '.......ca......g', '....ccccccc.....', '...cbbbbbbbc....', '..cbbbbbbbaccc..', '.ccabddbbbaac...', '.cbabdbbbbacc...', '.caabddbbbaca...', '.ccabbbddbaac...', '..cabbbbbbaac...', '...caabaaaac....', '....ccccccc.....', '....ac...ac.....', '................'],
  ] },
  'codex-reboot': { fps: 5, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#90f8ff' }, frames: [
    ['................', '................', '........ee......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbdeeeddaccc.', '..ccaedddcdaac..', '..cbacdddcdacc..', '..caacdddcdaca..', '..ccadcccddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........ab......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbdceeddaccc.', '..ccacdddedaac..', '..cbacdddedacc..', '..caacdddcdaca..', '..ccadcccddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........ac......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbdcccddaccc.', '..ccacdddcdaac..', '..cbacdddcdacc..', '..caacdddedaca..', '..ccadceeddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '................', '........cc......', '.....ccccccc....', '....cbbbbbbbc...', '...cbddddddaccc.', '..ccaddddddaac..', '..cbaddeeddacc..', '..caaddddddaca..', '..ccaddddddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........be......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbdeddedaccc.', '..ccadeddedaac..', '..cbaddddddacc..', '..caaedddedaca..', '..ccadeeeedaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........ee......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbdeddedaccc.', '..ccadeddedaac..', '..cbaddddddacc..', '..caaedddedaca..', '..ccadeeeedaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'codex-done': { fps: 6, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'g': '#82ffab' }, frames: [
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbdddddgaccc.', '..ccaddddggaac..', '..cbadgdggdacc..', '..caaddggddaca..', '..ccaddgdddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '........bb......', '........ca....g.', '...g.ccccccc.ggg', '..g.gbbbbbbbc.g.', '...gbdddddgaccc.', '..ccaddddggaac..', '..cbadgdggdacc..', '..caaddggddaca..', '..ccaddgdddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................', '................'],
    ['........bb......', '........ca...g.g', '.g.g.ccccccc..g.', '..g.cbbbbbbbc...', '...cbdddddgaccc.', '..ccaddddggaac..', '..cbadgdggdacc..', '..caaddggddaca..', '..ccaddgdddaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................', '................', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbdddddgaccc.', '..ccaddddggaac..', '..cbadgdggdacc..', '..caaddggddaca..', '..ccaddgdddaac..', '...cabbbbbbaac..', '..g.caabaaaac.g.', '.g...ccccccc...g', '.....ac...ac....', '................'],
  ] },
  'codex-mini': { fps: 4, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020' }, frames: [
    ['....bb..', '....ca..', '..cccc..', '.cdbbbac', '.cbdbbac', '.cdbbdac', '..caaac.', '..c..c..'],
    ['....ab..', '....ca..', '..cccc..', '.cdbbbac', '.cbdbbac', '.cdbbbac', '..caaac.', '..c..c..'],
  ] },
});
// end: codex
// engine: gemini
Object.assign(SPRITES, {
  'm-gemini': { fps: 4, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4' }, frames: [
    ['................', '................', '........b.......', '.......bbb...e..', '.......bbc..eee.', '......bbbbb..e..', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '...e..caaac.....', '..eee..cac......', '...e...cac......', '........c.......', '................'],
    ['................', '........b.......', '...e...bbb......', '..eee..bbc......', '...e..bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........b.......', '................', '................'],
  ] },
  'gemini-move': { fps: 6, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['................', '................', '................', '................', '........b.......', '.......bbb......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '.bbaaaadaaadaac.', '...bcaadaaadcc..', '.....baaaaac....', 'f.....caaac.....', '.......cac......', '........c.......', '................'],
    ['................', '...........b....', '..........bc....', '.........bac....', '..bbbbbbbaac....', '...baaaaaaac....', '....baaaaaac....', '.....badaaad....', 'f....badaaadc...', '.....baaaaaaac..', '.....baaccccccc.', '.....cac........', '.....cc.........', '..e..c..........', '................', '................'],
    ['................', '.....b..........', '.....bb.........', '.....bab........', '.....baabbbbccc.', '.....baaaaaaac..', '.e...baaaaaac...', '.....badaaad....', '....baadaaad....', '...baaaaaaac....', '..bccccccaac....', 'b........cac....', '..........cc....', '...........c....', '................', '................'],
    ['................', '........g.......', '.......bbb......', '.......bbc......', '..f...bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..gaaaadaaadaag.', '...bcaadaaadcc..', '.....baaaaac....', '.g....caaac.....', '.......cac......', '.......cac......', '........g.......', '................', '................'],
  ] },
  'gemini-work': { fps: 6, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['................', '................', '........b..fff..', '.......bbbfgbbf.', '.......bbcfbbbf.', '......bbbbfbbbf.', '.....bbbbaafffe.', '...bbbbdaaadcc.e', '..baaaadaaadaac.', '...bcaaaaaaacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaaadaaadaac.', '...bcaadaaadcc..', '.....baaaaafff..', '......caaafgbbf.', '.......cacfbbbf.', '.......cacfbbbf.', '........c..fffe.', '...............e'],
    ['................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baadaaadaaaac.', '...bcdaaadaacc..', '...fffaaaaac....', '..fgbbfaaac.....', '..fbbbfcac......', '..fbbbfcac......', '...fffe.c.......', '.......e........'],
    ['................', '................', '...fff..b.......', '..fgbbfbbb......', '..fbbbfbbc......', '..fbbbfbbbb.....', '...fffebbaac....', '...bbdbeadaacc..', '..baadaaadaaaac.', '...bcaaaaaaacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
  ] },
  'gemini-twins': { fps: 5, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['................', '................', '................', '................', '................', '................', '................', '....f......e....', '...fff....eee...', '..ffaac..eeaac..', '.faadadcedadaac.', '..faaac..eaaac..', '...cac....cac...', '....c......c....', '................', '................'],
    ['................', '................', '....g...........', '................', '....f...........', '...fff..........', '..ffaac.........', '.faadadc...e....', '..faaac...eee...', '...cac...eeaac..', '....c...edadaac.', '.........eaaac..', '..........cac...', '...........c....', '................', '................'],
    ['................', '................', '...........g....', '................', '...........e....', '..........eee...', '.........eeaac..', '....f...edadaac.', '...fff...eaaac..', '..ffaac...cac...', '.faadadc...c....', '..faaac.........', '...cac..........', '....c...........', '................', '................'],
    ['................', '................', '................', '................', '................', '................', '......f...e.....', '.....fff.eee....', '....ffaaeeaac...', '...faadedadaac..', '....faaaeaaac...', '.....cac.cac....', '......c...c.....', '................', '................', '................'],
    ['................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcdadadadcc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '................', '................', '................', '........g.......', '................', '...f..f...e..e..', '.....fff.eee....', '....ffaaeeaac...', '...faadedadaac..', '....faaaeaaac...', '.....cac.cac....', '......c...c.....', '................', '................', '................'],
  ] },
  'gemini-spin': { fps: 7, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '................', '........b.......', '........b.......', '........b.......', '.......bbb......', '.......bbc......', '......bbaac.....', '.....baadadc....', '......badad.....', '.......cac......', '.......cac......', '........c.......', '........c.......', '........c.......', '................'],
    ['................', '................', '........bb......', '........bc......', '........bc......', '........bc......', '........bc......', '.......baac.....', '.......baac.....', '.......baac.....', '........cc......', '........cc......', '........cc......', '........cc......', '........cc......', '................'],
    ['................', '................', '........a.......', '........a.......', '........a.......', '.......aaa......', '.......aac......', '......aaccc.....', '.....acccccc....', '......acccc.....', '.......ccc......', '.......ccc......', '........c.......', '........c.......', '........c.......', '................'],
    ['................', '................', '........bb......', '........bc......', '........bc......', '........bc......', '........bc......', '.......baac.....', '.......baac.....', '.......baac.....', '........cc......', '........cc......', '........cc......', '........cc......', '........cc......', '................'],
    ['................', '................', '........b.......', '........b.......', '........b.......', '.......bbb......', '.......bbc......', '......bbaac.....', '.....bdadaac....', '......dadac.....', '.......cac......', '.......cac......', '........c.......', '........c.......', '........c.......', '................'],
  ] },
  'gemini-wink': { fps: 3, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '........b.......', '.......bbb......', '.......bbc...e..', '......bbbbb.ege.', '.....bbbbaac.e..', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...beadaadadec..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................', '................'],
    ['................', '................', '........b...e.e.', '.......bbb.egeee', '.......bbc..eee.', '......bbbbb..e..', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...beadaadadec..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['............e.e.', '...........egeee', '........b...eee.', '.......bbb...e..', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
  ] },
  'gemini-constellation': { fps: 4, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['...........g..g.', '................', '.......b........', '......bbb.......', '......bbc.......', '.....bbbbb.g..g.', '....bbbbaac.....', '..bbbbdaaadcc...', '.baaaadaaadaac..', '..bcaaaaaaacc...', '....baaaaac.....', '.....caaac......', '......cac.......', '......cac.......', '.......c........', '................'],
    ['...........g..g.', '...........f....', '.......b...f....', '......bbb..f....', '......bbc..f....', '.....bbbbb.g..g.', '....bbbbaac.....', '..bbbbdaaadcc...', '.baaaadaaadaac..', '..bcaaaaaaacc...', '....baaaaac.....', '.....caaac......', '......cac.......', '......cac.......', '.......c........', '................'],
    ['...........g..g.', '...........f..f.', '.......b...f..f.', '......bbb..f..f.', '......bbc..f..f.', '.....bbbbb.g..g.', '....bbbbaac.....', '..bbbbdaaadcc...', '.baaaadaaadaac..', '..bcaaaaaaacc...', '....baaaaac.....', '.....caaac......', '......cac.......', '......cac.......', '.......c........', '................'],
    ['..........fgffgg', '...........f..f.', '.......b...f..f.', '......bbb..f..f.', '......bbc..f..f.', '.....bbbbb.g..g.', '....bbbbaac.....', '..bbbbdaaadcc...', '.baaaadaaadaac..', '..bcaaaaaaacc...', '....baaaaac.....', '.....caaac......', '......cac.......', '......cac.......', '.......c........', '................'],
    ['..........fgffgf', '...........f..f.', '.......b...f..f.', '......bbb..f..f.', '......bbc..f..f.', '.....bbbbbfgffgg', '....bbbbaac.....', '..bbbbdaaadcc...', '.baaaadaaadaac..', '..bcaaaaaaacc...', '....baaaaac.....', '.....caaac......', '......cac.......', '......cac.......', '.......c........', '................'],
    ['..........bgbbgb', '...........b..b.', '.......b...b..b.', '......bbb..b..b.', '......bbc..b..b.', '.....bbbbbbgbbgb', '....bbbbaac.....', '..bbbbdaaadcc...', '.baaadadadadac..', '..beaaaaaaaec...', '....baaaaac.....', '.....caaac......', '......cac.......', '......cac.......', '.......c........', '................'],
  ] },
  'gemini-shoot': { fps: 6, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['................', '..............g.', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbdaaadcc..', '..baaaadaaadaac.', '...bcaaaaaaacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['............bffe', '...........gb...', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbdaaadcc..', '..baaaadaaadaac.', '...bcaaaaaaacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '......bbfeee....', '.....gbfb.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbdbaadacc..', '..baaadaaadaaac.', '...bcaaaaaaacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '................', 'bb.eee..b.......', 'bff....bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbdbbadaacc..', '..baadaaadaaaac.', '...bcaaaaaaacc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baadaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
    ['................', '................', '...e....b.......', '.......bbb...g..', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaaaaaaaaaac.', '...bcddaaaddcc..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '................'],
  ] },
  'gemini-done': { fps: 6, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'f': '#8ab4ff', 'g': '#ffffff' }, frames: [
    ['........g.......', '........g.......', '........g.......', '...f...bbb...e..', '....f..bbc..e...', '.....fbbbbbe....', '.....bbbbaac....', '...bbbbbaaaacc..', 'gggaaadaaadaaagg', '...bedadadadec..', '.....baaaaac....', '.....ecaaacf....', '....e..cac..f...', '...e...cac...f..', '........g.......', '........g.......'],
    ['................', '.f.f.........e.e', '..g.....b.....g.', '.f.f...bbb...e.e', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bedadadadec..', '.....baaaaac....', '......caaac.....', '.......cac......', '.e.e...cac...f.f', '..g.....c.....g.', '.e.e.........f.f'],
    ['........g.......', '.f.............e', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bedadadadec..', '.....baaaaac....', '......caaac.....', '.......cac......', '.......cac......', '........c.......', '.e.............f'],
    ['................', '................', '................', '........b.......', '.......bbb......', '.......bbc......', '......bbbab.....', '....bbbbaaacc...', '...baaaaaaaaac..', '....bddaaaddc...', '......baaac.....', '.......cac......', '.......cac......', '........c.......', '................', '................'],
  ] },
  'gemini-mini': { fps: 4, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4' }, frames: [
    ['.......e', '....b...', '...bbb..', '..bbaac.', '.badadac', '..baaac.', '...cac..', '....c...'],
    ['....b...', '...bbb..', '..bbaac.', '.badadab', '..baaac.', '...cac..', '....b...', 'e.......'],
  ] },
});
// end: gemini
// engine: free
Object.assign(SPRITES, {
  'm-free': { fps: 3, palette: { 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b' }, frames: [
    ['................', '................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaaaaaaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '............bb..', '............b...', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaadaadacc...', '...caadaadaac...', '....caaaaac.....', '.....ccacc......', '.......ca...c...', '.......ca..aa...', '........ccaa....', '................'],
    ['................', '.............bb.', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaadaadacc...', '...caadaadaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-move': { fps: 8, palette: { 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b' }, frames: [
    ['................', '................', '................', '................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '..cbaaaaaaaacc..', '..cadaaaaadacc..', '...ccaaaaaacc...', '......ccacc.....', '.......caac.aa..', '........cccaaac.', '................'],
    ['................', '................', '......b.b.......', '.....cbcbc......', '....cbbbbbc.....', '....cbbbbaac....', '....cbbaaac.....', '....cadaadac....', '....cadaadac....', '.....caaaac.....', '......cacc..c...', '.......ca..aa...', '.......ca.aa....', '.......ca.......', '........ccc.....', '................'],
    ['................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caddaac.....', '.....ccacc......', '.......ca..c....', '.......ca.aa....', '........caa.....', '................', '....b......b....', '..b..........b..', '................'],
    ['................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca.......', '.......ca.aa....', '.......ca..aac..', '........ccc.....', '................'],
  ] },
  'free-work': { fps: 6, palette: { 'e': '#ffd95e', 'c': '#3e9c6b', 'b': '#d6f7e5', 'f': '#c9d3dc', 'a': '#7fd6a8', 'd': '#14352b' }, frames: [
    ['................', '................', '............e..e', '..............e.', '.............eee', '..............e.', '.....cbcbc.....e', '....cbbbbbcbb.f.', '...cbbbbabaac.f.', '..cbdaaaaadaccf.', '..cadaaaaadaccf.', '...ccddaaaacc.f.', '......ccacaa..f.', '.......caacaac..', '........cccfffff', '................'],
    ['................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac.bb', '...cbbaaaaac..bb', '..cbadaadaacc...', '...cadaadaaac.f.', '....caaaaac...f.', '.....ccacc....f.', '.......ca...c.f.', '.......ca..aa.f.', '.......ca.aa..f.', '.......ca.......', '........cccfffff', '................'],
    ['................', '................', '................', '................', '.....cbcbc....bb', '....cbbbbbcbb.bb', '...cbbbbabaac...', '...cbbaaaaac..f.', '..cbadaadaacc.f.', '...cadaadaaac.f.', '....caaaaac...f.', '.....ccacc....f.', '.......ca..aa.f.', '.......ca.aac...', '........cccfffff', '................'],
    ['................', '................', '............e..e', '..............e.', '.............eee', '..............e.', '.....cbcbc.....e', '....cbbbbbcbb.f.', '...cbbbbabaac.f.', '..cbaaaaaaaaccf.', '..cadaaaaadaccf.', '...ccaaaaaacc.f.', '......ccacaa..f.', '.......caacaac..', '........cccfffff', '................'],
  ] },
  'free-puff': { fps: 3, palette: { 'b': '#d6f7e5', 'c': '#3e9c6b', 'a': '#7fd6a8', 'd': '#14352b' }, frames: [
    ['................', '................', '............bb..', 'bbb.........b...', '.......cbcbc....', '......cbbbbbcbb.', '.....cbbbbabaac.', '.....cbbaaaaac..', 'bb.cbaadaadacc..', '....caadaadaac..', '.....caaaaac....', '......ccacc.....', 'bbbb....ca.aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['......b....b....', '.......b..b.....', '.b..b........b..', '..bbb...........', '.....ccccc.....b', 'b...caaaaaac....', '...caaaaaaaac...', '...cadaadaac...b', 'b.caadaadaacc...', '...cadaadaaac...', '.b..caaaaac....b', '.....ccacc......', '......bcab.aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['...b.b..b..b....', '.............b..', '.......bbbb.....', '.b.............b', '.....ccccc......', '....caaaaaac....', '...caaaaaaaac..b', '...caadaadac....', '..caaadaadacc...', '...caaaaaaaac..b', '....caaaaac.....', '.....ccacc....b.', '.......ca.baab..', '.......ca.aac...', '........ccc.....', '................'],
    ['..........b.....', '............bbb.', '................', '................', '.....ccccc.....b', '....caaaaaac....', '...caaaaaaaac...', '...caaaaaaac...b', '..caaaaaaaacc...', '...cadaadaaac...', '....caaaaac....b', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '...............b', '................', '.....cbbcbc.....', '....cbabbacb...b', '...cbbaaaaaac...', '...cbaaaaaac....', '..caadaadaacc...', '...cadaadaaac...', '....caddaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '................', '................', '.....cbcbbc.....', '....cbbbbacb....', '...cbbbbabaac...', '...cbbaaaaac....', '..caadaadaacc...', '...cadaadaaac...', '....caddaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-sway': { fps: 4, palette: { 'b': '#d6f7e5', 'c': '#3e9c6b', 'a': '#7fd6a8', 'd': '#14352b' }, frames: [
    ['................', '................', '................', 'bbbb.cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caddaac.....', '.....ccacc......', '.......ca.......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '................', '......bbbb...b..', '.......cbcbc...b', '......cbbbbbcbb.', '.....cbbbbabaacb', '.....cbbaaaaac..', '...cbadaadaacc..', '....cdaddadaacb.', '.....caaaaac....', '......ccacc.....', '........ca..c...', 'bb.....ca..aa...', '........ccaa....', '................'],
    ['................', '................', '................', '............bbbb', '.......cbcbc...b', '......cbbbbbcbb.', '.....cbbbbabaacb', '.....cbbaaaaac..', '...cbadaadaacc..', '....cdaddadaac..', '.....caaaaac....', '......ccacc.....', '........ca..c...', '.....bbca..aa...', '........ccaa....', '................'],
    ['................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', 'bbb.caddaac.....', '.....ccacc......', '.......ca.......', '.......ca..aa...', '.......ca.aacb..', '........ccc.....', '................'],
    ['................', '................', '..b.............', 'bbbb............', '...cbcbc........', '..cbbbbbcbb.....', 'bcbbbbabaac.....', '.cbbaaaaac......', '.cbadaadaacc....', '..cdaddadaac....', '...caaaaac......', '....ccacc.......', '.......ca.aa....', '.......ca..aac..', '........ccc.....', '................'],
    ['................', '................', '..b.............', 'b.....bbbb......', '...cbcbc........', '..cbbbbbcbb.....', 'bcbbbbabaac.....', '.cbbaaaaac......', '.cbadaadaacc....', '..cdaddadaacbbb.', '...caaaaac......', '....ccacc.......', '.......ca.aa....', 'bb.....ca..aac..', '........ccc.....', '................'],
  ] },
  'free-rain': { fps: 4, palette: { 'w': '#f4fff9', 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b', 'h': '#79c6ff' }, frames: [
    ['................', '.www............', '.wwww...........', '................', '......cbcbc.....', '.....cbbbbbcbb..', '....cbbbbabaac..', '....cdbadaaac...', '...cbdaadaaacc..', '....caaaaaaaac..', '.....caaaaac....', '......ccacc.....', '........ca..c...', '.......ca..aa...', '........ccaa....', '................'],
    ['..www...........', '.wwwwww.........', 'wwwwwww.........', '.bbbbb..........', '.h....cbcbc.....', '.h...cbbbbbcbb..', '....cbbbbabaac..', 'h...cdbadaaac...', 'h..cbdaadaaacc..', '....caaaaaaaac..', '..h..caaaaac....', '..h...ccacc.....', '........ca.aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['..www...........', '.wwwwww.........', 'wwwwwww.........', '.bbbbb....h.....', '...cbcbc........', '..cbbbbbcbb.....', '.cbbbbabaac.....', '.cbbaaaaac......', '.cbadaadaacc....', '.hcdaddadaac....', '...caaaaac......', 'h...ccacc.......', 'h......ca..aa...', '..h....ca.aac...', '..h.....ccc.....', '................'],
    ['..www...........', '.wwwwww.........', 'wwwwwww.........', '.bbbbb...h......', '.h.cbcbc........', '.hcbbbbbcbb.h...', '.cbbbbabaac.....', '.cbbaaaaac......', 'hcbadaadaacc....', 'h.cdaddadaac....', '...caaaaac......', '..h.ccacc.......', '..h....ca.aa....', '.......ca..aac..', '........ccc.....', '................'],
    ['ww..............', 'www.............', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '..hcbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caddaac.....', 'h....ccacc......', 'h......ca.......', '.......ca...c...', '.......ca..aa...', '........ccaa....', '................'],
    ['...w............', '............w...', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caddaac.....', '.h...ccacc......', '.h.....ca...c...', '.......ca..aa...', 'h......ca.aa....', 'h......ca.......', '........ccc.....', '................'],
  ] },
  'free-sun': { fps: 3, palette: { 'e': '#ffd95e', 'w': '#f4fff9', 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b', 'j': '#ff9d3c' }, frames: [
    ['.............e..', '............ewe.', '.............e..', '................', '....cbcbc.......', '...cbbbbbcbb....', '..cbbbbabaac....', '..cbbdaadac.....', '.cbaadaadacc....', '..caaaaaaaac....', '...caaaaac......', '....ccacc.......', '.......ca...c...', '.......ca..aa...', '........ccaa....', '................'],
    ['..........e.eee.', '...........eeeee', '.....b.b.e.eewee', '....cbcbc..eeeee', '...cbbbbbce.eee.', '...cbbbbaac.....', '...cbbaaac...e..', '...cadaadac.....', '...cdaddadc.....', '....caaaac......', '.....cacc...c...', '......ca...aa...', '.......ca.aa....', '.......ca.......', '........ccc.....', '................'],
    ['...w.w...je.eee.', '.....b.b...eeeee', '....cbcbce.eewee', '..wcbbbbbc.eeeee', '...cbbbbaac.eee.', '...cbbaaac......', '...cadaadac..e.j', '...cdaddadc..j..', '....caaaac......', '.....cacc.......', '......ca....c...', '.......ca..aa...', '.......ca.aa....', '.......ca.......', '........ccc.....', '................'],
    ['.............e..', '............ewe.', '.............e..', '....cbcbc.......', '...cbbbbbcbb....', '..cbbbbabaac....', '..cbbaaaaac.....', '.cbadaadaacc....', '..cadaadaaac....', '...caddaac......', '....ccacc.......', '......ca........', '.......ca...c...', '.......ca..aa...', '........ccaa....', '................'],
    ['................', '................', '................', '................', '....cbcbc.......', '...cbbbbbcbb....', '..cbbbbabaac....', '..cbbaaaaac.....', '.cbadaadaacc....', '..cdaddadaac....', '...caaaaac......', '....ccacc.......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-ladybug': { fps: 3, palette: { 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b', 'i': '#e8483f' }, frames: [
    ['................', '................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaadaadacc...', '...caadaadaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aacii.', '........ccc..dii', '................'],
    ['................', '................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbdaadaaacc...', '...cdaadaaaac...', '....caaaaac.....', '.....ccacc......', '.....d.ca..aa...', '....idica.aac...', '.....i..ccc.....', '................'],
    ['................', '................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaaaaaaacc...', '...cadaadaaac...', '....cdaadac.....', '.....ccacci.....', '.......cai.aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '..........d.....', '.........idi....', '..........i.....', '.......cbcbc....', '......cbbbbbcbb.', '.....cbbbbabaac.', '.....cbbaaaaac..', '...cbadaadaacc..', '....cdaddadaac..', '.....caaaaac....', '......ccacc.....', '........ca.aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '......d.........', '.....idi........', '......i.........', '...cbcbc........', '..cbbbbbcbb.....', '.cbbbbabaac.....', '.cbbaaaaac......', '.cbadaadaacc....', '..cdaddadaac....', '...caaaaac......', '....ccacc.......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['............b.b.', '............iii.', '.............d..', '..........i.....', '.......cbcbc....', '......cbbbbbcbb.', '.....cbbbbabaac.', '.....cbdaadaac..', '...cbaadaadacc..', '....caaaaaaaac..', '.....caaaaac....', '......ccacc.....', '........ca.aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-done': { fps: 6, palette: { 'e': '#ffd95e', 'j': '#ff9d3c', 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b' }, frames: [
    ['................', '......eee.......', '.....eejee......', '......eee.......', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caddaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '................', '......eee.......', '.....eejee......', '......eee.......', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '..cbaaaaaaaacc..', '..cadaaaaadacc..', '...ccaaaaaacc...', '......ccacc.....', '.......caac.aa..', '........cccaaac.', '................'],
    ['......eee.......', '.....eejee...e..', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caddaac.....', '.....ccacc......', '.......ca..c....', '........ccaa....', '.........aa.....', '................', '................', '................'],
    ['...........e....', '...e....eee.....', '.......eejee....', '........eee.e...', '.......cbcbc....', '......cbbbbbcbb.', '.....cbbbbabaac.', '.....cbbaaaaac..', '...cbadaadaacc..', '....cdaddadaac..', '.....caaaaac....', '......ccacc.....', '........ca.aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-mini': { fps: 3, palette: { 'b': '#d6f7e5', 'c': '#3e9c6b', 'a': '#7fd6a8', 'd': '#14352b' }, frames: [
    ['..b.b...', 'cbbbbbc.', 'cbbaaac.', '.cdadac.', '.caaaac.', '..ccac..', '....caaa', '.....ccc'],
    ['.b.b....', 'cbbbbbc.', 'cbbaaac.', '.cadadc.', '.caaaac.', '..ccac..', '....caaa', '.....ccc'],
  ] },
});
// end: free
// engine: glm
Object.assign(SPRITES, {
  'm-glm': { fps: 3, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31' }, frames: [
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['................', '................', '......cccc......', '.....cbbbac.....', '....cbbbbaac....', '...cbbbaaaaac...', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '.....c.c..c.c...', '.....c.......c..', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '...c.c..c.c.....', '..c.......c.....', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaddaaddaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
  ] },
  'glm-move': { fps: 6, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31' }, frames: [
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '....c.c..c.c....', '................'],
    ['................', '.......cc.......', '......cbac......', '.....cbbbac.....', '....cbbaaaac....', '...cbaaaaaaac...', '...caaaaaaaac...', '...caaaaaaaac...', '...caadaadaac...', '...caadaadaac...', '...ccaaaaaacc...', '.....cccccc.....', '.....cc..cc.....', '..b.c.c..c.c.b..', '...c........c...', '................'],
    ['................', '................', '......cccc......', '.....cbbbac.....', '....cbbbbaac....', '...cbbbaaaaac...', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '...c..c..c..c...', '.bc..c....c..cb.', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
  ] },
  'glm-work': { fps: 6, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#f4fffd' }, frames: [
    ['................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....a.c..a.c....', '...a......a.....', '...a......a.....', '.ceecaacceecaac.', '.cccccccccccccc.', '................'],
    ['................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.a..a.c....', '.....a....a.....', '.caaceecceecaac.', '.cccccccccccccc.', '................'],
    ['................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....a.a..a.a....', '...a.a....a.a...', '...a.a....a..a..', '.ceeceecceeceec.', '.cccccccccccccc.', '................'],
    ['................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.a..c.a....', '.....a.......a..', '.caaceeccaaceec.', '.cccccccccccccc.', '................'],
  ] },
  'glm-glow': { fps: 5, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#f4fffd' }, frames: [
    ['................', '................', '................', '.....eeeeee.....', '....eeeeeeee....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbbcc....', '...cbbbbbaaac...', '.eeeeeeeeeeeeee.', '.eeeeeeeeeeeeee.', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbbbbbbbc..', '..cbbbbbbbbbbc..', '..caaadaadaaac..', '..caaadaadaaac..', '.eeeeeeeeeeeeee.', '..eeeeeeeeeeee..', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccbbbbbbbbcc..', '....cccccccc....', '....b.b..b.b....', '....b.b..b.b....', '...e........e...', '................'],
  ] },
  'glm-bubbles': { fps: 5, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#f4fffd', 'h': '#ff9db0' }, frames: [
    ['................', '................', '................', '......cccc......', '.....cbbbac.....', '.e..cbbbbaac..e.', 'b.bcbbbaaaaacb.b', '.b.cbadaadaac.b.', '...caadaadaac...', '...chaaaaaahc...', '...caaaddaaac...', '....cccccccc....', '.bb..cc..cc.....', '....c.c..c.c....', '....c.c..c.c....', '................'],
    ['................', '................', '......cccc......', '.eb..cbbbac..be.', 'b..b.cbbbac.b..b', 'b..bcbbaaaacb..b', '.bbcbaaaaaaacbb.', '...caadaadaac...', '...caadaadaac...', '.e.chaaaaaahc.e.', 'b.bcaaaddaaacb.b', '.b..cccccccc..b.', '.....cc..cc.....', '....c.c..c.c....', '....c.c..c.c....', '................'],
    ['................', '.eb..........be.', 'b..b..cccc..b..b', 'b..b.cbbbac.b..b', '.bb..cbbbac..bb.', '....cbbaaaac....', '...cbaaaaaaac...', '.e.caadaadaac.e.', 'b.bcaadaadaacb.b', '.b.chaaaaaahc.b.', '...caaaddaaac...', '....cccccccc....', '.....cc..cc.....', '....c.c..c.c....', '....c.c..c.c....', '................'],
    ['................', '................', '................', '......cccc......', '.....cbbbac.....', '.e..cbbbbaac..e.', 'b.bcbbbaaaaacb.b', '.b.cbadaadaac.b.', '...caadaadaac...', '...chaaaaaahc...', '...caaaddaaac...', '....cccccccc....', '.....cc..cc.....', '....c.c..c.c....', '....c.c..c.c....', '................'],
    ['................', '................', '................', '.eb...cccc...be.', 'b..b.cbbbac.b..b', 'b..bcbbbbaacb..b', '.bbcbbbaaaaacbb.', '...cbadaadaac...', '...caadaadaac...', '.e.chaaaaaahc...', 'b.bcaaaddaaac...', '.b..cccccccc....', '.....cc..cc.....', '....c.c..c.c....', '....c.c..c.c....', '................'],
    ['................', '.eb..........be.', 'b..b........b..b', 'b..b..cccc..b..b', '.bb..cbbbac..bb.', '....cbbbbaac....', '...cbbbaaaaac...', '.e.cbadaadaac...', 'b.bcaadaadaac...', '.b.chaaaaaahc...', '...caaaddaaac...', '....cccccccc....', '.....cc..cc.....', '....c.c..c.c....', '....c.c..c.c....', '................'],
  ] },
  'glm-juggle': { fps: 6, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#f4fffd', 'g': '#ffd27a' }, frames: [
    ['................', '....g.....g.....', '...geg...geg....', '....g.ccccg.....', '.....cbbbac.....', '....cbbbbaac....', '.g.cbbbaaaaac...', 'gegcbdaadaaac...', '.g.cadaadaaac...', '.a.caaaaaaaac.a.', '.a.caaaaaaaac.a.', '..a.cccccccc.a..', '...cc.c..c.cc...', '......c..c......', '......c..c......', '................'],
    ['................', '..........g.....', '.........geg....', '..g...ccccg.....', '.geg.cbbbac...g.', '..g.cbbbbaac.geg', '...cbbbaaaaac.g.', '...cbadaadaac...', '...caadaadaac...', '.a.caaaaaaaac.a.', '.a.caaaaaaaac.a.', '..a.cccccccc.a..', '...cc.c..c.cc...', '......c..c......', '......c..c......', '................'],
    ['.......g........', '......geg.......', '.......g........', '......cccc......', '.g...cbbbac...g.', 'geg.cbbbbaac.geg', '.g.cbbbaaaaac.g.', '...cbadaadaac...', '...caadaadaac...', '.a.caaaaaaaac.a.', '.a.caaaaaaaac.a.', '..a.cccccccc.a..', '...cc.c..c.cc...', '......c..c......', '......c..c......', '................'],
    ['................', '....g...........', '...geg..........', '....g.cccc...g..', '.g...cbbbac.geg.', 'geg.cbbbbaac.g..', '.g.cbbbaaaaac...', '...cbaadaadac...', '...caaadaadac...', '.a.caaaaaaaac.a.', '.a.caaaaaaaac.a.', '..a.cccccccc.a..', '...cc.c..c.cc...', '......c..c......', '......c..c......', '................'],
  ] },
  'glm-twirl': { fps: 5, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#f4fffd' }, frames: [
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '.b..c.c..c.c..b.', '...c..c..c..c...', '..c..c....c..c..', '................'],
    ['................', '................', '................', '......cccc......', '.....cbbbac.....', '....cbbbbaac....', '...cbbbaaaaac...', '...cbaaaaaaac...', '...cadaadaaac...', '...cadaadaaac...', '...caaaaaaaac...', '....cccccccc....', '....c.c..c.c....', '.....c.c..c.c...', '......c.c..c.c..', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbbcc....', '...cbbbeebbbc...', '..cbbbbeebbbbc..', '..cbaaaaaaaabc..', '..caaaaaaaaaac..', '..caaaaaaaaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', 'b..c..c..c..c..b', '..c..c....c..c..', '................'],
    ['................', '................', '................', '......cccc......', '.....cabbbc.....', '....caabbbbc....', '...caaaaabbbc...', '...caaaaaaabc...', '...caaadaadac...', '...caaadaadac...', '...caaaaaaaac...', '....cccccccc....', '....c.c..c.c....', '...c.c..c.c.....', '..c.c..c.c......', '................'],
  ] },
  'glm-zip': { fps: 6, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31' }, frames: [
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['................', '.......cc.......', '......cbac......', '.....cbbbac.....', '....cbbaaaac....', '...cbaaaaaaac...', '...caaaaaaaac...', '...caaaaaaaac...', '...caaaaaaaac...', '...caddaaddac...', '...ccaaaaaacc...', '.....cccccc.....', '.....cc..cc.....', '................', '................', '................'],
    ['................', '.......cccc.....', '.....ccbbbacc...', '....cbbbbbaaac..', '...cbbbbaaaaaac.', '...cbaaaaaaaaac.', '...caaddaaddaac.', '...caaddaaddaac.', '...ccaaaaaaaacc.', '.....cccccccc...', '.....c.c..c.c...', '.....c.c..c.c...', '....c..c..c.c...', '..b.c.c....cc...', '.b.b..c....c.b..', '................'],
    ['................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '....c.c..c.c....', '.b....c..c....b.', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '....c.c..c.c....', '................'],
    ['................', '................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '...c..c..c..c...', '................'],
  ] },
  'glm-done': { fps: 5, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#f4fffd', 'g': '#ffd27a', 'h': '#ff9db0' }, frames: [
    ['................', '................', '.e............e.', 'eee...cccc...eee', '.e..cceeebcc..e.', '...ceeeeebbbc...', '..ceeeebbbbbbc..', '..cebbbbbbbbbc..', '..cbbdbbbbdbbc..', '..chdbdbbdbdhc..', '..ccbbbbbbbbcc..', '....cccccccc....', '.e..b.b..b.b..e.', 'eee.b.b..b.b.eee', '.e.b........b.e.', '................'],
    ['..e...e..e...e..', '..g..g....g..g..', 'eggge......eggge', '..g...bbbb...g..', '..e.bbeeebbb.e..', '...beeeeebbbb...', '..beeeebbbbbbb..', '..bebbbbbbbbbb..', '..bbbdbbbbdbbb..', '..bhdbdbbdbdhb..', '..bbbbbbbbbbbb..', '....bbbbbbbb....', '.e..b.b..b.b..e.', 'eee.b.b..b.b.eee', '.e.b........b.e.', '................'],
    ['................', '......e..e......', '................', '......bbbb......', '....bbbbbabb....', '...bbbbbbaaab...', 'e.bbbbbaaaaaab.e', '..bbaaaaaaaaab..', '..baadaaaadaab..', 'e.bhdadaadadhb.e', '..bbaaaaaaaabb..', '....bbbbbbbb....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['................', '................', '.g............g.', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caadaaaadaac..', '..chdadaadadhc..', '..ccaaaaaaaacc..', '....cccccccc....', '..g.c.c..c.c.g..', '....c.c..c.c....', '...c........c...', '................'],
  ] },
  'glm-mini': { fps: 6, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31' }, frames: [
    ['........', '..bbbb..', '.baaaab.', '.adaada.', '.aaaaaa.', '..cccc..', '.c.cc.c.', '........'],
    ['........', '..bbbb..', '.adaada.', '.aaaaaa.', '..cccc..', '.c.cc.c.', '..c..c..', '........'],
  ] },
});
// end: glm
// </cast-art>

// <cast-states> generated by ~/HQ/os/runs/2026-12-12_master-session/hqapp-art/states-art.mjs
// State acts of each engine's character (CAST): think (its reply is not streaming), wait (a card of his is open),
// sleep (its engine is at its limit), oops (the run ended in an error). Each frame starts from that engine's own idle.
Object.assign(SPRITES, {
  'clawd-wait': { fps: 2, palette: { 'a': '#d97757', 'b': '#c4664a', 'c': '#9c4a2f', 'd': '#1a0e0a', 'q': '#FFB547', 'r': '#E8383F', 'w': '#FFF0DC', 'z': '#FFF0DC' }, frames: [
    ['..........qqq...', '............q...', '...........q....', '................', '...........q..aa', '..aaaaaaaaaaaaaa', '..aaaaaaaaaaaaa.', '..aadaaaaaadaa..', '..adadaaaadada..', 'aaaaaaaaaaaaaa..', 'aaaaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['..........qqq...', '............q...', '...........q....', '................', '..............aa', '..aaaaaaaaaaaaaa', '..aaaaaaaaaaaaa.', '..aadaaaaaadaa..', '..adadaaaadada..', 'aaaaaaaaaaaaaa..', 'aaaaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
  ] },
  'clawd-sleep': { fps: 2, palette: { 'a': '#d97757', 'b': '#c4664a', 'c': '#9c4a2f', 'd': '#1a0e0a', 'q': '#FFB547', 'r': '#E8383F', 'w': '#FFF0DC', 'z': '#FFF0DC' }, frames: [
    ['................', '................', '................', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..adddaaaaddda..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['...............z', '..............z.', '........zzz.....', '..........z.....', '........zzz.....', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..adddaaaaddda..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['...........zzzz.', '.............z..', '............z...', '...........zzzz.', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..adddaaaaddda..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['.............z..', '..............z.', '............z...', '................', '................', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..adddaaaaddda..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
  ] },
  'clawd-oops': { fps: 6, palette: { 'a': '#d97757', 'b': '#c4664a', 'c': '#9c4a2f', 'd': '#1a0e0a', 'q': '#FFB547', 'r': '#E8383F', 'w': '#FFF0DC', 'z': '#FFF0DC' }, frames: [
    ['..............r.', '..............r.', '..............r.', '................', '..............r.', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..addaaaaaadda..', '..addaaaaaadda..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['..............r.', '..............r.', '..............r.', '................', '..............r.', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..adaaaaaaaada..', '..aadaaaaaadaa..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['..............r.', '..............r.', '.ww...........r.', '..w.............', '..............r.', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..addaaaaaadda..', '..addaaaaaadda..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
    ['..............r.', '..............r.', '..............r.', '................', '..............r.', '..aaaaaaaaaaaa..', '..aaaaaaaaaaaa..', '..addaaaaaadda..', '..addaaaaaadda..', 'aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', '..aaaaaaaaaaaa..', '..bbbbbbbbbbbb..', '...c.c....c.c...', '...c.c....c.c...', '................'],
  ] },
  'codex-think': { fps: 5, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#77FFE1', 'q': '#FFB547', 'r': '#E8383F', 'z': '#DFE9FF' }, frames: [
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdeddddddcc..', '..cadeddddddca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdededdddcc..', '..cadededdddca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbdedededdcc..', '..cadedededdca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........bb......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddddddddac..', '..cbddddddddcc..', '..caddddddddca..', '..ccddddddddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'codex-wait': { fps: 2, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#77FFE1', 'q': '#FFB547', 'r': '#E8383F', 'z': '#DFE9FF' }, frames: [
    ['............qqq.', '..............q.', '........bb...q..', '........ca......', '.....ccccccc.q..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['............qqq.', '..............q.', '........qq...q..', '........ca......', '.....ccccccc.q..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['............qqq.', '..............q.', '........qq...q..', '........ca......', '.....ccccccc.q..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['............qqq.', '..............q.', '........bb...q..', '........ca......', '.....ccccccc.q..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccadbbbbbaac..', '..cbabdbbbbacc..', '..caadbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'codex-sleep': { fps: 2, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#77FFE1', 'q': '#FFB547', 'r': '#E8383F', 'z': '#DFE9FF' }, frames: [
    ['................', '................', '........cc......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccabbbbbbaac..', '..cbddbbbbbacc..', '..caabbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........cc......', '........ca..zz..', '.....ccccccc.z..', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccabbbbbbaac..', '..cbddbbbbbacc..', '..caabbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['..........zz....', '............zzz.', '........cc....z.', '........ca..zzz.', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccabbbbbbaac..', '..cbddbbbbbacc..', '..caabbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['.............z..', '............z...', '........cc......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccabbbbbbaac..', '..cbddbbbbbacc..', '..caabbbbbbaca..', '..ccabbbddbaac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'codex-oops': { fps: 4, palette: { 'a': '#8fb4ff', 'b': '#c9daff', 'c': '#3e5fa8', 'd': '#0b1020', 'e': '#77FFE1', 'q': '#FFB547', 'r': '#E8383F', 'z': '#DFE9FF' }, frames: [
    ['................', '................', '........rr......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddrddrddac..', '..cbdddrrdddcc..', '..cadddrrdddca..', '..ccddrddrddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........rr......', '........ca......', '.....ccccccc..r.', '...rcbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddrddrddac..', '.rcbdddrrdddcc..', '..cadddrrdddca..', '..ccddrddrddac..', '...cabbbbbbaacr.', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
    ['................', '................', '........rr...r..', '....r...ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddrddrddac..', '..cbdddrrdddcc..', '..cadddrrdddca..', '..ccddrddrddac..', '...cabbbbbbaac..', '..r.caabaaaac...', '.....ccccccc....', '.....ac...ac....', '............r...'],
    ['................', '................', '........rr......', '........ca......', '.....ccccccc....', '....cbbbbbbbc...', '...cbbbbbbbaccc.', '..ccddrddrddac..', '..cbdddrrdddcc..', '..cadddrrdddca..', '..ccddrddrddac..', '...cabbbbbbaac..', '....caabaaaac...', '.....ccccccc....', '.....ac...ac....', '................'],
  ] },
  'glm-think': { fps: 3, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#F4FFFD', 'q': '#FFB547', 'r': '#E8383F' }, frames: [
    ['................', '................', '..............e.', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['................', '............e...', '......cccc....e.', '.....cbbbac.....', '....cbbbbaac....', '...cbbbaaaaac...', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '.....c.c..c.c...', '.....c.......c..', '................'],
    ['..........e.....', '............e...', '..............e.', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaadaadaaac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
  ] },
  'glm-wait': { fps: 2, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#F4FFFD', 'q': '#FFB547', 'r': '#E8383F' }, frames: [
    ['............qqq.', '..............q.', '.............q..', '......cccc......', '....ccbbbacc.q..', '...cbbbbbaaac.b.', '..cbbbbaaaaaacc.', '..cbaaaaaaaaacc.', '..caaadaadaaacc.', '..caaadaadaaacc.', '..ccaaaaaaaaccc.', '....cccccccccc..', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['............qqq.', '..............q.', '.............q..', '......cccc......', '....ccbbbacc.q..', '...cbbbbbaaac..b', '..cbbbbaaaaaacc.', '..cbaaaaaaaaacc.', '..caaadaadaaacc.', '..caaadaadaaacc.', '..ccaaaaaaaaccc.', '....cccccccccc..', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
  ] },
  'glm-sleep': { fps: 2, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#f4fffd' }, frames: [
    ['................', '............eee.', '..............e.', '.............e..', '......cccc..eee.', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaddaaddaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '...c..c..c..c...', '................'],
    ['............eee.', '..............e.', '.eee.........e..', '...e........eee.', '..e.............', '.eee..cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaddaaddaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '................'],
    ['..eee...........', '....e.......b.b.', '...e............', '..eee.......b.b.', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaddaaddaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '...c..c..c..c...', '................'],
    ['................', '................', '................', '......cccc......', '....ccbbbacc....', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaddaaddaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '....c.c..c.c....', '................'],
  ] },
  'glm-oops': { fps: 8, palette: { 'a': '#66d6cf', 'b': '#b8f2ee', 'c': '#2c8c86', 'd': '#122d31', 'e': '#F4FFFD', 'q': '#FFB547', 'r': '#E8383F' }, frames: [
    ['..............r.', '..............r.', '..............r.', '......cccc......', '....ccbbbacc..r.', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaeaadaeac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
    ['..............r.', '..............r.', '......cccc....r.', '.....cbbbac.....', '....cbbbbaac..r.', '...cbbbaaaaac...', '..cbaaaaaaaaac..', '..caaaaaaaaaac..', '..caaaeaadaeac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '.....c.c..c.c...', '.....c.......c..', '................'],
    ['..............r.', '..............r.', '..............r.', '......cccc......', '....ccbbbacc..r.', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaeaadaeac..', '..caaadaadaaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '...c.c..c.c.....', '..c.......c.....', '................'],
    ['..............r.', '..............r.', '..............r.', '......cccc......', '....ccbbbacc..r.', '...cbbbbbaaac...', '..cbbbbaaaaaac..', '..cbaaaaaaaaac..', '..caaaeaaaaeac..', '..caaddaaddaac..', '..ccaaaaaaaacc..', '....cccccccc....', '....c.c..c.c....', '....c.c..c.c....', '...c........c...', '................'],
  ] },
  'gemini-think': { fps: 3, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'g': '#FFFFFF', 'q': '#FFB547', 'r': '#E8383F', 'z': '#E2D4FF' }, frames: [
    ['................', '........b.......', '.......bbb...g..', '..e....bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['................', '........b...g...', '.e.....bbb...g..', '..e....bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['...........g....', '........b...g...', '.e.....bbb...g..', '..e....bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
  ] },
  'gemini-wait': { fps: 2, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'g': '#FFFFFF', 'q': '#FFB547', 'r': '#E8383F', 'z': '#E2D4FF' }, frames: [
    ['............qqq.', '........b.....q.', '.......bbb...q..', '.......bbc......', '......bbbbb..q..', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['........b...qqq.', '.......bbb....q.', '.......bbc...q..', '......bbbbb.....', '.....bbbbaac.q..', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcadaaadacc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................', '................'],
  ] },
  'gemini-sleep': { fps: 2, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'g': '#FFFFFF', 'q': '#FFB547', 'r': '#E8383F', 'z': '#E2D4FF' }, frames: [
    ['................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcaaaaadaac..', '.....bddaaadd...', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['................', '........b...zzz.', '.......bbb....z.', '.......bbc..zzz.', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcaaaaadaac..', '.....bddaaadd...', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['.........bb.....', '........b...zzz.', '.......bbb....z.', '.......bbc..zzz.', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcaaaaadaac..', '.....bddaaadd...', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['.............b..', '........b.....b.', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcaaaaadaac..', '.....bddaaadd...', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
  ] },
  'gemini-oops': { fps: 6, palette: { 'a': '#b18cff', 'b': '#e2d4ff', 'c': '#6f4dcc', 'd': '#241741', 'e': '#f2a3c4', 'g': '#FFFFFF', 'q': '#FFB547', 'r': '#E8383F', 'z': '#E2D4FF' }, frames: [
    ['........r.......', '........b.......', '.......bbb......', '.......bbc...r..', '......bbbbb.....', '...r.bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcagaaadgcc..', '.....baaaaac....', '....r.caaac.....', '.......cac..re..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcagaaadgcc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
    ['................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaaccr.', '..baaadaaadaaac.', '...bcagaaadgcc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '......rcac..eee.', '........b.r..e..', '................', '................'],
    ['................', '........b.......', '.......bbb......', '.......bbc......', '......bbbbb.....', '.....bbbbaac....', '...bbbbbaaaacc..', '..baaadaaadaaac.', '...bcagaaadgcc..', '.....baaaaac....', '......caaac.....', '.......cac...e..', '.......cac..eee.', '........b....e..', '................', '................'],
  ] },
  'free-think': { fps: 3, palette: { 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b', 'e': '#FFD95E', 'q': '#FFB547', 'r': '#E8383F', 'w': '#F4FFF9', 'z': '#F4FFF9', 'i': '#E8483F' }, frames: [
    ['................', '................', '................', '...........b....', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '............c...', '...........b....', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '.............bb.', '............cb..', '...........b....', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['.............ee.', '.............bb.', '............cb..', '...........b....', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['.............ee.', '.............bb.', '............cb..', '...........b....', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '................', '...........b....', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-wait': { fps: 2, palette: { 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b', 'e': '#FFD95E', 'q': '#FFB547', 'r': '#E8383F', 'w': '#F4FFF9', 'z': '#F4FFF9', 'i': '#E8483F' }, frames: [
    ['............qqq.', '..............q.', '.............q..', '................', '.....cbcbc...q..', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['............qqq.', '..............q.', '.............q..', '................', '.....cbcbc...q..', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['............qqq.', '..............q.', '.............q..', '................', '.....cbcbc...q..', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaaaaaaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['............qqq.', '..............q.', '.............q..', '................', '.....cbcbc...q..', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbadaadaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-sleep': { fps: 2, palette: { 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b', 'e': '#FFD95E', 'q': '#FFB547', 'r': '#E8383F', 'w': '#F4FFF9', 'z': '#F4FFF9', 'i': '#E8483F' }, frames: [
    ['................', '................', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaaaaaaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['................', '................', '................', '............zz..', '.....cbcbc...z..', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaaaaaaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['..........zz....', '............zzz.', '..............z.', '............zzz.', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaaaaaaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['.............z..', '............z...', '................', '................', '.....cbcbc......', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbaaaaaaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
  'free-oops': { fps: 6, palette: { 'c': '#3e9c6b', 'b': '#d6f7e5', 'a': '#7fd6a8', 'd': '#14352b', 'e': '#FFD95E', 'q': '#FFB547', 'r': '#E8383F', 'w': '#F4FFF9', 'z': '#F4FFF9', 'i': '#E8483F' }, frames: [
    ['..............r.', '..............r.', '..............r.', '................', '.....cbcbc....r.', '..i.cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbawaawaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['..............r.', '..............r.', '..............r.', '................', '.....cbcbc....r.', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '.icbawaawaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['..............r.', '..............r.', '..............r.', '................', '.....cbcbc....r.', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbawaawaacc...', '...cadaadaaac...', '....caaaaac.....', 'i....ccacc......', '.......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
    ['..............r.', '..............r.', '..............r.', '................', '.....cbcbc....r.', '....cbbbbbcbb...', '...cbbbbabaac...', '...cbbaaaaac....', '..cbawaawaacc...', '...cadaadaaac...', '....caaaaac.....', '.....ccacc......', 'i......ca..aa...', '.......ca.aac...', '........ccc.....', '................'],
  ] },
});
// </cast-states>


// Each engine's character (2026-12-12: "make them animated and like do things like the Claude, but ... do their
// own things"): its idle, how it travels along the work strip, its busy loop (the mark in tab and session lists while
// it works), its finish, an 8px mini for scenes with helpers, and the acts the strip picks from.
// A missing sprite falls back to the idle, so an engine without a full set still shows.
Object.assign(SPRITES, codexStudentSprites(SPRITES['m-codex'], SPRITES['codex-mini']));
const newActs = addMascotActs(SPRITES);
SPRITES['claude-mini'] = { fps: 4, palette: SPRITES['m-claude'].palette, frames: [
  ['........', '..aaaa..', '.aaaaaa.', 'aadaadaa', 'aaaaaaaa', '.bbbbbb.', '..c..c..', '........'],
  ['........', '..aaaa..', '.aaaaaa.', 'aadaadaa', 'aaaaaaaa', '.bbbbbb.', '.c....c.', '........'],
  ['........', '..aaaa..', '.aaaaaa.', 'aaaaaaaa', 'aaaaaaaa', '.bbbbbb.', '..c..c..', '........'],
] };

const castOf = (e, tricks) => {
  const has = (id) => SPRITES[id] ? id : `m-${e}`;
  const solo = [...tricks.map((act) => `${e}-${act}`), ...(newActs[e] ?? [])];
  return { idle: `m-${e}`, move: has(`${e}-move`), work: has(`${e}-work`), done: has(`${e}-done`),
    think: has(`${e}-think`), wait: has(`${e}-wait`), sleep: has(`${e}-sleep`), oops: has(`${e}-oops`),
    mini: `${e}-mini`, solo, acts: [...new Set([has(`${e}-work`), has(`${e}-think`), ...solo])] };
};
export const CAST = {
  claude: { idle: 'm-claude', move: 'clawd-walk', work: 'clawd-type', think: 'clawd-think', wait: 'clawd-wait', sleep: 'clawd-sleep', oops: 'clawd-oops',
    done: 'clawd-cheer', mini: 'claude-mini', solo: newActs.claude,
    acts: [...new Set([...['type', 'think', 'wave', 'jump', 'flip', 'dance', 'juggle', 'yawn', 'read', 'look', 'sneeze', 'chase',
      'skate', 'spin', 'confetti', 'cheer'].map((a) => `clawd-${a}`).filter((id) => SPRITES[id]), ...newActs.claude])] },
  codex: castOf('codex', ['compile', 'scan', 'debug', 'ship', 'reboot']),
  'codex-student': castOf('codex-student', ['study', 'highlight', 'notes', 'graduate']),
  glm: castOf('glm', ['glow', 'bubbles', 'juggle', 'twirl', 'zip']), // its doze became its sleep (at its limit), so it is no idle trick
  gemini: castOf('gemini', ['twins', 'spin', 'wink', 'constellation', 'shoot']),
  free: castOf('free', ['puff', 'sway', 'rain', 'sun', 'ladybug']),
  perplexity: castOf('perplexity', ['index', 'lens', 'bookmark', 'cite', 'file', 'fly', 'hoot']),
  local: castOf('local', ['warm', 'fan', 'ping', 'core', 'pull']),
};

// While a model works it does random things, every act of its cast equally likely, never the same twice in a row
// (2026-12-15: "keep it completely random ... except for when it's like asleep"). Sleep and his open card keep
// their own pose (castSprite).
export function pickAct(engine, last, random = Math.random) {
  const all = (CAST[engine] ?? CAST.claude).acts;
  const pool = all.length > 1 ? all.filter((id) => id !== last) : all;
  return pool[Math.floor(random() * pool.length)];
}

// What a character shows in a state (every place that draws one asks this): idle · work (its reply is streaming) ·
// think (the run is on, nothing is streaming) · wait (a card of his is open) · sleep (its engine is at its limit) ·
// done (it has just finished) · oops (the run ended in an error).
// Where a sprite's 16 px body box starts. A 24 px act carries the 16 px character on a wider stage (hand-drawn ones at
// [4, 2], generated ones name theirs in `at`): every place that draws one lines up on this box, so no act resizes or
// moves the character (2026-12-16).
export const bodyAt = (id) => { const s = SPRITES[id]; return s?.frames[0]?.length === 24 ? s.at ?? [4, 2] : [0, 0]; };
export const castSprite = (engine, state) => CAST[engine]?.[state] || CAST[engine]?.idle || 'm-claude';

// A room's emblem in two more states, made from its own idle loop so every room keeps its character: `-work` (a chat or
// a run is busy in that room) plays it quicker with sparks flying off its corner; `-wait` (a chat in that room is
// paused on a card for him) blinks a small amber mark there. The cues only land on empty cells.
const ROOMS = ['home', 'construction', 'jewelry', 'lab', 'agency', 'nightlife', 'supply', 'brokerage',
  'real-estate', 'trading', 'invoicing', 'resale', 'history', 'news', 'creators', 'finance',
  'personal', 'library', 'os'];
const SPARKS = [[[13, 1], [14, 2]], [[14, 0], [15, 1]], [[15, 2], [14, 3]]]; // three sparks rise and start over
const CUES = { y: '#FFD27A', q: '#FFB547' }; // gold sparks; the UI's waiting colour
export function roomSprite(room, state) {
  // No art of its own: the first theme named as a whole word in the slug (joes-construction -> construction, never boston -> os).
  const theme = Object.hasOwn(SPRITES, room) ? room : ROOMS.find((key) => `-${room}-`.includes(`-${key}-`)) ?? room;
  return (state === 'work' || state === 'wait') && SPRITES[`${theme}-${state}`] ? `${theme}-${state}` : theme;
}
for (const id of ROOMS) {
  const s = SPRITES[id];
  const free = (x, y) => s.frames.every((rows) => rows[y][x] === '.');
  const light = (rows, cells, c) => rows.map((row, y) => [...row].map((cell, x) => (cell === '.' && cells.some(([px, py]) => px === x && py === y) ? c : cell)).join(''));
  let mark = 15; // the rightmost column with room above the emblem for a mark three pixels tall
  while (mark > 7 && !(free(mark, 0) && free(mark, 1) && free(mark, 3))) mark--;
  const palette = { ...s.palette, ...CUES };
  SPRITES[`${id}-work`] = { fps: Math.round(s.fps * 1.6), palette,
    frames: s.frames.map((rows, i) => light(rows, SPARKS[i % 3], 'y')) };
  SPRITES[`${id}-wait`] = { fps: 2, palette,
    frames: s.frames.map((rows, i) => light(rows, (i + 1) % 3 === 0 ? [] : [[mark, 0], [mark, 1], [mark, 3]], 'q')) };
}
