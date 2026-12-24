'use strict';
/* Saltwind Vale — Open World Courier
   A hand-drawn top-down open world: cross the whole vale on foot or by
   horse-cart, follow the golden route on the minimap, and carry parcels
   between five landmarks before the festival lanterns are lit.
   Canvas + WebAudio only. No assets, no network. */
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;
const WORLD = { w: 4200, h: 3000 };
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';

/* ---------- deterministic rng ---------- */
let seed = 20261224;
function rnd(){ seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a,b){ return a + rnd() * (b - a); }
function clamp(v,a,b){ return v < a ? a : v > b ? b : v; }
function dist(x1,y1,x2,y2){ return Math.hypot(x2-x1, y2-y1); }
function lerp(a,b,t){ return a + (b-a)*t; }

/* ---------- world layout ---------- */
const LANDMARKS = [
  { id:'harbor',  name:'Saltwind Harbor', x:520,  y:2380, icon:'⚓', color:'#ffd166',
    blurb:'Crates of salt and dried fish wait on the pier.' },
  { id:'market',  name:'Ember Market',    x:1500, y:1750, icon:'🏮', color:'#ff8c66',
    blurb:'Lantern stalls glow under striped awnings.' },
  { id:'mill',    name:'Windmill Hill',   x:2450, y:1050, icon:'✿', color:'#a7e08b',
    blurb:'The great sails turn above golden wheat.' },
  { id:'shrine',  name:'Moon Shrine',     x:3350, y:560,  icon:'☾', color:'#c9b8ff',
    blurb:'Stone lanterns line the quiet mountain path.' },
  { id:'lighthouse', name:'Dawn Lighthouse', x:3720, y:2420, icon:'✦', color:'#8be0ff',
    blurb:'Its beam sweeps the bay every dusk.' },
];
/* road polyline through every landmark */
const ROAD = [
  [520,2380],[900,2150],[1180,1960],[1500,1750],[1850,1520],[2180,1280],
  [2450,1050],[2780,860],[3080,700],[3350,560],[3520,1050],[3620,1600],
  [3680,2050],[3720,2420]
];
function roadDist(x,y){
  let best = 1e9;
  for(let i=0;i<ROAD.length-1;i++){
    const [ax,ay]=ROAD[i], [bx,by]=ROAD[i+1];
    const dx=bx-ax, dy=by-ay, L2=dx*dx+dy*dy;
    let t = L2 ? ((x-ax)*dx+(y-ay)*dy)/L2 : 0; t = clamp(t,0,1);
    best = Math.min(best, dist(x,y,ax+dx*t,ay+dy*t));
  }
  return best;
}
/* river: a sine band running north-south on the west side */
function riverX(y){ return 980 + Math.sin(y*0.0016)*260 + Math.sin(y*0.004)*70; }
function inRiver(x,y){ return Math.abs(x - riverX(y)) < 85; }
function inSea(x,y){ return y > 2720 - Math.sin(x*0.0012)*90; }
function heightAt(x,y){
  return Math.sin(x*0.0009)*Math.cos(y*0.0011)*0.5
       + Math.sin((x+y)*0.00045)*0.5
       + clamp((x-2900)/1300,0,1)*0.9;          /* mountains to the east */
}
function biome(x,y){
  if(inSea(x,y)) return 'sea';
  if(inRiver(x,y)) return 'river';
  const h = heightAt(x,y);
  if(h > 1.05) return 'peak';
  if(h > 0.72) return 'rock';
  if(x > 2050 && x < 2900 && y > 700 && y < 1500) return 'wheat';
  if(x < 1500 && y < 1300) return 'pine';
  return 'grass';
}

/* ---------- scatter props (deterministic) ---------- */
const props = [];
(function scatter(){
  for(let i=0;i<1500;i++){
    const x = rr(60, WORLD.w-60), y = rr(60, WORLD.h-60);
    const b = biome(x,y);
    if(b==='sea'||b==='river') continue;
    if(roadDist(x,y) < 46) continue;
    if(LANDMARKS.some(l=>dist(x,y,l.x,l.y)<190)) continue;
    let kind = 'tuft';
    if(b==='pine') kind = rnd()<0.85?'pine':'rock';
    else if(b==='rock'||b==='peak') kind = rnd()<0.7?'rock':'pine';
    else if(b==='wheat') kind = rnd()<0.8?'wheat':'tuft';
    else kind = rnd()<0.34?'tree':rnd()<0.55?'flower':'tuft';
    props.push({x,y,kind,s:rr(0.75,1.35),ph:rr(0,6.28)});
  }
  /* village houses around market + harbor */
  const villages = [[1500,1750,14],[520,2380,10],[2450,1150,6]];
  for(const [vx,vy,n] of villages)
    for(let i=0;i<n;i++){
      const a = rr(0,6.28), d = rr(120,300);
      const x = vx+Math.cos(a)*d, y = vy+Math.sin(a)*d*0.75;
      if(inRiver(x,y)||inSea(x,y)||roadDist(x,y)<60) continue;
      props.push({x,y,kind:'house',s:rr(0.85,1.2),ph:rr(0,6.28),
                  roof:['#b5523c','#c97b4a','#8a5a44','#a34d5e'][i%4]});
    }
  props.sort((a,b)=>a.y-b.y);
})();

/* collectible star shells */
const shells = [];
for(let i=0;i<24;i++){
  let x,y,tries=0;
  do{ x=rr(150,WORLD.w-150); y=rr(150,WORLD.h-150); tries++; }
  while((inSea(x,y)||inRiver(x,y)) && tries<40);
  shells.push({x,y,got:false,ph:rr(0,6.28)});
}

/* ---------- quests ---------- */
const QUESTS = [
  { from:0, to:1, item:'a crate of sea salt',   reward:40 },
  { from:1, to:2, item:'festival lanterns',     reward:55 },
  { from:2, to:3, item:'a sack of moon flour',  reward:70 },
  { from:3, to:4, item:'a blessed oil flask',   reward:90 },
  { from:4, to:0, item:'the dawn letter',       reward:120 },
];

