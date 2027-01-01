const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const w={}; const ctx=vm.createContext({window:w});
for(const f of ['videos-data.js','videos-pexels.js','videos-unified.js','freedom-experiment.js']){
  vm.runInContext(fs.readFileSync('app/'+f,'utf8'),ctx,{filename:f});
}
const F=w.YSFreedomExperiment;
function key(c){return c.sourceId||c.id;}
const excluded=new Set([...w.VIDEOS_PROD_02,...w.VIDEOS_STARS].map(key));
const pool=w.VIDEOS_UNIFIED.filter(c=>!excluded.has(key(c)));
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
test('30 unique entries with reviewed lake at scene 20, stable and varied',()=>{
  for(let i=1;i<=100;i++){
    const clips=F.build(pool,key,rng(i));
    assert.equal(clips.length,30);
    assert.equal(new Set(clips.map(key)).size,30);
    assert.equal(clips[19].id,'u-37');
    assert.ok(new Set(clips.slice(0,19).map(F.category)).size>=4);
    assert.ok(clips.slice(1,19).filter((c,i)=>F.category(c)===F.category(clips[i])).length<=2);
  }
});
test('branch changes scene 21 but never revises seen entries or membership',()=>{
 const source=F.build(pool,key,rng(93));
 const water=F.choose(source,'water'),mountain=F.choose(source,'mountain');
 assert.equal(F.category(water[20]),'water');
 assert.equal(F.category(mountain[20]),'space');
 assert.notEqual(water[20].id,mountain[20].id);
 assert.deepEqual(water.slice(0,20).map(key),source.slice(0,20).map(key));
 assert.deepEqual(mountain.slice(0,20).map(key),source.slice(0,20).map(key));
 assert.deepEqual(water.map(key).sort(),source.map(key).sort());
 assert.deepEqual(mountain.map(key).sort(),source.map(key).sort());
 assert.deepEqual(F.choose(source,'default').map(key),source.map(key));
});
test('fails closed for missing anchor, insufficient source, or missing branch category',()=>{
 assert.equal(F.build(pool.slice(0,5),key,rng(1)).length,0);
 assert.equal(F.build(pool.filter(c=>c.id!=='u-37'),key,rng(1)).length,0);
 assert.equal(F.build(pool.filter(c=>F.category(c)!=='space'),key,rng(1)).length,0);
});
test('emotional categories do not overwrite the branch direction tags',()=>{
  const emotions=['element','unknown','nostalgia','awe','escapism'];
  const tagged=pool.map((c,i)=>({...c,emotionCategory:emotions[i%5]}));
  const list=F.build(tagged,key,rng(8));
  assert.equal(list.length,30);
  assert.equal(F.choose(list,'water')[20].soundCategory,'water');
  assert.equal(F.choose(list,'mountain')[20].soundCategory,'space');
});
