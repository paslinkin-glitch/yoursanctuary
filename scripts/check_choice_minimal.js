const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = path.join(__dirname,'../app');
const html = fs.readFileSync(path.join(app,'index.html'),'utf8');
const js = fs.readFileSync(path.join(app,'app.js'),'utf8');
const style = html.match(/<style id="story-choice-v2">([\s\S]*?)<\/style>/)[1];
assert(/#storyChoice\s*\{[^}]*background:#0b0d0e/.test(style),'opaque neutral graphite background');
assert(/#storyChoice \.choice-card\s*\{[^}]*border:0;[^}]*box-shadow:none/.test(style),'borderless and shadowless card');
assert(/#storyChoice \.choice-card::before\s*\{[^}]*position:relative/.test(style),'separate image above typography');
assert(/#storyChoice \.choice-card::after\s*\{display:none/.test(style),'no overlay on photos');
assert(/#storyChoice \.choice-title\s*\{[^}]*font:300/.test(style),'light title');
assert(/id="chooseJourneyTitle">Путь</.test(html) && /chooseJourneyTitle'\)\.textContent = ru \? 'Путь'/.test(js),'consistent route label');
for (const id of ['chooseJourney','chooseStars','continueFlow','choiceExit']) {
  assert(new RegExp('<button id="'+id+'"[^>]*type="button"').test(html), id+' is a real button');
}
assert(/#storyChoice \.choice-title\s*\{[^}]*letter-spacing:0;/.test(style),'natural title tracking');
assert(/#storyChoice \.choice-card-meta\s*\{[^}]*opacity:\.9;/.test(style),'readable descriptions');
for (const name of ['journey','stars']) {
  const rule=style.match(new RegExp('#storyChoice \\.choice-'+name+'::before\\{([^}]+)\\}'))?.[1] || '';
  assert(rule.includes('background-size:cover;'),'static '+name+' cover fills every aspect ratio');
  assert(!rule.includes('background-blend-mode') && !rule.includes('filter:'),'color baked into still, no live grading');
}
assert(/#storyChoice \.choice-continue::after\s*\{[^}]*width:16px;[^}]*mask:/.test(style),'consistent vector arrow');
for (const name of ['journey','stars']) {
  assert(style.includes("background-image:url('./assets/choice-"+name+"-v239.webp')"), 'dedicated '+name+' cover');
  assert(fs.existsSync(path.join(app,'assets','choice-'+name+'-v239.webp')), 'cover is present');
}
assert(js.includes("return './assets/story-stars.webp?v=240'"), 'original first-frame poster untouched');
assert(/#storyChoice \.choice-continue\s*\{[^}]*gap:8px;/.test(style),'close optical arrow spacing');
assert(style.includes("stroke-width='1.25'"),'arrow stroke matches light typography');
console.log('PASS: minimal choice screen, embedded typography, route labels and preserved actions');