/* ---------- state ---------- */
const P = { x:600, y:2280, vx:0, vy:0, dir:1, walk:0, stamina:1, mounted:false };
const CART = { x:700, y:2330, angle:0 };
let mode = 'title';            /* title | play | done */
let questIdx = 0, carrying = false, coins = 0, shellCount = 0;
let clockMin = 9*60;           /* 09:00, one game-hour per real minute */
let elapsed = 0, toast = '', toastT = 0, paused = false, muted = false;
let cam = { x:P.x, y:P.y };
const npcs = [];
for(let i=0;i<14;i++){
  const l = LANDMARKS[i % LANDMARKS.length];
  npcs.push({ x:l.x+rr(-220,220), y:l.y+rr(-160,160), tx:0, ty:0, t:rr(0,3),
              hue:['#e07a5f','#81b29a','#f2cc8f','#7f9fb8','#c97b9a'][i%5], walk:rr(0,6) });
  npcs[i].tx = npcs[i].x; npcs[i].ty = npcs[i].y;
}
const birds = [];
for(let i=0;i<9;i++) birds.push({x:rr(0,WORLD.w),y:rr(0,1400),ph:rr(0,6.28),sp:rr(24,44)});

/* ---------- audio ---------- */
let AC=null, master=null;
function audio(){
  if(AC || muted) return;
  try{
    AC = new (window.AudioContext||window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.16; master.connect(AC.destination);
  }catch(e){}
}
function tone(f,d,type='sine',g=0.5,slide=0){
  if(!AC||muted) return;
  const o=AC.createOscillator(), gn=AC.createGain(), t=AC.currentTime;
  o.type=type; o.frequency.setValueAtTime(f,t);
  if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(40,f+slide),t+d);
  gn.gain.setValueAtTime(g,t); gn.gain.exponentialRampToValueAtTime(0.001,t+d);
  o.connect(gn); gn.connect(master); o.start(t); o.stop(t+d);
}
const sfx = {
  pickup(){ tone(660,.12,'triangle',.5); setTimeout(()=>tone(990,.16,'triangle',.5),90); },
  deliver(){ [523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,.22,'triangle',.55),i*110)); },
  shell(){ tone(1320,.1,'sine',.4,500); },
  mount(){ tone(220,.18,'square',.18,-60); },
  step(){ tone(140+Math.random()*40,.05,'sine',.06); },
};

/* ---------- input ---------- */
const keys = {};
addEventListener('keydown', e=>{
  keys[e.key.toLowerCase()] = true;
  audio();
  if(e.key===' '){ e.preventDefault(); interact(); }
  if(e.key.toLowerCase()==='e') interact();
  if(e.key.toLowerCase()==='m'){ muted=!muted; showToast(muted?'Sound off':'Sound on'); }
  if(e.key.toLowerCase()==='p') paused=!paused;
  if(e.key.toLowerCase()==='r' && mode==='done') resetGame();
  if(mode==='title' && (e.key==='Enter'||e.key===' ')) startGame();
});
addEventListener('keyup', e=>{ keys[e.key.toLowerCase()] = false; });
cv.addEventListener('pointerdown', ()=>{ audio(); if(mode==='title') startGame(); });

function startGame(){ if(mode==='title'){ mode='play'; showToast('Pick up the parcel at Saltwind Harbor ⚓'); } }
function resetGame(){
  P.x=600; P.y=2280; P.mounted=false; CART.x=700; CART.y=2330;
  questIdx=0; carrying=false; coins=0; shellCount=0; elapsed=0; clockMin=9*60;
  shells.forEach(s=>s.got=false); mode='play';
  showToast('A new day in Saltwind Vale');
}
function showToast(t){ toast=t; toastT=4.2; }

function questTarget(){
  if(questIdx>=QUESTS.length) return null;
  const q = QUESTS[questIdx];
  return LANDMARKS[carrying ? q.to : q.from];
}
function interact(){
  if(mode!=='play') return;
  /* mount / dismount cart */
  if(!P.mounted && dist(P.x,P.y,CART.x,CART.y)<70){
    P.mounted=true; sfx.mount(); showToast('On the horse-cart — much faster! E to hop off'); return;
  }
  if(P.mounted){ P.mounted=false; P.x=CART.x+34; P.y=CART.y+20; sfx.mount(); return; }
  const t = questTarget(); if(!t) return;
  if(dist(P.x,P.y,t.x,t.y) > 120) return;
  const q = QUESTS[questIdx];
  if(!carrying){
    carrying=true; sfx.pickup();
    showToast('Picked up '+q.item+' → carry it to '+LANDMARKS[q.to].name);
  }else{
    carrying=false; coins+=q.reward; questIdx++; sfx.deliver();
    if(questIdx>=QUESTS.length){ mode='done'; }
    else showToast('Delivered! +'+q.reward+' coins · next parcel at '+LANDMARKS[QUESTS[questIdx].from].name);
  }
}

