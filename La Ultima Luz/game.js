(() => {
'use strict';
const canvas=document.querySelector('#game'),ctx=canvas.getContext('2d');
const overlay=document.querySelector('#overlay'),start=document.querySelector('#start'),hud=document.querySelector('#hud'),touch=document.querySelector('#touch'),msg=document.querySelector('#message');
const cols=21,rows=15,tile=42, keys=new Set();
if ('ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)) document.body.classList.add('has-touch');
let map,player,monster,fuses,exit,battery,light,running=false,last=0,elapsed=0,notice=0,audio,heartbeat=0;
const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function distances(sx,sy){const d=Array.from({length:rows},()=>Array(cols).fill(-1)),q=[[sx,sy]];d[sy][sx]=0;for(let i=0;i<q.length;i++){let [x,y]=q[i];for(const [dx,dy] of dirs){let nx=x+dx,ny=y+dy;if(ny>=0&&ny<rows&&nx>=0&&nx<cols&&map[ny][nx]===0&&d[ny][nx]<0){d[ny][nx]=d[y][x]+1;q.push([nx,ny])}}}return d}
function generate(){map=Array.from({length:rows},()=>Array(cols).fill(1));function carve(x,y){map[y][x]=0;for(const [dx,dy] of shuffle(dirs.slice())){let nx=x+dx*2,ny=y+dy*2;if(nx>0&&nx<cols-1&&ny>0&&ny<rows-1&&map[ny][nx]){map[y+dy][x+dx]=0;carve(nx,ny)}}}carve(1,1);
// Extra passages make pursuit less predictable and prevent long dead ends.
for(let i=0;i<20;i++){let x=1+Math.floor(Math.random()*(cols-2)),y=1+Math.floor(Math.random()*(rows-2));if(map[y][x]&&((!map[y][x-1]&&!map[y][x+1])||(!map[y-1][x]&&!map[y+1][x])))map[y][x]=0}
let d=distances(1,1),cells=[];for(let y=1;y<rows-1;y++)for(let x=1;x<cols-1;x++)if(d[y][x]>=0)cells.push({x,y,d:d[y][x]});cells.sort((a,b)=>b.d-a.d);exit=cells[0];let candidates=cells.filter(c=>c.d>8&&Math.abs(c.x-exit.x)+Math.abs(c.y-exit.y)>3);shuffle(candidates);fuses=[];for(const c of candidates){if(fuses.every(f=>Math.abs(f.x-c.x)+Math.abs(f.y-c.y)>5)){fuses.push({...c,taken:false});if(fuses.length===3)break}}// Guarantee three objectives even on unusually compact layouts.
for(const c of candidates){if(fuses.length===3)break;if(!fuses.some(f=>f.x===c.x&&f.y===c.y))fuses.push({...c,taken:false})}
player={x:1.5,y:1.5};let spawn=cells.find(c=>c.d>18&&Math.abs(c.x-exit.x)+Math.abs(c.y-exit.y)>4)||cells[Math.floor(cells.length/3)];monster={x:spawn.x+.5,y:spawn.y+.5,target:null};battery=100;light=true;elapsed=0;heartbeat=0;keys.clear();}
function tone(freq,duration,type='sine',volume=.025){if(!audio)return;try{let o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,audio.currentTime);g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+duration)}catch(e){/* Audio is optional; never interrupt a game. */}}
function say(text,time=3){msg.textContent=text;notice=time}
function begin(){generate();running=true;last=0;overlay.style.display='none';hud.hidden=false;touch.hidden=false;document.querySelector('#fuses').textContent='0 / 3';try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume()}catch(e){}say('ENCUENTRA LOS 3 FUSIBLES. NO TE DETENGAS.',5);requestAnimationFrame(loop)}
function walk(x,y){let r=.19;return [[-r,-r],[r,-r],[-r,r],[r,r]].every(([dx,dy])=>{let xx=Math.floor(x+dx),yy=Math.floor(y+dy);return map[yy]&&map[yy][xx]===0})}
function move(o,dx,dy){if(walk(o.x+dx,o.y))o.x+=dx;if(walk(o.x,o.y+dy))o.y+=dy}
function update(dt){elapsed+=dt;let dx=(keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0),dy=(keys.has('arrowdown')||keys.has('s')?1:0)-(keys.has('arrowup')||keys.has('w')?1:0);let len=Math.hypot(dx,dy);if(len)move(player,dx/len*2.5*dt,dy/len*2.5*dt);
if(light){battery=Math.max(0,battery-dt*.7);if(!battery){light=false;say('LA LINTERNA SE HA APAGADO',3)}}else battery=Math.min(100,battery+dt*.35);
for(const f of fuses)if(!f.taken&&Math.hypot(player.x-f.x-.5,player.y-f.y-.5)<.55){f.taken=true;battery=Math.min(100,battery+25);tone(620,.25,'sine',.05);let count=fuses.filter(f=>f.taken).length;document.querySelector('#fuses').textContent=count+' / 3';say(count===3?'YA PUEDES ABRIR LA SALIDA. ¡CORRE!':'FUSIBLE ENCONTRADO · BATERÍA RECARGADA',4)}
if(Math.hypot(player.x-exit.x-.5,player.y-exit.y-.5)<.6){if(fuses.every(f=>f.taken)){end(true);return}else if(notice<=0)say('LA SALIDA NECESITA 3 FUSIBLES',2)}
// Complete each tile before choosing a new one: otherwise the creature can
// turn in the middle of a wall or oscillate at a cell boundary.
if(elapsed>6){
  if(!monster.target){
    let mx=Math.floor(monster.x),my=Math.floor(monster.y),px=Math.floor(player.x),py=Math.floor(player.y);
    if(mx===px&&my===py){monster.target={x:player.x,y:player.y}}
    else{
      let d=distances(px,py);
      let choices=dirs.map(([x,y])=>({x:mx+x,y:my+y})).filter(c=>d[c.y]&&d[c.y][c.x]>=0).sort((a,b)=>d[a.y][a.x]-d[b.y][b.x]);
      if(choices.length)monster.target={x:choices[0].x+.5,y:choices[0].y+.5};
    }
  }
  if(monster.target){
    let tx=monster.target.x-monster.x,ty=monster.target.y-monster.y,dist=Math.hypot(tx,ty),speed=(light?1.18:.88)+fuses.filter(f=>f.taken).length*.10;
    if(dist<.04)monster.target=null;
    else{let step=Math.min(dist,speed*dt);move(monster,tx/dist*step,ty/dist*step)}
  }
}
let danger=Math.hypot(player.x-monster.x,player.y-monster.y);if(danger<.5){end(false);return}heartbeat-=dt;if(danger<5&&heartbeat<=0){tone(55,.18,'sine',Math.max(.02,(5-danger)*.015));heartbeat=Math.max(.35,danger*.25)}
notice-=dt;if(notice<=0)msg.textContent='';document.querySelector('#batteryText').textContent=Math.ceil(battery)+'%';document.querySelector('#batteryFill').style.width=battery+'%';document.querySelector('#batteryFill').style.background=battery<25?'#d77862':'#bddf90';}
function draw(){let w=canvas.width,h=canvas.height;ctx.fillStyle='#090e0b';ctx.fillRect(0,0,w,h);if(!map)return;let ox=w/2-player.x*tile,oy=h/2-player.y*tile;ctx.save();ctx.translate(ox,oy);
for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){let wall=map[y][x];ctx.fillStyle=wall?'#26372e':((x+y)%2?'#18241d':'#1b2820');ctx.fillRect(x*tile,y*tile,tile,tile);if(wall){ctx.fillStyle="#304238";ctx.fillRect(x*tile,y*tile,tile,3);ctx.fillStyle="#1c2b23";ctx.fillRect(x*tile,y*tile+tile-5,tile,5)}else{ctx.strokeStyle="#26352b";ctx.strokeRect(x*tile,y*tile,tile,tile)}}
// Exit and objectives glow through the dark only at close range.
ctx.fillStyle=fuses.every(f=>f.taken)?'#b4e488':'#6d443a';ctx.fillRect(exit.x*tile+7,exit.y*tile+5,tile-14,tile-10);ctx.fillStyle='#18231b';ctx.fillRect(exit.x*tile+11,exit.y*tile+9,tile-22,tile-18);ctx.fillStyle='#cce8a2';ctx.fillRect(exit.x*tile+tile-16,exit.y*tile+tile/2,3,3);
for(const f of fuses)if(!f.taken){ctx.shadowColor='#d2ed97';ctx.shadowBlur=18;ctx.fillStyle='#d2ed97';ctx.fillRect((f.x+.5)*tile-5,(f.y+.5)*tile-8,10,16);ctx.shadowBlur=0;ctx.fillStyle='#37452e';ctx.fillRect((f.x+.5)*tile-3,(f.y+.5)*tile-3,6,3)}
// The figure is visible only within the illuminated area.
ctx.fillStyle='#080a09';ctx.beginPath();ctx.arc(monster.x*tile,monster.y*tile,13,0,Math.PI*2);ctx.fill();ctx.fillStyle='#d78170';ctx.fillRect(monster.x*tile-6,monster.y*tile-3,3,2);ctx.fillRect(monster.x*tile+3,monster.y*tile-3,3,2);
ctx.fillStyle='#d2dfc2';ctx.beginPath();ctx.arc(player.x*tile,player.y*tile,8,0,Math.PI*2);ctx.fill();ctx.restore();
let radius=light?Math.max(100,175+Math.sin(elapsed*8)*3):60;let gradient=ctx.createRadialGradient(w/2,h/2,20,w/2,h/2,radius);gradient.addColorStop(0,'rgba(0,0,0,0)');gradient.addColorStop(.55,'rgba(2,6,4,.25)');gradient.addColorStop(1,'rgba(2,5,3,.97)');ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);let vig=ctx.createRadialGradient(w/2,h/2,100,w/2,h/2,600);vig.addColorStop(0,'transparent');vig.addColorStop(1,'rgba(0,0,0,.75)');ctx.fillStyle=vig;ctx.fillRect(0,0,w,h)}
function end(won){running=false;keys.clear();hud.hidden=true;touch.hidden=true;overlay.style.display='flex';overlay.querySelector('.eyebrow').textContent=won?'TRANSMISIÓN RESTABLECIDA':'SEÑAL PERDIDA';overlay.querySelector('.number').textContent=won?'ARCHIVO 09 / COMPLETADO':'ARCHIVO 09 / TERMINADO';overlay.querySelector('h1').innerHTML=won?'HAS<br><em>ESCAPADO</em><span>.</span>':'TE HA<br><em>ENCONTRADO</em><span>.</span>';overlay.querySelector('p').innerHTML=won?'La puerta se cierra a tu espalda. Por ahora, estás a salvo.':'En la oscuridad, algo sigue esperando.<br>¿Te atreves a volver a entrar?';start.innerHTML='VOLVER A INTENTAR <span>→</span>';tone(won?440:70,.7,won?'sine':'sawtooth',.06)}
function loop(t){if(!running)return;let dt=last?Math.min((t-last)/1000,.05):0;last=t;update(dt);draw();if(running)requestAnimationFrame(loop)}
function toggle(){if(!running)return;if(light)light=false;else if(battery>1)light=true;else say('LA BATERÍA NECESITA RECARGARSE',2)}
start.addEventListener('click',begin);document.addEventListener('keydown',e=>{let k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();if(k===' '&&!e.repeat)toggle();else keys.add(k)});document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>keys.clear());document.querySelectorAll('[data-key]').forEach(b=>{let k=b.dataset.key.toLowerCase();b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k)});for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>keys.delete(k))});document.querySelector('#lightBtn').addEventListener('click',toggle);
generate();draw();
})();
