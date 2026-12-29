// The crowd, uniforms and skin. The colours follow the WebGL shaders in scene3d/renderer:
// ballpark/crowd/shader.ts, characters/kitMaterial.ts and characters/skinMaterial.ts.
@group(3) @binding(5) var kitMask:texture_2d<f32>;
@group(3) @binding(6) var clothMap:texture_2d<f32>;
@group(3) @binding(7) var leagueMark:texture_2d<f32>;
@group(3) @binding(8) var armMap:texture_2d<f32>;
@group(3) @binding(9) var beardMap:texture_2d<f32>;

fn unpackColor(c:f32)->vec3f{
  let hex=u32(c);
  let srgb=vec3f(f32(hex>>16u),f32((hex>>8u)&255u),f32(hex&255u))/255.0;
  return pow(srgb,vec3f(2.2));
}
fn wrap(a:f32,b:f32)->f32{return a-b*floor(a/b);}

// One spectator. extra0 is how the body widens, extra1 the part, height, place along the arm and
// share of the head, extra2 the neck and how bright the photographed cloth is. The spare joints
// and weights hold the crown and the share of light that reaches the stands, negative from afar.
fn spectator(item:Item,rest:vec4f,normal:vec3f,joints:vec4f,weights:vec4f,uv:vec2f,
 extra0:vec4f,extra1:vec4f,extra2:vec4f)->Surface{
  let toneW=item.tint.w;
  let worn=item.uv;
  let part=extra1.x;
  let level=extra1.y;
  let walking=item.flags.y==8.0;
  let capped=wrap(toneW,2.0)>0.5;
  let built=floor(toneW/4.0);
  let girth=wrap(built,64.0)*(2.0/63.0)-1.0;
  let belly=floor(built/64.0)/63.0;
  var p=rest.xyz+(extra0.xyz*girth+vec3f(0,0,extra0.w*belly))*0.12;
  var n=normal;
  let gaze=vec3f(worn.zw,item.extra.w);
  let shown=part>15.5||(part<8.5&&capped)||(part==9.0&&wrap(toneW,4.0)>1.5)||part==floor(gaze.z);
  if(capped&&(part==16.0||part==18.0)){p=mix(p,vec3f(joints.zw,weights.z),0.06*level);}

  let head=select(extra1.w,1.0,part<9.5);
  let neck=extra2.xyz;
  if(head>0.0){
    let q=(p-neck)*mix(vec3f(1),vec3f(worn.y,0.96+0.09*fract(worn.x*7.7),1.0),head);
    let cy=cos(gaze.x*head);
    let sy=sin(gaze.x*head);
    let cx=cos(gaze.y*head);
    let sx=sin(gaze.y*head);
    let turned=mat3x3f(cy,0,-sy,0,1,0,sy,0,cy)*mat3x3f(1,0,0,0,cx,sx,0,-sx,cx);
    p=neck+turned*q;
    n=turned*n;
  }
  let j=vec2u(joints.xy);
  let first=u32(item.flags.x)-1u;
  var bone=bones[first+j.x]*weights.x+bones[first+j.y]*weights.y;
  if(item.extra.x>0.0){
    let next=u32(item.extra.x)-1u;
    let other=bones[next+j.x]*weights.x+bones[next+j.y]*weights.y;
    bone=bone*(1.0-item.extra.y)+other*item.extra.y;
  }
  var at=(bone*vec4f(p,1)).xyz;
  n=(bone*vec4f(n,0)).xyz;
  let own=fract(worn.x*vec4f(17.3,29.9,41.7,53.1))-0.5;
  let above=clamp((at.y-0.78)*2.2,0.0,1.2);
  at.x*=1.0+(0.025+0.03*own.x+0.045*girth)*(1.0-head);
  if(joints.x>19.5||(joints.x>6.5&&joints.x<13.5&&joints.x!=10.0)){
    at.x+=sign(at.x)*0.025*girth*select(1.0,extra1.z,part>15.5)*
      smoothstep(0.08,0.20,abs(at.x))*(1.0-smoothstep(1.25,1.45,at.y));
  }
  var stood=at;
  if(walking){
    stood.y+=item.flags.w*at.z*(1.0-smoothstep(0.1,0.85,at.y));
  }else{
    let twist=own.y*0.4*min(above,1.0);
    let round=mat2x2f(cos(twist),-sin(twist),sin(twist),cos(twist));
    let xz=round*at.xz+vec2f(own.z*0.1,(own.w+0.5)*0.07)*above;
    at=vec3f(xz.x,at.y,xz.y);
    let nz=round*n.xz;
    n=vec3f(nz.x,n.y,nz.y);
    stood=at;
  }
  if(!shown){stood=vec3f(0);}
  let pos=item.world*vec4f(stood,1);
  var clip=camera.vp*pos;
  clip.z=(clip.z+clip.w)*0.5;

  var open=smoothstep(0.15,1.15,at.y)*
    (1.0-0.3*smoothstep(0.12,0.3,abs(at.x))*(1.0-smoothstep(1.0,1.25,at.y)));
  if(walking){open=0.6+0.4*open;}
  let throat=rest.y-neck.y;
  if(part==16.0){open*=1.0-0.4*smoothstep(-0.05,0.03,throat)*(1.0-smoothstep(0.04,0.13,throat));}
  let shirt=unpackColor(select(item.tint.x,item.tint.z,part<8.5||part==16.0));
  // Light and whether this is a far, simple body travel in the flags, which nothing else reads.
  let flags=vec4f(extra2.w,5.0,0.0,weights.w);
  return Surface(clip,pos.xyz,(item.world*vec4f(n,0)).xyz,vec4f(shirt,worn.x),uv,flags,0.0,
    vec4f(rest.xyz,level),vec4f(unpackColor(item.tint.y),item.flags.z),
    vec4f(extra1.z,f32(capped),part,open));
}

