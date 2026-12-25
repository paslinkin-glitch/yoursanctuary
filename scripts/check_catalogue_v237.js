const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const ctx={window:{},console,Promise,setTimeout};ctx.window.window=ctx.window;vm.createContext(ctx);for(const f of ['videos-data.js','videos-pexels.js','videos-unified.js'])vm.runInContext(fs.readFileSync('app/'+f,'utf8'),ctx);const w=ctx.window;const data=JSON.parse(JSON.stringify({journey:w.VIDEOS_PROD_02,stars:w.VIDEOS_STARS,fate:w.VIDEOS_UNIFIED,archive:w.VIDEOS_FATE_ARCHIVE,legacy:w.VIDEOS_DATA,pexels:w.VIDEOS_PEXELS}));
function hash(v){return crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex')}
assert.equal(hash(data),'f2f90124ae56738d5be91b356b80e8f7ad1869b5f9a0b9c2315d34beb26d36fc','S3 catalogue byte sizes must match the 162 agreed corrections');
for(let k of ['journey','stars','fate'])for(let c of data[k]){delete c.size;delete c.size720;}
assert.equal(hash(data),'9eee8c4782ff49a1c1363741589e128c9ee9e07e2f31d71238b3011c0c3c95f6','all URLs, order, captions, archetypes, durations and legacy lists remain identical');
console.log('PASS: all 100 scenes unchanged except 162 verified sizes');
