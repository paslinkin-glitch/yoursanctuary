'use strict';
const fs=require('fs'), assert=require('assert'), path=require('path');
const root=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(root,'app/style.css'),'utf8'),html=fs.readFileSync(path.join(root,'app/index.html'),'utf8'),js=fs.readFileSync(path.join(root,'app/app.js'),'utf8'),sw=fs.readFileSync(path.join(root,'app/sw.js'),'utf8');
assert(/--sans:\s*"YS Story Helvetica"/.test(css)&&/--serif:\s*"YS Story Helvetica"/.test(css),'interface uses bundled Helvetica');
assert(!/font-family:['"]?(?:Manrope|Cormorant Garamond)|\bManrope,sans-serif\b/.test(css),'legacy faces not used');
assert(html.includes('id="entryMinimalWordmark"'),'one clean wordmark on entrance');
assert(/#entry:not\(\[hidden\]\) \.entry-bg\s*\{[^}]*radial-gradient/.test(css),'dark ambient background is CSS only');
assert(!/entry-portal-v234\.webp/.test(css),'no entrance photograph');
assert(/#entry \.entry-minimal-wordmark\s*\{[^}]*white-space:nowrap/.test(css),'one line title');
assert(/@keyframes entry-ambient-drift/.test(css),'ambient light animation');
assert(!/entry-portal-v234\.webp/.test(sw),'photo not downloaded in startup shell');
assert(/swipeHint: 'Свайпни вверх'/.test(js),'single localized swipe hint');
assert(/dy < ENTRY_SWIPE && Math\.abs\(dy\) > Math\.abs\(dx\) && dt < 900/.test(js),'original swipe threshold stays');
assert(/return readRouteParam\(\) \|\| 'fate';/.test(js),'original direct boot stays');
for(const f of ['index.html','landing/index.html']){
 const h=fs.readFileSync(path.join(root,f),'utf8');
 assert(/@font-face\{font-family:"YS Helvetica";src:url\("assets\/helvetica-regular\.woff2"\)/.test(h),'landing bundles the font');
 assert(fs.existsSync(path.join(root,path.dirname(f),'assets/helvetica-regular.woff2')));
}
assert(/#entry \.entry-swipe-hint #swipeHintText\s*\{[^}]*clip-path:inset\(50%\)/.test(css),'visible instruction replaced by an accessible gesture cue');
assert(/@keyframes entry-gesture-rise/.test(css),'upward gesture cue animates');
assert(/@media\(prefers-reduced-motion:reduce\)\s*\{\s*#entry \.entry-swipe-arrow\s*\{[^}]*animation:none!important/.test(css),'reduced motion stops cue');
assert(/id="lang" role="group"[^>]*>[\s\S]*?data-lang="ru"[\s\S]*?data-lang="en"[\s\S]*?<\/div>\s*<img class="entry-brand-mark"/.test(html),'visible RU / EN control outside hidden menu');
assert(/#entry > \.entry-lang\s*\{[^}]*z-index:8/.test(css),'standalone language switch');
assert(js.includes("url.searchParams.set('lang', state.lang)")&&js.includes("event.target.closest('#lang')"),'manual locale survives query and does not enter by swipe');
console.log('PASS: minimal entry, embedded Helvetica, preserved route and swipe architecture');
