// Input matrices and light colours are from the current TV camera and park.
struct Camera {
  vp:mat4x4f, eye:vec4f, fog:vec4f, sky:vec4f, earth:vec4f, lights:array<vec4f,6>,
  sun:mat4x4f, shadow:vec4f, zenith:vec4f, horizon:vec4f,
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

struct Surface {
  @builtin(position) clip:vec4f,
  @location(0) world:vec3f, @location(1) normal:vec3f,
  @location(2) color:vec4f, @location(3) uv:vec2f,
  @location(4) @interpolate(flat) flags:vec4f, @location(5) sheet:f32,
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
 @builtin(instance_index) index:u32
) -> Surface {
  let item=items[index];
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
  return Surface(clip,pos.xyz,normal,color,uv*item.uv.xy+item.uv.zw,item.flags,p.w);
}

fn field(xz:vec2f,grain:vec3f)->vec3f {
  let diamond=vec2f(xz.x-xz.y,-xz.x-xz.y)*0.70710678;
  let lines=min(diamond.x,diamond.y);
  let atBag=length(diamond-vec2f(27.43,0));
  let third=length(diamond-vec2f(0,27.43));
  let second=length(diamond-vec2f(27.43,27.43));
  let lane=min(abs(max(diamond.x,diamond.y)-27.43),abs(lines));
  let dist=length(xz);
  let dirt=dist<4.1||length(xz+vec2f(0,18.44))<2.8||
    min(atBag,min(third,second))<3.7||(lane<1.2 && lines> -1.2 && max(diamond.x,diamond.y)<28.0);
  let stripe=0.96+0.07*sign(sin(xz.x*0.75));
  var base=select(vec3f(0.07,0.28,0.055)*stripe,vec3f(0.53,0.239,0.107),dirt);
  if(abs(lines)<0.055 && dist>1.2){base=vec3f(0.88);}
  return base*(0.64+grain*1.35);
}
@fragment fn fragment(in:Surface)->@location(0) vec4f {
  let mode=in.flags.y;
  let uv=select(in.uv,in.world.xz*0.22,mode==1.0);
  let tex=textureSample(photo,repeatSampler,uv);
  if(mode==6.0){
    let ray=normalize(in.world-camera.eye.xyz);
    let glow=pow(max(0.0,dot(ray,camera.lights[0].xyz)),1200.0);
    let sky=mix(camera.horizon.rgb,camera.zenith.rgb,smoothstep(0.0,0.9,ray.y));
    return vec4f(sky+camera.lights[1].rgb*glow,1);
  }
  if(mode==7.0){return in.color;}
  if(mode==2.0){
    let fade=max(0.0,1.0-dot(in.uv,in.uv));
    return vec4f(0,0,0,in.color.a*fade*fade);
  }
  var base=tex*in.color;
  if(mode==1.0){base=vec4f(field(in.world.xz,tex.rgb),1);}
  if(mode==3.0 && in.sheet>0.5){base=in.color;}
  if(base.a<=max(0.01,in.flags.w)){discard;}
  var n=normalize(in.normal+vec3f(0.000001));
  let view=normalize(camera.eye.xyz-in.world);
  if(dot(n,view)<0){n=-n;}
  var light=mix(camera.earth.rgb,camera.sky.rgb,0.5+0.5*n.y);
  for(var i=0;i<6;i+=2){
    var sun=1.0;
    if(i==0){sun=visibility(in.world,n);}
    light+=camera.lights[i+1].rgb*max(0.0,dot(n,camera.lights[i].xyz))*sun;
  }
  let diffuse=select(light*0.31831+0.08,vec3f(1),mode==4.0);
  let fog=distance(in.world,camera.eye.xyz)*camera.fog.w;
  return vec4f(mix(camera.fog.rgb,base.rgb*(diffuse+in.flags.z),exp(-fog*fog)),base.a);
}
