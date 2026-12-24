'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync('app/app.js', 'utf8');
const css = fs.readFileSync('app/style.css', 'utf8');
const sw = fs.readFileSync('app/sw.js', 'utf8');
const src = app.slice(app.indexOf('  function fitStoryCaption()'), app.indexOf('  var captionShowTimer'));
const state = { route: 'journey' };
const style = {fontSize: ''};
let natural = 440;
let base = 20;
const el = {caption: {clientWidth: 320, classList: {contains: () => true}}, captionText: {textContent: 'Последнее тепло растворялось в сумерках', style, getBoundingClientRect: () => ({width: natural})}};
const context = {state, el, window: {getComputedStyle: () => ({fontSize: base + 'px'})}};
vm.createContext(context);
vm.runInContext(src,context);
function fit() { vm.runInContext('fitStoryCaption()',context); }
fit();
assert.ok(parseFloat(style.fontSize) * natural / base <= 318);
assert.ok(parseFloat(style.fontSize) > 14);
natural = 188;
fit(); assert.equal(style.fontSize,''); // short phrase restores original size
natural = 440; el.caption.clientWidth = 285;
fit(); assert.ok(parseFloat(style.fontSize)*natural/base <= 283); // narrow screen
state.route='stars'; el.caption.clientWidth=380;
vm.runInContext('refitVisibleStoryCaption()',context); assert.ok(parseFloat(style.fontSize)*natural/base<=378);
state.route='fate'; style.fontSize=''; fit(); assert.equal(style.fontSize,'');
assert.match(css,/\.stage:not\(\.is-fate-route\) #caption \{[^}]*white-space: nowrap;/);
assert.match(css,/\.stage:not\(\.is-fate-route\) #captionText \{[^}]*display: inline-block;/);
assert.match(app,/fitStoryCaption\(\);\s*if \(el\.caption\) el\.caption\.classList\.add\('is-visible'\)/);
assert.ok(sw.includes("'./fonts/helvetica-story-light.woff2'"));
assert.ok(fs.existsSync('app/fonts/helvetica-story-light.woff2'));
assert.match(css,/\.stage \.stage-brand,\s*\.stage \.stage-counter \{ display:none !important; \}/);
assert.match(css,/\.stage:not\(\.is-fate-route\) #caption \{[^}]*font-weight: 300;/);
console.log('OK: story caption sizing, reset, small display, both stories, Freedom unchanged, reveal ordering, offline font');
