'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), TAU=Math.PI*2;
const palette=['#ff3973','#ffae16','#8a50fb','#159dff','#10dbae','#ff6740','#ec55e9','#98df32','#4461ef'];
const pearls=['#ff7850','#3ec3ff','#f68dce','#934cff','#21dfbf','#ffcc24','#f34387','#517aff','#ff9348','#38e989','#d957ff','#02b6ef','#ff7490','#8eda37'];
const sizes=[1.075,.925,1.015,.955,1.045,.94,1.06,.98,1.02];
const smallSizes=[.44,.34,.38,.28,.36,.42,.30,.39,.32,.43,.27,.34,.40,.33];
const defaults={count:5,fillers:8,size:1,spring:1,drift:1,gain:1.3};
const mix=(a,b,u)=>a+(b-a)*u;

class Jelly {
  constructor(width,height,options={}){
    this.opts={...defaults,...options};
    this.w=width;this.h=height;
    this.time=0;this.tick=0;
    this.energy=0;
    this.balls=[];
    this.reset();
  }
  resize(w,h){
    for(const b of this.balls){b.x*=w/this.w;b.y*=h/this.h}
    this.w=w;this.h=h;
  }
  reset(random=false){
    const {w,h}=this,n=this.opts.count;
    this.drag=null;
    this.balls=[];
    this.energy=0;
    const extras=this.opts.fillers;
    const area=sizes.slice(0,n).reduce((t,r)=>t+r*r,0)+smallSizes.slice(0,extras).reduce((t,r)=>t+r*r,0);
    this.base=Math.sqrt(w*h*.817/(area*Math.PI));
    const add=(x,y,factor,color,phase,small)=>{
      const r=this.base*factor*(1+.56*(this.opts.size-1));
      this.balls.push({x,y,vx:0,vy:0,phase,r,r0:r,radius:r,rv:0,
        ax:0,ay:0,xx:0,xy:0,ux:0,uy:0,forceX:0,forceY:0,
        color,factor,small,planes:[]});
    };
    const rot=random?Math.random()*TAU:0;
    const order=Array.from({length:n},(_,i)=>i);
    if(random)for(let i=n-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
    const start=[[.23,.238],[.755,.23],[.493,.51],[.228,.75],[.772,.76]];
    for(let i=0;i<n;i++){
      const middle=n>=5&&i===n-1;
      const angle=rot+(i/(n-(n>=5?1:0)))*TAU+Math.PI*1.25;
      let x=middle ? .5:.5+.31*Math.cos(angle), y=middle ? .5:.5+.31*Math.sin(angle);
      if(n===5&&!random)[x,y]=start[i];
      if(n===2){x=w>=h ? .25+.5*i:.5;y=w<h ? .25+.5*i:.5}
      add(x*w,y*h,sizes[order[i]],palette[order[i]],i*2.39996+rot,false);
    }
    // Seed the little drops in the largest open pockets, including corners.
    for(let i=0;i<extras;i++){
      let best=-Infinity,bx=0,by=0;
      for(let row=1;row<32;row++)for(let col=1;col<32;col++){
        const x=col*w/32,y=row*h/32;
        let gap=Math.min(x,w-x,y,h-y);
        if(gap<=best)continue;
        for(const b of this.balls){
          gap=Math.min(gap,Math.hypot(x-b.x,y-b.y)-b.r);
          if(gap<=best)break;
        }
        if(gap>best){best=gap;bx=x;by=y}
      }
      add(bx,by,smallSizes[i],pearls[i],(i+9)*2.39996+rot,true);
    }
    this.contacts();
  }
  // An impulse is expressed in box lengths per second, independent of resolution.
  impulse(x,y){
    const strength=Math.hypot(x,y);
    if(strength<.00001)return;
    this.energy=Math.min(1.6,this.energy+strength*.32);
    const k=Math.min(1,5.6/strength);
    for(const b of this.balls){
      b.vx=clamp(b.vx+x*k,-5.5,5.5);
      b.vy=clamp(b.vy+y*k,-5.5,5.5);
    }
  }
  contacts(){
    const B=this.balls;
    for(const b of B){
      b.weight=b.r*b.r*1.08;
      b.planes.length=0;
      b.planes.push([1,0,this.w-b.x],[-1,0,b.x],[0,1,this.h-b.y],[0,-1,b.y]);
    }
    // Adjust the power weights before splitting the box. Without a common
    // weight per drop, three different tangent planes can leave triangular holes.
    const pairs=[];
    for(let i=0;i<B.length;i++)for(let j=i+1;j<B.length;j++){
      const a=B[i],b=B[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.00001;
      if(d>2.5*(a.r+b.r))continue;
      pairs.push({a,b,d,x:dx/d,y:dy/d});
    }
    for(let k=0;k<3;k++)for(const {a,b,d} of pairs){
      const cut=(d*d+a.weight-b.weight)/(2*d);
      const correction=(clamp(cut,.66*a.r,d-.66*b.r)-cut)*d;
      a.weight+=correction;
      b.weight-=correction;
    }
    for(const {a,b,d,x,y} of pairs){
      const curve=.37*(1/b.r-1/a.r);
      const center=.38*curve*Math.min(a.r,b.r)**2;
      const cut=clamp((d*d+a.weight-b.weight)/(2*d)-center,a.r*.48,d-b.r*.48);
      a.planes.push([x,y,cut,curve]);b.planes.push([-x,-y,d-cut,-curve]);
    }
  }
  step(dt){
    const {w,h,balls:B,opts:o}=this;
    const energy=this.energy;
    const flow=o.drift+energy*1.65;
    this.time+=dt*flow;
    this.energy*=Math.exp(-1.7*dt);
    const t=this.time,base=this.base,s=o.spring;
    const spin=(.57+.27*Math.sin(t*.83))*flow;
    const gx=.34*Math.sin(.94*t+.2)+.29*Math.cos(1.57*t);
    const gy=.38*Math.cos(1.26*t-.4)+.22*Math.sin(1.7*t);
    const stiffness=(29+energy*34)*s, damping=5.6*Math.sqrt(s);
    for(const b of B){
      const p=b.phase;
      b.r0=base*b.factor*(1+.56*(o.size-1));
      const target=b.r0*(1+.049*Math.sin(t*1.6+p)+.028*Math.cos(t*2.25+p*.6)+energy*.029);
      b.r=mix(b.r,target,1-Math.exp(-dt*7));
      const rx=b.x-w*.5,ry=b.y-h*.5;
      // Slow circulation, irregular breathing and a varying common tilt.
      const orbit=(4.6-2.2*Math.abs(w-h))*spin;
      b.ax=1.7*flow*(gx+.37*Math.cos(1.39*t+2*p)) - ry*orbit - rx*.92;
      b.ay=1.7*flow*(gy+.39*Math.sin(1.18*t+p)) + rx*orbit - ry*.92;
      // Surface tension pulls a small drop towards the open side of its pocket.
      if(b.small){
        let fx=0,fy=0;
        for(const [nx,ny,d] of b.planes){
          const near=Math.max(0,1.4-d/b.r);
          fx-=nx*near;fy-=ny*near;
        }
        b.ax+=fx*1.55;b.ay+=fy*1.55;
      }
      b.forceX=b.forceY=0;
      if(this.drag?.b===b){
        b.ax+=clamp((this.drag.x-b.x)*260-b.vx*22,-46,46);
        b.ay+=clamp((this.drag.y-b.y)*260-b.vy*22,-46,46);
      }
    }
    // A sparse pressure grid gently draws each drop toward unoccupied space.
    this.tick=(this.tick+1)%6;
    if(!this.tick){
      for(const b of B){b.sx=0;b.sy=0;b.num=0}
      for(let i=0;i<14;i++)for(let j=0;j<14;j++){
        let best=Infinity,closest=null;
        const x=w*(i+.5)/14,y=h*(j+.5)/14;
        for(const b of B){
          const dist=(x-b.x)**2+(y-b.y)**2-b.weight;
          if(dist<best){best=dist;closest=b}
        }
        closest.sx+=x;closest.sy+=y;closest.num++;
      }
      for(const b of B){
        b.fx=b.num?b.sx/b.num-b.x:0;
        b.fy=b.num?b.sy/b.num-b.y:0;
      }
    }
    for(const b of B){
      const strength=(b.small?25:14)/(1+energy*3);
      b.ax+=(b.fx||0)*strength;
      b.ay+=(b.fy||0)*strength;
    }
    // Repulsive normal forces and damping. Track anisotropic stress separately.
    for(let i=0;i<B.length;i++){
      const a=B[i];
      for(let j=i+1;j<B.length;j++){
        const b=B[j], dx=b.x-a.x,dy=b.y-a.y;
        const span=(a.r+b.r)*.994;
        if(Math.abs(dx)>span||Math.abs(dy)>span)continue;
        const d=Math.hypot(dx,dy)||.00001,depth=span-d;
        if(depth<=0)continue;
        const nx=dx/d,ny=dy/d;
        const dv=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
        const f=Math.max(0,stiffness*depth*(.62+6*depth/span)-damping*dv);
        const fx=f*nx,fy=f*ny;
        // Smaller drops are lighter and slide out from under the heavier ones.
        const wa=2*b.r/(a.r+b.r),wb=2-wa;
        a.ax-=fx*wa;a.ay-=fy*wa;b.ax+=fx*wb;b.ay+=fy*wb;
        const c=f*(nx*nx-ny*ny),q=2*f*nx*ny;
        a.forceX+=c;b.forceX+=c;a.forceY+=q;b.forceY+=q;
      }
    }
    for(const b of B){
      const k=stiffness*1.75;
      const wall=(depth,speed)=>depth<=0?0:Math.max(0,depth*k*(.66+3*depth/b.r)-speed*damping*1.32);
      const left=wall(b.r-b.x,b.vx),right=wall(b.r-w+b.x,-b.vx);
      const top=wall(b.r-b.y,b.vy),bottom=wall(b.r-h+b.y,-b.vy);
      b.ax+=left-right;b.ay+=top-bottom;
      b.forceX+=left+right-top-bottom;
      const loss=Math.exp(-dt*(1.88-.53*energy));
      b.vx=clamp((b.vx+dt*b.ax)*loss,-5.6,5.6);b.vy=clamp((b.vy+dt*b.ay)*loss,-5.6,5.6);
      b.x+=dt*b.vx;b.y+=dt*b.vy;
    }
    // Prevent centre crossings on sudden window moves.
    for(let k=0;k<3;k++){
      for(let i=0;i<B.length;i++){
        const a=B[i];
        for(let j=i+1;j<B.length;j++){
          const b=B[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.00001;
          const overlap=.60*(a.r+b.r)-d;
          if(overlap<=0)continue;
          const nx=dx/d,ny=dy/d;
          const f=.61*Math.max(0,(a.vx-b.vx)*nx+(a.vy-b.vy)*ny);
          a.x-=nx*overlap*.5;b.x+=nx*overlap*.5;
          a.y-=ny*overlap*.5;b.y+=ny*overlap*.5;
          a.vx-=f*nx;b.vx+=f*nx;a.vy-=f*ny;b.vy+=f*ny;
        }
        const r=a.r*.47;
        if(a.x<r||a.x>w-r){a.x=clamp(a.x,r,w-r);a.vx*=-.32}
        if(a.y<r||a.y>h-r){a.y=clamp(a.y,r,h-r);a.vy*=-.32}
      }
    }
    this.contacts();
    for(const b of B){
      // Replace the area lost beyond each plane, with a damped pressure spring.
      let lost=0;
      for(const plane of b.planes){
        const c=plane[2]/b.r;
        if(c<1)lost+=Math.acos(c)-c*Math.sqrt(1-c*c);
      }
      const inflate=(b.small?1.52:1.51)*Math.pow(o.size,1.52);
      const pressure=b.r*inflate*(1+Math.min(.19,lost*.18));
      const freq=(b.small?22:18)*Math.sqrt(s);
      b.rv+=dt*((pressure-b.radius)*freq*freq-b.rv*freq*.81);
      b.radius+=dt*b.rv;
      // Trace-free strain expands the two shoulders of a squeezed ball.
      const stress=Math.hypot(b.forceX,b.forceY);
      const scalar=-.12/(stress+6);
      const ax=scalar*b.forceX+.045*Math.sin(b.phase+t*1.8);
      const ay=scalar*b.forceY+.053*Math.cos(b.phase*1.4+t*1.42);
      b.ux+=dt*((ax-b.xx)*freq*freq-b.ux*freq*.67);
      b.uy+=dt*((ay-b.xy)*freq*freq-b.uy*freq*.67);
      b.xx=clamp(b.xx+b.ux*dt,-.26,.26);b.xy=clamp(b.xy+b.uy*dt,-.26,.26);
    }
  }
}
