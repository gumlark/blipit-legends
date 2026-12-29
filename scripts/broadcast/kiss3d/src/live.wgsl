// Each triangle has one mode, so a branch on it never splits a derivative.
diagnostic(off,derivative_uniformity);
// Input matrices and light colours are from the current TV camera and park.
struct Camera {
  vp:mat4x4f, eye:vec4f, fog:vec4f, sky:vec4f, earth:vec4f, lights:array<vec4f,6>,
  sun:mat4x4f, shadow:vec4f, zenith:vec4f, horizon:vec4f,
  // Light from the park itself on a white surface facing +x -x +y -y +z -z.
  ambient:array<vec4f,6>,
}
struct Item {
  world:mat4x4f, tint:vec4f,
  // Skin matrix offset + 1, material mode, self-light, alpha cutoff.
  flags:vec4f, uv:vec4f, extra:vec4f,
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage,read> items:array<Item>;
@group(0) @binding(2) var<storage,read> bones:array<mat4x4f>;
@group(1) @binding(0) var photo: texture_2d<f32>;
@group(1) @binding(1) var repeatSampler: sampler;
// Crowd lettering, or the team marks on a uniform.
@group(1) @binding(2) var second: texture_2d<f32>;

struct Surface {
  @builtin(position) clip:vec4f,
  @location(0) world:vec3f, @location(1) normal:vec3f,
  @location(2) color:vec4f, @location(3) uv:vec2f,
  @location(4) @interpolate(flat) flags:vec4f, @location(5) sheet:f32,
  @location(6) rest:vec4f, @location(7) trim:vec4f, @location(8) mark:vec4f,
}
@group(2) @binding(0) var depthMap:texture_depth_2d;
@group(2) @binding(1) var comparison:sampler_comparison;

fn transform(index:u32, joints:vec4f, weights:vec4f)->mat4x4f{
  let item=items[index];
  var m=item.world;
  if(item.flags.x>0.0){
    let j=vec4u(joints)+vec4u(u32(item.flags.x)-1u);
    m=m*(bones[j.x]*weights.x+bones[j.y]*weights.y+bones[j.z]*weights.z+bones[j.w]*weights.w);
  }
  if(item.extra.x>0.0){
    let j=vec4u(joints)+vec4u(u32(item.extra.x)-1u);
    let other=item.world*(bones[j.x]*weights.x+bones[j.y]*weights.y);
    m=m*(1.0-item.extra.y)+other*item.extra.y;
  }
  return m;
}

@vertex fn caster(@location(0) p:vec4f,@location(3) joints:vec4f,@location(4) weights:vec4f,
 @builtin(instance_index) index:u32)->@builtin(position) vec4f{
  var clip=camera.sun*transform(index,joints,weights)*vec4f(p.xyz,1);
  clip.z=(clip.z+clip.w)*0.5;
  return clip;
}
fn visibility(world:vec3f,n:vec3f)->f32{
  if(camera.shadow.x==0.0){return 1.0;}
  let clip=camera.sun*vec4f(world+n*camera.shadow.y,1.0);
  let coord=clip.xyz/clip.w*vec3f(0.5,-0.5,0.5)+vec3f(0.5);
  if(any(coord<vec3f(0))||any(coord>vec3f(1))){return 1.0;}
  var sum=0.0;
  for(var y=-1;y<=1;y++){
    for(var x=-1;x<=1;x++){
      let step=vec2f(f32(x),f32(y))*camera.shadow.w/2048.0;
      sum+=textureSampleCompareLevel(depthMap,comparison,coord.xy+step,coord.z+camera.shadow.z);
    }
  }
  return sum/9.0;
}

@vertex fn vertex(
 @location(0) p:vec4f,@location(1) n:vec4f,@location(2) c:vec4f,
 @location(3) joints:vec4f,@location(4) weights:vec4f,@location(5) uv:vec2f,
 @location(6) extra0:vec4f,@location(7) extra1:vec4f,@location(8) extra2:vec4f,
 @builtin(instance_index) index:u32
) -> Surface {
  let item=items[index];
  if(item.flags.y==5.0||item.flags.y==8.0){
    return spectator(item,p,n.xyz,joints,weights,uv,extra0,extra1,extra2);
  }
  let m=transform(index,joints,weights);
  var pos=m*vec4f(p.xyz,1);
  if(item.flags.y==6.0){pos=vec4f(p.xyz+camera.eye.xyz,1);}
  var clip=camera.vp*pos;
  // Three uses WebGL clip depth [-w,w]. WebGPU uses [0,w].
  clip.z=(clip.z+clip.w)*0.5;
  if(item.flags.y==6.0){clip.z=clip.w;}
  if(item.flags.y==7.0){clip=vec4f(p.xy,0,1);}
  let normal=(m*vec4f(n.xyz,0)).xyz;
  var color=c*item.tint;
  if(item.flags.y==2.0){
    color=vec4f(0,0,0,n.w);
    clip.z-=0.000002*clip.w;
  }
  var place=uv*item.uv.xy+item.uv.zw;
  var rest=extra1;
  var trim=extra0;
  var mark=extra2;
  if(item.flags.y==13.0){rest=vec4f(p.xyz+item.world[3].xyz*0.13,1);}
  if(item.flags.y==14.0){
    mark=item.uv;
    place=uv;
    // Each kind of front is a draw of its own, so its picture can repeat.
    if(extra0.w!=item.uv.w){clip=vec4f(0,0,0,1);}
  }
  if(item.flags.y==15.0){color=vec4f(seatShade(color.rgb,p.y,item.world[3].xz),1);}
  if(item.flags.y==16.0){
    // How far each spot of a spinning ball moves past the seam while the shutter is open.
    let moved=cross(item.uv.xyz,n.xyz);
    trim=vec4f(extra0.xy,dot(moved,extra1.xyz)*item.uv.w,dot(moved,cross(n.xyz,extra1.xyz)));
    rest=vec4f(n.xyz,0);
  }
  return Surface(clip,pos.xyz,normal,color,place,item.flags,p.w,rest,trim,mark);
}

// The broadcast's own curve from light to picture (scene3d/renderer/finish/filmCurve.ts).
fn film(light:vec3f)->vec3f{
  let deep=1.67270*pow(max(light,vec3f(0)),vec3f(1.3));
  return mix(deep,1.0-0.5*exp((0.5-deep)*2.0),step(vec3f(0.5),deep));
}
// A broadcast grade: a little less color than the eye sees, cool shadows (finish/shaders.ts).
fn grade(picture:vec3f)->vec3f{
  let y=dot(picture,vec3f(0.2126,0.7152,0.0722));
  let c=mix(vec3f(y),picture,0.9);
  return clamp(c*mix(vec3f(0.98,0.997,1.025),vec3f(1),smoothstep(0.02,0.35,y)),vec3f(0),vec3f(1));
}
fn corners(pixel:vec2f)->f32{
  let q=pixel*vec2f(camera.sky.w,camera.earth.w)-0.5;
  return 1.0-dot(q,q)*0.2;
}
@fragment fn fragment(in:Surface,@builtin(front_facing) facing:bool)->@location(0) vec4f {
  let mode=in.flags.y;
  let tex=textureSample(photo,repeatSampler,in.uv);
  if(mode==6.0){
    let ray=normalize(in.world-camera.eye.xyz);
    let glow=pow(max(0.0,dot(ray,camera.lights[0].xyz)),1200.0);
    let up=max(ray.y,0.0);
    let sky=mix(camera.horizon.rgb,camera.zenith.rgb,pow(up,0.52));
    let sun=camera.lights[0].xyz;
    let turn=(atan2(ray.z,ray.x)-atan2(sun.z,sun.x))/6.2831853;
    let seen=textureSampleLevel(photo,repeatSampler,vec2f(0.5+turn,asin(min(up,1.0))/1.5707963),0.0);
    var color=select(vec4f(film(sky+camera.lights[1].rgb*glow),1),seen,in.flags.z>0.5).rgb;
    color=mix(film(camera.fog.rgb),color,smoothstep(-0.01,0.07,ray.y));
    return vec4f(grade(color*corners(in.clip.xy)),1);
  }
  if(mode==7.0){return in.color;}
  if(mode==2.0){
    let fade=max(0.0,1.0-dot(in.uv,in.uv));
    return vec4f(0,0,0,in.color.a*fade*fade);
  }
  var base=tex*in.color;
  if(mode==3.0){base=vec4f(skinColor(in),1);}
  if(mode==9.0){base=vec4f(kitColor(in,facing),1);}
  if(mode==5.0){
    base=spectatorColor(in,tex,facing);
    if(base.a==0.0){discard;}
    base=vec4f(base.rgb*abs(in.flags.w),1);
  }
  let view=normalize(camera.eye.xyz-in.world);
  var glow=base.rgb*in.flags.z;
  if(mode==10.0){base=vec4f(painted(in.color.rgb,in.uv,in.flags.w),1);}
  if(mode==11.0){base=vec4f(masonry(in.color.rgb,in.uv,in.flags.w),1);}
  if(mode==12.0){
    base=vec4f(0.03,0.03,0.03,1);
    glow=in.color.rgb*in.flags.w;
  }
  if(mode==13.0){
    base=foliage(in.color.rgb,in.rest.xyz,abs(dot(normalize(in.normal),view)));
    if(base.a==0.0){discard;}
  }
  if(mode==14.0){
    let front=building(in.color.rgb,in.uv,in.mark.xyz,in.flags.w);
    base=vec4f(front.color,1);
    glow=front.glow;
  }
  if((mode==0.0||mode==4.0) && base.a<=max(0.01,in.flags.w)){discard;}
  var n=normalize(in.normal+vec3f(0.000001));
  if(mode==1.0){
    // uv carries the mowing pattern and whether this is a bullpen; alpha, how far its dirt is.
    let surface=ground(in.world.xz,camera.eye.xyz-in.world,in.uv.x,in.uv.y>0.5,in.color.a);
    base=vec4f(surface.color,1);
    n=bumped(n,in.world,surface.bump);
  }
  if(mode==16.0){
    let sewn=baseball(in.color.rgb,in.trim.xy,in.trim.zw,in.rest.xyz,dot(n,view));
    base=vec4f(sewn.color,1);
    glow=base.rgb*in.flags.z;
    n=normalize(mix(n,bumped(n,in.world,sewn.ridge),sewn.felt));
  }
  if(dot(n,view)<0){n=-n;}
  var light=mix(camera.earth.rgb,camera.sky.rgb,0.5+0.5*n.y);
  for(var i=0;i<6;i+=2){
    var sun=1.0;
    if(i==0){sun=visibility(in.world,n);}
    light+=camera.lights[i+1].rgb*max(0.0,dot(n,camera.lights[i].xyz))*sun;
  }
  let square=n*n;
  let park=camera.ambient[select(0,1,n.x<0.0)].rgb*square.x+
    camera.ambient[select(2,3,n.y<0.0)].rgb*square.y+camera.ambient[select(4,5,n.z<0.0)].rgb*square.z;
  let diffuse=select(light*0.31831+park,vec3f(1),mode==4.0);
  let fog=distance(in.world,camera.eye.xyz)*camera.fog.w;
  let seen=mix(camera.fog.rgb,base.rgb*diffuse+glow,exp(-fog*fog))*corners(in.clip.xy);
  return vec4f(grade(film(seen)),base.a);
}
