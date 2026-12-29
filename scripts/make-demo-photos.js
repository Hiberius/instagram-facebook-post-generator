// Computes the "photos" of the demo brand with a small path tracer, so the project contains no third-party
// pictures. Every pot is a line drawn in profile and turned around its axis, like on a real wheel.
// Usage: node scripts/make-demo-photos.js
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const OUT = fileURLToPath(new URL('../demo/morrow-clay/', import.meta.url));
const SAMPLES = 150;

// Profiles go from the center of the base to the rim: [radius, height].
const vase = [[0, 0.02], [0.26, 0.02], [0.4, 0.22], [0.47, 0.5], [0.42, 0.8], [0.24, 1.08], [0.15, 1.3], [0.15, 1.5], [0.21, 1.62]];
const bottle = [[0, 0.02], [0.2, 0.02], [0.27, 0.12], [0.28, 0.62], [0.22, 0.82], [0.09, 0.95], [0.075, 1.2], [0.11, 1.26]];
const bowl = [[0, 0.09], [0.16, 0.09], [0.19, 0.02], [0.22, 0.09], [0.42, 0.18], [0.57, 0.34], [0.64, 0.52]];
const cup = [[0, 0.03], [0.2, 0.03], [0.27, 0.09], [0.29, 0.3], [0.3, 0.56]];
const plate = [[0, 0.03], [0.4, 0.03], [0.5, 0.05], [0.74, 0.12]];
const COBALT = [0.02, 0.07, 0.42];
const CELADON = [0.34, 0.5, 0.4];
const WHITE = [0.78, 0.78, 0.73];
const CLAY = [0.42, 0.29, 0.2];
const up = (profile, by) => profile.map(([r, y]) => [r, y + by]);
/** Cuts the corners of a profile once, as a sponge does on wet clay. */
const smooth = (profile) => [profile[0], ...profile.slice(1).flatMap((b, i) => {
  const a = profile[i];
  const between = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return i === profile.length - 2 ? [between(0.25), b] : [between(0.25), between(0.75)];
})];
const pot = (profile, x, z, glaze, dip = 0) => ({ profile: smooth(profile), x, z, glaze, dip });

const SCENES = {
  'vase-and-bowl': { size: [1200, 1500], eye: [0.5, 1.45, 5.0], look: [0.16, 0.36, 0], lens: 0.045, fov: 0.36, wall: [0.36, 0.47, 0.4], table: [0.5, 0.6, 0.53], sun: [-0.75, 0.62, 0.55], pots: [pot(vase, -0.32, -0.1, COBALT, 0.3), pot(bowl, 0.72, 0.72, WHITE, 0.12)] },
  'stacked-bowls': { size: [1200, 1500], eye: [-0.3, 1.5, 3.6], look: [0, 0.22, 0], lens: 0.05, fov: 0.36, wall: [0.62, 0.65, 0.6], table: [0.7, 0.72, 0.68], sun: [0.8, 0.7, 0.35], pots: [pot(bowl, 0, 0, CELADON, 0.1), pot(up(bowl, 0.19), 0.015, 0.01, WHITE), pot(up(bowl, 0.38), -0.02, 0, COBALT), pot(up(bowl, 0.57), 0.01, -0.01, CELADON)] },
  'cobalt-cup': { size: [1200, 1500], eye: [0.2, 1.05, 3.3], look: [0, 0.2, 0], lens: 0.03, fov: 0.33, wall: [0.025, 0.07, 0.34], table: [0.035, 0.09, 0.42], sun: [-0.85, 0.55, 0.3], pots: [pot(up(cup, 0.08), 0, 0, WHITE, 0.24), pot(plate, 0, 0, WHITE)] },
  'three-bottles': { size: [1500, 1200], eye: [0.2, 1.0, 5.9], look: [0.2, 0.5, 0], lens: 0.05, fov: 0.3, wall: [0.66, 0.7, 0.64], table: [0.6, 0.66, 0.6], sun: [-0.92, 0.42, 0.42], pots: [pot(bottle, -0.95, 0.1, WHITE, 0.3), pot(vase, -0.05, -0.3, CELADON, 0.4), pot(bottle, 0.85, 0.15, COBALT, 0.24), pot(cup, 1.5, 0.5, CLAY)] },
};

