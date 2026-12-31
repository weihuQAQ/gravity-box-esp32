// A rounded intersection of the elastic outline and the contact planes.
// In the shader, the curved surface height is differentiated for lighting.
const vertex=`#version 300 es
precision highp float;
uniform vec2 box,centre;
uniform float radius;
out vec2 p;
void main(){
  vec2 a=vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1))*2.-1.;
  p=a*1.86;
  gl_Position=vec4(((centre+p*radius)/box*2.-1.)*vec2(1.,-1.),0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
in vec2 p;
out vec4 frag;
uniform vec3 tint;
uniform vec2 strain;
uniform vec4 plane[26];
uniform float rounding;
uniform int n,pass;
uniform float pixel,clock,heat;
float sq(float x){return x*x;}
float bell(float x,float w){return exp(-sq(x/w));}
float smin(float a,float b,float k){
  float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;
}
float field(vec2 q){
  mat2 m=mat2(1.-strain.x,-strain.y,-strain.y,1.+strain.x);
  float e=1.-length(m*q)/sqrt(1.-dot(strain,strain));
  for(int i=0;i<26;i++){
    if(i>=n)break;
    vec4 f=plane[i];
    float along=f.x*q.y-f.y*q.x;
    float curve=f.w*sq(along)/(1.+1.7*abs(f.w*along));
    e=smin(e,f.z-dot(f.xy,q)+curve,rounding);
  }
  return e;
}
float glint(vec2 q,vec2 center,vec2 width,float angle){
  float s=sin(angle),c=cos(angle);
  vec2 v=mat2(c,s,-s,c)*(q-center)/width;
  float d=dot(v,v);
  return .44*exp(-1.27*d)+.56*(1.-smoothstep(.42,1.15,d));
}
void main(){
  if(pass==0){
    float e=field(p-vec2(.028,.095));
    float d=max(0.,-e);
    float shadow=.175*bell(d,.145)+.095*bell(d,.285);
    frag=vec4(mix(vec3(.12,.07,.27),tint,.58),shadow);return;
  }
  float e=field(p);
  float z=sqrt(max(.00001,e*(2.-e)));
  vec2 slope=vec2(dFdx(z),-dFdy(z))/pixel;
  vec3 normal=normalize(vec3(-slope,1.));
  if(e < -.8*pixel)discard;
  vec2 v=normal.xy;
  float light=dot(normal,normalize(vec3(-.44,-.82,.42)));
  float fresnel=pow(1.-normal.z,2.);
  float bottom=smoothstep(-.22,.94,p.y+.2*p.x);
  float warm=smoothstep(-.5,.95,-p.x-.73*p.y);
  vec3 body=tint;
  vec3 peach=vec3(1.,.80,.56);
  vec3 shift=vec3(tint.b*.18+tint.r*.43,tint.g*.39+tint.r*.1,tint.b*.46+tint.r*.12);
  body=mix(body,shift,.26*(1.-light)*(.61+.39*warm));
  body+=.085*max(0.,light)*vec3(.97,.97,1.);
  body=mix(body,vec3(1.,.94,1.),.105*warm+.065*z);
  // A thick translucent rim and light collected at the far side of the gel.
  vec3 transmitted=mix(vec3(.76,.97,1.),peach,tint.r);
  body+=transmitted*(.2*bottom*bell(e-.19,.24)+.115*bell(e-.055,.043));
  body*=1.-.27*bell(e,.045);
  body=mix(body,vec3(.98,1.,1.),.38*fresnel);
  float beam=bell(e-.084,.029)*smoothstep(.24,.8,v.y+.52*v.x);
  float caustic=bell(e-.135,.06)*smoothstep(.35,.96,v.y-.25*v.x);
  body+=transmitted*(.38*beam+.15*caustic);
  // Broad studio reflections and two sharp highlights on the moving surface.
  vec2 q=mix(v,p,.53);
  q+=.021*vec2(cos(clock),sin(clock));
  float soft=glint(q,vec2(-.36,-.56),vec2(.53,.29),.51);
  float key=glint(q,vec2(-.39,-.60),vec2(.222,.084),.56);
  float dotLight=glint(q,vec2(-.62,-.404),vec2(.052,.042),.76);
  float strip=bell(e-.048,.022)*smoothstep(.52,.95,-v.x*.48-v.y*.86);
  float bounce=glint(q,vec2(.64,.4),vec2(.082,.24),.59);
  float reflection=soft*.31+key*.85+dotLight*.81+strip*.62+bounce*.24;
  body=mix(body,vec3(1.),clamp(reflection+heat*.03,0.,1.));
  body+=.024*vec3(.42,.83,1.)*sin(p.x*2.+p.y+clock);
  frag=vec4(body,smoothstep(-.7*pixel,.7*pixel,e));
}`;

