const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas');
const sim=new Jelly(1,1);
const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true});
let draw=gl?webgl(canvas,gl):flat(canvas);
canvas.addEventListener('webglcontextlost',e=>e.preventDefault());
canvas.addEventListener('webglcontextrestored',()=>{draw=webgl(canvas,gl);draw(sim)});
let paused=false,prev=performance.now(),accum=0,shakeTimer=0,shakeAngle=0;
let px=window.screenX,py=window.screenY,vx=0,vy=0,ow=outerWidth,oh=outerHeight;
function resize(){
  const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
  const dpr=Math.min(devicePixelRatio,2,Math.sqrt(2100000/(w*h)));
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  sim.resize(Math.sqrt(w/h),Math.sqrt(h/w));
  draw(sim)
}
function motion(dt){
  const x=window.screenX,y=window.screenY;
  let dx=x-px,dy=y-py;
  if(outerWidth!==ow||outerHeight!==oh||paused||document.hidden)dx=dy=vx=vy=0;
  ow=outerWidth;oh=outerHeight;px=x;py=y;
  const smooth=1-Math.exp(-dt/.047);
  const scale=sim.opts.gain*sim.w/Math.max(1,canvas.clientWidth);
  let nx=mix(vx,dx/dt*scale,smooth),ny=mix(vy,dy/dt*scale,smooth);
  const k=Math.min(1,4.9/(Math.hypot(nx,ny)||1));
  nx*=k;ny*=k;
  sim.impulse(vx-nx,vy-ny);
  vx=nx;vy=ny;
}
const step=1/120;
function frame(now){
  const dt=clamp((now-prev)/1000,1/300,1/20);prev=now;
  motion(dt);
  if(!paused){
    accum+=dt;
    while(accum>=step){
      if(shakeTimer>0){
        const t=.69-shakeTimer;
        const power=Math.sin(t*TAU*3.35)*step*49*sim.opts.gain*(1-t*.96);
        sim.impulse(power*Math.cos(shakeAngle+t*2.3),power*Math.sin(shakeAngle+t*2.3));
        shakeTimer-=step;
      }
      sim.step(step);accum-=step;
    }
    draw(sim)
  }
  requestAnimationFrame(frame)
}
function pause(v){
  paused=v;
  $('pause').title=v?'继续':'暂停';
  $('pause').setAttribute('aria-label',$('pause').title);
  $('playIcon').setAttribute('d',v?'M7 5L18 12 7 19Z':'M8 5v14M16 5v14');
}
function shake(){pause(false);shakeTimer=.69;shakeAngle=Math.random()*TAU}
function panel(open){$('panel').hidden=!open;$('tune').setAttribute('aria-expanded',open)}
$('tune').onclick=()=>panel($('panel').hidden);
$('pause').onclick=()=>pause(!paused);
$('reset').onclick=()=>{pause(false);sim.reset(true)};
$('shake').onclick=shake;
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#tune,#panel'))panel(false)});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')panel(false);
  if(e.code==='Space'&&!e.repeat&&!e.target.closest('button,input')){e.preventDefault();shake()}
});
const fields=[...document.querySelectorAll('input')];
function update(){
  const {count,fillers}=sim.opts;
  for(const field of fields){
    sim.opts[field.id]=Number(field.value);
    field.previousElementSibling.value=['count','fillers'].includes(field.id)?field.value:Math.round(100*field.value)+'%';
  }
  if(count!==sim.opts.count||fillers!==sim.opts.fillers)sim.reset();
  pause(false);
}
for(const field of fields)field.oninput=update;
$('defaults').onclick=()=>{for(const f of fields)f.value=f.defaultValue;update();sim.reset()};
function pointer(e){
  const rect=canvas.getBoundingClientRect();
  return {x:clamp((e.clientX-rect.left)*sim.w/rect.width,0,sim.w),
          y:clamp((e.clientY-rect.top)*sim.h/rect.height,0,sim.h)}
}
canvas.onpointerdown=e=>{
  if(e.button!==0||sim.drag)return;
  const pt=pointer(e);
  let chosen,score=1.16;
  for(const b of sim.balls){
    const d=Math.hypot(b.x-pt.x,b.y-pt.y)/b.radius;
    if(d<score){chosen=b;score=d}
  }
  if(!chosen)return;
  pause(false);
  canvas.setPointerCapture(e.pointerId);
  sim.drag={...pt,b:chosen,id:e.pointerId,offX:chosen.x-pt.x,offY:chosen.y-pt.y};
  sim.drag.x=chosen.x;sim.drag.y=chosen.y;
};
canvas.onpointermove=e=>{
  const d=sim.drag;
  if(d&&d.id===e.pointerId){
    const pt=pointer(e);
    d.x=pt.x+d.offX;d.y=pt.y+d.offY;
    sim.energy=Math.min(1,sim.energy+.038);
  }
};
canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
  if(e.pointerId===sim.drag?.id)sim.drag=null;
};
$('pop').onclick=()=>{
  const w=Math.min(544,screen.availWidth-36),h=Math.min(666,screen.availHeight-112);
  const p=window.open(location.href.split('#')[0]+'#mini?'+new URLSearchParams(sim.opts),'jelly_balls','popup=yes,width='+w+',height='+h+',left='+Math.round((screen.availWidth-w)/2)+',top='+Math.max(0,Math.round((screen.availHeight-h-75)/2)));
  if(p)p.focus();else $('tip').textContent='请将浏览器还原为窗口后拖动标题栏';
};
if(location.hash.startsWith('#mini')){
  $('pop').hidden=true;
  const params=new URLSearchParams(location.hash.split('?')[1]);
  for(const f of fields)if(params.has(f.id))f.value=params.get(f.id);
}
update();resize();sim.reset();
new ResizeObserver(resize).observe(canvas);
document.addEventListener('visibilitychange',()=>{px=window.screenX;py=window.screenY;prev=performance.now();vx=vy=0});
requestAnimationFrame(frame);
