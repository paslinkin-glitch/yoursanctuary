(() => {
'use strict';
const D=window.YSLabData,C=window.YSLabCore,P=window.SanctuaryPlayer,A=window.SanctuaryAudio;
const el=id=>document.getElementById(id),stage=el('stage'),spots=el('hotspots'),progress=el('progress'),notice=el('notice');
const posterFor=id=>window.YSLabPosters?.[id]||('data/posters/'+id+'.webp');
const STATE_KEY='ys-interactive-lab-v3-state',LIVE_KEY='ys-interactive-lab-v3-live';
let live=true,saved=null;
try{live=localStorage.getItem(LIVE_KEY)!=='0';saved=JSON.parse(localStorage.getItem(STATE_KEY)||'null');}catch(_){}
const currentEnvironment=C.environment();
function initialScene(){
 if(!live)return 'm-51791';
 const phase=currentEnvironment.phase,s=currentEnvironment.season;
 return s==='winter'?'m-3308':phase==='morning'?'m-51791':phase==='night'?'m-51501':'m-100415';
}
let history=new C.Journey({scenes:D.scenes,adj:D.adjacency,start:initialScene(),saved,env:live?currentEnvironment:null});
const restoredHistory=Boolean(saved&&saved.v===1&&Array.isArray(saved.history)&&saved.history.at(-1)===history.current&&saved.history.length===history.history.length);
let displayed=null,pending=null,queued=null,failed=null,explore=false,exploreUntil=0,paused=false,sound=false,gesture=null,tickAt=0,toastTimer=0,lastWheel=0;
const perf={bootAt:performance.now(),firstFrameMs:null,switches:[],gestureResponses:[],errors:[],qualitySamples:[],audioErrors:[],screenshotStates:[]};
function remember(){try{localStorage.setItem(STATE_KEY,JSON.stringify(history.serialize()));localStorage.setItem(LIVE_KEY,live?'1':'0');}catch(_){}}
function scene(id){const s=D.scenes[id];if(!s)return null;return {...s,url:s.url1080,url720:s.url720,url1080:s.url1080,is_finale:false,startAt:0,holdEnd:false};}
function notify(text,ms=2200){notice.textContent=text||'';clearTimeout(toastTimer);if(text&&ms)toastTimer=setTimeout(()=>{notice.textContent='';},ms);}
function responseMark(at){requestAnimationFrame(()=>{perf.gestureResponses.push(Math.round(performance.now()-at));if(perf.gestureResponses.length>120)perf.gestureResponses.shift();});}
function audioFor(id){if(!sound||!id)return;try{const s=D.scenes[id];A.play(s.order,s.archetype);if(paused)A.pause();}catch(e){perf.audioErrors.push(String(e));}}
function setSound(on){
 sound=Boolean(on);el('sound').setAttribute('aria-label',sound?'Выключить звук':'Включить звук');
 el('sound').title=sound?'Выключить звук':'Включить звук';
 el('sound').innerHTML=sound?'<svg viewBox="0 0 24 24"><path d="M4 9h4l4-4v14l-4-4H4zM16 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/></svg>':'<svg viewBox="0 0 24 24"><path d="M4 9h4l4-4v14l-4-4H4zM16 9l5 6m0-6-5 6"/></svg>';
 try{A.setMuted(!sound);if(sound){A.unlock();audioFor(displayed||history.current);}}catch(e){perf.audioErrors.push(String(e));}
}
function setPause(value){paused=Boolean(value);el('play').setAttribute('aria-label',paused?'Воспроизвести':'Пауза');el('play').title=paused?'Воспроизвести':'Пауза';
 el('play').innerHTML=paused?'<svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg>':'<svg viewBox="0 0 24 24"><path d="M9 5v14m6-14v14"/></svg>';
 if(paused){P.pause();if(sound)A.pause();}else{P.resume();if(sound){A.unlock();A.resume();audioFor(displayed);}}
}
function navButtons(){el('back').disabled=!history.previous()&&!pending;el('next').disabled=false;el('explore').disabled=!displayed||!!pending;}
function clearProblem(){el('problem').hidden=true;}
function showProblem(text,{end=false}={}){el('problemText').textContent=text;el('retry').hidden=end;el('skip').hidden=end;el('restart').hidden=false;el('problem').hidden=false;}
function nextAfterTarget(id,kind,obj){
 const visited=new Set(history.visited),prefs={...history.preferences};visited.add(id);
 if(obj)prefs[obj]=Math.min(5,(prefs[obj]||0)+1);
 return C.selectNext({current:id,adj:D.adjacency,scenes:D.scenes,visited,blocked:history.blocked,env:history.env,preferences:prefs});
}
function request(id,kind='next',object=null,retry=false){
 if(!D.scenes[id])return false;
 clearProblem();hideExplore();if(displayed===null){el('poster').src=posterFor(id);}
 const t=performance.now();pending={id,kind,object,retry,t,from:displayed};failed=null;
 navButtons();notify(displayed?'Открываем продолжение':'',900);
 if(paused){paused=false;el('play').setAttribute('aria-label','Пауза');el('play').innerHTML='<svg viewBox="0 0 24 24"><path d="M9 5v14m6-14v14"/></svg>';P.resume();if(sound)A.resume();}
 const target=scene(id),next=scene(nextAfterTarget(id,kind,object)),prev=scene(history.current);
 const ok=P.show(target,next,{fadeMs:220,raw:false,backward:kind==='back',previous:prev&&prev.id!==id?prev:null,retry,poster:displayed?null:posterFor(id)});
 if(!ok){fail(id,'Плеер не принял сцену');return false;}return true;
}
function action(type,object=null){
 const at=performance.now();responseMark(at);if(pending){queued={type,object};notify('Продолжение уже загружается',950);return;}
 let id=type==='back'?history.previous():history.next(object);
 if(!id){
  if(type==='back'){notify('Это начало путешествия');return;}
  if(object){notify('В этом направлении новых сцен пока нет');return;}
  showProblem('На сегодня достаточно. Начать другое путешествие?',{end:true});return;
 }
 request(id,displayed===null&&!restoredHistory?'restart':type,object);
}
function fail(id,msg){
 if(pending&&pending.id!==id)return;
 const f=pending||{id,kind:'initial',object:null,from:displayed,t:performance.now()};
 pending=null;queued=null;failed=f;history.block(id);navButtons();perf.errors.push({id,message:msg,ms:Math.round(performance.now()-f.t)});
 showProblem('Не удалось открыть сцену. Можно повторить или продолжить другим путём.');notify('');
}
P.init();A.setRoute('fate');setSound(false);
P.onReady=clip=>{
 if(!pending||clip.id!==pending.id)return;
 const f=pending;
 if(f.kind==='back'){if(history.previous()!==clip.id){fail(clip.id,'Некорректный возврат');return;}history.back();}
 else if(f.kind==='restart'){history.reset(clip.id);}
 else if(f.kind!=='initial'&&clip.id!==history.current){if(!history.commit(clip.id,f.object)){fail(clip.id,'Недоступный маршрут');return;}}
 displayed=clip.id;pending=null;failed=null;history.unblock(clip.id);el('poster').src=posterFor(clip.id);
 const delay=Math.round(performance.now()-f.t),v=P.active();
 if(perf.firstFrameMs===null)perf.firstFrameMs=Math.round(performance.now()-perf.bootAt);
 perf.switches.push({from:f.from,to:clip.id,ms:delay,width:v&&v.videoWidth||0,quality:P.level(),kind:f.kind});
 remember();navButtons();clearProblem();notify('');audioFor(clip.id);showExplore();
 if(queued){const q=queued;queued=null;setTimeout(()=>{if(!pending)action(q.type,q.object);},80);}
};
P.onError=clip=>{if(clip)fail(clip.id,'Ошибка загрузки или декодирования')};
function newTrip(){if(pending){notify('Подождите завершения загрузки');return;}const start=initialScene();request(start,'restart');}
function hideExplore(){explore=false;exploreUntil=0;spots.replaceChildren();el('explore').setAttribute('aria-pressed','false');el('hint').textContent='Исследуйте пейзаж';}
function showExplore(){
 if(!displayed||pending)return;
 explore=true;exploreUntil=Infinity;el('explore').setAttribute('aria-pressed','true');
 el('hint').textContent='Нажмите на светящуюся точку';renderZones();
}
function toggleExplore(){
 if(!displayed||pending)return;
 if(explore){hideExplore();return;}
 showExplore();
}
function visibleZones(){
 if(!explore||!displayed||pending)return [];
 const v=P.active();if(!v||v.readyState<2||!v.videoWidth||!v.videoHeight)return [];
 const fit=C.fitCover(stage.clientWidth,stage.clientHeight,v.videoWidth,v.videoHeight);
 return (D.hotspots[displayed]||[]).map(z=>{const poly=C.zoneAt(z,v.currentTime);if(!poly||!history.next(z.object))return null;const center=C.videoToScreen(C.zoneCenter(poly),fit);
 if(center[0]<34||center[0]>stage.clientWidth-34||center[1]<78||center[1]>stage.clientHeight-110)return null;
 return {z,poly,center,fit};}).filter(Boolean);
}
function renderZones(){
 if(performance.now()>exploreUntil){if(explore)hideExplore();return;}
 const zones=visibleZones(),ids=new Set(zones.map(x=>x.z.id));
 for(const b of [...spots.querySelectorAll('button')])if(!ids.has(b.dataset.zone))b.remove();
 for(const x of zones){let b=spots.querySelector('[data-zone="'+x.z.id+'"]');
  if(!b){b=document.createElement('button');b.type='button';b.dataset.zone=x.z.id;b.dataset.object=x.z.object;b.textContent=x.z.label;b.setAttribute('aria-label',x.z.label);b.onclick=e=>{e.stopPropagation();action('next',x.z.object);};spots.append(b);}
  b.style.left=x.center[0]+'px';b.style.top=x.center[1]+'px';
 }
}
function tap(x,y){
 if(!explore){toggleExplore();return;}
 for(const q of visibleZones()){const p=C.screenToVideo(x,y,q.fit);if(C.pointInPolygon(p,q.poly)){action('next',q.z.object);return;}}
 notify('Нажмите на светящуюся точку',1300);
}
stage.addEventListener('pointerdown',e=>{if(e.target.closest('button,aside,#problem'))return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY};try{stage.setPointerCapture(e.pointerId);}catch(_){}});
stage.addEventListener('pointercancel',()=>{gesture=null});
stage.addEventListener('pointerup',e=>{if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;const dx=e.clientX-g.x,dy=e.clientY-g.y;
 if(Math.abs(dy)>42&&Math.abs(dy)>Math.abs(dx)*1.15){action(dy<0?'next':'back');return;}if(Math.hypot(dx,dy)<15){const r=stage.getBoundingClientRect();tap(e.clientX-r.left,e.clientY-r.top);}});
stage.addEventListener('wheel',e=>{if(e.target.closest('aside'))return;e.preventDefault();if(Math.abs(e.deltaY)<12||Date.now()-lastWheel<260)return;lastWheel=Date.now();action(e.deltaY>0?'next':'back');},{passive:false});
window.addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('#diagnostics,input'))return;if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();action(e.key==='ArrowUp'?'next':'back');}else if(e.code==='Space'&&e.target===document.body){e.preventDefault();setPause(!paused);}});
el('next').onclick=()=>action('next');el('back').onclick=()=>action('back');el('explore').onclick=toggleExplore;el('play').onclick=()=>setPause(!paused);el('sound').onclick=()=>setSound(!sound);
el('retry').onclick=()=>{if(!failed)return;const f=failed;history.unblock(f.id);request(f.id,f.kind,f.object,true);};el('skip').onclick=()=>{clearProblem();if(failed){history.block(failed.id);failed=null;}action('next');};el('restart').onclick=newTrip;
el('info').onclick=()=>{el('diagnostics').hidden=false;el('liveMode').checked=live;showMetrics();};el('closeDiag').onclick=()=>el('diagnostics').hidden=true;el('newTrip').onclick=()=>{el('diagnostics').hidden=true;newTrip();};
el('liveMode').checked=live;el('liveMode').onchange=()=>{live=el('liveMode').checked;history.env=live?C.environment():null;remember();showMetrics();};
window.addEventListener('online',()=>{if(failed)notify('Соединение восстановлено. Можно повторить.',3000);});
window.addEventListener('offline',()=>{notify('Нет соединения. Оставляем текущий кадр.',3000);});
window.addEventListener('pagehide',()=>{remember();P.pause();if(sound)A.pause();});
window.addEventListener('pageshow',event=>{if(event.persisted&&!paused){P.resume();if(sound)A.resume();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&sound)A.pause();else if(sound&&!paused)A.resume();});
function audioState(){try{return {enabled:sound,key:A.current(),position:A.position(),unlocked:A.isUnlocked()}}catch(_){return {enabled:sound}}}
function snapshot(){const v=P.active();let q=null;try{const d=v?.getVideoPlaybackQuality();if(d)q={frames:d.totalVideoFrames,dropped:d.droppedVideoFrames};}catch(_){}return {displayed,pending:pending?.id||null,queued:queued?.type||null,history:history.history.slice(),visited:[...history.visited],objects:displayed?D.scenes[displayed].objects:[],width:v?.videoWidth||0,height:v?.videoHeight||0,readyState:v?.readyState||0,time:v?.currentTime||0,paused,quality:P.level(),videoSlots:document.querySelectorAll('video').length,videoQuality:q,playerStats:P.stats(),audio:audioState(),environment:history.env,metrics:{firstFrameMs:perf.firstFrameMs,switches:perf.switches.slice(),gestureResponses:perf.gestureResponses.slice(),errors:perf.errors.slice(),audioErrors:perf.audioErrors.slice(),jsHeapBytes:performance.memory?.usedJSHeapSize||null}};}
function showMetrics(){const s=snapshot();el('metrics').textContent=['Сцена: '+(s.displayed||'загрузка'),'Качество: '+s.quality+'p','Первый кадр: '+(perf.firstFrameMs??'—')+' мс','Последний переход: '+(perf.switches.at(-1)?.ms??'—')+' мс','Видеослоты: '+s.videoSlots,'Пропущено кадров: '+(s.videoQuality?.dropped??'—'),'История: '+s.history.join(' / '),'Ошибки: '+perf.errors.length,'Время/сезон: '+(history.env?history.env.phase+' · '+history.env.season:'отключено')].join('\n');}
function tick(t){
 const v=P.active();if(v&&v.duration>0&&displayed&&!pending)progress.style.width=(Math.min(1,v.currentTime/v.duration)*100)+'%';
 if(t-tickAt>=100){tickAt=t;if(explore)renderZones();if(!el('diagnostics').hidden)showMetrics();}
 requestAnimationFrame(tick);
}
window.YSLab={snapshot,visibleZones:()=>visibleZones().map(z=>({id:z.z.id,object:z.z.object,center:z.center})),version:'3.1-lab'};
navButtons();el('poster').src=posterFor(history.current);request(history.current,'initial');requestAnimationFrame(tick);
})();