/* ---------- update ---------- */
let stepT = 0;
function update(dt){
  if(paused) return;
  elapsed += dt;
  clockMin += dt;                       /* 1 game-min per real-sec */
  if(toastT>0) toastT -= dt;
  if(mode!=='play'){ updateAmbient(dt); return; }

  let mx = (keys['d']||keys['arrowright']?1:0) - (keys['a']||keys['arrowleft']?1:0);
  let my = (keys['s']||keys['arrowdown']?1:0) - (keys['w']||keys['arrowup']?1:0);
  const mag = Math.hypot(mx,my) || 1; mx/=mag; my/=mag;
  const sprint = (keys['shift']) && P.stamina>0.02 && !P.mounted;
  let speed = P.mounted ? 430 : sprint ? 300 : 185;
  const b = biome(P.x,P.y);
  if(!P.mounted && (b==='river')) speed *= 0.45;          /* wading */
  if(b==='peak') speed *= 0.6;
  if(roadDist(P.x,P.y) < 40) speed *= 1.18;               /* road bonus */
  if(sprint && (mx||my)) P.stamina = Math.max(0, P.stamina - dt*0.28);
  else P.stamina = Math.min(1, P.stamina + dt*0.16);

  const nx = clamp(P.x + mx*speed*dt, 40, WORLD.w-40);
  const ny = clamp(P.y + my*speed*dt, 40, WORLD.h-40);
  if(!inSea(nx,ny)){ P.x=nx; P.y=ny; }
  else if(!inSea(nx,P.y)) P.x=nx;
  else if(!inSea(P.x,ny)) P.y=ny;
  if(mx) P.dir = mx>0?1:-1;
  if(mx||my){
    P.walk += dt * (P.mounted?7:10);
    stepT -= dt;
    if(stepT<=0 && !P.mounted){ sfx.step(); stepT = sprint?0.26:0.36; }
  }
  if(P.mounted){
    CART.x=P.x; CART.y=P.y;
    if(mx||my) CART.angle = Math.atan2(my,mx);
  }
  /* shells */
  for(const s of shells){
    if(!s.got && dist(P.x,P.y,s.x,s.y)<42){
      s.got=true; shellCount++; coins+=5; sfx.shell();
      showToast('Star shell '+shellCount+'/24 · +5 coins');
    }
  }
  /* auto-prompt near quest target */
  const t = questTarget();
  if(t && dist(P.x,P.y,t.x,t.y)<120 && toastT<=0){
    showToast(carrying ? 'Press E to deliver at '+t.name : 'Press E to pick up the parcel');
    toastT = 1.6;
  }
  updateAmbient(dt);
  cam.x = lerp(cam.x, P.x, 1-Math.pow(0.0015,dt));
  cam.y = lerp(cam.y, P.y, 1-Math.pow(0.0015,dt));
}
function updateAmbient(dt){
  for(const n of npcs){
    n.t -= dt;
    if(n.t<=0){ n.t=rr(2,6); n.tx=clamp(n.x+rr(-260,260),60,WORLD.w-60); n.ty=clamp(n.y+rr(-190,190),60,WORLD.h-60); }
    const d = dist(n.x,n.y,n.tx,n.ty);
    if(d>6){ n.x += (n.tx-n.x)/d*46*dt; n.y += (n.ty-n.y)/d*46*dt; n.walk += dt*8; }
  }
  for(const bd of birds){
    bd.x += bd.sp*dt; bd.y += Math.sin(elapsed*0.7+bd.ph)*14*dt;
    if(bd.x>WORLD.w+80){ bd.x=-80; bd.y=rr(0,1500); }
  }
}

/* ---------- drawing helpers ---------- */
function sx(x){ return x - cam.x + W/2; }
function sy(y){ return y - cam.y + H/2; }
function ellipse(x,y,rx,ry,col){ ctx.fillStyle=col; ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,6.29); ctx.fill(); }
function circle(x,y,r,col){ ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x,y,r,0,6.29); ctx.fill(); }
function rr2(x,y,w,h,r,col){ ctx.fillStyle=col; ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill(); }
function text(t,x,y,size,col,align='left',bold=false){
  ctx.fillStyle=col; ctx.font=(bold?'700 ':'')+size+'px Georgia, serif';
  ctx.textAlign=align; ctx.textBaseline='middle'; ctx.fillText(t,x,y);
}

/* ground tiles, cached pattern by biome */
const TILE = 60;
const BIOME_COL = {
  grass:['#7fae56','#86b45c','#79a852'], pine:['#5d8a52','#64915a','#557f4c'],
  wheat:['#d9b45f','#e2bd68','#d2ab55'], rock:['#9a938a','#a39c92','#918a80'],
  peak:['#cfd6da','#dde4e8','#c2ccd2'], river:['#4d9db8','#55a8c2','#4592ac'],
  sea:['#2e7fa8','#3589b2','#2a759c'],
};
function drawGround(){
  const x0 = Math.floor((cam.x-W/2)/TILE)*TILE, y0 = Math.floor((cam.y-H/2)/TILE)*TILE;
  for(let y=y0;y<cam.y+H/2+TILE;y+=TILE)
    for(let x=x0;x<cam.x+W/2+TILE;x+=TILE){
      if(x<-TILE||y<-TILE||x>WORLD.w||y>WORLD.h){ ctx.fillStyle='#274b3a'; }
      else{
        const b = biome(x+TILE/2,y+TILE/2);
        const cols = BIOME_COL[b];
        const hsh = Math.abs(((x/TILE)*73856093 ^ (y/TILE)*19349663)) % 3;
        ctx.fillStyle = cols[hsh];
      }
      ctx.fillRect(sx(x), sy(y), TILE+1, TILE+1);
    }
  /* smooth river + sea over the tiles */
  ctx.lineCap='round';
  ctx.strokeStyle='#4d9db8'; ctx.lineWidth=172; ctx.beginPath();
  for(let y=Math.floor((cam.y-H/2-100)/60)*60;y<cam.y+H/2+100;y+=60){
    const X=sx(riverX(y)); y<=cam.y-H/2-40?ctx.moveTo(X,sy(y)):ctx.lineTo(X,sy(y));
  }
  ctx.stroke();
  ctx.strokeStyle='rgba(140,210,230,0.55)'; ctx.lineWidth=110; ctx.stroke();
  ctx.fillStyle='#2e7fa8'; ctx.beginPath();
  ctx.moveTo(-20,H+20);
  for(let x=cam.x-W/2-60;x<cam.x+W/2+60;x+=80) ctx.lineTo(sx(x),sy(2720-Math.sin(x*0.0012)*90));
  ctx.lineTo(W+20,H+20); ctx.closePath(); ctx.fill();
  /* river sparkle + sea waves */
  ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2;
  for(let y=Math.floor((cam.y-H/2)/90)*90; y<cam.y+H/2; y+=90){
    const rx = riverX(y);
    if(Math.abs(rx-cam.x)<W/2+160){
      const wob = Math.sin(elapsed*2+y*0.05)*14;
      ctx.beginPath(); ctx.moveTo(sx(rx-46+wob),sy(y)); ctx.lineTo(sx(rx+10+wob),sy(y)); ctx.stroke();
    }
  }
  /* road */
  ctx.lineCap='round'; ctx.lineJoin='round';
  for(const [wdt,col] of [[58,'#c9a876'],[46,'#d8bc8a']]){
    ctx.strokeStyle=col; ctx.lineWidth=wdt; ctx.beginPath();
    ROAD.forEach(([x,y],i)=> i?ctx.lineTo(sx(x),sy(y)):ctx.moveTo(sx(x),sy(y)));
    ctx.stroke();
  }
  ctx.strokeStyle='rgba(120,90,50,0.5)'; ctx.lineWidth=3; ctx.setLineDash([16,22]);
  ctx.beginPath(); ROAD.forEach(([x,y],i)=> i?ctx.lineTo(sx(x),sy(y)):ctx.moveTo(sx(x),sy(y))); ctx.stroke();
  ctx.setLineDash([]);
  /* bridge over river where road crosses */
  const bx = riverX(2020);
  rr2(sx(bx)-95, sy(2020)-30, 190, 60, 8, '#8a6844');
  ctx.fillStyle='#75552f';
  for(let i=0;i<9;i++) ctx.fillRect(sx(bx)-88+i*21, sy(2020)-30, 4, 60);
}