fn thinLine(d:f32,w:f32)->f32{return 1.0-smoothstep(w,w+0.004,abs(d));}

fn shirtPrint(p:vec2f,tile:f32,along:f32)->vec4f{
  let grid=vec2f(8.0,f32(textureDimensions(second).y)/128.0);
  let cell=vec2f(wrap(tile,8.0),floor(tile/8.0));
  let at=(cell+vec2f(0.5+p.x,0.5-p.y))/grid;
  let print=textureSampleGrad(second,repeatSampler,vec2f(at.x,1.0-at.y),dpdx(p)/grid,dpdy(p)/grid);
  return select(print,vec4f(0),max(abs(p.x),abs(p.y))>0.49||along>0.02);
}

fn shirtColor(in:Surface,wear:f32,kind:f32)->vec3f{
  let team=floor(wrap(wear,100.0)/10.0)-1.0;
  let player=floor(wear/100.0)-1.0;
  let p=in.rest;
  let trim=in.trim.rgb;
  let along=in.mark.x;
  var c=in.color.rgb;
  let front=p.z>0.02;
  if(kind==1.0||kind==6.0){
    if(kind==6.0){c=mix(c,trim,thinLine(fract(p.x*22.0)-0.5,0.05)*0.8);}
    if(front){
      c=mix(c,trim,thinLine(abs(p.x)-0.012,0.0025)*step(p.w,0.97));
      c=mix(c,trim,shirtPrint(vec2f(p.x/0.27,(p.w-0.80)*6.5),team,along).a);
    }else if(player>=0.0){
      c=mix(c,trim,shirtPrint(vec2f(-p.x/0.26,(p.w-0.76)*3.2),4.0+player*2.0+team,along).a);
    }
  }else if(kind==2.0){
    c=mix(c,trim,step(0.5,fract(p.y*9.0)));
  }else if(kind==3.0){
    c=mix(c,trim,0.32*(step(0.5,fract(p.x*9.0))+step(0.5,fract(p.y*9.0))))*
      (0.86+0.14*thinLine(fract(p.x*9.0)-0.25,0.04));
  }else if(kind==4.0){
    if(front){
      c=mix(c,vec3f(0.05),thinLine(p.x,0.004));
      c*=1.0-0.25*thinLine(p.w-0.63,0.006)*step(0.04,abs(p.x))*step(abs(p.x),0.13);
    }
    c=mix(c,trim,step(p.w,0.535)*0.6);
  }else if(kind==5.0||kind==8.0){
    if(kind==8.0){
      c=mix(c,trim,0.65*thinLine(p.w-0.61,0.018));
      if(p.w<0.54){c*=0.72+0.12*sin(p.x*360.0);}
    }
    let g=vec2f(p.x,(p.w-0.79)*1.05);
    if(front&&team>=0.0){
      let logo=shirtPrint(g/0.23,2.0+team,along);
      c=mix(c,logo.rgb,logo.a);
    }else if(front){
      c=mix(c,trim,(1.0-smoothstep(0.044,0.05,length(g)))*step(0.006,abs(g.y+0.01)));
    }
  }
  return c;
}