function webgl(canvas,gl){
  function compile(type,src){
    const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    return sh
  }
  const pr=gl.createProgram();
  gl.attachShader(pr,compile(gl.VERTEX_SHADER,vertex));
  gl.attachShader(pr,compile(gl.FRAGMENT_SHADER,fragment));
  gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const u={};
  for(const name of ['box','centre','radius','strain','rounding','plane[0]','pass','pixel','n','tint','clock','heat'])u[name]=gl.getUniformLocation(pr,name);
  const data=new Float32Array(104);
  return sim=>{
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.box,sim.w,sim.h);
    gl.uniform1f(u.heat,sim.energy);
    for(let pass=0;pass<2;pass++){
      gl.uniform1i(u.pass,pass);
      for(const b of sim.balls){
        gl.uniform2f(u.centre,b.x,b.y);
        gl.uniform1f(u.radius,b.radius);
        gl.uniform2f(u.strain,b.xx,b.xy);
        gl.uniform1f(u.rounding,b.small?.255:.175);
        gl.uniform1f(u.pixel,sim.w/(gl.drawingBufferWidth*b.radius));
        gl.uniform1f(u.clock,b.phase+sim.time*1.15);
        const c=parseInt(b.color.slice(1),16);
        gl.uniform3f(u.tint,(c>>16)/255,((c>>8)&255)/255,(c&255)/255);
        let count=0;
        for(const [nx,ny,d,c=0] of b.planes){
          if(d>1.72*b.radius)continue;
          data[count++]=nx;data[count++]=ny;data[count++]=d/b.radius;data[count++]=c*b.radius;
        }
        gl.uniform4fv(u['plane[0]'],data);
        gl.uniform1i(u.n,count/4);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      }
    }
  }
}

// Canvas fallback for machines where hardware acceleration is unavailable.
function flat(canvas){
  const ctx=canvas.getContext('2d');
  return sim=>{
    const scale=canvas.width/sim.w;
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,sim.w,sim.h);
    for(const b of sim.balls){
      const shape=new Path2D();
      ctx.save();ctx.translate(b.x,b.y);ctx.scale(b.radius,b.radius);
      for(let i=0;i<160;i++){
        const a=i*TAU/160,x=Math.cos(a),y=Math.sin(a);
        let r=(1+b.xx*Math.cos(2*a)+b.xy*Math.sin(2*a));
        for(const [nx,ny,d] of b.planes){
          const cos=x*nx+y*ny;
          if(cos<=0)continue;
          const l=d/(b.radius*cos);
          r=Math.min(l,r)-Math.max(0,.22-Math.abs(l-r))**2/.88;
        }
        shape.lineTo(r*x,r*y)
      }
      shape.closePath();
      const g=ctx.createRadialGradient(-.33,-.44,.04,0,0,1.15);
      g.addColorStop(0,b.color+'aa');g.addColorStop(.68,b.color);g.addColorStop(1,b.color+'bf');
      ctx.fillStyle=g;ctx.shadowBlur=scale*b.radius*.16;ctx.shadowColor='#27205756';ctx.shadowOffsetY=scale*b.radius*.07;
      ctx.fill(shape);ctx.shadowColor='transparent';ctx.clip(shape);
      ctx.fillStyle='#ffffffd9';ctx.beginPath();ctx.ellipse(-.39,-.56,.19,.075,-.58,0,TAU);ctx.fill();
      ctx.restore()
    }
  }
}