function drawProp(p){
  const x=sx(p.x), y=sy(p.y), s=p.s;
  if(x<-90||x>W+90||y<-110||y>H+90) return;
  const sway = Math.sin(elapsed*1.4+p.ph)*2;
  if(p.kind==='tuft'){
    ctx.strokeStyle='#5d8f3e'; ctx.lineWidth=2;
    for(let i=-2;i<=2;i++){ ctx.beginPath(); ctx.moveTo(x+i*4,y); ctx.lineTo(x+i*6+sway,y-13*s); ctx.stroke(); }
  }else if(p.kind==='flower'){
    circle(x,y-6*s,4*s,['#ff8fab','#ffd166','#c9b8ff'][Math.floor(p.ph)%3]);
    circle(x,y-6*s,1.8*s,'#fff3d6');
  }else if(p.kind==='wheat'){
    ctx.strokeStyle='#b98f2e'; ctx.lineWidth=2;
    for(let i=-2;i<=2;i++){ ctx.beginPath(); ctx.moveTo(x+i*5,y); ctx.lineTo(x+i*7+sway,y-24*s); ctx.stroke();
      circle(x+i*7+sway,y-26*s,3.4*s,'#e8c96a'); }
  }else if(p.kind==='rock'){
    ellipse(x,y-6*s,20*s,13*s,'#8d867c'); ellipse(x-6*s,y-12*s,12*s,8*s,'#a39c92');
  }else if(p.kind==='tree'||p.kind==='pine'){
    ellipse(x,y+3,17*s,6*s,'rgba(0,0,0,0.18)');
    ctx.fillStyle='#6d4c2f'; ctx.fillRect(x-3*s,y-16*s,6*s,16*s);
    if(p.kind==='pine'){
      for(let i=0;i<3;i++){
        const w=(30-i*7)*s, top=y-(26+i*17)*s;
        ctx.fillStyle=['#2f5d3a','#386b44','#417a4e'][i];
        ctx.beginPath(); ctx.moveTo(x-w/2+sway*0.4,top+20*s); ctx.lineTo(x+sway*0.4,top-12*s); ctx.lineTo(x+w/2+sway*0.4,top+20*s); ctx.fill();
      }
    }else{
      circle(x+sway,y-34*s,21*s,'#4e7d3a'); circle(x-14*s+sway,y-24*s,14*s,'#5c8f44');
      circle(x+14*s+sway,y-25*s,15*s,'#679c4c'); circle(x-6*s,y-40*s,3*s,'#e07a5f'); circle(x+9*s,y-30*s,3*s,'#e07a5f');
    }
  }else if(p.kind==='house'){
    ellipse(x,y+16*s,34*s,8*s,'rgba(0,0,0,0.18)');
    rr2(x-28*s,y-24*s,56*s,42*s,4,'#f0e2c8');
    ctx.fillStyle=p.roof; ctx.beginPath();
    ctx.moveTo(x-34*s,y-22*s); ctx.lineTo(x,y-50*s); ctx.lineTo(x+34*s,y-22*s); ctx.fill();
    rr2(x-7*s,y-4*s,14*s,22*s,3,'#7a5230');
    rr2(x-22*s,y-14*s,11*s,11*s,2,'#ffe9a8'); rr2(x+12*s,y-14*s,11*s,11*s,2,'#ffe9a8');
  }
}

