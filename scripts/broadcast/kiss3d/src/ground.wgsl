// The playing surface, painted per pixel from the field's real dimensions. This follows
// scene3d/renderer/ballpark/groundShader.ts line by line, so a change there belongs here too.
// Shares of a foot are written out in metres. BP is the 90 foot base path.
@group(3) @binding(0) var detailMap:texture_2d<f32>;
@group(3) @binding(1) var clayPhoto:texture_2d<f32>;
@group(3) @binding(2) var logoMap:texture_2d<f32>;
@group(3) @binding(3) var wallMap:texture_2d<f32>;
@group(3) @binding(4) var groundSampler:sampler;

const BP=27.432;
const RUBBER_Z=-18.4404;
const MOUND_Z=-17.9832;
const MOUND_R=2.7432;

struct Ground { color:vec3f, bump:f32 }

fn band(d:f32,h:f32,w:f32)->f32{return 1.0-smoothstep(h-w,h+w,abs(d));}
fn below(d:f32,edge:f32,w:f32)->f32{return 1.0-smoothstep(edge-w,edge+w,d);}
fn pixel(d:f32)->f32{return clamp(fwidth(d)*0.6,0.002,0.6);}
fn boxEdge(p:vec2f,c:vec2f,h:vec2f,t:f32)->f32{
  let q=abs(p-c)-h;
  let w=vec2f(pixel(p.x),pixel(p.y));
  let across=band(q.x+t,t,w.x)*below(q.y,0.0,w.y);
  let along=band(q.y+t,t,w.y)*below(q.x,0.0,w.x);
  return max(across,along);
}
fn stripe(x:f32,width:f32,w:f32)->f32{
  let s=abs(fract(x/(width*2.0))-0.5)*2.0*width-width*0.5;
  return smoothstep(-w,w,s)*2.0-1.0;
}
fn detail(p:vec2f)->vec4f{return textureSample(detailMap,groundSampler,p);}
fn clayAt(p:vec2f)->vec3f{return textureSample(clayPhoto,groundSampler,p).rgb*4.0;}

fn logoAt(p:vec2f,ragged:vec2f)->vec4f{
  let a=(p.x-p.y)*0.70710678;
  let b=(-p.x-p.y)*0.70710678;
  let side=select(1.0,-1.0,p.x<0.0);
  var at=vec2f(side*(max(a,b)-10.2),min(a,b)+5.2)/7.2;
  let tile=vec2f(0.5,1.0);
  let dx=dpdx(at)*tile;
  let dy=dpdy(at)*tile;
  at+=ragged/7.2;
  if(max(abs(at.x),abs(at.y))>0.5){return vec4f(0);}
  return textureSampleGrad(logoMap,groundSampler,(at+vec2f(1.0+side*0.5,0.5))*tile,dx,dy);
}

