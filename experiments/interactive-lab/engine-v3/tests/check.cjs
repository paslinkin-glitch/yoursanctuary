const vm=require('vm'),fs=require('fs'),path=require('path'),assert=require('assert'),C=require('../core.js');
let root=path.resolve(__dirname,'..'),ctx={window:{},document:{baseURI:'https://lab.example/'},URL};vm.runInNewContext(fs.readFileSync(path.join(root,'data/runtime-data.js'),'utf8'),ctx);let D=ctx.window.YSLabData;
let count=0;for(const [id,edges] of Object.entries(D.adjacency)){const queue=[id],seen=new Set(queue);for(const from of queue)for(const e of D.adjacency[from])if(!seen.has(e.to)){seen.add(e.to);queue.push(e.to)}assert.equal(seen.size,11);
for(const h of D.hotspots[id]){const to=C.selectNext({current:id,adj:D.adjacency,scenes:D.scenes,object:h.object,visited:new Set([id])});assert(to);assert(D.scenes[to].objects.includes(h.object));assert(C.zoneAt(h,1));count++;}
for(const q of [720,1080]) if(process.argv.includes('--with-media'))assert(fs.existsSync(path.join(root,new URL(D.scenes[id]['url'+q]).pathname)));
}
for(const id of ['m-3308','m-51791','m-51501','m-100415']){const j=new C.Journey({scenes:D.scenes,adj:D.adjacency,start:id});const n=j.next();assert(n);assert(j.commit(n));assert(j.back());assert.equal(j.current,id);}
console.log(JSON.stringify({sceneCount:Object.keys(D.scenes).length,edges:Object.values(D.adjacency).flat().length,hotspotChecks:count,strongConnectivity:true,historyStartChecks:4}));
