const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),C=require('../core.js');
class E {
 constructor(){this.children=[];this.dataset={};this.style={};this.attrs={};this.clientWidth=450;this.clientHeight=800;}
 setAttribute(k,v){this.attrs[k]=String(v);}
 querySelectorAll(){return this.children;}
 querySelector(sel){return this.children.find(e=>sel.includes('"'+e.dataset.zone+'"'))||null;}
 replaceChildren(){this.children=[];}
 append(b){b.parent=this;this.children.push(b);}
 remove(){this.parent.children=this.parent.children.filter(x=>x!==this);}
 addEventListener(){}
}
const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,new E());return elements.get(id);};
let now=100, frame, target;
const v={videoWidth:1080,videoHeight:1920,readyState:4,duration:10,currentTime:1};
const P={init(){},show(t){target=t;return true;},active(){return v;},level(){return 1080;},stats(){return{}},resume(){},pause(){}};
const A={setRoute(){},setMuted(){}};
const window={YSLabCore:C,SanctuaryPlayer:P,SanctuaryAudio:A,addEventListener(){}};
const context=vm.createContext({window,document:{getElementById:el,createElement:()=>new E(),baseURI:'https://lab.example/',addEventListener(){},querySelectorAll:()=>[{},{}]},localStorage:{getItem(){return null;},setItem(){}},URL,performance:{now:()=>now},requestAnimationFrame:f=>{frame=f},setTimeout:()=>0,clearTimeout(){},console});
vm.runInContext(fs.readFileSync('data/runtime-data.js','utf8'),context);
vm.runInContext(fs.readFileSync('app.js','utf8'),context);
P.onReady(target);now+=150;frame(now);
assert(el('hotspots').children.length>0,'Hotspots must appear automatically on first scene, without any tap');
assert.equal(el('explore').attrs['aria-pressed'],'true');
now+=12500;frame(now);
assert(el('hotspots').children.length>0,'Markers remain available past the old 9s timeout');
const first=el('hotspots').children[0],before=target.id;
first.onclick({stopPropagation(){}});
assert.notEqual(target.id,before,'Direct glow click requests another scene');
assert.equal(el('hotspots').children.length,0,'Old points vanish while next scene loads');
P.onReady(target);now+=150;frame(now);
assert(el('hotspots').children.length>0,'Next scene automatically shows its glow markers');
console.log('PASS: automatic markers, persistent availability, direct click, scene change');