function drawLandmark(l){
  const x=sx(l.x), y=sy(l.y);
  if(x<-260||x>W+260||y<-300||y>H+260) return;
  const t = questTarget();
  const isTarget = t && t.id===l.id && mode==='play';
  /* plaza */
  ellipse(x,y+16,105,42,'rgba(240,226,200,0.55)');
  ellipse(x,y+16,105,42,'rgba(0,0,0,0)');
  if(isTarget){
    const pulse = 1+Math.sin(elapsed*4)*0.08;
    ctx.strokeStyle='#ffd166'; ctx.lineWidth=4;
    ctx.beginPath(); ctx.ellipse(x,y+16,112*pulse,46*pulse,0,0,6.29); ctx.stroke();
    const bob = Math.sin(elapsed*3)*7;
    text('▼', x, y-138+bob, 30, '#ffd166', 'center', true);
  }
  if(l.id==='harbor'){
    /* pier + boat */
    rr2(x-150,y+52,300,26,6,'#8a6844');
    ctx.fillStyle='#75552f'; for(let i=0;i<12;i++) ctx.fillRect(x-144+i*25,y+52,4,26);
    const bobY = Math.sin(elapsed*1.6)*4;
    ctx.fillStyle='#a34d3c'; ctx.beginPath();
    ctx.moveTo(x+58,y+96+bobY); ctx.lineTo(x+168,y+96+bobY); ctx.lineTo(x+146,y+122+bobY); ctx.lineTo(x+78,y+122+bobY); ctx.fill();
    ctx.fillStyle='#6d4c2f'; ctx.fillRect(x+110,y+34+bobY,5,64);
    ctx.fillStyle='#fff6e0'; ctx.beginPath();
    ctx.moveTo(x+116,y+38+bobY); ctx.lineTo(x+116,y+92+bobY); ctx.lineTo(x+152,y+92+bobY); ctx.fill();
    for(let i=0;i<5;i++) rr2(x-130+i*38,y+18,30,30,4,['#c98d54','#b57a44'][i%2]);
    text('⚓',x-92,y-44,40,'#fff','center');
  }else if(l.id==='market'){
    for(let i=-1;i<=1;i++){
      const sxp=x+i*96;
      rr2(sxp-42,y-26,84,58,5,'#f0e2c8');
      for(let j=0;j<5;j++){ ctx.fillStyle=j%2?'#fff3d6':'#c9503c';
        ctx.beginPath(); ctx.moveTo(sxp-48+j*20,y-26); ctx.lineTo(sxp-38+j*20,y-56); ctx.lineTo(sxp-28+j*20,y-26); ctx.fill(); }
      circle(sxp-18,y+8,8,'#ff8c66'); circle(sxp+2,y+10,8,'#ffd166'); circle(sxp+20,y+8,8,'#a7e08b');
    }
    /* lantern string */
    ctx.strokeStyle='rgba(90,60,30,0.7)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(x-160,y-96); ctx.quadraticCurveTo(x,y-64,x+160,y-96); ctx.stroke();
    for(let i=0;i<9;i++){
      const u=i/8, lx=lerp(x-160,x+160,u), ly=lerp(y-96,y-96,u)+Math.sin(u*Math.PI)*26;
      circle(lx,ly+12,7,['#ffd166','#ff8c66','#ff8fab'][i%3]);
    }
  }else if(l.id==='mill'){
    ctx.fillStyle='#e8dcc2'; ctx.beginPath();
    ctx.moveTo(x-34,y+34); ctx.lineTo(x-20,y-92); ctx.lineTo(x+20,y-92); ctx.lineTo(x+34,y+34); ctx.fill();
    ctx.fillStyle='#a34d3c'; ctx.beginPath();
    ctx.moveTo(x-28,y-90); ctx.lineTo(x,y-122); ctx.lineTo(x+28,y-90); ctx.fill();
    rr2(x-9,y+2,18,32,4,'#7a5230'); circle(x,y-56,10,'#ffe9a8');
    const a = elapsed*0.55;
    ctx.save(); ctx.translate(x,y-104); ctx.rotate(a);
    for(let i=0;i<4;i++){ ctx.rotate(Math.PI/2);
      rr2(-5,-104,10,104,5,'#d8c9a3'); rr2(2,-100,20,72,4,'rgba(255,246,224,0.92)'); }
    ctx.restore(); circle(x,y-104,9,'#6d4c2f');
  }else if(l.id==='shrine'){
    rr2(x-70,y-6,140,16,4,'#b8b0a4'); rr2(x-52,y-24,104,16,4,'#c6beb0');
    ctx.fillStyle='#c9503c';
    ctx.fillRect(x-58,y-104,13,82); ctx.fillRect(x+45,y-104,13,82);
    rr2(x-84,y-122,168,15,6,'#a83e2e'); rr2(x-66,y-92,132,10,4,'#c9503c');
    for(const dx of [-96,96]){
      rr2(x+dx-8,y-34,16,44,3,'#9a938a'); circle(x+dx,y-44,10,'#ffe9a8');
      ctx.fillStyle='#8d867c'; ctx.beginPath();
      ctx.moveTo(x+dx-15,y-52); ctx.lineTo(x+dx,y-68); ctx.lineTo(x+dx+15,y-52); ctx.fill();
    }
    text('☾',x,y-140,34,'#e6ddff','center',true);
  }else if(l.id==='lighthouse'){
    const grd = ctx.createLinearGradient(x,y-190,x,y+40);
    grd.addColorStop(0,'#f6f0e0'); grd.addColorStop(1,'#e3d5b8');
    ctx.fillStyle=grd; ctx.beginPath();
    ctx.moveTo(x-30,y+40); ctx.lineTo(x-19,y-168); ctx.lineTo(x+19,y-168); ctx.lineTo(x+30,y+40); ctx.fill();
    ctx.fillStyle='#c9503c';
    ctx.beginPath(); ctx.moveTo(x-26,y-34); ctx.lineTo(x+26,y-34); ctx.lineTo(x+23,y-84); ctx.lineTo(x-23,y-84); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x-21,y-128); ctx.lineTo(x+21,y-128); ctx.lineTo(x+19,y-168); ctx.lineTo(x-19,y-168); ctx.fill();
    rr2(x-16,y-196,32,30,5,'#3a4a56'); circle(x,y-181,10,'#ffe9a8');
    ctx.fillStyle='#2c3944'; ctx.beginPath();
    ctx.moveTo(x-22,y-194); ctx.lineTo(x,y-220); ctx.lineTo(x+22,y-194); ctx.fill();
    /* sweeping beam at dusk/night */
    const hr = (clockMin/60)%24;
    if(hr>17.5||hr<6){
      const ba = Math.sin(elapsed*0.5)*0.9;
      ctx.save(); ctx.translate(x,y-181); ctx.rotate(ba);
      const bg = ctx.createLinearGradient(0,0,420,0);
      bg.addColorStop(0,'rgba(255,233,168,0.5)'); bg.addColorStop(1,'rgba(255,233,168,0)');
      ctx.fillStyle=bg; ctx.beginPath();
      ctx.moveTo(0,0); ctx.lineTo(420,-64); ctx.lineTo(420,64); ctx.fill(); ctx.restore();
    }
  }
  /* name plate */
  const label = l.icon+' '+l.name;
  ctx.font='700 19px Georgia, serif';
  const wdt = ctx.measureText(label).width+26;
  rr2(x-wdt/2, y+62, wdt, 32, 16, 'rgba(20,36,44,0.78)');
  text(label, x, y+79, 19, '#fff6e0', 'center', true);
}

