'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(root,'app/app.js'),'utf8'), css=fs.readFileSync(path.join(root,'app/style.css'),'utf8');
for(const f of ['index.html','landing/index.html']) {
 const s=fs.readFileSync(path.join(root,f),'utf8');
 assert(s.includes("frame.setAttribute('allow', 'fullscreen; autoplay; web-share')"),f+' must delegate Web Share to its player');
}
assert(app.includes("el.finale.classList.add('is-settled', 'is-actions')"),'story card should reveal with its action in one phase');
assert(app.includes("el.fateFinale.classList.add('is-settled', 'is-actions')"),'Freedom should reveal same way');
assert(/#finale \.finale-phrase,\s*#fateFinale \.fate-finale-phrase\s*\{[^}]*clip-path:\s*inset\(50%\)/.test(css),'separate quote not visible at any phase');
const src=app.slice(app.indexOf('  function downloadFateCard() {'),app.indexOf('  function returnToEntry()'));
let saved;
const button={dataset:{},textContent:'Поделиться'},notice={hidden:true,textContent:''};
const sandbox={state:{route:'journey',lang:'ru',fate:{number:'P-537-25'}},el:{storyCard:{toDataURL(){return 'data:image/png;base64,iVBORw0KGgo=';}},storySaveBtn:button,storyShareNotice:notice},
    I18N:{ru:{cardShareUnsupported:'Отправка недоступна',cardDownloadFallback:'Скачать PNG'}},File,atob,Uint8Array,
    navigator:{share(){throw new Error('not supported')},canShare(){return false;}},
    document:{createElement(){return{click(){saved=this.download}}},body:{appendChild(){},removeChild(){}}},track(){}};
vm.runInNewContext(src+'; downloadFateCard();',sandbox);
assert(!saved,'a Share click must not download unexpectedly');
assert(!notice.hidden&&button.textContent==='Скачать PNG','explicit fallback offered');
vm.runInNewContext('downloadFateCard()',sandbox);
assert(saved==='yoursanctuary-journey-P-537-25.png','second deliberate click saves');
console.log('PASS: iframe share permission, unified reveal, explicit download only');