fn ground(p:vec2f,toEye:vec3f,mowing:f32,pen:bool,penDirt:f32)->Ground{
  let px=max(length(fwidth(p))*0.7,0.004);
  let near=detail(p*0.42);
  let mid=detail(p*0.083+0.31);
  let wide=detail(p*0.011+0.17);
  var ragged=(near.g-0.5)*0.16+(mid.b-0.5)*0.22;

  let a=(p.x-p.y)*0.70710678;
  let b=(-p.x-p.y)*0.70710678;
  let home=length(p);
  let mound=length(p-vec2f(0.0,MOUND_Z));

  let e=0.03+min(px,0.05);
  ragged+=(near.r-0.4)*0.10;
  let arc=length(p-vec2f(0.0,RUBBER_Z))-28.956+ragged;
  let square=max(max(-a,-b),max(a-BP,b-BP))+0.9144;
  let corners=min(min(length(vec2f(a-BP,b)),length(vec2f(a,b-BP))),length(vec2f(a-BP,b-BP)));
  let grassIn=max(square+ragged*0.6,3.9624-corners+ragged*0.6);
  let outer=max(arc,max(-a,-b)-2.3+ragged*0.5);
  let laneA=max(max(abs(b)-0.97536,-a),a-21.0)+ragged*0.4;
  let laneB=max(max(abs(a)-0.97536,-b),b-21.0)+ragged*0.4;
  var infield=max(outer,-grassIn);
  infield=max(infield,21.0-max(a,b));
  var dirtD=min(infield,min(laneA,laneB));
  dirtD=min(dirtD,home-3.9624+ragged*0.6);
  dirtD=min(dirtD,mound-MOUND_R+ragged*0.4);
  // ground.ts lays the distance map from (-95,-155) over 190 metres.
  let wallAt=clamp((p+vec2f(95.0,155.0))/190.0,vec2f(0.003125),vec2f(0.996875));
  var wall=textureSample(wallMap,groundSampler,wallAt).r;
  if(pen){
    dirtD=penDirt+ragged*0.5;
    wall=9.0;
  }
  let dirt=below(dirtD,0.0,e);
  let track=below(wall-4.6+ragged*0.7,0.0,e+0.03);

  // Grass.
  let soft=px+0.05;
  let sway=(mid.b-0.5)*0.14+(near.b-0.5)*0.10;
  let inner=below(grassIn,0.0,0.05);
  let view=normalize(toEye.xz+1e-4);
  var lie:f32;
  if(mowing>1.5){
    lie=stripe(b+sway,4.6,soft)*dot(view,vec2f(0.7071,-0.7071))+
      stripe(a+sway,4.6,soft)*dot(view,vec2f(-0.7071,-0.7071));
  }else{
    lie=stripe(p.x+sway,4.6,soft)*view.y;
    if(mowing>0.5){lie=lie*0.8+stripe(p.y+sway,4.6,soft)*(0.45+0.55*abs(view.x))*0.8;}
  }
  lie=mix(lie,stripe(p.x+sway*0.7,1.9,soft)*view.y,inner);
  let blades=textureSample(photo,groundSampler,mat2x2f(0.8,0.6,-0.6,0.8)*p*0.62).rgb*4.0;
  let blade=dot(blades,vec3f(0.3,0.6,0.1))*0.4;
  let tufts=textureSample(photo,groundSampler,mat2x2f(0.28,-0.96,0.96,0.28)*p*0.115).rgb*4.0;
  var grass=vec3f(0.040,0.084,0.013)*mix(vec3f(1),blades,0.85)*mix(vec3f(1),tufts,0.4);
  grass*=1.0+(near.g-0.5)*0.20+(mid.g-0.5)*0.16+(wide.b-0.5)*0.16;
  var dry=smoothstep(0.60,0.82,mid.b*0.55+near.b*0.5)*0.22;
  let posts=min(min(length((p-vec2f(0.0,-96.0))*vec2f(0.8,1.2)),
    length((vec2f(abs(p.x),p.y)-vec2f(44.0,-73.0))*vec2f(0.8,1.2))),9.0);
  dry+=(1.0-smoothstep(0.4,3.2,posts+(mid.b-0.5)*3.0))*0.55;
  dry+=(1.0-smoothstep(0.0,0.7,dirtD+(near.g-0.5)*0.7))*0.4;
  grass=mix(grass,grass*vec3f(1.75,1.28,0.95),clamp(dry,0.0,0.75));
  grass*=vec3f(1)+lie*vec3f(0.33,0.27,0.36);
  let logo=logoAt(p,(near.rg-0.5)*0.07+(blades.rg-1.0)*0.03);
  if(!pen){
    let coat=logo.a*clamp(0.34+1.05*blade+(mid.b-0.5)*0.7+(near.b-0.5)*0.3,0.12,0.92);
    grass=mix(grass,logo.rgb*(0.40+0.60*blade)*(1.0+0.22*lie),coat);
  }

  // Infield clay.
  var clay=mix(vec3f(0.128,0.064,0.034),vec3f(0.212,0.118,0.067),near.g);
  clay*=0.93+0.14*mid.g;
  clay*=mix(vec3f(0.82,0.79,0.77),vec3f(1),smoothstep(0.30,0.62,mid.b*0.35+wide.b*0.65));
  let sweep=p-vec2f(0.0,RUBBER_Z);
  let swept=length(sweep)+(mid.b-0.5)*0.35;
  let turn=atan2(sweep.x,sweep.y);
  let drag=detail(vec2f(swept*0.9,turn*0.8)).g;
  let lanes=detail(vec2f(swept*0.16,turn*0.06)).g;
  let groove=sin(swept*62.0+near.b*5.0)*clamp(1.0-px*14.0,0.0,1.0);
  let grit=clayAt(mat2x2f(0.6,0.8,-0.8,0.6)*p*0.55);
  clay*=(0.80+0.26*drag+0.14*lanes+0.07*groove)*grit*mix(vec3f(1),clayAt(p*0.09),0.45);
  let cell=floor(p*3.4);
  let dice=fract(sin(vec4f(dot(cell,vec2f(127.1,311.7)),dot(cell,vec2f(269.5,183.3)),
    dot(cell,vec2f(419.2,371.9)),dot(cell,vec2f(57.3,97.1))))*43758.5453);
  var dig=fract(p*3.4)-0.25-dice.xy*0.5;
  let dc=cos(dice.z*6.3);
  let ds=sin(dice.z*6.3);
  dig=mat2x2f(dc,ds,-ds,dc)*dig;
  var busy=0.24+0.7*(1.0-smoothstep(0.8,3.4,min(min(home,corners),mound)));
  busy=max(busy,0.5*(1.0-smoothstep(0.2,1.1,min(abs(b),abs(a)))));
  let dug=step(dice.w,busy)*(1.0-smoothstep(0.02,0.2,px));
  clay*=1.0-dug*0.42*(1.0-smoothstep(0.03,0.13,length(dig*vec2f(1.0,0.42))));
  clay*=1.0+dug*0.3*(1.0-smoothstep(0.02,0.12,length((dig-vec2f(0.13,0.03))*vec2f(1.0,0.5))));
  var worn=1.0-smoothstep(0.0,0.9,length((p-vec2f(sign(p.x)*0.95,-0.2))*vec2f(1.4,0.8)));
  worn=max(worn,1.0-smoothstep(0.0,1.1,length((p-vec2f(0.0,RUBBER_Z+0.5))*vec2f(1.3,0.8))));
  worn=max(worn,0.7-0.7*smoothstep(0.0,1.0,length(p-vec2f(0.0,1.6))));
  clay*=1.0-0.3*worn*(0.6+0.8*near.g);
  let cinder=mix(vec3f(0.110,0.049,0.027),vec3f(0.185,0.086,0.047),near.g)*(0.86+0.28*mid.b)*grit;

  var color=mix(mix(grass,cinder,track),clay,dirt);
  let bare=max(dirt,track);
  color*=1.0-0.32*dirt*smoothstep(-0.22-e,0.0,dirtD);
  color*=0.45+0.55*smoothstep(0.0,1.6,wall);

  // Chalk.
  let wa=pixel(a);
  let wb=pixel(b);
  let wx=pixel(p.x);
  let wy=pixel(p.y);
  let outOfBox=step(1.45,home);
  let lineA=band(b-0.051,0.051,wb)*step(0.0,a)*step(0.3,wall);
  let lineB=band(a-0.051,0.051,wa)*step(0.0,b)*step(0.3,wall);
  var chalk=max(lineA,lineB)*outOfBox;
  chalk=max(chalk,boxEdge(vec2f(abs(p.x),p.y+0.2159),vec2f(0.9779,0.0),vec2f(0.6096,0.9144),0.051));
  var catcher=band(abs(p.x)-0.5461,0.04,wx)*step(0.75,p.y)*step(p.y,2.5);
  catcher=max(catcher,band(p.y-2.5,0.04,wy)*step(abs(p.x),0.5842));
  chalk=max(chalk,catcher);
  chalk=max(chalk,band(b+0.9144,0.045,wb)*step(BP*0.5,a)*step(a,BP));
  let coach=select(vec2f(b,-a),vec2f(a,-b),-b> -a);
  let w=max(wa,wb);
  var box=band(coach.y-4.6,0.045,w)*step(18.6,coach.x)*step(coach.x,24.7);
  box=max(box,(band(coach.x-18.6,0.045,w)+band(coach.x-24.7,0.045,w))*step(4.6,coach.y)*step(coach.y,6.4));
  chalk=max(chalk,box);
  let thin=detail(p*0.9+0.11).g;
  chalk*=clamp(0.55+0.75*near.g+0.5*(thin-0.5)-0.55*worn*near.b*2.0-0.25*dug,0.0,1.0);
  let stood=abs(vec2f(abs(p.x)-0.85,p.y+0.1))-vec2f(0.55,0.85);
  let trodden=1.0-smoothstep(-0.35,0.45,max(stood.x,stood.y)+(mid.b-0.5)*0.9);
  chalk*=1.0-trodden*smoothstep(0.30,0.62,near.b*0.55+thin*0.45)*0.95;
  let smear=trodden*smoothstep(0.52,0.78,detail(p*vec2f(0.31,0.62)+0.4).b*0.6+near.g*0.5);
  color=mix(color,vec3f(0.50,0.42,0.36),smear*0.42);
  let dust=max(band(b-0.05,0.05,0.16),band(a-0.05,0.05,0.16))*step(0.3,wall)*step(-0.1,min(a,b))*outOfBox;
  color=mix(color,vec3f(0.62,0.58,0.53),dust*0.28*thin);
  color=mix(color,vec3f(0.80,0.79,0.76),clamp(chalk,0.0,0.94));

  let bump=mix(min(blade,0.8)*0.8,min(grit.g,1.6)*0.16+near.g*0.3-worn*near.b*0.8,bare);
  return Ground(color,bump);
}

fn bumped(n:vec3f,world:vec3f,bump:f32)->vec3f{
  let sx=dpdx(world);
  let sy=dpdy(world);
  let r1=cross(sy,n);
  let r2=cross(n,sx);
  let det=dot(sx,r1);
  let fade=1.0-smoothstep(0.004,0.03,length(fwidth(world.xz)));
  let grad=sign(det)*(dpdx(bump)*r1+dpdy(bump)*r2)*0.012*fade;
  return normalize(abs(det)*n-grad);
}