const LUMA=vec3f(0.3,0.6,0.1);

// Alpha is zero between strands of hair.
fn spectatorColor(in:Surface,photoAt:vec4f,facing:bool)->vec4f{
  let part=floor(in.mark.z+0.5);
  let rest=in.rest;
  let worn=in.color.a;
  let wear=round(in.trim.a);
  let shade=0.3+0.7*in.mark.w;
  if(part>15.5){
    var c=photoAt.rgb;
    let kind=wrap(wear,10.0);
    let dyed=shirtColor(in,wear,kind);
    if(part==17.0){
      let cloth=in.flags.x;
      let light=(dot(c,LUMA)+0.025)/(cloth+0.025);
      if(kind!=7.0){c=mix(c,dyed*clamp(light,0.3,1.7),photoAt.a);}
      c*=0.86+0.28*fract(worn*7.31)*step(rest.w,0.5);
      if(kind==7.0){
        let pink=0.8*max(0.0,min(c.r,c.b)-c.g);
        c-=vec3f(pink,0,pink);
      }
      c=mix(c,vec3f(dot(c,LUMA)),0.08+0.3*fract(worn*11.7));
    }else if(part==16.0){
      c*=0.86;
      c*=1.0-0.45*in.mark.y*step(0.0,rest.z)*smoothstep(0.0,0.35,rest.w);
      if(in.flags.w<0.0){c=mix(c,in.color.rgb,in.mark.y*smoothstep(0.3,0.6,rest.w));}
    }else if(photoAt.a<0.45&&in.flags.w>0.0){return vec4f(0);}
    return vec4f(c*0.72*shade,1);
  }
  var c=vec3f(0.6,0.42,0.05);
  if(part==7.0){
    c=in.color.rgb;
    if(rest.z>0.05&&length(vec2f(rest.x,(in.mark.x-0.34)*0.11))<0.02){c=mix(c,in.trim.rgb,0.85);}
  }else if(part==8.0){c=in.color.rgb*select(0.3,0.72,facing);}
  else if(part==9.0){c=vec3f(0.012);}
  else if(part==10.0){c=mix(vec3f(0.75),vec3f(0.45,0.04,0.05),step(0.5,fract(worn*3.7)));}
  else if(part==11.0){c=vec3f(0.02);}
  else if(part==12.0){c=vec3f(0.55,0.27,0.1);}
  else if(part==13.0){c=mix(vec3f(0.7,0.55,0.08),in.color.rgb,0.5);}
  return vec4f(c*0.58*shade,1);
}