function drawPerson(x,y,dir,walk,coat,hat,scale=1){
  const bob = Math.abs(Math.sin(walk))*3*scale;
  ellipse(x,y+4,15*scale,5*scale,'rgba(0,0,0,0.22)');
  const legSwing = Math.sin(walk)*8*scale;
  ctx.strokeStyle='#4a3b2c'; ctx.lineWidth=6*scale; ctx.lineCap='round';
  ctx.beginPath(); ctx.moveTo(x,y-16*scale-bob); ctx.lineTo(x+legSwing,y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x,y-16*scale-bob); ctx.lineTo(x-legSwing,y); ctx.stroke();
  rr2(x-11*scale,y-42*scale-bob,22*scale,30*scale,8*scale,coat);
  ctx.strokeStyle=coat; ctx.lineWidth=6*scale;
  ctx.beginPath(); ctx.moveTo(x,y-36*scale-bob); ctx.lineTo(x+dir*14*scale,y-22*scale-bob+Math.sin(walk)*4); ctx.stroke();
  circle(x,y-52*scale-bob,11*scale,'#f2c49b');
  ctx.fillStyle=hat; ctx.beginPath(); ctx.ellipse(x,y-60*scale-bob,15*scale,5*scale,0,0,6.29); ctx.fill();
  rr2(x-9*scale,y-72*scale-bob,18*scale,12*scale,5*scale,hat);
  circle(x+dir*5*scale,y-52*scale-bob,1.8*scale,'#333');
}
function drawCart(){
  const x=sx(CART.x), y=sy(CART.y);
  if(x<-160||x>W+160||y<-160||y>H+160) return;
  ctx.save(); ctx.translate(x,y);
  const flip = Math.cos(CART.angle)<0?-1:1;
  ctx.scale(flip,1);
  ellipse(0,16,62,12,'rgba(0,0,0,0.22)');
  /* horse */
  const gallop = P.mounted && (keys['w']||keys['a']||keys['s']||keys['d']) ? Math.sin(elapsed*11)*5 : 0;
  ellipse(52,-14,34,17,'#8a5a3b');
  ctx.strokeStyle='#8a5a3b'; ctx.lineWidth=7; ctx.lineCap='round';
  for(const [lx,ph] of [[32,0],[44,3.1],[66,3.1],[76,0]]){
    ctx.beginPath(); ctx.moveTo(lx,-4); ctx.lineTo(lx+Math.sin(elapsed*11+ph)*(gallop?7:0),16); ctx.stroke();
  }
  ctx.save(); ctx.translate(80,-24); ctx.rotate(0.5);
  ellipse(8,0,17,9,'#96653f'); ctx.restore();
  ctx.fillStyle='#5d3d24';
  ctx.beginPath(); ctx.moveTo(62,-32); ctx.quadraticCurveTo(84,-44,92,-28); ctx.quadraticCurveTo(76,-30,68,-20); ctx.fill();
  circle(90,-30,2.4,'#222');
  ctx.strokeStyle='#5d3d24'; ctx.lineWidth=5;
  ctx.beginPath(); ctx.moveTo(20,-20); ctx.quadraticCurveTo(8,-6,12,8); ctx.stroke();
  /* shafts + cart bed */
  ctx.strokeStyle='#6d4c2f'; ctx.lineWidth=4;
  ctx.beginPath(); ctx.moveTo(26,-8); ctx.lineTo(-16,-6); ctx.stroke();
  rr2(-58,-26,52,30,5,'#a8763e');
  ctx.fillStyle='#8a5f2e'; for(let i=0;i<4;i++) ctx.fillRect(-58,-26+i*8,52,3);
  if(carrying){ rr2(-48,-44,32,24,4,'#c98d54'); ctx.strokeStyle='#8a5f2e'; ctx.lineWidth=3;
    ctx.strokeRect(-48,-44,32,24); ctx.beginPath(); ctx.moveTo(-32,-44); ctx.lineTo(-32,-20); ctx.stroke(); }
  for(const wx of [-44,-14]){
    circle(wx,12,13,'#6d4c2f'); circle(wx,12,5,'#d8bc8a');
    ctx.strokeStyle='#d8bc8a'; ctx.lineWidth=2.4;
    const ra = elapsed*(P.mounted?6:0);
    for(let i=0;i<3;i++){ const a=ra+i*2.09;
      ctx.beginPath(); ctx.moveTo(wx,12); ctx.lineTo(wx+Math.cos(a)*12,12+Math.sin(a)*12); ctx.stroke(); }
  }
  ctx.restore();
  if(!P.mounted && mode==='play' && dist(P.x,P.y,CART.x,CART.y)<150)
    text('E — ride the cart', x, y-66, 17, '#fff6e0', 'center', true);
}

