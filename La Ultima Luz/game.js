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
player={x:1.5,y:1.5,angle:map[1][2]===0?0:Math.PI/2};let spawn=cells.find(c=>c.d>18&&Math.abs(c.x-exit.x)+Math.abs(c.y-exit.y)>4)||cells[Math.floor(cells.length/3)];monster={x:spawn.x+.5,y:spawn.y+.5,target:null};battery=100;light=true;elapsed=0;heartbeat=0;keys.clear();}
function tone(freq,duration,type='sine',volume=.025){if(!audio)return;try{let o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,audio.currentTime);g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+duration)}catch(e){/* Audio is optional; never interrupt a game. */}}
function say(text,time=3){msg.textContent=text;notice=time}
function begin(){generate();running=true;last=0;overlay.style.display='none';hud.hidden=false;touch.hidden=false;document.querySelector('#fuses').textContent='0 / 3';try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume()}catch(e){}say('ENCUENTRA LOS 3 FUSIBLES. NO TE DETENGAS.',5);requestAnimationFrame(loop)}
function walk(x,y){let r=.19;return [[-r,-r],[r,-r],[-r,r],[r,r]].every(([dx,dy])=>{let xx=Math.floor(x+dx),yy=Math.floor(y+dy);return map[yy]&&map[yy][xx]===0})}
function move(o,dx,dy){if(walk(o.x+dx,o.y))o.x+=dx;if(walk(o.x,o.y+dy))o.y+=dy}
function update(dt){elapsed+=dt;
// Arrow keys turn, while WASD walks and strafes relative to the camera.
let turn=(keys.has('arrowright')?1:0)-(keys.has('arrowleft')?1:0);
player.angle+=turn*2.1*dt;
let forward=(keys.has('arrowup')||keys.has('w')?1:0)-(keys.has('arrowdown')||keys.has('s')?1:0);
let strafe=(keys.has('d')?1:0)-(keys.has('a')?1:0);
let len=Math.hypot(forward,strafe);
if(len){let c=Math.cos(player.angle),sn=Math.sin(player.angle);move(player,(c*forward-sn*strafe)/len*2.5*dt,(sn*forward+c*strafe)/len*2.5*dt)}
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
// A small raycaster renders the same collision map as a first-person world.
function draw(){
  const w=canvas.width,h=canvas.height;if(!map)return;
  const dirX=Math.cos(player.angle),dirY=Math.sin(player.angle),planeX=-dirY*.66,planeY=dirX*.66;
  const ceiling=ctx.createLinearGradient(0,0,0,h/2);ceiling.addColorStop(0,'#050907');ceiling.addColorStop(1,'#29352b');ctx.fillStyle=ceiling;ctx.fillRect(0,0,w,h/2);
  const floor=ctx.createLinearGradient(0,h/2,0,h);floor.addColorStop(0,'#27332a');floor.addColorStop(1,'#070c09');ctx.fillStyle=floor;ctx.fillRect(0,h/2,w,h/2);
  const column=2,z=[];
  for(let x=0;x<w;x+=column){
    const camera=2*x/w-1,rayX=dirX+planeX*camera,rayY=dirY+planeY*camera;
    let mx=Math.floor(player.x),my=Math.floor(player.y);
    let deltaX=rayX===0?1e30:Math.abs(1/rayX),deltaY=rayY===0?1e30:Math.abs(1/rayY);
    let stepX=rayX<0?-1:1,stepY=rayY<0?-1:1;
    let sideX=(rayX<0?player.x-mx:mx+1-player.x)*deltaX,sideY=(rayY<0?player.y-my:my+1-player.y)*deltaY,side=0;
    for(let i=0;i<64;i++){
      if(sideX<sideY){sideX+=deltaX;mx+=stepX;side=0}else{sideY+=deltaY;my+=stepY;side=1}
      if(!map[my]||map[my][mx]!==0)break;
    }
    let dist=Math.max(.05,side===0?sideX-deltaX:sideY-deltaY);z[x/column]=dist;
    let height=Math.min(h*4,h/dist),top=(h-height)/2;
    let wallPos=side===0?player.y+dist*rayY:player.x+dist*rayX;wallPos-=Math.floor(wallPos);
    let reach=light?5.5:1.7,brightness=Math.max(.035,1-dist/reach)*(side?.72:1);
    let stripe=(wallPos<.025||wallPos>.975)? .55 : 1;
    let r=Math.floor(75*brightness*stripe),g=Math.floor(100*brightness*stripe),bl=Math.floor(82*brightness*stripe);
    ctx.fillStyle=`rgb(${r},${g},${bl})`;ctx.fillRect(x,top,column+1,height);
    ctx.fillStyle=`rgba(0,0,0,${Math.min(.8,.15+dist*.07)})`;
    ctx.fillRect(x,top+height*.12,column+1,Math.max(1,height*.015));ctx.fillRect(x,top+height*.86,column+1,Math.max(1,height*.02));
  }
  // Billboards are clipped against the wall depth buffer, so they cannot be seen through walls.
  const sprites=[...fuses.filter(f=>!f.taken).map(f=>({x:f.x+.5,y:f.y+.5,type:'fuse'})),{x:exit.x+.5,y:exit.y+.5,type:'exit'},{x:monster.x,y:monster.y,type:'monster'}];
  sprites.forEach(s=>s.distance=(s.x-player.x)**2+(s.y-player.y)**2);sprites.sort((a,b)=>b.distance-a.distance);
  for(const sprite of sprites){
    let sx=sprite.x-player.x,sy=sprite.y-player.y,inv=1/(planeX*dirY-dirX*planeY),tx=inv*(dirY*sx-dirX*sy),depth=inv*(-planeY*sx+planeX*sy);
    if(depth<=.1||depth>(light?7:2))continue;
    let center=(w/2)*(1+tx/depth),size=Math.min(h*4,h/depth),left=center-size/2,top=(h-size)/2;
    ctx.save();ctx.beginPath();
    for(let x=Math.max(0,Math.floor(left/column)*column);x<Math.min(w,left+size);x+=column)if(depth<z[Math.floor(x/column)])ctx.rect(x,0,column+1,h);
    ctx.clip();ctx.globalAlpha=Math.max(.12,1-depth/(light?8:2.3));
    if(sprite.type==='exit'){
      ctx.fillStyle='#344139';ctx.fillRect(left+size*.19,top,size*.62,size);ctx.fillStyle=fuses.every(f=>f.taken)?'#b9f495':'#9c6252';ctx.fillRect(left+size*.22,top+size*.03,size*.56,size*.07);ctx.fillStyle='#101b15';ctx.fillRect(left+size*.25,top+size*.11,size*.5,size*.87);ctx.fillStyle='#d7e3b7';ctx.fillRect(left+size*.64,top+size*.49,size*.03,size*.03);
    }else if(sprite.type==='fuse'){
      ctx.shadowColor='#d9ff97';ctx.shadowBlur=30;ctx.fillStyle='#d9ff97';ctx.fillRect(left+size*.43,top+size*.57,size*.14,size*.21);ctx.shadowBlur=0;ctx.fillStyle='#354a2a';ctx.fillRect(left+size*.45,top+size*.63,size*.1,size*.025);
    }else{
      ctx.fillStyle='#050706';ctx.beginPath();ctx.ellipse(center,top+size*.26,size*.12,size*.15,0,0,Math.PI*2);ctx.fill();ctx.fillRect(center-size*.14,top+size*.37,size*.28,size*.47);ctx.fillRect(center-size*.21,top+size*.4,size*.09,size*.38);ctx.fillRect(center+size*.12,top+size*.4,size*.09,size*.38);ctx.fillRect(center-size*.14,top+size*.8,size*.1,size*.2);ctx.fillRect(center+size*.04,top+size*.8,size*.1,size*.2);ctx.fillStyle='#f2927c';ctx.shadowColor='#f44';ctx.shadowBlur=12;ctx.fillRect(center-size*.075,top+size*.25,size*.035,size*.015);ctx.fillRect(center+size*.04,top+size*.25,size*.035,size*.015);ctx.shadowBlur=0;
    }
    ctx.restore();
  }
  const shade=ctx.createRadialGradient(w/2,h/2,light?20:0,w/2,h/2,light?600:220);shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(1,light?'rgba(0,0,0,.72)':'rgba(0,0,0,.95)');ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
  ctx.fillStyle='rgba(222,238,204,.55)';ctx.fillRect(w/2-2,h/2-2,4,4);
}
function end(won){running=false;keys.clear();hud.hidden=true;touch.hidden=true;overlay.style.display='flex';overlay.querySelector('.eyebrow').textContent=won?'TRANSMISIÓN RESTABLECIDA':'SEÑAL PERDIDA';overlay.querySelector('.number').textContent=won?'ARCHIVO 09 / COMPLETADO':'ARCHIVO 09 / TERMINADO';overlay.querySelector('h1').innerHTML=won?'HAS<br><em>ESCAPADO</em><span>.</span>':'TE HA<br><em>ENCONTRADO</em><span>.</span>';overlay.querySelector('p').innerHTML=won?'La puerta se cierra a tu espalda. Por ahora, estás a salvo.':'En la oscuridad, algo sigue esperando.<br>¿Te atreves a volver a entrar?';start.innerHTML='VOLVER A INTENTAR <span>→</span>';tone(won?440:70,.7,won?'sine':'sawtooth',.06)}
function loop(t){if(!running)return;let dt=last?Math.min((t-last)/1000,.05):0;last=t;update(dt);draw();if(running)requestAnimationFrame(loop)}
function toggle(){if(!running)return;if(light)light=false;else if(battery>1)light=true;else say('LA BATERÍA NECESITA RECARGARSE',2)}
start.addEventListener('click',begin);document.addEventListener('keydown',e=>{let k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();if(k===' '&&!e.repeat)toggle();else keys.add(k)});document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>keys.clear());document.querySelectorAll('[data-key]').forEach(b=>{let k=b.dataset.key.toLowerCase();b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k)});for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>keys.delete(k))});document.querySelector('#lightBtn').addEventListener('click',toggle);
generate();draw();
})();