fn hash13(q:vec3f)->f32{
  var p=fract(q*0.1031);
  p+=dot(p,p.zyx+31.32);
  return fract((p.x+p.y)*p.z);
}
fn cloud(p:vec3f)->f32{
  let i=floor(p);
  var f=fract(p);
  f=f*f*(3.0-2.0*f);
  let low=mix(mix(hash13(i),hash13(i+vec3f(1,0,0)),f.x),
    mix(hash13(i+vec3f(0,1,0)),hash13(i+vec3f(1,1,0)),f.x),f.y);
  let high=mix(mix(hash13(i+vec3f(0,0,1)),hash13(i+vec3f(1,0,1)),f.x),
    mix(hash13(i+vec3f(0,1,1)),hash13(i+vec3f(1,1,1)),f.x),f.y);
  return mix(low,high,f.z);
}
fn seam(d:f32,reach:f32)->f32{
  let soft=fwidth(d)+1e-5;
  return 1.0-smoothstep(reach-0.5*soft,reach+0.5*soft,abs(d));
}
fn stitches(on:vec2f,dx:vec2f,dy:vec2f)->f32{
  let stitch=vec2f(on.x+on.y,on.x-on.y)*62.0;
  let silk=sin(stitch.x*6.2832)*(0.7+0.3*sin(stitch.y*1.6));
  return silk*clamp(1.0-99.2*(abs(dx.x+dx.y)+abs(dy.x+dy.y)),0.0,1.0);
}

