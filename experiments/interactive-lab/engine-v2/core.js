(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.YSLabCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
function environment(d=new Date()){
 const h=d.getHours(),m=d.getMonth();
 return {phase:h>=5&&h<11?'morning':h>=11&&h<18?'day':h>=18&&h<21?'evening':'night',season:m===11||m<=1?'winter':m<=4?'spring':m<=7?'summer':'autumn'};
}
function environmentBonus(scene,env){
 if(!env)return 0;
 const t=scene.timeOfDay;
 const phaseFits={morning:['morning','day'],day:['day'],evening:['sunset','twilight'],night:['twilight','sunset']}[env.phase]||[];
 return (phaseFits[0]===t?.045:phaseFits.includes(t)?.015:0)+(scene.observedSeason===env.season?.025:0);
}
function selectNext({current,adj,scenes,visited=new Set(),blocked=new Set(),object=null,env=null,preferences={}}){
 if(!scenes[current]||!adj[current])return null;
 return adj[current].filter(e=>e.allowed&&e.to!==current&&scenes[e.to]&&!visited.has(e.to)&&!blocked.has(e.to)&&(!object||scenes[e.to].objects.includes(object)))
 .map(e=>({id:e.to,score:e.score+environmentBonus(scenes[e.to],env)+Math.min(.04,scenes[e.to].objects.reduce((p,k)=>p+(preferences[k]||0)*.008,0))}))
 .sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))[0]?.id||null;
}
class Journey{
 constructor({scenes,adj,start,saved=null,env=environment()}){
  this.scenes=scenes;this.adj=adj;this.env=env;this.blocked=new Set();
  const fallback=scenes[start]?start:Object.keys(scenes)[0];if(!fallback)throw new Error('Empty catalogue');
  const valid=saved&&saved.v===1&&Array.isArray(saved.history)&&saved.history.length>=1&&saved.history.length<=Object.keys(scenes).length&&saved.history.every(id=>typeof id==='string'&&scenes[id])&&Array.isArray(saved.visited)&&saved.visited.every(id=>typeof id==='string'&&scenes[id])&&new Set(saved.history).size===saved.history.length;
  this.history=valid?saved.history.slice():[fallback];this.visited=new Set(valid?[...saved.visited,...this.history]:this.history);
  this.preferences={};if(valid&&saved.preferences&&typeof saved.preferences==='object')for(const k of Object.keys(saved.preferences))if(/^[a-z_]{1,25}$/.test(k)&&k!=='constructor'&&k!=='__proto__'&&Number.isFinite(saved.preferences[k]))this.preferences[k]=clamp(saved.preferences[k],0,5);
 }
 get current(){return this.history[this.history.length-1];}
 next(object=null){return selectNext({current:this.current,adj:this.adj,scenes:this.scenes,visited:this.visited,blocked:this.blocked,object,env:this.env,preferences:this.preferences});}
 previous(){return this.history.length>1?this.history[this.history.length-2]:null;}
 commit(id,object=null){if(!this.scenes[id]||this.visited.has(id)||this.blocked.has(id)||!(this.adj[this.current]||[]).some(e=>e.to===id&&e.allowed)||object&&!this.scenes[id].objects.includes(object))return false;this.history.push(id);this.visited.add(id);if(object)this.preferences[object]=Math.min(5,(this.preferences[object]||0)+1);return true;}
 back(){if(!this.previous())return false;this.history.pop();return true;}
 block(id){if(this.scenes[id])this.blocked.add(id);}
 unblock(id){this.blocked.delete(id);}
 reset(id){if(!this.scenes[id])return false;this.history=[id];this.visited=new Set([id]);this.blocked.clear();this.preferences={};return true;}
 serialize(){return {v:1,history:this.history.slice(),visited:[...this.visited],preferences:{...this.preferences}};}
}
function zoneAt(zone,time){
 if(!Number.isFinite(time)||time<zone.from||time>zone.to)return null;
 const k=zone.keyframes;if(!k||!k.length)return null;if(time<=k[0].t)return k[0].points;
 for(let i=1;i<k.length;i++){if(time<=k[i].t){let a=k[i-1],b=k[i],f=(time-a.t)/Math.max(.000001,b.t-a.t);return a.points.map(([x,y],j)=>[x+(b.points[j][0]-x)*f,y+(b.points[j][1]-y)*f]);}}
 return k[k.length-1].points;
}
function fitCover(w,h,vw,vh){if(!(w>0&&h>0&&vw>0&&vh>0))return null;const s=Math.max(w/vw,h/vh),width=vw*s,height=vh*s;return {x:(w-width)/2,y:(h-height)/2,width,height,containerWidth:w,containerHeight:h};}
function screenToVideo(x,y,f){if(!f||x<0||x>f.containerWidth||y<0||y>f.containerHeight)return null;const p=[(x-f.x)/f.width,(y-f.y)/f.height];return p.every(v=>v>=0&&v<=1)?p:null;}
function videoToScreen(p,f){return [p[0]*f.width+f.x,p[1]*f.height+f.y];}
function pointInPolygon(p,poly){if(!p||!Array.isArray(poly)||poly.length<3)return false;let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){let [x,y]=poly[i],[xx,yy]=poly[j];if((y>p[1])!==(yy>p[1])&&p[0]<(xx-x)*(p[1]-y)/(yy-y)+x)inside=!inside;}return inside;}
function zoneCenter(poly){return [poly.reduce((s,p)=>s+p[0],0)/poly.length,poly.reduce((s,p)=>s+p[1],0)/poly.length];}
return {Journey,selectNext,zoneAt,fitCover,screenToVideo,videoToScreen,pointInPolygon,zoneCenter,environment,environmentBonus};
});
