import fs from 'node:fs';
import assert from 'node:assert/strict';
const Jelly=new Function(fs.readFileSync('physics.js','utf8')+';return Jelly')();
function coverage(sim){
 const {balls,w,h}=sim;
 let total=0;
 for(let i=0;i<64;i++)for(let j=0;j<64;j++){
   let X=(i+.5)/64*w,Y=(j+.5)/64*h;
   for (let b of balls){
    let x=(X-b.x)/b.radius,y=(Y-b.y)/b.radius;
    let d=1-Math.hypot((1-b.xx)*x-b.xy*y,(1+b.xx)*y-b.xy*x)/Math.sqrt(1-b.xx**2-b.xy**2);
    if(d<0)continue;
    for(let [nx,ny,cut,c=0] of b.planes){
      if(cut>1.72*b.radius)continue;
      const along=nx*y-ny*x,cv=c*b.radius, l=cut/b.radius-nx*x-ny*y+cv*along*along/(1+1.7*Math.abs(cv*along));
      const k=b.small ? .255 : .175;
      d=Math.min(d,l)-Math.max(0,k-Math.abs(d-l))**2/(4*k);
      if(d<=0)break;
    }
    if(d>0){total++;break}
   }
 }
 return total/4096
}
for(const ratio of [1,.8,1.45]){
 let sim=new Jelly(Math.sqrt(ratio),1/Math.sqrt(ratio)),out=[],filled=[];
 assert.equal(sim.balls.filter(b=>!b.small).length,5);
 assert.equal(sim.balls.filter(b=>b.small).length,8);
 for(let t=0;t<16;t++){
   if(t==12)sim.impulse(3.75,2.7);
   for(let i=0;i<120;i++)sim.step(1/120);
   let b=sim.balls[0];out.push([b.x,b.y].map(n=>Math.round(10*n)).join(','));
   filled.push(Math.round(coverage(sim)*100))
 }
 console.log(ratio,out.join(' '),'fill',filled.join(' '));
}
for(let count of [2,5,9])for(let fillers of [0,8,14])for(let size of [.72,1,1.23]){
 const sim=new Jelly(1.14,.877,{count,fillers,size});
 for(let k=0;k<480;k++){
  if(k%70===0)sim.impulse(4*Math.sin(k),5*Math.cos(k));
  if(k===240)sim.resize(.91,1.099);
  sim.step(1/120);
  for(const b of sim.balls){
   assert(b.x>0&&b.x<sim.w&&b.y>0&&b.y<sim.h);
   assert(b.radius>0&&isFinite(b.radius));
   assert(b.planes.length<=26)
  }
 }
}
console.log('OK');