// Uniforms and gear. The wearer's own inputs start at `first` in the joints (see stream.mjs):
// switches, inks, seed, seven mark frames, their tiles and depths, and the lettering tiles.
fn kitColor(in:Surface,facing:bool)->vec3f{
  let first=u32(in.flags.w)-1u;
  let worn=bones[first];
  let inks=bones[first+1u];
  let seed=bones[first+2u][0].xyz;
  let trimming=worn[0].xyz;
  let teamMarked=worn[1].xyz;
  let chest=worn[2].xyz;
  let dirt=worn[3].xyz;
  let rest=in.rest;
  let sheet=in.sheet;
  var detail=textureSample(kitMask,repeatSampler,in.uv).rgb;
  let drape=textureSample(clothMap,repeatSampler,in.uv).r;
  if(sheet>2.5){
    detail=vec3f(1,0,in.trim.a);
    let hat=step(0.85,in.trim.a);
    let panel=min(abs(rest.x),min(abs(rest.x*0.5+(rest.z-0.045)*0.866),abs(rest.x*0.5-(rest.z-0.045)*0.866)));
    detail.r-=0.35*step(1.765,rest.y)*step(rest.z,0.15)*hat*(1.0-smoothstep(0.0004,0.0014,panel));
    let row=(rest.z+6.0*rest.x*rest.x)/0.0065;
    detail.r-=0.22*step(0.152,rest.z)*hat*smoothstep(0.34,0.46,abs(fract(row)-0.5))*
      clamp(1.0-2.0*fwidth(row),0.0,1.0);
    detail.r*=1.0+0.16*hat*(cloud(rest.xyz*900.0)-0.5)*clamp(1.0-500.0*fwidth(rest.y),0.0,1.0);
  }else if(sheet>0.5){
    var pin=in.uv.x*90.0;
    let fine=fwidth(pin);
    if(sheet<1.5&&abs(rest.x)-0.205+0.15*(rest.y-1.35)>0.0){
      let arm=vec3f(0.65844,-0.75256,-0.00987);
      var off=vec3f(abs(rest.x),rest.yz)-vec3f(0.2129,1.4656,0.019);
      off-=arm*dot(off,arm);
      pin=atan2(off.z,dot(off.xy,vec2f(-arm.y,arm.x)))*2.5465;
    }
    let stripes=trimming.z*(1.0-smoothstep(0.035,0.035+max(fine,0.02),abs(fract(pin)-0.5)))*
      clamp(0.25/max(fine,0.0001),0.0,1.0);
    var trimmed:f32;
    if(sheet<1.5){
      trimmed=max(step(0.0,rest.z)*seam(abs(rest.x)-0.024,0.0032)*trimming.x,
        seam(rest.w-0.735,0.026)*trimming.y);
    }else{
      trimmed=seam(rest.z-mix(0.018,0.012,rest.y),0.0055)*step(0.12,abs(rest.x))*
        step(rest.y,1.03)*trimming.x;
    }
    let thread=in.uv*1000.0;
    let apart=fwidth(thread);
    let weave=sin(thread.x*6.2832)*sin(thread.y*6.2832)*clamp(1.0-2.0*max(apart.x,apart.y),0.0,1.0);
    detail=vec3f(drape*(1.05+0.10*weave),max(trimmed,stripes),0.92);
  }
  var color=mix(in.color.rgb,in.trim.rgb,detail.g);

  let decal=in.mark;
  let inside=step(abs(decal.xy),vec2f(0.5));
  let area=bones[first+13u][clamp(i32(decal.z+0.5),0,2)];
  let at=area.xy+vec2f(decal.x+0.5,0.5-decal.y)*area.zw;
  var dx=dpdx(decal.xy);
  var dy=dpdy(decal.xy);
  let sewnOn=textureSampleGrad(photo,repeatSampler,vec2f(at.x,1.0-at.y),dx*abs(area.zw),dy*abs(area.zw)).rg;
  var sewn=sewnOn.g*inside.x*inside.y*worn[0].w;
  let onChest=step(abs(decal.z-1.0),0.02);
  sewn*=1.0-teamMarked.y*step(1.5,decal.z)-teamMarked.z*onChest;
  let ink=select(0,2,decal.z>1.5);
  let twill=mix(inks[ink].rgb,inks[ink+1].rgb,clamp(sewnOn.r/max(sewnOn.g,0.01),0.0,1.0));
  color=mix(color,twill,sewn);
  detail.r*=1.0-0.8*sewn*(1.0-sewn);

  let size=max(chest.z,0.001);
  let perSize=vec2f(0.4,0.2)/size;
  let on=decal.xy*perSize+(vec2f(0.0,1.32)-chest.xy)/size;
  dx*=perSize;
  dy*=perSize;
  let tile=vec2f(1.0/3.0,1.0);
  let mapped=vec2f(2.0/3.0,0.0)+vec2f(on.x+0.5,0.5-on.y)*tile;
  var logo=textureSampleGrad(second,repeatSampler,vec2f(mapped.x,1.0-mapped.y),dx*tile,dy*tile);
  logo.a*=teamMarked.z*onChest*step(abs(on.x),0.5)*step(abs(on.y),0.5)*f32(facing);
  color=mix(color,logo.rgb,logo.a);
  detail.r*=mix(1.0,0.96+0.09*stitches(on,dx,dy),logo.a)*(1.0-1.4*logo.a*(1.0-logo.a));

  let acrossX=dpdx(rest.xyz);
  let acrossY=dpdy(rest.xyz);
  if(decal.w>0.5){
    let k=clamp(i32(decal.w+0.5)-1,0,6);
    let frame=bones[first+3u+u32(k)];
    let spot=(frame*vec4f(rest.xyz,1)).xyz;
    let place=bones[first+10u+u32(k/4)][k%4];
    let tileAt=place.xy+vec2f(spot.x+0.5,0.5-spot.y)*place.zw;
    let gx=(frame*vec4f(acrossX,0)).xy;
    let gy=(frame*vec4f(acrossY,0)).xy;
    let to=vec2f(tileAt.x,1.0-tileAt.y);
    let ofTeam=k>=4;
    var mark:vec4f;
    if(ofTeam){
      mark=textureSampleGrad(second,repeatSampler,to,gx*place.zw,gy*place.zw);
      mark.a*=select(teamMarked.y,teamMarked.x,k==4);
    }else{mark=textureSampleGrad(leagueMark,repeatSampler,to,gx*place.zw,gy*place.zw);}
    let depth=bones[first+12u][k/4][k%4];
    mark.a*=step(abs(decal.w-f32(k+1)),0.02)*step(depth,spot.z)*step(abs(spot.x),0.5)*
      step(abs(spot.y),0.5)*f32(facing);
    let which=select(decal.w,decal.w-4.0,ofTeam);
    let cloth=step(which,2.5);
    color=mix(color,mark.rgb,mark.a);
    let under=select(1.0,mix(detail.r,1.0,0.4),which<1.5);
    detail.r=mix(detail.r,under*(0.96+0.09*cloth*stitches(spot.xy,gx,gy)),mark.a);
    detail.r*=1.0-1.4*mark.a*(1.0-mark.a)*cloth;
  }
  color*=detail.r;
  if(dirt.x+dirt.y+dirt.z>0.0&&rest.y<1.5){
    let spot=rest.xyz+seed;
    let grain=0.65*cloud(spot*vec3f(21,13,21))+0.35*cloud(spot*74.0);
    let fell=max(dirt.y,dirt.z);
    let low=1.0-smoothstep(0.02,0.26,rest.y);
    let ky=(rest.y-0.50)/0.075;
    let sy=(rest.y-0.90)/0.10;
    let knee=exp(-ky*ky)*smoothstep(0.0,0.05,rest.z);
    let seat=exp(-sy*sy)*smoothstep(0.02,0.09,-rest.z);
    let side=smoothstep(0.05,0.15,rest.x*sign(seed.x-3.0))*(1.0-smoothstep(1.02,1.22,rest.y))*
      smoothstep(0.36,0.58,rest.y)*step(abs(rest.x),0.34);
    let belly=smoothstep(0.02,0.09,rest.z)*smoothstep(0.78,1.0,rest.y)*
      (1.0-smoothstep(1.24,1.40,rest.y))*step(abs(rest.x),0.24);
    let used=0.55*low*smoothstep(0.0,0.35,dirt.x+0.3*fell)+0.68*knee*smoothstep(0.06,0.42,dirt.x+0.35*fell)+
      0.80*max(side,0.8*seat)*smoothstep(0.0,0.75,dirt.y)+0.74*belly*smoothstep(0.0,0.75,dirt.z);
    let clay=smoothstep(0.55,1.15,used+0.62*grain)*min(1.0,used*1.5)*0.8;
    color=mix(color,vec3f(0.300,0.150,0.078)*(0.7+0.5*grain),clay);
  }
  return color;
}

