import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {World,Vec2,Box,Polygon} from 'planck'
const $=id=>document.getElementById(id),val=id=>+$(id).value
const canvas=document.querySelector('canvas'), H=5.1, STEP=1/120, items=[]
const rnd=(a,b)=>a+Math.random()*(b-a), clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const scene=new T.Scene(),camera=new T.OrthographicCamera(-H,H,H,-H,0.1,55)
camera.position.z=20
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'})
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
const gen=new T.PMREMGenerator(renderer), room=new RoomEnvironment()
scene.environment=gen.fromScene(room,0.03).texture
scene.environmentIntensity=0.69
room.dispose();gen.dispose()
const sun=new T.DirectionalLight(0xfff6ee,2.05)
sun.position.set(-3.5,6,8)
sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:0.1,far:26})
sun.shadow.camera.updateProjectionMatrix()
sun.shadow.mapSize.set(1024,1024)
sun.shadow.bias=-0.00028;sun.shadow.normalBias=.016
scene.add(sun)
const rim=new T.DirectionalLight(0xcbdfff,1.3)
rim.position.set(3,-1,-1);scene.add(rim)
function texture(size,draw){
 const c=document.createElement('canvas');c.width=c.height=size
 const ctx=c.getContext('2d');draw(ctx,size)
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex
}
const base=texture(1024,(ctx,w)=>{
 const grad=ctx.createLinearGradient(0,0,w*.5,w)
 grad.addColorStop(0,'#233351');grad.addColorStop(1,'#17253c')
 ctx.fillStyle=grad;ctx.fillRect(0,0,w,w)
 ctx.fillStyle='#abc9f329'
 for(let i=32;i<w;i+=64)for(let j=32;j<w;j+=64){ctx.beginPath();ctx.arc(i,j,2.25,0,7);ctx.fill()}
 for(let i=0;i<4;i++){
  const shade=ctx.createLinearGradient(0,0,0,95)
  shade.addColorStop(0,'#0008199e');shade.addColorStop(.3,'#020a1936');shade.addColorStop(1,'#00081900')
  ctx.fillStyle=shade;ctx.fillRect(0,0,w,95)
  ctx.translate(w,0);ctx.rotate(Math.PI/2)
 }
})
scene.background=base
const ground=new T.Mesh(new T.PlaneGeometry(12,12),new T.ShadowMaterial({opacity:.42,color:0x00071b}))
ground.position.z=-.51;ground.receiveShadow=true;scene.add(ground)
const ao=texture(128,(ctx,w)=>{
 ctx.shadowColor='#01061f';ctx.shadowBlur=12;ctx.shadowOffsetX=0;ctx.shadowOffsetY=4
 ctx.fillStyle='#000719';ctx.beginPath();ctx.roundRect(24,24,80,80,15);ctx.fill()
})
const aoGeo=new T.PlaneGeometry(1.62,1.62)
const aoMat=new T.MeshBasicMaterial({map:ao,transparent:true,opacity:.69,depthWrite:false})
const solids=new T.Group()
solids.matrixAutoUpdate=false
// A small oblique projection shows the upper and right faces. No rotation of the physics plane.
solids.matrix.set(1,0,-.13,.058, 0,1,-.185,.08, 0,0,1,0, 0,0,0,1)
scene.add(solids)
const geometry=new RoundedBoxGeometry(.996,.996,.88,5,.145)
const palette=[0xff4147,0xffa311,0x1563ff,0x10d99f,0x9251ff,0x00c4f8,0xff528c,0xffdf32]
const paints=palette.map(color=>new T.MeshPhysicalMaterial({color,roughness:.265,metalness:.02,clearcoat:.73,clearcoatRoughness:.18}))
const world=new World({gravity:Vec2(0,-31),allowSleep:true})
const walls=world.createBody()
for(const sign of [-1,1]){
 walls.createFixture(Box(1,H+2,Vec2(sign*(H+1),0),0),{friction:.43})
 walls.createFixture(Box(H+2,1,Vec2(0,sign*(H+1)),0),{friction:.43})
}
let audio=null,noise=null,sound=false,peak=0
world.on('post-solve',(contact,impulse)=>{if(sound)peak=Math.max(peak,impulse.normalImpulses[0]||0)})
function impact(){
 if(!sound||peak<1.35)return
 const n=audio.createBufferSource(),amp=audio.createGain(),filter=audio.createBiquadFilter()
 n.buffer=noise;filter.type='bandpass';filter.frequency.value=rnd(470,1150);filter.Q.value=1.7
 const t=audio.currentTime
 amp.gain.setValueAtTime(Math.min(.45,(peak-1.3)*.047),t);amp.gain.exponentialRampToValueAtTime(.0001,t+.065)
 n.connect(filter).connect(amp).connect(audio.destination);n.start()
}
$('sound').onclick=()=>{
 if(!audio){
  audio=new AudioContext()
  noise=audio.createBuffer(1,Math.ceil(audio.sampleRate*.07),audio.sampleRate)
  const data=noise.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=rnd(-1,1)
 }
 audio.resume();sound=!sound
 $('sound').setAttribute('aria-pressed',sound)
 $('waves').setAttribute('d',sound?'M16 8q4 4 0 8m3-11q7 7 0 14':'m16 10 5 5m0-5-5 5')
}
let dirty=true
function reset(){
 for(const it of items){world.destroyBody(it.body);solids.remove(it.mesh);scene.remove(it.shade)}
 items.length=0
 const slots=Array.from({length:90},(_,i)=>i)
 for(let i=slots.length-1;i;i--){const j=Math.floor(Math.random()*(i+1));[slots[i],slots[j]]=[slots[j],slots[i]]}
 for(let i=0;i<val('count');i++){
  const n=slots[i],s=rnd(.71,.845),r=s*.489,b=r*.82
  const body=world.createDynamicBody({position:Vec2((n%10-4.5)*1.0+rnd(-.026,.026),4.52-Math.floor(n/10)*1.01),angle:rnd(-.22,.22),angularDamping:.47,linearDamping:.16,angularVelocity:rnd(-2.4,2.4),linearVelocity:Vec2(rnd(-1.8,1.8),rnd(-1,1)),bullet:true})
  const vertices=[[b,r],[-b,r],[-r,b],[-r,-b],[-b,-r],[b,-r],[r,-b],[r,b]].map(([x,y])=>Vec2(x,y))
  body.createFixture(Polygon(vertices),{density:1,friction:.44,restitution:val('bounce')})
  const mesh=new T.Mesh(geometry,paints[i%palette.length]),shade=new T.Mesh(aoGeo,aoMat)
  mesh.scale.set(s,s,s);mesh.castShadow=true;mesh.receiveShadow=true
  shade.scale.setScalar(s);solids.add(mesh);scene.add(shade)
  items.push({body,mesh,shade})
 }
 dirty=true
}
function draw(){
 for(const {mesh,body,shade} of items){
  const p=body.getPosition()
  mesh.position.set(p.x,p.y,0);shade.position.set(p.x+.08,p.y-.045,-.47)
  mesh.rotation.z=shade.rotation.z=body.getAngle()
 }
 renderer.render(scene,camera)
}
function resize(){
 const w=Math.max(1,canvas.clientWidth)
 renderer.setSize(w,w,false);dirty=true
}
new ResizeObserver(resize).observe(canvas)
$('reset').onclick=reset
const inputs=[...document.querySelectorAll('input')]
function settings(){
 for(const input of inputs)input.previousElementSibling.value=input.value
 world.setGravity(Vec2(0,-31*val('grav')))
 for(const it of items){it.body.getFixtureList().setRestitution(val('bounce'));it.body.setAwake(true)}
}
for(const input of inputs) input.oninput=settings
$('count').onchange=reset
$('defaults').onclick=()=>{for(const input of inputs)input.value=input.defaultValue;settings();reset()}
function panel(open){$('panel').hidden=!open;$('tune').setAttribute('aria-pressed',open)}
$('tune').onclick=()=>panel($('panel').hidden)
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#panel,#tune'))panel(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape')panel(false)})
if(location.hash==='#mini')$('pop').hidden=true
$('pop').onclick=()=>{
 const w=Math.min(520,screen.availWidth-60),h=Math.min(636,screen.availHeight-130)
 const popup=window.open(location.href.split('#')[0]+'#mini','gravitybox','popup=yes,width='+w+',height='+h+',left='+Math.round((screen.availWidth-w)/2)+',top='+Math.round((screen.availHeight-h)/2-28))
 if(popup)popup.focus()
 else $('hint').textContent='请将当前浏览器窗口缩小后拖动标题栏'
}
// Estimate the velocity of the browser in screen space. A change in that velocity
// is an opposite impulse on every body in the accelerating frame of the box.
let lastX=screenX,lastY=screenY,vx=0,vy=0,prev=performance.now(),accum=0,still=0
let width=outerWidth,height=outerHeight
function frame(now){
 const dt=clamp((now-prev)/1000,1/240,.064);prev=now
 const x=window.screenX,y=window.screenY
 let dx=x-lastX,dy=lastY-y
 lastX=x;lastY=y
 if(width!==outerWidth||height!==outerHeight||document.hidden){
  dx=dy=vx=vy=0;width=outerWidth;height=outerHeight
 }
 const factor=val('gain')*2*H/Math.max(1,canvas.clientWidth)
 const blend=1-Math.exp(-dt/.044)
 let nx=vx+(dx*factor/dt-vx)*blend,ny=vy+(dy*factor/dt-vy)*blend
 const speed=Math.hypot(nx,ny)
 if(speed>43){nx*=43/speed;ny*=43/speed}
 if(!dx&&!dy&&speed<.08)nx=ny=0
 const ix=vx-nx,iy=vy-ny;vx=nx;vy=ny
 const moved=ix*ix+iy*iy>.00002
 if(moved){
  $('dot').style.transform='translate('+clamp(-vx*.21,-7,7)+'px,'+clamp(vy*.21,-7,7)+'px)'
  for(const {body} of items){
   const v=body.getLinearVelocity()
   body.setAwake(true)
   body.setLinearVelocity(Vec2(clamp(v.x+ix,-55,55),clamp(v.y+iy,-55,55)))
  }
 }
 if(dirty||moved||items.some(it=>it.body.isAwake())){
  accum+=dt;peak=0
  while(accum>=STEP){world.step(STEP,10,5);accum-=STEP}
  impact();draw();dirty=false;still=0
 }else if(still++===0){draw()}
 requestAnimationFrame(frame)
}
settings();reset();resize();requestAnimationFrame(frame)