const POINTS = 17;
const POTS = 4;
const SHADER = `#version 300 es
precision highp float; precision highp int;
uniform vec2 res; uniform int frame; uniform vec3 eye, look, wallColor, tableColor, sun; uniform float lens, fov;
uniform vec2 profile[${POINTS * POTS}]; uniform vec4 place[${POTS}]; uniform vec4 glaze[${POTS}]; uniform int pots;
uniform sampler2D past; out vec4 result;
uint seed; float rnd(){ seed = seed*747796405u+2891336453u; uint w=((seed>>((seed>>28u)+4u))^seed)*277803737u; return float((w>>22u)^w)/4294967296.; }
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z); }
float segment(vec2 p,vec2 a,vec2 b){ vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/max(dot(d,d),1e-6),0.,1.)); }
float potDistance(int i,vec3 p){ p.xz-=place[i].xy; vec2 q=vec2(length(p.xz),p.y);
  float box=length(max(vec2(q.x-place[i].w,abs(q.y-place[i].z*.5)-place[i].z*.5),0.)); if(box>.25) return box;
  float d=1e3; int n=i*${POINTS}; for(int k=0;k<${POINTS - 1};k++) d=min(d,segment(q,profile[n+k],profile[n+k+1]));
  return d-.021-.0009*sin(q.y*120.+atan(p.z,p.x)); }
int hit; float map(vec3 p){ float d=p.y; hit=0;
  float w=p.z+1.9; vec2 c=vec2(p.y-.7,w-.7); float cove=(p.y<.7&&w<.7)?.7-length(c):min(p.y,w); if(cove<d||w<.7){ d=cove; }
  for(int i=0;i<pots;i++){ float e=potDistance(i,p); if(e<d){ d=e; hit=i+1; } } return d; }
vec3 normal(vec3 p){ vec2 e=vec2(.0007,0); float d=map(p); return normalize(vec3(map(p+e.xyy)-d,map(p+e.yxy)-d,map(p+e.yyx)-d)); }
bool march(inout vec3 p,vec3 d,float far){ float t=0.; for(int i=0;i<140;i++){ float s=map(p); if(s<.0006) return true; p+=d*s*.94; t+=s; if(t>far) return false; } return true; }
vec3 around(vec3 n,float spread){ float a=6.2831853*rnd(), z=1.-spread*rnd(); float r=sqrt(max(0.,1.-z*z)); vec3 u=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0))); return normalize(u*cos(a)*r+cross(n,u)*sin(a)*r+n*z); }
vec3 diffuse(vec3 n){ return normalize(n+around(n,2.)*.999); }
vec3 sky(vec3 d){ float window=smoothstep(.55,.95,dot(d,normalize(vec3(sun.x,.55,sun.z)))); return vec3(.36,.42,.50)*.62+vec3(1.,.95,.86)*window*1.5; }
void main(){ seed=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+uint(frame)*26699u+1u; rnd();
  vec2 uv=(gl_FragCoord.xy+vec2(rnd(),rnd())-res*.5)/res.y;
  vec3 f=normalize(look-eye), r=normalize(cross(f,vec3(0,1,0))), u=cross(r,f); float focus=length(look-eye)-.25;
  vec3 target=eye+(f+(uv.x*r+uv.y*u)*2.*fov)*focus; float a=6.2831853*rnd(), q=sqrt(rnd())*lens;
  vec3 p=eye+(r*cos(a)+u*sin(a))*q, d=normalize(target-p), light=vec3(0), through=vec3(1); vec3 toSun=normalize(sun);
  for(int bounce=0;bounce<5;bounce++){
    if(!march(p,d,14.)){ light+=through*sky(d); break; }
    map(p); int h=hit; vec3 n=normal(p); if(dot(n,d)>0.) n=-n; vec3 color; float gloss=0., rough=.0;
    if(h==0){ color=mix(tableColor,wallColor,smoothstep(.05,1.1,p.y)); color*=.97+.05*noise(p*38.); }
    else { vec4 g=glaze[h-1]; float edge=g.w+.012*sin(atan(p.z-place[h-1].y,p.x-place[h-1].x)*3.)+.01*noise(p*7.);
      if(p.y<edge){ color=vec3(${CLAY.join(',')})*(.85+.3*noise(p*60.)); }
      else { color=g.rgb*(.82+.36*noise(p*4.)); float speck=noise(p*88.+3.*noise(p*31.)); color=mix(color,vec3(.10,.07,.05),smoothstep(.79,.90,speck)*.6); gloss=1.; rough=.012; } }
    float fresnel=gloss*(.045+.95*pow(1.-max(0.,dot(n,-d)),5.));
    p+=n*.003;
    if(rnd()<fresnel){ d=around(reflect(d,n),rough); if(dot(d,n)<0.) d=reflect(d,n); if(bounce>3) break; continue; }
    through*=color; vec3 s=around(toSun,.0022); float c=dot(n,s);
    if(c>0.){ vec3 o=p; if(!march(o,s,9.)) light+=through*vec3(1.,.93,.82)*3.1*c; }
    if(gloss>0.&&c>0.){ vec3 o=p; float hl=pow(max(0.,dot(reflect(d,n),s)),900.); if(hl>.01&&!march(o,s,9.)) light+=vec3(1.,.95,.88)*hl*5.; }
    d=diffuse(n); float keep=max(through.r,max(through.g,through.b)); if(bounce>2){ if(rnd()>keep) break; through/=keep; }
  }
  light=min(light,vec3(9)); result=vec4(texelFetch(past,ivec2(gl_FragCoord.xy),0).rgb+light,1); }`;