// Faces, arms and hands. The wearer's beard, tint and hair colour are one matrix in the joints.
fn skinColor(in:Surface)->vec3f{
  let own=bones[u32(in.flags.w)-1u];
  let plain=textureSample(photo,repeatSampler,in.uv).rgb;
  let flesh=textureSample(armMap,repeatSampler,in.uv).rgb*2.0;
  let jaw=(in.uv-vec2f(0.25,0.34))/vec2f(0.5,0.3);
  let hairs=textureSample(beardMap,repeatSampler,jaw).rgb;
  let third=vec3f(0.333);
  if(in.sheet>0.5){
    let c=in.color.rgb*mix(flesh,vec3f(mix(1.0,dot(flesh,third),0.5)),in.trim.a);
    return c*(1.0-0.2*(1.0-in.trim.a)*smoothstep(0.28,0.62,dot(c,third)));
  }
  let tint=own[0].w;
  let face=plain*tint;
  let within=step(abs(jaw-0.5),vec2f(0.5));
  let grown=min(dot(hairs,own[0].xyz),1.0)*within.x*within.y;
  var c=mix(face*in.color.rgb,own[1].rgb,grown*0.92);
  let hair=1.0-smoothstep(0.10,0.24,dot(face,third)/max(tint,0.4));
  let bare=1.0-max(grown,hair*step(1.70,in.rest.y));
  c*=1.0-0.2*bare*smoothstep(0.28,0.62,dot(c,third));
  c*=1.0-0.45*step(in.uv.x,0.195)*step(in.uv.y,0.38);
  return c;
}