/* ---------- HUD ---------- */
function fmtClock(){
  const m = Math.floor(clockMin)%1440;
  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
}
function drawMinimap(){
  const mw=264, mh=188, mx=W-mw-18, my=18;
  rr2(mx-6,my-6,mw+12,mh+12,14,'rgba(16,32,40,0.82)');
  ctx.save(); ctx.beginPath(); ctx.roundRect(mx,my,mw,mh,10); ctx.clip();
  ctx.fillStyle='#6f9c4e'; ctx.fillRect(mx,my,mw,mh);
  const px=x=>mx+x/WORLD.w*mw, py=y=>my+y/WORLD.h*mh;
  /* sea + river */
  ctx.fillStyle='#2e7fa8'; ctx.fillRect(mx,py(2740),mw,mh);
  ctx.strokeStyle='#4d9db8'; ctx.lineWidth=7; ctx.beginPath();
  for(let y=0;y<=WORLD.h;y+=120){ const X=px(riverX(y)); y?ctx.lineTo(X,py(y)):ctx.moveTo(X,py(y)); }
  ctx.stroke();
  /* mountains */
  ctx.fillStyle='rgba(220,228,232,0.85)';
  for(let i=0;i<7;i++){ const X=px(3300+i*120), Y=py(300+(i%3)*260);
    ctx.beginPath(); ctx.moveTo(X-13,Y+10); ctx.lineTo(X,Y-14); ctx.lineTo(X+13,Y+10); ctx.fill(); }
  /* road + golden route to target */
  ctx.strokeStyle='#d8bc8a'; ctx.lineWidth=3; ctx.beginPath();
  ROAD.forEach(([x,y],i)=> i?ctx.lineTo(px(x),py(y)):ctx.moveTo(px(x),py(y))); ctx.stroke();
  const t=questTarget();
  if(t && mode==='play'){
    ctx.strokeStyle='#ffd166'; ctx.lineWidth=3.4; ctx.setLineDash([7,6]);
    ctx.lineDashOffset=-elapsed*26;
    ctx.beginPath(); ctx.moveTo(px(P.x),py(P.y)); ctx.lineTo(px(t.x),py(t.y)); ctx.stroke();
    ctx.setLineDash([]);
    circle(px(t.x),py(t.y),7+Math.sin(elapsed*4)*2,'#ffd166');
  }
  for(const l of LANDMARKS){
    circle(px(l.x),py(l.y),4.6,'#fff6e0');
    text(l.icon,px(l.x),py(l.y)-13,13,'#fff','center',true);
  }
  /* player arrow */
  ctx.save(); ctx.translate(px(P.x),py(P.y));
  circle(0,0,6,'#ff5964'); circle(0,0,2.6,'#fff');
  ctx.restore();
  ctx.restore();
  text('SALTWIND VALE', mx+mw/2, my+mh+22, 13, 'rgba(255,246,224,0.85)', 'center', true);
}
function drawHUD(){
  /* quest card */
  rr2(18,18,392,104,14,'rgba(16,32,40,0.82)');
  const t=questTarget();
  if(mode==='done'){
    text('✦ Festival complete!',38,46,22,'#ffd166','left',true);
    text('Every parcel delivered across the vale.',38,76,17,'#fff6e0');
  }else if(t){
    const q=QUESTS[questIdx];
    text(carrying?'📦 Deliver '+q.item:'📦 Collect '+q.item,38,44,20,'#ffd166','left',true);
    const d=Math.round(dist(P.x,P.y,t.x,t.y)/10);
    text('→ '+t.icon+' '+t.name+' · '+d+' m',38,74,19,'#fff6e0');
    /* progress pips */
    for(let i=0;i<QUESTS.length;i++)
      circle(46+i*26,102,7, i<questIdx?'#a7e08b':i===questIdx?'#ffd166':'rgba(255,255,255,0.3)');
  }
  /* coins / shells / clock */
  rr2(18,134,392,44,12,'rgba(16,32,40,0.72)');
  text('🪙 '+coins,38,157,19,'#ffe9a8','left',true);
  text('🐚 '+shellCount+'/24',150,157,19,'#fff6e0','left',true);
  const hr=(clockMin/60)%24;
  text((hr>6&&hr<18?'☀ ':'☾ ')+fmtClock(),300,157,19,'#cfe8ff','left',true);
  /* stamina */
  rr2(18,H-46,220,16,8,'rgba(16,32,40,0.72)');
  rr2(21,H-43,214*P.stamina,10,5, P.stamina>0.3?'#a7e08b':'#ff8c66');
  text(P.mounted?'🐴 cart':'👣 on foot',252,H-38,16,'rgba(255,246,224,0.9)','left',true);
  /* compass strip */
  const t2=questTarget();
  if(t2 && mode==='play'){
    const ang=Math.atan2(t2.y-P.y,t2.x-P.x);
    const cxp=W/2, cyp=44;
    rr2(cxp-130,cyp-20,260,40,20,'rgba(16,32,40,0.72)');
    text('W',cxp-96,cyp,16,'#cfe8ff','center',true);
    text('N',cxp,cyp,16,'#fff6e0','center',true);
    text('E',cxp+96,cyp,16,'#cfe8ff','center',true);
    const off=clamp(Math.sin(ang+Math.PI/2),-1,1)*96;
    text('◆',cxp+off,cyp,18,'#ffd166','center',true);
  }
  if(toastT>0){
    ctx.font='700 20px Georgia, serif';
    const wdt=ctx.measureText(toast).width+44;
    rr2(W/2-wdt/2,H-104,wdt,44,22,'rgba(16,32,40,'+clamp(toastT,0,0.88)+')');
    text(toast,W/2,H-81,20,'#fff6e0','center',true);
  }
  text('WASD move · Shift sprint · E interact/ride · P pause · M sound',
       W/2,H-20,15,'rgba(255,246,224,0.75)','center');
  if(paused){
    ctx.fillStyle='rgba(10,24,32,0.55)'; ctx.fillRect(0,0,W,H);
    text('Paused — press P to continue',W/2,H/2,34,'#fff6e0','center',true);
  }
}
function dayTint(){
  const hr=(clockMin/60)%24;
  let col=null;
  if(hr>=17&&hr<19.5) col='rgba(255,140,66,'+(0.16*Math.sin((hr-17)/2.5*Math.PI))+')';
  else if(hr>=19.5||hr<5.5) col='rgba(18,28,72,0.34)';
  else if(hr>=5.5&&hr<7.5) col='rgba(255,190,120,0.12)';
  if(col){ ctx.fillStyle=col; ctx.fillRect(0,0,W,H); }
  if(hr>=19.5||hr<5.5){
    for(let i=0;i<70;i++){
      const x=(i*197)%W, y=(i*89)%300;
      circle(x,y,1.4,'rgba(255,255,255,'+(0.35+0.4*Math.abs(Math.sin(elapsed+i)))+')');
    }
  }
}

