(() => {
'use strict';
const canvas=document.querySelector('#game'),ctx=canvas.getContext('2d');
const overlay=document.querySelector('#overlay'),start=document.querySelector('#start'),hud=document.querySelector('#hud'),touch=document.querySelector('#touch'),msg=document.querySelector('#message'),pausePanel=document.querySelector('#pause');
const cols=21,rows=15,tile=42, keys=new Set();
const wallTexture=new Image();let ceilingPixels=null;wallTexture.onload=()=>{try{const c=document.createElement('canvas');c.width=c.height=256;const cctx=c.getContext('2d',{willReadFrequently:true});cctx.drawImage(wallTexture,0,0,256,256);ceilingPixels=cctx.getImageData(0,0,256,256).data}catch(e){ceilingPixels=null}};wallTexture.src='roca.png';
const creatureTexture=new Image();creatureTexture.src='criatura.png';
const handTexture=new Image();handTexture.src='linterna.png';
const floorTexture=new Image();let floorPixels=null,floorSurface=null,floorContext=null,floorFrame=null;
floorTexture.onload=()=>{try{const source=document.createElement('canvas');source.width=source.height=256;const sourceContext=source.getContext('2d',{willReadFrequently:true});sourceContext.drawImage(floorTexture,0,0,256,256);floorPixels=sourceContext.getImageData(0,0,256,256).data;floorSurface=document.createElement('canvas');floorSurface.width=200;floorSurface.height=130;floorContext=floorSurface.getContext('2d');floorFrame=floorContext.createImageData(200,130)}catch(e){floorPixels=null}};
floorTexture.src='suelo.png';
if ('ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)) document.body.classList.add('has-touch');
let map,player,player2,coop=false,monster,fuses,exit,generator,powered,battery,light,running=false,paused=false,hadLock=false,last=0,elapsed=0,notice=0,audio,heartbeat=0;
const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function distances(sx,sy){const d=Array.from({length:rows},()=>Array(cols).fill(-1)),q=[[sx,sy]];d[sy][sx]=0;for(let i=0;i<q.length;i++){let [x,y]=q[i];for(const [dx,dy] of dirs){let nx=x+dx,ny=y+dy;if(ny>=0&&ny<rows&&nx>=0&&nx<cols&&map[ny][nx]===0&&d[ny][nx]<0){d[ny][nx]=d[y][x]+1;q.push([nx,ny])}}}return d}
function generate(){
// Broad natural chambers joined by short, irregular passages rather than a maze.
map=Array.from({length:rows},()=>Array(cols).fill(1));
function dig(cx,cy,r){for(let y=Math.max(1,Math.floor(cy-r));y<=Math.min(rows-2,Math.ceil(cy+r));y++)for(let x=Math.max(1,Math.floor(cx-r));x<=Math.min(cols-2,Math.ceil(cx+r));x++)if((x-cx)**2+(y-cy)**2<=r*r)map[y][x]=0}
const rooms=[[2,2],[8,3],[17,3],[4,10],[10,10],[17,10]].map(([x,y],i)=>({x:x+(i?Math.floor(Math.random()*3)-1:0),y:y+(i?Math.floor(Math.random()*3)-1:0)}));
rooms.forEach((p,i)=>dig(p.x,p.y,i===0?2.5:2.2+Math.random()*.6));
function connect(a,b){let x=a.x,y=a.y;dig(x,y,1.35);while(x!==b.x||y!==b.y){if(x!==b.x&&(y===b.y||Math.random()<.5))x+=Math.sign(b.x-x);else y+=Math.sign(b.y-y);dig(x,y,1.35)}}
[[0,1],[1,2],[0,3],[3,4],[4,5],[2,5],[1,4]].forEach(([a,b])=>connect(rooms[a],rooms[b]));
let d=distances(1,1),cells=[];for(let y=1;y<rows-1;y++)for(let x=1;x<cols-1;x++)if(d[y][x]>=0)cells.push({x,y,d:d[y][x]});cells.sort((a,b)=>b.d-a.d);exit=cells[0];let candidates=cells.filter(c=>c.d>8&&Math.abs(c.x-exit.x)+Math.abs(c.y-exit.y)>3);shuffle(candidates);fuses=[];for(const c of candidates){if(fuses.every(f=>Math.abs(f.x-c.x)+Math.abs(f.y-c.y)>5)){fuses.push({...c,taken:false});if(fuses.length===3)break}}// Guarantee three objectives even on unusually compact layouts.
for(const c of candidates){if(fuses.length===3)break;if(!fuses.some(f=>f.x===c.x&&f.y===c.y))fuses.push({...c,taken:false})}
generator=cells.find(c=>c.d>10 && Math.abs(c.x-exit.x)+Math.abs(c.y-exit.y)>4 && fuses.every(f=>f.x!==c.x||f.y!==c.y)) || cells[1];powered=false;
player={x:1.5,y:1.5,angle:map[1][2]===0?0:Math.PI/2,stamina:100,bob:0,moving:false};player2=coop?{x:1.5,y:1.5,angle:player.angle,stamina:100,bob:0,moving:false}:null;let spawn=cells.find(c=>c.d>18&&Math.abs(c.x-exit.x)+Math.abs(c.y-exit.y)>4)||cells[Math.floor(cells.length/3)];monster={x:spawn.x+.5,y:spawn.y+.5,target:null};battery=100;light=true;elapsed=0;heartbeat=0;keys.clear();}
function tone(freq,duration,type='sine',volume=.025){if(!audio)return;try{let o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,audio.currentTime);g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+duration)}catch(e){/* Audio is optional; never interrupt a game. */}}
function say(text,time=3){msg.textContent=text;notice=time}
function mission(){let count=fuses.filter(f=>f.taken).length;document.querySelector('#mission').textContent=powered?'03 · LLEGA A LA SALIDA':count===3?(coop?'02 · ACTIVA EL GENERADOR [E / ENTER]':'02 · ACTIVA EL GENERADOR [E]'):`01 · ENCUENTRA LOS FUSIBLES ${count} / 3`}
function captureMouse(){
  if(!canvas.requestPointerLock){paused=false;pausePanel.hidden=true;say('RATÓN NO DISPONIBLE · USA LAS FLECHAS PARA MIRAR',5);return}
  try{const request=canvas.requestPointerLock();if(request&&request.catch)request.catch(()=>{paused=false;hadLock=false;pausePanel.hidden=true;say((coop?'P1: USA Q/R PARA MIRAR':'USA LAS FLECHAS PARA MIRAR'),5)})}catch(e){paused=false;hadLock=false;pausePanel.hidden=true;say((coop?'P1: USA Q/R PARA MIRAR':'USA LAS FLECHAS PARA MIRAR'),5)}
}
function begin(twoPlayers=false){coop=twoPlayers===true;generate();running=true;paused=false;hadLock=false;last=0;pausePanel.hidden=true;overlay.style.display='none';hud.hidden=false;touch.hidden=coop;document.querySelector('#playerLabels').hidden=!coop;mission();try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume()}catch(e){}say('MISIÓN 01 · RECUPERA LOS 3 FUSIBLES EN LA CUEVA',5);if(!(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches))captureMouse();requestAnimationFrame(loop)}
function interact(actor=player){if(!running||paused||!actor)return;let near=Math.hypot(actor.x-generator.x-.5,actor.y-generator.y-.5)<1.15;if(!near){say('ACÉRCATE AL GENERADOR PARA INTERACTUAR',2);return}if(!fuses.every(f=>f.taken)){say('EL GENERADOR NECESITA LOS 3 FUSIBLES',3);return}if(!powered){powered=true;[player,player2].filter(Boolean).forEach(p=>p.guideTimer=0);mission();tone(330,.45,'sawtooth',.035);say('GENERADOR ACTIVADO · BUSCA LA SALIDA',5)}}
function walk(x,y){let r=.19;return [[-r,-r],[r,-r],[-r,r],[r,r]].every(([dx,dy])=>{let xx=Math.floor(x+dx),yy=Math.floor(y+dy);return map[yy]&&map[yy][xx]===0})}
function move(o,dx,dy){if(walk(o.x+dx,o.y))o.x+=dx;if(walk(o.x,o.y+dy))o.y+=dy}
function guideFor(p){
  const px=Math.floor(p.x),py=Math.floor(p.y),from=distances(px,py),remaining=fuses.filter(f=>!f.taken);
  let target=remaining.length?remaining.slice().sort((a,b)=>from[a.y][a.x]-from[b.y][b.x])[0]:(powered?exit:generator);
  let to=distances(target.x,target.y),distance=to[py][px],next=dirs.map(([dx,dy])=>({x:px+dx,y:py+dy})).filter(c=>to[c.y]&&to[c.y][c.x]>=0&&to[c.y][c.x]<distance).sort((a,b)=>to[a.y][a.x]-to[b.y][b.x])[0];
  return {x:next?next.x+.5:target.x+.5,y:next?next.y+.5:target.y+.5,distance,label:remaining.length?'FUSIBLE':powered?'SALIDA':'GENERADOR'};
}
function update(dt){elapsed+=dt;
// P1 uses WASD and mouse (Q/R to turn without a mouse). In co-op the arrows belong to P2.
function advance(p,forward,strafe,turn){p.angle+=turn*2.1*dt;let len=Math.hypot(forward,strafe),sprint=len>0&&keys.has('shift')&&p.stamina>0;p.stamina=Math.max(0,Math.min(100,p.stamina+(sprint?-27:16)*dt));let oldX=p.x,oldY=p.y;if(len){let c=Math.cos(p.angle),sn=Math.sin(p.angle),speed=sprint?3.8:2.5;move(p,(c*forward-sn*strafe)/len*speed*dt,(sn*forward+c*strafe)/len*speed*dt)}p.moving=Math.hypot(p.x-oldX,p.y-oldY)>.001;if(p.moving)p.bob+=dt*(sprint?13:9);p.guideTimer=(p.guideTimer||0)-dt;if(p.guideTimer<=0){p.guide=guideFor(p);p.guideTimer=.35}}
let p1turn=(keys.has('r')?1:0)-(keys.has('q')?1:0);if(!coop)p1turn+=(keys.has('arrowright')?1:0)-(keys.has('arrowleft')?1:0);
advance(player,(keys.has('w')||(!coop&&keys.has('arrowup'))?1:0)-(keys.has('s')||(!coop&&keys.has('arrowdown'))?1:0),(keys.has('d')?1:0)-(keys.has('a')?1:0),p1turn);
if(player2)advance(player2,(keys.has('arrowup')?1:0)-(keys.has('arrowdown')?1:0),0,(keys.has('arrowright')?1:0)-(keys.has('arrowleft')?1:0));
const players=player2?[player,player2]:[player];
if(light){battery=Math.max(0,battery-dt*.7);if(!battery){light=false;say('LA LINTERNA SE HA APAGADO',3)}}else battery=Math.min(100,battery+dt*.35);
for(const f of fuses)if(!f.taken&&players.some(p=>Math.hypot(p.x-f.x-.5,p.y-f.y-.5)<.55)){f.taken=true;battery=Math.min(100,battery+25);tone(620,.25,'sine',.05);let count=fuses.filter(f=>f.taken).length;players.forEach(p=>p.guideTimer=0);mission();say(count===3?'MISIÓN 02 · ENCUENTRA Y ACTIVA EL GENERADOR CON E':'FUSIBLE ENCONTRADO · BATERÍA RECARGADA',4)}
if(!powered&&notice<=0&&players.some(p=>Math.hypot(p.x-generator.x-.5,p.y-generator.y-.5)<1.15))say(fuses.every(f=>f.taken)?'PULSA E PARA ACTIVAR EL GENERADOR':'GENERADOR · NECESITA 3 FUSIBLES',2);
if(players.some(p=>Math.hypot(p.x-exit.x-.5,p.y-exit.y-.5)<.7)){if(powered){if(players.every(p=>Math.hypot(p.x-exit.x-.5,p.y-exit.y-.5)<.85)){end(true);return}else if(notice<=0)say('ESPERA A TU COMPAÑERO EN LA SALIDA',2)}else if(notice<=0)say('LA SALIDA NO TIENE ENERGÍA · ACTIVA EL GENERADOR',2)}
// Complete each tile before choosing a new one: otherwise the creature can
// turn in the middle of a wall or oscillate at a cell boundary.
if(elapsed>6){
  if(!monster.target){
    let mx=Math.floor(monster.x),my=Math.floor(monster.y);let pursues=players.slice().sort((a,b)=>Math.hypot(a.x-monster.x,a.y-monster.y)-Math.hypot(b.x-monster.x,b.y-monster.y))[0],px=Math.floor(pursues.x),py=Math.floor(pursues.y);
    if(mx===px&&my===py){monster.target={x:pursues.x,y:pursues.y}}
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
if(player.moving){player.stepTimer=(player.stepTimer||0)-dt;if(player.stepTimer<=0){tone(70,.06,'triangle',.014);player.stepTimer=keys.has('shift')?.27:.42}}
let danger=Math.min(...players.map(p=>Math.hypot(p.x-monster.x,p.y-monster.y)));if(danger<.5){end(false);return}heartbeat-=dt;if(danger<5&&heartbeat<=0){tone(55,.18,'sine',Math.max(.02,(5-danger)*.015));heartbeat=Math.max(.35,danger*.25)}
notice-=dt;if(notice<=0)msg.textContent='';document.querySelector('#batteryText').textContent=Math.ceil(battery)+'%';document.querySelector('#batteryFill').style.width=battery+'%';document.querySelector('#batteryFill').style.background=battery<25?'#d77862':'#bddf90';}
// The companion is built from actual world-space boxes and projected into the
// camera. Faces are depth-sorted and clipped against the cave wall buffer.
function drawPlayer3D(person,viewer,w,h,zBuffer,column){
  const direction={x:Math.cos(person.angle),y:Math.sin(person.angle)},right={x:-direction.y,y:direction.x};
  const cameraX=Math.cos(viewer.angle),cameraY=Math.sin(viewer.angle),planeX=-cameraY*.66,planeY=cameraX*.66,inv=1/(planeX*cameraY-cameraX*planeY);
  let faces=[];
  function vertex(x,y,z){let wx=person.x+right.x*x+direction.x*y,wy=person.y+right.y*x+direction.y*y,dx=wx-viewer.x,dy=wy-viewer.y,side=inv*(cameraY*dx-cameraX*dy),depth=inv*(-planeY*dx+planeX*dy);if(depth<=.12)return null;return {x:w/2*(1+side/depth),y:h/2+(0.5-z)*h/depth,depth}}
  function box(x,y,z,width,depth,height,color){
    let v=[];for(let iz=0;iz<2;iz++)for(let iy=0;iy<2;iy++)for(let ix=0;ix<2;ix++)v.push(vertex(x+(ix?width/2:-width/2),y+(iy?depth/2:-depth/2),z+(iz?height:0)));
    for(const [ids,shade] of [[[0,1,3,2],.45],[[4,5,7,6],1.22],[[0,1,5,4],.8],[[2,3,7,6],1],[[0,2,6,4],.62],[[1,3,7,5],.72]]){let p=ids.map(i=>v[i]);if(p.some(q=>!q))continue;faces.push({points:p,depth:p.reduce((n,q)=>n+q.depth,0)/4,color:color.map(c=>Math.min(255,Math.floor(c*shade)))})}
  }
  const swing=person.moving?Math.sin(person.bob)*.085:0;
  box(0,0,.48,.36,.23,.39,[79,104,85]); // jacket
  box(0,0,.87,.21,.20,.22,[153,157,131]); // head
  box(0,-.015,1.06,.23,.22,.06,[58,71,59]); // cap
  box(-.115,swing,.05,.12,.14,.43,[49,58,49]);box(.115,-swing,.05,.12,.14,.43,[49,58,49]);
  box(-.235,-swing,.49,.11,.14,.34,[67,88,70]);box(.235,swing,.49,.11,.14,.34,[67,88,70]);
  box(0,-.15,.55,.25,.13,.25,[63,75,59]); // pack
  faces.sort((a,b)=>b.depth-a.depth);
  for(const face of faces){let left=Math.max(0,Math.floor(Math.min(...face.points.map(p=>p.x))/column)*column),rightEdge=Math.min(w,Math.max(...face.points.map(p=>p.x)));if(left>=rightEdge)continue;ctx.save();ctx.beginPath();for(let x=left;x<rightEdge;x+=column)if(face.depth<zBuffer[Math.floor(x/column)])ctx.rect(x,0,column+1,h);ctx.clip();ctx.globalAlpha=Math.max(.15,1-face.depth/(light?9:2.5));ctx.fillStyle=`rgb(${face.color.join(',')})`;ctx.beginPath();ctx.moveTo(face.points[0].x,face.points[0].y);for(let i=1;i<4;i++)ctx.lineTo(face.points[i].x,face.points[i].y);ctx.closePath();ctx.fill();ctx.restore()}
}
// A small raycaster renders the same collision map as a first-person world.
function drawScene(viewer,w,h){
  if(!map)return;
  ctx.save();ctx.translate(0,viewer.moving?Math.sin(viewer.bob)*4:0);
  const dirX=Math.cos(viewer.angle),dirY=Math.sin(viewer.angle),planeX=-dirY*.66,planeY=dirX*.66;
  const ceiling=ctx.createLinearGradient(0,0,0,h/2);ceiling.addColorStop(0,'#080a07');ceiling.addColorStop(1,'#292a20');ctx.fillStyle=ceiling;ctx.fillRect(0,0,w,h/2);
  const floor=ctx.createLinearGradient(0,h/2,0,h);floor.addColorStop(0,'#383326');floor.addColorStop(1,'#110f0b');ctx.fillStyle=floor;ctx.fillRect(0,h/2,w,h/2);
  // Perspective floor casting: sample the muddy material in world space so it
  // stays anchored to the cave as players walk, in both camera views.
  if(floorPixels&&floorFrame){let pixels=floorFrame.data;for(let py=0;py<130;py++){let distance=.5/((py+.5)/260),illumination=Math.max(.08,1-distance/(light?6:1.6));for(let px=0;px<200;px++){let ray=px/100-1,wx=viewer.x+distance*(dirX+planeX*ray),wy=viewer.y+distance*(dirY+planeY*ray),tx=Math.floor(wx*128)&255,ty=Math.floor(wy*128)&255,src=(ty*256+tx)*4,dst=(py*200+px)*4,beam=light?Math.max(.4,1-Math.abs(ray)*.55):.5,shade=illumination*beam;pixels[dst]=floorPixels[src]*shade;pixels[dst+1]=floorPixels[src+1]*shade;pixels[dst+2]=floorPixels[src+2]*shade;pixels[dst+3]=255}}floorContext.putImageData(floorFrame,0,0);ctx.imageSmoothingEnabled=true;ctx.drawImage(floorSurface,0,h/2,w,h/2)}
  // The same perspective projection is mirrored above the horizon for a wet,
  // low cave ceiling. Wall depth is drawn over it in the raycasting pass.
  if(ceilingPixels&&floorFrame){let pixels=floorFrame.data;for(let py=0;py<130;py++){let distance=.5/((py+.5)/260),illumination=Math.max(.035,1-distance/(light?4.5:1.4));for(let px=0;px<200;px++){let ray=px/100-1,wx=viewer.x+distance*(dirX+planeX*ray),wy=viewer.y+distance*(dirY+planeY*ray),tx=Math.floor(wx*128)&255,ty=Math.floor(wy*128)&255,src=(ty*256+tx)*4,dst=(py*200+px)*4,shade=illumination*.48;pixels[dst]=ceilingPixels[src]*shade;pixels[dst+1]=ceilingPixels[src+1]*shade;pixels[dst+2]=ceilingPixels[src+2]*shade;pixels[dst+3]=255}}floorContext.putImageData(floorFrame,0,0);ctx.save();ctx.translate(0,h/2);ctx.scale(1,-1);ctx.drawImage(floorSurface,0,0,w,h/2);ctx.restore()}
  const column=2,z=[];
  for(let x=0;x<w;x+=column){
    const camera=2*x/w-1,rayX=dirX+planeX*camera,rayY=dirY+planeY*camera;
    let mx=Math.floor(viewer.x),my=Math.floor(viewer.y);
    let deltaX=rayX===0?1e30:Math.abs(1/rayX),deltaY=rayY===0?1e30:Math.abs(1/rayY);
    let stepX=rayX<0?-1:1,stepY=rayY<0?-1:1;
    let sideX=(rayX<0?viewer.x-mx:mx+1-viewer.x)*deltaX,sideY=(rayY<0?viewer.y-my:my+1-viewer.y)*deltaY,side=0;
    for(let i=0;i<64;i++){
      if(sideX<sideY){sideX+=deltaX;mx+=stepX;side=0}else{sideY+=deltaY;my+=stepY;side=1}
      if(!map[my]||map[my][mx]!==0)break;
    }
    let dist=Math.max(.05,side===0?sideX-deltaX:sideY-deltaY);z[x/column]=dist;
    let height=Math.min(h*4,h/dist),top=(h-height)/2;
    let wallPos=side===0?viewer.y+dist*rayY:viewer.x+dist*rayX;wallPos-=Math.floor(wallPos);
    let reach=light?5.5:1.7,brightness=Math.max(.035,1-dist/reach)*(side?.72:1);
    let stripe=(wallPos<.025||wallPos>.975)? .55 : 1;
    let r=Math.floor(75*brightness*stripe),g=Math.floor(100*brightness*stripe),bl=Math.floor(82*brightness*stripe);
    ctx.fillStyle=`rgb(${r},${g},${bl})`;ctx.fillRect(x,top,column+1,height);
    if(wallTexture.complete&&wallTexture.naturalWidth){let texX=Math.floor(wallPos*(wallTexture.naturalWidth-1));ctx.drawImage(wallTexture,texX,0,1,wallTexture.naturalHeight,x,top,column+1,height);ctx.fillStyle=`rgba(0,7,3,${Math.min(.96,1-brightness*.78)})`;ctx.fillRect(x,top,column+1,height)}
    ctx.fillStyle=`rgba(0,0,0,${Math.min(.8,.15+dist*.07)})`;
    ctx.fillRect(x,top+height*.12,column+1,Math.max(1,height*.015));ctx.fillRect(x,top+height*.86,column+1,Math.max(1,height*.02));
    // Uneven damp rock, with dark fissures and occasional wet glints.
    ctx.fillStyle=`rgba(0,0,0,${Math.min(.35,.1+dist*.025)})`;
    if((Math.floor(wallPos*32)+mx*13+my*7)%13===0)ctx.fillRect(x,top+height*.2,column+1,height*.4);
    ctx.fillStyle=`rgba(154,155,115,${Math.max(0,.11-dist*.02)})`;ctx.fillRect(x,top+height*.17,column+1,Math.max(1,height*.007));
  }
  // Billboards are clipped against the wall depth buffer, so they cannot be seen through walls.
  const sprites=[...fuses.filter(f=>!f.taken).map(f=>({x:f.x+.5,y:f.y+.5,type:'fuse'})),{x:exit.x+.5,y:exit.y+.5,type:'exit'},{x:generator.x+.5,y:generator.y+.5,type:'generator'},{x:monster.x,y:monster.y,type:'monster'},...(player2?[{x:(viewer===player?player2:player).x,y:(viewer===player?player2:player).y,type:'player3d',entity:viewer===player?player2:player}]:[])];
  sprites.forEach(s=>s.distance=(s.x-viewer.x)**2+(s.y-viewer.y)**2);sprites.sort((a,b)=>b.distance-a.distance);
  for(const sprite of sprites){
    let sx=sprite.x-viewer.x,sy=sprite.y-viewer.y,inv=1/(planeX*dirY-dirX*planeY),tx=inv*(dirY*sx-dirX*sy),depth=inv*(-planeY*sx+planeX*sy);
    if(depth<=.1||depth>(light?7:2))continue;
    if(sprite.type==='player3d'){drawPlayer3D(sprite.entity,viewer,w,h,z,column);continue}
    let center=(w/2)*(1+tx/depth),size=Math.min(h*4,h/depth),left=center-size/2,top=(h-size)/2;if(sprite.type==='fuse')top+=Math.sin(elapsed*3+sprite.x)*size*.04;if(sprite.type==='monster'){top-=size*.6;size*=1.6;left=center-size/2;}
    ctx.save();ctx.beginPath();
    for(let x=Math.max(0,Math.floor(left/column)*column);x<Math.min(w,left+size);x+=column)if(depth<z[Math.floor(x/column)])ctx.rect(x,0,column+1,h);
    ctx.clip();ctx.globalAlpha=Math.max(.12,1-depth/(light?8:2.3));
    if(sprite.type==='exit'){
      ctx.fillStyle='#344139';ctx.fillRect(left+size*.19,top,size*.62,size);ctx.fillStyle=powered?'#b9f495':'#9c6252';ctx.fillRect(left+size*.22,top+size*.03,size*.56,size*.07);ctx.fillStyle='#101b15';ctx.fillRect(left+size*.25,top+size*.11,size*.5,size*.87);ctx.fillStyle='#d7e3b7';ctx.fillRect(left+size*.64,top+size*.49,size*.03,size*.03);
    }else if(sprite.type==='generator'){
      ctx.fillStyle='#27362c';ctx.fillRect(left+size*.2,top+size*.35,size*.6,size*.5);ctx.fillStyle='#758779';ctx.fillRect(left+size*.24,top+size*.39,size*.52,size*.04);ctx.fillStyle=powered?'#b9f495':'#d99162';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=18;ctx.fillRect(left+size*.45,top+size*.48,size*.1,size*.08);ctx.shadowBlur=0;ctx.fillStyle='#111c15';for(let n=0;n<3;n++)ctx.fillRect(left+size*(.3+n*.14),top+size*.64,size*.08,size*.1);
    }else if(sprite.type==='fuse'){
      ctx.shadowColor='#d9ff97';ctx.shadowBlur=30;ctx.fillStyle='#d9ff97';ctx.fillRect(left+size*.43,top+size*.57,size*.14,size*.21);ctx.shadowBlur=0;ctx.fillStyle='#354a2a';ctx.fillRect(left+size*.45,top+size*.63,size*.1,size*.025);
    }else{
      // A detailed reference-based creature, with a gentle body sway.
      if(creatureTexture.complete&&creatureTexture.naturalWidth){let spriteWidth=size*creatureTexture.naturalWidth/creatureTexture.naturalHeight;ctx.translate(center,top+size);ctx.rotate(Math.sin(elapsed*3)*.025);ctx.drawImage(creatureTexture,-spriteWidth/2,-size,spriteWidth,size)}else{
      // A tall, bent cave creature: arched spine, elongated arms and hooked claws.
      ctx.translate(center,top+size*.5);ctx.rotate(Math.sin(elapsed*3)*.035);ctx.translate(-center,-top-size*.5);
      ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#151a13';ctx.fillStyle='#252a1e';
      ctx.lineWidth=size*.085;ctx.beginPath();ctx.moveTo(center-size*.02,top+size*.78);ctx.bezierCurveTo(center+size*.08,top+size*.59,center+size*.17,top+size*.36,center+size*.06,top+size*.17);ctx.stroke();
      ctx.beginPath();ctx.ellipse(center+size*.035,top+size*.16,size*.085,size*.12,-.4,0,Math.PI*2);ctx.fill();
      ctx.lineWidth=size*.035;let sway=Math.sin(elapsed*5)*size*.025;
      ctx.beginPath();ctx.moveTo(center+size*.11,top+size*.3);ctx.quadraticCurveTo(center+size*.28,top+size*.48,center+size*.22+sway,top+size*.82);ctx.moveTo(center+size*.015,top+size*.32);ctx.quadraticCurveTo(center-size*.2,top+size*.46,center-size*.23-sway,top+size*.79);ctx.moveTo(center-size*.01,top+size*.74);ctx.lineTo(center-size*.1,top+size);ctx.moveTo(center+size*.04,top+size*.74);ctx.lineTo(center+size*.15,top+size);ctx.stroke();
      ctx.strokeStyle='#8b9077';ctx.lineWidth=Math.max(1,size*.009);for(let j=0;j<3;j++){ctx.beginPath();ctx.moveTo(center+size*.22+sway,top+size*.8);ctx.quadraticCurveTo(center+size*(.26+j*.022)+sway,top+size*.91,center+size*(.24+j*.035)+sway,top+size*.98);ctx.moveTo(center-size*.23-sway,top+size*.78);ctx.quadraticCurveTo(center-size*(.27+j*.022)-sway,top+size*.9,center-size*(.25+j*.035)-sway,top+size*.98);ctx.stroke()}
      ctx.fillStyle='#e2c5a1';ctx.shadowColor='#dca079';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(center+size*.015,top+size*.16,Math.max(1,size*.014),0,Math.PI*2);ctx.arc(center+size*.06,top+size*.15,Math.max(1,size*.014),0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
      }
    }
    ctx.restore();
  }
  // Warm flashlight spill and a little distant mist echo the reference image.
  if(light){ctx.save();ctx.globalCompositeOperation='screen';let beam=ctx.createRadialGradient(w*.55,h*.62,0,w*.55,h*.62,w*.43);beam.addColorStop(0,'rgba(139,133,85,.13)');beam.addColorStop(.42,'rgba(76,87,60,.07)');beam.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=beam;ctx.fillRect(0,0,w,h);ctx.restore()}
  // The hand-held torch is foreground artwork, gently swaying with footsteps.
  if(handTexture.complete&&handTexture.naturalWidth){let fw=w*.46,fh=fw*handTexture.naturalHeight/handTexture.naturalWidth,bob=viewer.moving?Math.sin(viewer.bob)*5:0;ctx.save();ctx.globalAlpha=light?1:.55;ctx.drawImage(handTexture,-w*.03,h-fh*.85+bob,fw,fh);ctx.restore()}else{
  // Flashlight body in the foreground and subtle flicker around the beam.
  ctx.fillStyle='#101711';ctx.beginPath();ctx.moveTo(w*.72,h);ctx.lineTo(w*.79,h*.81);ctx.lineTo(w*.9,h*.82);ctx.lineTo(w*.97,h);ctx.fill();
  ctx.fillStyle='#29352a';ctx.beginPath();ctx.ellipse(w*.845,h*.82,w*.065,h*.038,-.12,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=light?'#a6bd84':'#1b241c';ctx.beginPath();ctx.ellipse(w*.845,h*.81,w*.045,h*.018,-.12,0,Math.PI*2);ctx.fill();
  }
  const shade=ctx.createRadialGradient(w/2,h/2,light?20:0,w/2,h/2,light?600:220);shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(1,light?'rgba(0,0,0,.72)':'rgba(0,0,0,.95)');ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
  ctx.restore();
  ctx.fillStyle='rgba(222,238,204,.55)';ctx.fillRect(w/2-2,h/2-2,4,4);
  // Route indicator points down the next corridor, not through walls.
  if(running&&viewer.guide){let g=viewer.guide,angle=Math.atan2(g.y-viewer.y,g.x-viewer.x)-viewer.angle;ctx.save();ctx.translate(w/2,115);ctx.rotate(angle-Math.PI/2);ctx.fillStyle='#d7f5a7';ctx.beginPath();ctx.moveTo(12,0);ctx.lineTo(-8,-6);ctx.lineTo(-4,0);ctx.lineTo(-8,6);ctx.closePath();ctx.fill();ctx.restore();ctx.fillStyle='#d7e7c9';ctx.font='10px monospace';ctx.textAlign='center';ctx.fillText(g.label+' · '+Math.max(0,g.distance)+' M',w/2,141)}
  if(running){ctx.fillStyle='rgba(4,9,6,.7)';ctx.fillRect(20,h-48,128,22);ctx.fillStyle='#a0af9c';ctx.font='10px monospace';ctx.textAlign='left';ctx.fillText('ENERGÍA',26,h-33);ctx.fillStyle='#354039';ctx.fillRect(83,h-40,58,5);ctx.fillStyle=viewer.stamina<25?'#d99162':'#bfe69e';ctx.fillRect(83,h-40,58*viewer.stamina/100,5)}
}
function draw(){if(!map)return;const w=canvas.width,h=canvas.height;if(!player2){drawScene(player,w,h);return}for(const [i,p] of [player,player2].entries()){ctx.save();ctx.beginPath();ctx.rect(i*w/2,0,w/2,h);ctx.clip();ctx.translate(i*w/2,0);drawScene(p,w/2,h);ctx.restore()}ctx.fillStyle='#0a0e0b';ctx.fillRect(w/2-3,0,6,h)}
function end(won){running=false;paused=false;pausePanel.hidden=true;if(document.pointerLockElement===canvas&&document.exitPointerLock)document.exitPointerLock();keys.clear();hud.hidden=true;touch.hidden=true;document.querySelector('#playerLabels').hidden=true;overlay.style.display='flex';overlay.querySelector('.eyebrow').textContent=won?'TRANSMISIÓN RESTABLECIDA':'SEÑAL PERDIDA';overlay.querySelector('.number').textContent=won?'ARCHIVO 09 / COMPLETADO':'ARCHIVO 09 / TERMINADO';overlay.querySelector('h1').innerHTML=won?'HAS<br><em>ESCAPADO</em><span>.</span>':'TE HA<br><em>ENCONTRADO</em><span>.</span>';overlay.querySelector('p').innerHTML=won?'La cueva queda atrás. Por ahora, estáis a salvo.':'En la oscuridad, algo sigue esperando.<br>¿Te atreves a volver a entrar?';start.innerHTML='VOLVER A INTENTAR <span>→</span>';tone(won?440:70,.7,won?'sine':'sawtooth',.06)}
function loop(t){if(!running)return;let dt=last?Math.min((t-last)/1000,.05):0;last=t;if(!paused)update(dt);draw();if(running)requestAnimationFrame(loop)}
function toggle(){if(!running||paused)return;if(light)light=false;else if(battery>1)light=true;else say('LA BATERÍA NECESITA RECARGARSE',2)}
start.addEventListener('click',()=>begin(false));document.querySelector('#coop').addEventListener('click',()=>begin(true));
canvas.addEventListener('click',()=>{if(running&&!paused&&document.pointerLockElement!==canvas)captureMouse()});
document.addEventListener('mousemove',e=>{if(running&&!paused&&document.pointerLockElement===canvas)player.angle+=(e.movementX||0)*.0025});
document.addEventListener('pointerlockchange',()=>{if(!running)return;if(document.pointerLockElement===canvas){hadLock=true;paused=false;pausePanel.hidden=true;last=0}else if(hadLock){hadLock=false;paused=true;keys.clear();pausePanel.hidden=false}});
document.addEventListener('pointerlockerror',()=>{if(!running)return;paused=false;hadLock=false;pausePanel.hidden=true;last=0;say((coop?'RATÓN NO DISPONIBLE · P1 USA Q/R':'RATÓN NO DISPONIBLE · USA LAS FLECHAS'),4)});
document.querySelector('#resume').addEventListener('click',captureMouse);
document.querySelector('#keyboard').addEventListener('click',()=>{paused=false;hadLock=false;pausePanel.hidden=true;last=0;say('USA LAS FLECHAS PARA GIRAR',3)});
document.querySelector('#interactBtn').addEventListener('click',()=>interact(player));
document.addEventListener('keydown',e=>{let k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();if(k==='escape'&&running&&document.pointerLockElement!==canvas&&!paused){paused=true;keys.clear();pausePanel.hidden=false;return}if(k===' '&&!e.repeat)toggle();else if(k==='e'&&!e.repeat)interact(player);else if(k==='enter'&&!e.repeat&&player2)interact(player2);else keys.add(k)});document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>keys.clear());document.querySelectorAll('[data-key]').forEach(b=>{let k=b.dataset.key.toLowerCase();b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(k)});for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>keys.delete(k))});document.querySelector('#lightBtn').addEventListener('click',toggle);
generate();draw();
})();
