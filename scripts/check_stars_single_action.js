'use strict';
const fs=require('fs'),assert=require('assert'),path=require('path');
const app=fs.readFileSync(path.join(__dirname,'../app/app.js'),'utf8');
const render=app.slice(app.indexOf('  function renderFinaleCopy()'),app.indexOf('  function clearFinaleSequence()'));
assert(/el\.finaleStayBtn\.hidden = true;/.test(render),'Stars must not reveal the old stay action');
assert(!/el\.finaleStayBtn\.hidden = state\.route/.test(render),'no route may reveal it');
console.log('PASS: all finale cards have only the Share action');
