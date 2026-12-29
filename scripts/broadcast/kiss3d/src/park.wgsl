// The park around the grass and the ball. The colours follow the WebGL shaders in scene3d/renderer:
// ballpark/materials.ts, ballpark/seats.ts, ballpark/surroundings.ts and scene/baseball.ts.

// One value for each vertex is enough, because the light on a seat changes slowly.
fn seatShade(color:vec3f,height:f32,place:vec2f)->vec3f{
  let faded=fract(sin(dot(place,vec2f(12.99,78.23)))*43758.5);
  let shade=(0.16+0.62*smoothstep(0.3,0.95,height))*(0.8+0.3*faded);
  return mix(color,vec3f(dot(color,vec3f(0.33))),0.25)*shade;
}

fn masonry(color:vec3f,uv:vec2f,wear:f32)->vec3f{
  let stain=textureSample(detailMap,repeatSampler,uv*vec2f(0.09,0.03)+0.2).b;
  let marks=textureSample(photo,repeatSampler,uv*0.37).rgb*4.0;
  var c=color*mix(vec3f(1),marks,wear)*(1.0+wear*(stain-0.5)*0.9);
  if(color.r>max(color.b*1.6,color.g*1.3)){
    let size=uv/vec2f(0.23,0.076);
    let blur=fwidth(size);
    var course=size;
    course.x+=0.5*wrap(floor(course.y),2.0);
    let edge=0.5-abs(fract(course)-0.5);
    let joint=1.0-min(smoothstep(0.02,0.05+blur.x,edge.x),smoothstep(0.06,0.14+blur.y,edge.y));
    let fired=fract(sin(dot(floor(course),vec2f(12.9898,78.233)))*43758.5453);
    let seen=1.0-smoothstep(0.35,0.9,max(blur.x,blur.y));
    let laid=mix(c*(0.68+0.6*fired),vec3f(0.32,0.29,0.25),joint*0.7);
    c=mix(c*0.95+0.012,laid,seen);
  }
  return c;
}

fn painted(color:vec3f,uv:vec2f,wear:f32)->vec3f{
  let stain=textureSample(detailMap,repeatSampler,uv*vec2f(0.09,0.03)+0.2).b;
  let speckle=textureSample(detailMap,repeatSampler,uv*0.45).a;
  let c=color*(1.0+wear*((speckle-0.5)*0.55+(stain-0.5)*0.9));
  return c*(0.78+0.22*smoothstep(0.0,0.45,uv.y+(stain-0.5)*0.3));
}

// Alpha is zero between the leaves at a tree's edge.
fn foliage(color:vec3f,at:vec3f,edge:f32)->vec4f{
  let leaf=textureSample(detailMap,repeatSampler,at.xy*0.55).g*0.5+
    textureSample(detailMap,repeatSampler,at.zy*0.55+0.3).g*0.5;
  let clump=textureSample(detailMap,repeatSampler,at.xz*0.21+at.y*0.17).b;
  let shown=select(1.0,0.0,edge<0.62&&leaf<0.62-edge*0.62);
  return vec4f(color*(0.05+1.9*leaf*leaf)*(0.25+1.1*clump),shown);
}

struct Lit{color:vec3f,glow:vec3f}

// Buildings: photographed fronts whose windows light up at night.
fn building(color:vec3f,uv:vec2f,plan:vec3f,lit:f32)->Lit{
  let front=textureSample(photo,repeatSampler,uv/plan.xy).rgb;
  let bay=uv+0.5-plan.z;
  let cell=floor(bay);
  let at=fract(bay);
  let soft=clamp(1.0-max(fwidth(uv.x),fwidth(uv.y))*1.1,0.0,1.0);
  let window=step(0.17,at.x)*step(at.x,0.83)*step(0.2,at.y)*step(at.y,0.8);
  let who=fract(sin(dot(cell,vec2f(41.3,289.1)))*9173.7);
  let pane=mix(0.4,window,soft);
  let awake=mix(0.35,step(0.62,who),soft);
  return Lit(color*front,vec3f(1.0,0.76,0.44)*pane*awake*lit*lit*(0.35+0.5*who)*(0.6+2.0*front.g));
}

fn within(a:f32,b:f32,x:f32,width:f32)->f32{
  return clamp((x-a)/width+0.5,0.0,1.0)*clamp((b-x)/width+0.5,0.0,1.0);
}
fn leatherGrain(p:vec3f)->f32{
  return sin(p.x*91.0+sin(p.y*67.0)*2.0)*sin(p.y*83.0+sin(p.z*71.0)*2.0)*
    sin(p.z*97.0+sin(p.x*59.0)*2.0);
}

struct Sewn{color:vec3f,ridge:f32,felt:f32}

fn baseball(color:vec3f,seamAt:vec2f,blur:vec2f,cover:vec3f,facing:f32)->Sewn{
  let width=max(fwidth(seamAt),vec2f(1e-4))+abs(blur);
  let felt=(1.0-smoothstep(0.02,0.07,width.y))*(1.0-smoothstep(0.25,0.7,width.x))*
    smoothstep(0.15,0.5,facing);
  let side=abs(seamAt.y);
  let along=fract(seamAt.x+side*5.5)-0.5;
  let stitched=mix(within(-0.24,0.24,along,max(0.12,width.x)),0.48,smoothstep(0.5,1.2,width.x));
  let thread=stitched*within(0.012,0.118,side,width.y);
  var c=color*(1.0-0.025*smoothstep(-0.1,0.5,leatherGrain(cover*1.7)));
  c*=1.0-0.45*felt*within(-0.012,0.012,seamAt.y,max(0.012,width.y));
  c*=1.0-0.14*felt*within(-0.14,0.14,seamAt.y,max(0.05,width.y));
  let mixed=smoothstep(0.02,0.09,width.y);
  c=mix(c,vec3f(0.42,0.012,0.022),min(1.0,thread*(1.0+1.1*mixed)));
  let bump=(side-0.055)/0.045;
  let ridge=0.0009*exp(-bump*bump)+0.00045*thread+0.000006*leatherGrain(cover*1.6);
  return Sewn(c,ridge,felt);
}
