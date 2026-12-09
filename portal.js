(()=>{'use strict';
const v=document.getElementById('brandVideo'),entry=document.getElementById('entry');
if(!v)return;
const src=v.getAttribute('src'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let generation=0,pending=false,timer=0,attempts=0,enabled=false;
function release(){generation++;pending=false;enabled=false;clearTimeout(timer);v.pause();if(v.hasAttribute('src')){v.removeAttribute('src');v.load()}}
function allowed(){return !document.hidden&&(!entry||(!entry.hidden&&!document.body.classList.contains('is-inside')))}
function sync(){if(!allowed()){release();return}enabled=true;if(!v.hasAttribute('src'))v.src=src;v.muted=true;v.defaultMuted=true;v.defaultPlaybackRate=.75;v.playbackRate=.75;if(motion.matches){v.pause();return}if(pending||!v.paused)return;pending=true;const token=generation;v.play().then(()=>{if(token===generation)attempts=0}).catch(()=>{if(token===generation&&enabled&&attempts++<3){clearTimeout(timer);timer=setTimeout(sync,800*attempts)}}).finally(()=>{if(token===generation)pending=false})}
function ready(){v.classList.add('is-playing')}
v.addEventListener('loadeddata',ready);v.addEventListener('playing',ready);
v.addEventListener('error',()=>{if(enabled&&attempts++<3){clearTimeout(timer);timer=setTimeout(()=>{if(allowed()){v.load();sync()}},1000*attempts)}});
document.addEventListener('visibilitychange',sync);document.addEventListener('pointerdown',()=>{attempts=0;sync()},{passive:true});motion.addEventListener?.('change',sync);addEventListener('pageshow',sync);addEventListener('pagehide',release);
if(entry){const o=new MutationObserver(sync);o.observe(entry,{attributes:true,attributeFilter:['hidden']});o.observe(document.body,{attributes:true,attributeFilter:['class']})}
window.SanctuaryPortal={release,sync};sync();if(v.readyState>=2)ready();
})();