/* ---------- scenes ---------- */
function drawWorld(){
  drawGround();
  /* shells */
  for(const s of shells){
    if(s.got) continue;
    const x=sx(s.x), y=sy(s.y);
    if(x<-40||x>W+40||y<-40||y>H+40) continue;
    const bob=Math.sin(elapsed*2.6+s.ph)*3;
    circle(x,y+bob,11,'rgba(255,209,102,0.35)');
    text('🐚',x,y+bob,19,'#fff','center');
  }
  const actors=[];
  for(const p of props) actors.push({y:p.y,f:()=>drawProp(p)});
  for(const l of LANDMARKS) actors.push({y:l.y+30,f:()=>drawLandmark(l)});
  for(const n of npcs) actors.push({y:n.y,f:()=>{
    const x=sx(n.x),y=sy(n.y);
    if(x>-60&&x<W+60&&y>-90&&y<H+60) drawPerson(x,y,n.tx>=n.x?1:-1,n.walk,n.hue,'#7a5a3a',0.92);
  }});
  actors.push({y:CART.y+8,f:drawCart});
  if(!P.mounted) actors.push({y:P.y,f:()=>{
    drawPerson(sx(P.x),sy(P.y),P.dir,P.walk,'#2e7f86','#f2cc8f',1.08);
    if(carrying) rr2(sx(P.x)-16,sy(P.y)-96,32,24,4,'#c98d54');
  }});
  else actors.push({y:P.y+9,f:()=>{
    drawPerson(sx(P.x)-30,sy(P.y)-38,P.dir,0,'#2e7f86','#f2cc8f',1.02);
  }});
  actors.sort((a,b)=>a.y-b.y).forEach(a=>a.f());
  /* birds */
  ctx.strokeStyle='rgba(30,50,60,0.75)'; ctx.lineWidth=2.4; ctx.lineCap='round';
  for(const bd of birds){
    const x=sx(bd.x), y=sy(bd.y);
    if(x<-40||x>W+40||y<-40||y>H+40) continue;
    const f=Math.sin(elapsed*9+bd.ph)*6;
    ctx.beginPath();
    ctx.moveTo(x-11,y-f); ctx.quadraticCurveTo(x-3,y+3,x,y);
    ctx.quadraticCurveTo(x+3,y+3,x+11,y-f); ctx.stroke();
  }
  dayTint();
}
function drawTitle(){
  cam.x=2380+Math.sin(elapsed*0.07)*300; cam.y=1180+Math.cos(elapsed*0.05)*180;
  drawWorld();
  const g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'rgba(10,28,38,0.42)'); g.addColorStop(0.55,'rgba(10,28,38,0.10)');
  g.addColorStop(1,'rgba(10,28,38,0.62)');
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  text('⚓  SALTWIND VALE  ✦',W/2,150,64,'#fff6e0','center',true);
  text('— Open World Courier —',W/2,204,28,'#ffd166','center',true);
  text('Cross the whole vale on foot or by horse-cart. Carry five parcels',W/2,262,21,'#fff6e0','center');
  text('between harbor, market, windmill, shrine and lighthouse',W/2,292,21,'#fff6e0','center');
  text('before the festival lanterns are lit. Follow the golden route ◆',W/2,322,21,'#fff6e0','center');
  const pulse=1+Math.sin(elapsed*3)*0.03;
  ctx.save(); ctx.translate(W/2,430); ctx.scale(pulse,pulse);
  rr2(-170,-32,340,64,32,'#ffd166');
  text('▶  Start the route',0,2,27,'#20303a','center',true);
  ctx.restore();
  text('WASD / arrows move · Shift sprint · E pick up, deliver, ride the cart',W/2,520,19,'rgba(255,246,224,0.92)','center');
  text('Collect 24 star shells 🐚 hidden across the vale',W/2,552,19,'rgba(255,246,224,0.92)','center');
}
function drawDone(){
  drawWorld(); drawMinimap();
  ctx.fillStyle='rgba(10,24,40,0.58)'; ctx.fillRect(0,0,W,H);
  for(let i=0;i<46;i++){
    const x=(i*173+Math.sin(elapsed*0.8+i)*30)%W;
    const y=120+((i*97+elapsed*36)%430);
    circle(x,y,6,['#ffd166','#ff8c66','#ff8fab','#a7e08b'][i%4]);
    circle(x,y,2.4,'#fff3d6');
  }
  text('🏮 The festival lanterns are lit! 🏮',W/2,190,46,'#ffd166','center',true);
  text('All five parcels delivered across Saltwind Vale.',W/2,250,24,'#fff6e0','center');
  const mins=Math.floor(elapsed/60), secs=Math.floor(elapsed%60);
  text('Time '+mins+':'+String(secs).padStart(2,'0')+'   ·   🪙 '+coins+' coins   ·   🐚 '+shellCount+'/24 shells',
       W/2,316,26,'#ffe9a8','center',true);
  text('Press R to ride the route again',W/2,392,22,'rgba(255,246,224,0.92)','center');
}

/* ---------- screenshot presets ---------- */
function applyShot(){
  if(!SHOT) return;
  mode='play';
  if(SHOT==='1'){ mode='title'; elapsed=2.2; }
  else if(SHOT==='2'){ /* harbor, on foot with parcel prompt */
    P.x=640; P.y=2260; cam.x=P.x; cam.y=P.y; clockMin=10*60+20; elapsed=6;
    showToast('Press E to pick up the parcel'); toastT=9;
  }
  else if(SHOT==='3'){ /* riding through market, carrying */
    questIdx=1; carrying=true; coins=95; shellCount=7;
    P.x=1420; P.y=1830; P.mounted=true; CART.x=P.x; CART.y=P.y; CART.angle=-0.5;
    cam.x=P.x; cam.y=P.y; clockMin=16*60+40; elapsed=9;
    showToast('Picked up festival lanterns → carry it to Windmill Hill'); toastT=9;
  }
  else if(SHOT==='4'){ /* shrine at dusk, route to lighthouse */
    questIdx=3; carrying=true; coins=220; shellCount=15;
    P.x=3260; P.y=700; P.mounted=true; CART.x=P.x; CART.y=P.y; CART.angle=0.9;
    cam.x=P.x; cam.y=P.y; clockMin=18*60+35; elapsed=12;
    showToast('Picked up a blessed oil flask → carry it to Dawn Lighthouse'); toastT=9;
  }
}
applyShot();

/* ---------- main loop ---------- */
let last=performance.now();
function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  if(!SHOT) update(dt); else { elapsed+=dt*0.25; if(toastT>0)toastT-=dt*0.1; }
  if(mode==='title') drawTitle();
  else if(mode==='done') drawDone();
  else { drawWorld(); drawMinimap(); drawHUD(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
