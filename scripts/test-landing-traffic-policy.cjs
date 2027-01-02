const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8'),origin='https://yoursanctuary.ru/';
const tags=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
const policy=html.match(/<script id="ys-traffic-policy">([\s\S]*?)<\/script>/)?.[1];
const ym=tags.find(s=>s.includes("window.ym(115057699,'init'")),ga=tags.find(s=>s.includes("G-D7QDP5G6DG"));
assert(ym&&ga,'missing tracker code');
const link=html.match(/id="watch-now" href="([^"]+)"/)[1],linkRule=html.split('\n').find(x=>x.includes('watch.href = window.ysTrafficMode.prototypeHref'));
let store=new Map();
function run(q,privacy={},blocked=false){
 let loaded=[],watch={href:link};const window={},localStorage={getItem(k){if(blocked)throw Error();return store.get(k)||null},setItem(k,v){if(blocked)throw Error();store.set(k,v)},removeItem(k){if(blocked)throw Error();store.delete(k)}};
 const ctx=vm.createContext({window,localStorage,location:new URL(origin+q),navigator:privacy,URL,URLSearchParams,document:{createElement(){return {}},head:{appendChild(s){loaded.push(s.src)}}},watch});
 if(policy)vm.runInContext(policy,ctx);
 vm.runInContext(ym,ctx);vm.runInContext(ga,ctx);
 if(linkRule)vm.runInContext(linkRule,ctx);
 return {tags:loaded.length,href:new URL(watch.href)};
}
let fails=0;
function check(name,q,want,expected,privacy,blocked){try{const r=run(q,privacy,blocked);assert.equal(r.tags,want,'tracking scripts');assert.equal(r.href.search,expected,'prototype query');console.log('PASS',name)}catch(e){fails++;console.error('FAIL',name,e.message)}}
check('ordinary visit','',2,'');
check('QA never becomes public prototype visit','?verify=1',0,'?verify=1');
check('QA flag presence normalized','?verify=other',0,'?verify=1');
check('owner opt-out','?internal=1',0,'?internal=1');
check('owner persists on landing and prototype','',0,'?internal=1');
check('owner opt-out reset','?internal=0',2,'?internal=0');
check('normal after reset','',2,'');
check('DNT','',0,'',{doNotTrack:'1'});
check('private mode localStorage unavailable','?internal=1',0,'?internal=1',{},true);
console.log('failures',fails);process.exitCode=fails?1:0;
