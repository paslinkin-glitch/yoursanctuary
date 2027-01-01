const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const location={search:'?freedomV2=1',href:'https://prototype.yoursanctuary.ru/concept/?freedomV2=1'};
const window={};vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8'),{window,location,URL,URLSearchParams,Set,Math});
assert.equal(window.YSFreedomV2.total,30);assert.equal(window.YSFreedomV2.first,20);assert.equal(window.YSFreedomV2.anchor,'u-37');assert.equal(window.YSFreedomV2.enabled(),true);
const sourceKey=clip=>{const page=String(clip.sourcePage||'');const host=/pexels/i.test(page)?'pexels':(/pixabay/i.test(page)?'pixabay':'local');const match=/(?:id-|video\/)(\d+)/.exec(page);return host+':'+(match?match[1]:String(clip.sourceId||clip.id||''));};
const roles=['persona','shadow','trickster','anima_animus','self'];
let seen=new Set();
for(let seed=1;seed<=300;seed++){let x=seed;const rand=()=>((x=(1664525*x+1013904223)>>>0)/4294967296);const out=window.YSFreedomV2.build([],sourceKey,rand);assert.equal(out.length,30);assert.equal(out[19].id,'u-37');assert.equal(new Set(Array.from(out,sourceKey)).size,30);for(let i=0;i<30;i++){assert.equal(out[i].archetype,roles[i%5]);assert.ok(out[i].url720&&out[i].url1080);}seen.add(Array.from(out,c=>c.id).join(','));}
assert.ok(seen.size>10);location.search='';assert.equal(window.YSFreedomV2.enabled(),false);console.log('PASS all 300 catalogue permutations, fixed anchor 20, roles and uniqueness');