const FINISH = `#version 300 es
precision highp float; uniform sampler2D past; uniform float count; uniform vec2 res; out vec4 result;
vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=texelFetch(past,ivec2(gl_FragCoord.xy),0).rgb/count; vec2 v=gl_FragCoord.xy/res-.5; c*=1.-.35*dot(v,v);
  c=pow(film(c*.40),vec3(1./2.2)); float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5; result=vec4(c+g*.018,1); }`;

/** Runs inside the page. */
async function trace({ scene, shader, finish, samples, points, count, bands = 6 }) {
  const [w, h] = scene.size;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('WebGL 2 with float textures is needed');
  const program = (fragment) => {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }'], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  };
  const targets = [0, 1].map(() => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer };
  });
  const pots = Array.from({ length: count }, (_, i) => scene.pots[i] ?? scene.pots[0]);
  const profile = pots.flatMap((p) => Array.from({ length: points }, (_, k) => p.profile[Math.min(k, p.profile.length - 1)]).flat());
  const p = program(shader);
  const at = (name) => gl.getUniformLocation(p, name);
  gl.useProgram(p);
  gl.uniform2f(at('res'), w, h);
  for (const [name, value] of [['eye', scene.eye], ['look', scene.look], ['wallColor', scene.wall], ['tableColor', scene.table], ['sun', scene.sun]]) gl.uniform3fv(at(name), value);
  gl.uniform1f(at('lens'), scene.lens);
  gl.uniform1f(at('fov'), scene.fov);
  gl.uniform2fv(at('profile'), profile);
  gl.uniform4fv(at('place'), pots.flatMap((x) => [x.x, x.z, Math.max(...x.profile.map((q) => q[1])), Math.max(...x.profile.map((q) => q[0]))]));
  gl.uniform4fv(at('glaze'), pots.flatMap((x) => [...x.glaze, x.dip]));
  gl.uniform1i(at('pots'), scene.pots.length);
  gl.viewport(0, 0, w, h);
  for (let i = 0; i < samples; i += 1) {
    gl.uniform1i(at('frame'), i);
    gl.bindTexture(gl.TEXTURE_2D, targets[i % 2].texture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[(i + 1) % 2].buffer);
    // In bands, with a pause after each: one long job would make the graphics card give up.
    gl.enable(gl.SCISSOR_TEST);
    for (let band = 0; band < bands; band += 1) {
      gl.scissor(0, Math.floor((h * band) / bands), w, Math.ceil(h / bands) + 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.finish();
    }
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
  gl.disable(gl.SCISSOR_TEST);
  if (gl.isContextLost()) throw new Error('The graphics card stopped: use fewer samples');
  const end = program(finish);
  gl.useProgram(end);
  gl.uniform1f(gl.getUniformLocation(end, 'count'), samples);
  gl.uniform2f(gl.getUniformLocation(end, 'res'), w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, targets[samples % 2].texture);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas.toDataURL('image/png');
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES)) {
  const page = await browser.newPage();
  const started = Date.now();
  const url = await page.evaluate(trace, { scene: SCENES[name], shader: SHADER, finish: FINISH, samples: Number(process.env.DEMO_SAMPLES) || SAMPLES, points: POINTS, count: POTS });
  await writeFile(`${OUT}${name}.jpg`, await sharp(Buffer.from(url.split(',')[1], 'base64')).jpeg({ quality: 86, mozjpeg: true }).toBuffer());
  console.log(`${name}.jpg ${((Date.now() - started) / 1000).toFixed(1)} s`);
  await page.close();
}
await browser.close();
