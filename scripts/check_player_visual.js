const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('app/index.html','utf8'), css=fs.readFileSync('app/style.css','utf8');
const icons=[...html.matchAll(/<svg class="stage-icon[^>]*>[^]*?<\/svg>/g)].map(m=>m[0]);
assert.equal(icons.length,3);
for(const icon of icons){assert(icon.includes('stroke-width="1.6"'));assert(icon.includes('viewBox="0 0 24 24"'));assert(icon.includes('stroke-linecap="round"'));assert(icon.includes('stroke-linejoin="round"'));}
assert(icons[0].includes('M4 9h3.5L11.5 5v14l-4-4H4z'));
assert(icons[1].includes('x1="8" y1="4" x2="8" y2="20"'));
assert(icons[2].includes('M20 4 14.4 20'));
assert(/\.stage \.stage-progress-tick\.is-active\s*\{[^}]*box-shadow:0 0 5px rgba\(var\(--player-gold-rgb\),\.38\)/.test(css),'only active progress point gets a subtle glow');
console.log('PASS: optically balanced 24 px controls and active dot glow');
