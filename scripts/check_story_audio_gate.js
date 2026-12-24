const fs=require('fs'),vm=require('vm'),assert=require('assert');
const path=require('path'); const p=path.join(__dirname,'../app/');
const source=fs.readFileSync(p+'player.js','utf8');
function fn(src,n){let i=src.indexOf('function '+n+'('),a=src.indexOf('{',i),d=1,j=a+1;assert(i>=0);while(d&&j<src.length){if(src[j]==='{')d++;else if(src[j]==='}')d--;j++;}return src.slice(i,j)}
function vid(current,buffer=7){return {readyState:3,paused:!current,duration:7,currentTime:0,buffered:{length:1,start:()=>0,end:()=>buffer},classList:{contains:k=>k==='is-current'&&current}}}
let v={navigator:{userAgent:'Android',connection:{type:'wifi',effectiveType:'4g',downlink:12,rtt:25,saveData:false}},current:vid(true),next:vid(false),nextSrc:'next',nextClip:{id:'next'},sourceFor:x=>x.id,pending:false,stallTimer:0,stallRescue:false,stallPending:false,hiResPending:false,hiResSwap:false,manualPaused:false,frozen:false,isSuspended:()=>false,document:{hidden:false},rapidTempo:false,stormActive:false};
vm.createContext(v);vm.runInContext(['isMobileDevice','connectionInfo','constrainedLink','canWarmAudio','bufferedAhead','storyVideoHasReserve','storyLinkFast','canStartStoryAudio','canWarmStoryAudio'].map(n=>fn(source,n)).join('\n'),v);
const verify=(label,expected)=>{const res=vm.runInContext('canWarmStoryAudio()',v);assert.equal(res,expected,label);console.log('PASS',label)};
verify('Android fast WiFi with both video buffers',true);
assert.equal(vm.runInContext('canWarmAudio()',v),false,'Fate policy unchanged');
v.next=vid(false,0.5);verify('next video not buffered',false);assert.equal(vm.runInContext('canStartStoryAudio()',v),false);
v.next=vid(false);v.navigator.connection.type='cellular';v.navigator.connection.downlink=1.4;verify('weak 4G avoids speculative audio',false);assert.equal(vm.runInContext('canStartStoryAudio()',v),true);
v.navigator.connection.downlink=8;verify('fast 4G with available buffer',true);
v.current=vid(true,0.4);verify('4G active clip not buffered',false);
v.current=vid(true);v.navigator.connection.saveData=true;verify('data saver',false);
v.navigator.connection.saveData=false;v.pending=true;verify('swipe handoff pending',false);
v.pending=false;v.nextClip=null;assert.equal(vm.runInContext('canStartStoryAudio()',v),true,'tail without following video');
console.log('PASS last scene does not wait for absent spare');
