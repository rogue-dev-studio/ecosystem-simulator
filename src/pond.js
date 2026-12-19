import * as T from '../vendor/three.module.js';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {meshGeo,buildFish,deformFish} from './geometry.js';
import {seeded,lengthOf} from './sim.js';
import {computeWindState,stepTouchSpring,computeFishInteraction,resolveWeatherState,computeRainParams,computeLightningOrigin} from './effects.js';
import {WildlifeSystem} from './wildlife.js';
import {CaretakerSystem,isLinBedtime} from './caretaker.js';
const PI=Math.PI,TAU=PI*2,rx=4.47,rz=3.05;
const clamp=T.MathUtils.clamp,rand=seeded(1709);
function shape(t){return 1+.038*Math.sin(3*t+.3)+.027*Math.cos(5*t-.7)+.02*Math.sin(8*t)}
function rAt(x,z){let t=Math.atan2(z/rz,x/rx);return Math.sqrt((x/rx)**2+(z/rz)**2)/shape(t)}
function rim(t,ratio=1){let f=shape(t)*ratio;return [rx*Math.cos(t)*f,rz*Math.sin(t)*f]}
const color=c=>new T.Color(c);
function canvasTex(size,fn,{srgb=false,repeat=1}={}){let c=document.createElement('canvas');c.width=c.height=size;let ctx=c.getContext('2d');fn(ctx,size);let tex=new T.CanvasTexture(c);if(srgb)tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(repeat,repeat);tex.anisotropy=4;return tex}
// Tileable, multiscale value noise; avoids visible sinusoidal patterns on stone and soil.
function noiseField(seed,n,dim){let rnd=seeded(seed),grid=Array.from({length:n*n},()=>rnd());return(x,y)=>{let u=x/dim*n,v=y/dim*n,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;a=a*a*(3-2*a);b=b*b*(3-2*b);let at=(x,y)=>grid[((y+n)%n)*n+((x+n)%n)];return T.MathUtils.lerp(T.MathUtils.lerp(at(i,j),at(i+1,j),a),T.MathUtils.lerp(at(i,j+1),at(i+1,j+1),a),b)}}
function noiseTex(base,contrast,seed=11){return canvasTex(512,(ctx,n)=>{const rng=seeded(seed),a=noiseField(seed,7,n),b=noiseField(seed+2,24,n),c=noiseField(seed+3,83,n),img=ctx.createImageData(n,n);for(let y=0;y<n;y++)for(let x=0;x<n;x++){let v=(a(x,y)-.5)*1.1+(b(x,y)-.5)*.65+(c(x,y)-.5)*.32+(rng()-.5)*.25;let i=(y*n+x)*4;for(let k=0;k<3;k++)img.data[i+k]=clamp(base[k]+v*contrast,0,255);img.data[i+3]=255;}ctx.putImageData(img,0,0)},{srgb:true,repeat:3})}
function bumpTex(seed=9){return canvasTex(256,(ctx,n)=>{const rng=seeded(seed),a=noiseField(seed,12,n),b=noiseField(seed+1,45,n),c=noiseField(seed+2,90,n);let img=ctx.createImageData(n,n);for(let y=0;y<n;y++)for(let x=0;x<n;x++){let v=128+(a(x,y)-.5)*30+(b(x,y)-.5)*41+(c(x,y)-.5)*24+(rng()-.5)*11;let i=(y*n+x)*4;img.data[i]=img.data[i+1]=img.data[i+2]=v;img.data[i+3]=255}ctx.putImageData(img,0,0)},{repeat:2})}
function sunGlowTexture(){
 const c=document.createElement('canvas');c.width=c.height=256;
 const ctx=c.getContext('2d'),g=ctx.createRadialGradient(128,128,0,128,128,128);
 g.addColorStop(0,'rgba(255,250,224,0.92)');
 g.addColorStop(0.22,'rgba(255,235,176,0.45)');
 g.addColorStop(0.55,'rgba(255,220,145,0.14)');
 g.addColorStop(1,'rgba(255,220,145,0)');
 ctx.fillStyle=g;ctx.fillRect(0,0,256,256);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;
}
function sunBeamTexture(){
 const c=document.createElement('canvas');c.width=128;c.height=256;
 const ctx=c.getContext('2d');
 const vg=ctx.createLinearGradient(0,0,0,256);
 vg.addColorStop(0,'rgba(255,244,200,0.48)');
 vg.addColorStop(0.65,'rgba(255,238,186,0.12)');
 vg.addColorStop(1,'rgba(255,238,186,0)');
 ctx.fillStyle=vg;ctx.fillRect(0,0,128,256);
 ctx.globalCompositeOperation='destination-in';
 const hg=ctx.createLinearGradient(0,0,128,0);
 hg.addColorStop(0,'rgba(0,0,0,0)');
 hg.addColorStop(0.35,'rgba(0,0,0,1)');
 hg.addColorStop(0.65,'rgba(0,0,0,1)');
 hg.addColorStop(1,'rgba(0,0,0,0)');
 ctx.fillStyle=hg;ctx.fillRect(0,0,128,256);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;
}
function skyTexture(){let c=document.createElement('canvas');c.width=1024;c.height=512;let ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,0,512);g.addColorStop(0,'#516f95');g.addColorStop(.38,'#a3c5d8');g.addColorStop(.49,'#dde6d5');g.addColorStop(.53,'#8b9b7a');g.addColorStop(.7,'#445c40');g.addColorStop(1,'#273527');ctx.fillStyle=g;ctx.fillRect(0,0,1024,512);let rng=seeded(7);for(let i=0;i<150;i++){let x=rng()*1024,y=100+rng()*140,rad=20+rng()*80;let cg=ctx.createRadialGradient(x,y,0,x,y,rad);cg.addColorStop(0,'rgba(248,243,227,.17)');cg.addColorStop(1,'rgba(248,243,227,0)');ctx.fillStyle=cg;ctx.fillRect(x-rad,y-rad,rad*2,rad*2)}let sun=ctx.createRadialGradient(260,108,0,260,108,75);sun.addColorStop(0,'#fff5d6');sun.addColorStop(.08,'#fff3c2');sun.addColorStop(1,'rgba(255,230,180,0)');ctx.fillStyle=sun;ctx.fillRect(185,33,150,150);let tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.mapping=T.EquirectangularReflectionMapping;return tex}
function groundHeightAt(x,z){
 const q=rAt(x,z),noise=Math.sin(x*3.3+z*.75)*Math.cos(z*3.8-x*.41)*.035+Math.sin(x*7.2+z*5.4)*.013;
 let y=q<.72?-.86+q*q*.2:q<1.02?T.MathUtils.lerp(-.76,.095,T.MathUtils.smoothstep(q,.72,1.02)):.095+T.MathUtils.smoothstep(q,1,1.45)*.15+noise*.6;
 y+=noise*.35;
 if(q>=1.15){
  y+=T.MathUtils.smoothstep(q,1.6,4.2)*(0.45+0.42*Math.sin(x*0.22+0.6)*Math.cos(z*0.24-0.4));
 }
 return y;
}
function groundSlopeAt(x,z){
 const e=0.25;
 return [(groundHeightAt(x+e,z)-groundHeightAt(x-e,z))/(2*e),(groundHeightAt(x,z+e)-groundHeightAt(x,z-e))/(2*e)];
}
const GAZEBO_POS={x:2.6,z:-6.2};
function isInsideGazebo(x,z,pad=2.05){
 return Math.hypot(x-GAZEBO_POS.x,z-GAZEBO_POS.z)<pad;
}
function terrainGeometry(){const n=160,size=64,p=[],uv=[],cols=[],idx=[],deep=color('#1e4339'),shallow=color('#5a6c50'),edge=color('#71815a'),grass=color('#4f713d'),dark=color('#3f5b32');
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){let x=(i/n-.5)*size,z=(j/n-.5)*size,q=rAt(x,z),y=groundHeightAt(x,z);
 let c=q<.77?deep.clone().lerp(shallow,q*.65):q<1.13?shallow.clone().lerp(edge,T.MathUtils.smoothstep(q,.77,1.13)):grass.clone().lerp(dark,.5+.5*Math.sin(x*.8+Math.sin(z)));c.multiplyScalar(.96+.04*Math.sin(x*8.7+z*5.7));p.push(x,y,z);uv.push(i/n*7.5,j/n*7.5);cols.push(c.r,c.g,c.b)}
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){let a=j*(n+1)+i,b=a+n+1;idx.push(a,b,a+1,a+1,b,b+1)}
 return meshGeo(p,idx,uv,cols)}
function waterGeometry(){
 const rings=14,segs=64,p=[0,.005,0],uv=[.5,.5],ind=[];
 for(let r=1;r<=rings;r++){
  const ratio=(r/rings)*.994;
  for(let i=0;i<segs;i++){
   const [x,z]=rim(i/segs*TAU,ratio);
   p.push(x,.005,z);
   uv.push(x/(2*rx)+.5,z/(2*rz)+.5);
  }
 }
 for(let i=0;i<segs;i++)ind.push(0,1+(i+1)%segs,1+i);
 for(let r=1;r<rings;r++){
  const base=1+(r-1)*segs,next=1+r*segs;
  for(let i=0;i<segs;i++){
   const ni=(i+1)%segs;
   ind.push(base+i,base+ni,next+i,base+ni,next+ni,next+i);
  }
 }
 return meshGeo(p,ind,uv);
}
function applyWindShader(mat,shared,{axis='y',len=0.28,amp=0.08,freq=2.2,push=0.22}={}){
 const bendExpr=axis==='canopy'
  ?'clamp((position.y + 1.0) / 2.0, 0.28, 1.0)'
  :axis==='drape'
   ?`clamp(-position.y / ${len.toFixed(4)}, 0.0, 1.0)`
   :`clamp(${axis==='z'?'position.z':'position.y'} / ${len.toFixed(4)}, 0.0, 1.0)`;
 const flutterExpr=axis==='canopy'
  ?'+ sin(rpPhase * 2.9 + length(position) * 5.0) * 0.28'
  :axis==='drape'
   ?'+ sin(rpPhase * 1.85 + rpWorldPos.y * 2.4) * 0.22'
   :'';
 mat.customProgramCacheKey=()=>`roguepond-wind-v3-${axis}-${len}-${amp}-${freq}-${push}`;
 mat.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,shared);
  sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
uniform float uWindTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform vec2 uTouchPos;
uniform float uTouchStrength;
uniform float uTouchRadius;`).replace('#include <project_vertex>',`vec4 rpWorldPos = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
\trpWorldPos = batchingMatrix * rpWorldPos;
#endif
#ifdef USE_INSTANCING
\trpWorldPos = instanceMatrix * rpWorldPos;
#endif
rpWorldPos = modelMatrix * rpWorldPos;
float rpBend = ${bendExpr};
rpBend = rpBend * rpBend;
float rpPhase = dot(rpWorldPos.xz, vec2(0.85, 0.62)) + uWindTime * ${freq.toFixed(3)};
float rpGust = sin(rpPhase) * 0.65 + sin(rpPhase * 2.13 + rpWorldPos.x * 1.4) * 0.35 ${flutterExpr};
float rpAmp = ${amp.toFixed(4)} * uWindStrength * rpBend;
rpWorldPos.xz += uWindDir * rpGust * rpAmp;
rpWorldPos.y -= abs(rpGust) * rpAmp * 0.14;
vec2 rpToTouch = rpWorldPos.xz - uTouchPos;
float rpDist = length(rpToTouch);
float rpPushW = (1.0 - smoothstep(0.0, uTouchRadius, rpDist)) * uTouchStrength * rpBend;
vec2 rpPushDir = rpDist > 0.001 ? rpToTouch / rpDist : vec2(1.0, 0.0);
float rpRustle = 1.0 + 0.25 * sin(uWindTime * 11.0 + rpDist * 5.0);
rpWorldPos.xz += rpPushDir * rpPushW * ${push.toFixed(4)} * rpRustle;
rpWorldPos.y -= rpPushW * ${push.toFixed(4)} * 0.22;
vec4 mvPosition = viewMatrix * rpWorldPos;
gl_Position = projectionMatrix * mvPosition;`);
 };
}
function normalWater(){return canvasTex(256,(ctx,n)=>{let d=ctx.createImageData(n,n);for(let y=0;y<n;y++)for(let x=0;x<n;x++){let u=x/n*TAU,v=y/n*TAU;let dx=.24*Math.cos(u*4+v*2)+.12*Math.cos(u*7-v*5)+.09*Math.cos(u*13+v*4),dy=.22*Math.cos(v*5-u*2)+.1*Math.cos(v*8+u*4);let i=(y*n+x)*4;d.data[i]=128+dx*127;d.data[i+1]=128+dy*127;d.data[i+2]=246;d.data[i+3]=255}ctx.putImageData(d,0,0)},{repeat:4.8})}
function rockGeo(seed){let g=new T.IcosahedronGeometry(1,2),p=g.attributes.position,r=seeded(seed),a=r()*30,b=r()*30;for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i),v=1+.09*Math.sin(x*4+z*3+a)*Math.sin(y*4+z*4+b)+.035*Math.sin(x*8+y*7-z*7)+.095*Math.cos(z*3+y*4+a);p.setXYZ(i,x*v,y*v,z*v)}g.computeVertexNormals();return g}
function instanced(scene,g,mat,items){let mesh=new T.InstancedMesh(g,mat,items.length),o=new T.Object3D();items.forEach((a,i)=>{o.position.set(...a.pos);o.rotation.set(...(a.rot||[0,0,0]));o.scale.set(...a.scale);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);if(a.color)mesh.setColorAt(i,new T.Color(a.color))});mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);return mesh}
function grassGeo(seed=701,variant=0){
 const rng=seeded(seed),p=[],uv=[],cols=[],idx=[];
 const count=variant===0?9:variant===1?8:7;
 const baseCol=new T.Color(0.34,0.42,0.24),midCol=new T.Color(0.76,0.88,0.56),tipCol=new T.Color(1.0,1.0,0.86),dryCol=new T.Color(1.04,0.96,0.68),plumeCol=new T.Color(1.25,1.12,0.72),tmp=new T.Color();
 const addBlade=(yaw,ox,oz,w,h,droop,twist,segs,isPlume=false)=>{
  const base=p.length/3,dry=rng()*0.22;
  const cx=Math.cos(yaw),sz=Math.sin(yaw);
  for(let j=0;j<segs;j++){
   const u=j/segs;
   const arch=droop*(u*u*0.65+u*u*u*0.55);
   const twistA=yaw+twist*u;
   const tx=-Math.sin(twistA),tz=Math.cos(twistA);
   const xx=ox+cx*arch,zz=oz+sz*arch;
   const y=h*u-droop*u*u*u*0.18;
   const ww=isPlume?w*(1-u*0.55)*(u>0.72?1.85:1.0):w*Math.pow(1-u,0.78)*0.5;
   const vCup=isPlume?0:ww*0.26;
   if(u<0.55)tmp.copy(baseCol).lerp(midCol,u/0.55);
   else tmp.copy(midCol).lerp(isPlume?plumeCol:tipCol,(u-0.55)/0.45);
   if(!isPlume)tmp.lerp(dryCol,dry*u*0.6);
   for(let side of [-1,1]){
    p.push(xx+tx*ww*side,y+vCup,zz+tz*ww*side);
    uv.push(side===-1?0:1,u);
    cols.push(tmp.r,tmp.g,tmp.b);
   }
  }
  const tipArch=droop*1.2;
  const tipX=ox+cx*tipArch,tipZ=oz+sz*tipArch,tipY=h-droop*0.18;
  const tipIdx=p.length/3;
  tmp.copy(isPlume?plumeCol:tipCol);if(!isPlume)tmp.lerp(dryCol,dry*0.65);
  p.push(tipX,tipY,tipZ);uv.push(0.5,1);cols.push(tmp.r,tmp.g,tmp.b);
  for(let j=0;j<segs-1;j++){
   const a=base+j*2;
   idx.push(a,a+1,a+2,a+1,a+3,a+2);
  }
  const last=base+(segs-1)*2;
  idx.push(last,last+1,tipIdx);
 };
 for(let k=0;k<count;k++){
  const yaw=rng()*TAU+(k*2.39996);
  const spread=variant===1?0.095:0.08;
  const rad=Math.pow(rng(),0.6)*spread;
  const ox=Math.cos(yaw+rng()*0.6)*rad,oz=Math.sin(yaw+rng()*0.6)*rad;
  const h=variant===0?0.13+rng()*0.14:variant===1?0.23+rng()*0.21:0.19+rng()*0.16;
  const w=variant===0?0.019+rng()*0.01:variant===1?0.025+rng()*0.012:0.022+rng()*0.009;
  const droop=variant===0?0.045+rng()*0.075:variant===1?0.09+rng()*0.13:0.06+rng()*0.09;
  const twist=(rng()-0.5)*0.65;
  addBlade(yaw,ox,oz,w,h,droop,twist,4,false);
 }
 if(variant===2){
  for(let s=0;s<2;s++){
   const yaw=rng()*TAU,rad=0.02+rng()*0.045;
   addBlade(yaw,Math.cos(yaw)*rad,Math.sin(yaw)*rad,0.009,0.34+rng()*0.16,0.055+rng()*0.05,(rng()-0.5)*0.25,4,true);
  }
 }
 const g=meshGeo(p,idx,uv,cols);
 const norm=g.attributes.normal;
 for(let i=0;i<norm.count;i++){
  let nx=norm.getX(i)*0.35,ny=norm.getY(i)*0.35+0.92,nz=norm.getZ(i)*0.35;
  const l=Math.hypot(nx,ny,nz)||1;
  norm.setXYZ(i,nx/l,ny/l,nz/l);
 }
 norm.needsUpdate=true;
 return g;
}
function leafGeo(len,width,bend=.15){const p=[],uv=[],ind=[],cols=[];for(let i=0;i<=12;i++){let t=i/12,z=t*len,y=Math.sin(t*PI)*bend;let w=(.002+Math.pow(Math.sin(PI*t),.78)*width)*.5;for(let j=0;j<=8;j++){let u=j/8,x=(u-.5)*2*w,cy=y-Math.abs(u-.5)*.06*Math.sin(PI*t);p.push(x,cy,z);uv.push(u,t);let mid=1-Math.abs(u-.5)*1.5;cols.push(.67+mid*.20,.83+mid*.17,.63+mid*.18)}}for(let i=0;i<12;i++)for(let j=0;j<8;j++){let a=i*9+j,b=a+9;ind.push(a,b,a+1,a+1,b,b+1)}return meshGeo(p,ind,uv,cols)}
function lilyGeom(){const p=[0,0,0],uv=[.5,.5],cols=[.55,.76,.48],ind=[],n=72,rings=8;for(let r=1;r<=rings;r++)for(let i=0;i<=n;i++){let t=.16+i/n*(TAU-.32),f=r/rings,rr=f*(1+.019*Math.sin(13*t));let x=Math.cos(t)*rr,z=Math.sin(t)*rr,y=.033*f*f+.016*Math.sin(t*11)*f**3;p.push(x,y,z);uv.push(.5+x*.5,.5+z*.5);let vein=Math.pow(Math.abs(Math.cos(t*9)),24)*.14;cols.push(.51+vein-f*.08,.79+vein-f*.1,.40+vein-f*.05)}for(let j=0;j<n;j++)ind.push(0,2+j,1+j);for(let i=0;i<rings-1;i++)for(let j=0;j<n;j++){let a=1+i*(n+1)+j,b=a+n+1;ind.push(a,a+1,b,a+1,b+1,b)}return meshGeo(p,ind,uv,cols)}
function cylinderBetween(a,b,r,mat){let av=new T.Vector3(...a),bv=new T.Vector3(...b),diff=bv.clone().sub(av),m=new T.Mesh(new T.CylinderGeometry(r*.75,r,diff.length(),7),mat);m.position.copy(av).add(bv).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),diff.normalize());return m}
function flora(scene,windUniforms){
 const reedMat=new T.MeshStandardMaterial({color:'#667a38',vertexColors:true,side:T.DoubleSide,roughness:.8}),stemMat=new T.MeshStandardMaterial({color:'#6b7940',roughness:.8}),leafMat=new T.MeshPhysicalMaterial({color:'#4d773a',vertexColors:true,side:T.DoubleSide,roughness:.72,clearcoat:.12});
 applyWindShader(reedMat,windUniforms,{axis:'z',len:1.0,amp:0.14,freq:1.9,push:0.34});
 applyWindShader(leafMat,windUniforms,{axis:'z',len:0.75,amp:0.11,freq:2.1,push:0.28});
 const reeds=leafGeo(1,.11,.12),broad=leafGeo(.65,.27,.16),grassBuckets=[[],[],[]];
 const grassColors=['#4f7634','#5d853b','#6c9244','#446a2f','#769a4b','#577d38'];
 // Inner lush pondside zone.
 for(let i=0;i<4200;i++){
  const x=(rand()-.5)*28,z=(rand()-.5)*24,r=rAt(x,z);
  if(r<1.05||r>3.8||isInsideGazebo(x,z,1.95))continue;
  const gDist=Math.hypot(x-GAZEBO_POS.x,z-GAZEBO_POS.z);
  const patch=0.5+0.5*Math.sin(x*0.52+Math.cos(z*0.46));
  const [dx,dz]=groundSlopeAt(x,z);
  let bucket=0,s=0.65+rand()*0.82;
  if((r<1.6||(gDist>=1.95&&gDist<2.75))&&rand()<0.62){bucket=1;s=0.74+rand()*0.72}
  else if(patch>0.68&&rand()<0.42){bucket=rand()<0.34?2:1;s=0.7+rand()*0.78}
  else if(rand()<0.12){bucket=2;s=0.72+rand()*0.66}
  const sy=s*(0.88+rand()*0.34);
  grassBuckets[bucket].push({
   pos:[x,groundHeightAt(x,z)-.012,z],
   rot:[-dz*0.45,rand()*TAU,dx*0.45],
   scale:[s,sy,s],
   color:grassColors[Math.floor(rand()*grassColors.length)]
  });
 }
 // Outer expansive rolling meadow zone covering the full 64x64 terrain.
 for(let i=0;i<5800;i++){
  const x=(rand()-.5)*58,z=(rand()-.5)*54,r=rAt(x,z);
  if(r<=3.1||Math.abs(x)>29||Math.abs(z)>27||isInsideGazebo(x,z,1.95))continue;
  const patch=0.5+0.5*Math.sin(x*0.36+Math.cos(z*0.31));
  const [dx,dz]=groundSlopeAt(x,z);
  const s=0.95+rand()*0.9;
  const bucket=patch>0.66&&rand()<0.45?1:rand()<0.14?2:0;
  const sy=s*(0.85+rand()*0.36);
  grassBuckets[bucket].push({
   pos:[x,groundHeightAt(x,z)-.015,z],
   rot:[-dz*0.45,rand()*TAU,dx*0.45],
   scale:[s,sy,s],
   color:grassColors[Math.floor(rand()*grassColors.length)]
  });
 }
 const gm=new T.MeshStandardMaterial({color:'#ffffff',vertexColors:true,roughness:.86,side:T.DoubleSide});
 applyWindShader(gm,windUniforms,{axis:'y',len:0.32,amp:0.10,freq:2.5,push:0.30});
 grassBuckets.forEach((items,v)=>{
  if(!items.length)return;
  const mesh=instanced(scene,grassGeo(701+v*97,v),gm,items);
  mesh.castShadow=false;mesh.receiveShadow=true;
 });
 const reedsList=[],broadList=[];
 for(const [t,count] of [[.45,13],[1.48,17],[2.38,17],[3.45,22],[4.3,24],[5.38,22],[5.95,12]]){
  for(let j=0;j<count;j++){let [x,z]=rim(t+(rand()-.5)*.27,1.03+rand()*.16);let s=.6+rand()*.5;reedsList.push({pos:[x,.04,z],rot:[-.75-rand()*.72,rand()*TAU,0],scale:[s,s,s],color:['#6f8b41','#92a454','#516a36'][Math.floor(rand()*3)]});if(j%2===0)broadList.push({pos:[x,.14,z],rot:[-.3-rand()*.6,rand()*TAU,0],scale:[s,s,s],color:'#b4c991'})}
 }
 instanced(scene,reeds,reedMat,reedsList);instanced(scene,broad,leafMat,broadList);
 const fernItems=[];for(const [a,rad] of [[.68,1.17],[1.82,1.27],[2.65,1.16],[3.3,1.25],[4.45,1.22],[5.24,1.28],[6.0,1.21]])for(let cl=0;cl<3;cl++){let [x,z]=rim(a+(rand()-.5)*.16,rad+(rand()-.5)*.13);for(let j=0;j<12;j++){let v=.62+rand()*.66;fernItems.push({pos:[x,.17,z],rot:[-.38-rand()*.45,j*TAU/12+rand()*.35,0],scale:[v*.8,v,v],color:['#78904d','#54793a','#96aa58'][Math.floor(rand()*3)]})}}instanced(scene,leafGeo(.79,.105,.21),leafMat,fernItems);
 
 // Submerged aquatic grasses, clustered near shelves.
 const aq=[];for(let i=0;i<310;i++){let t=rand()*TAU,[x,z]=rim(t,.70+rand()*.19),s=.4+rand()*.7;aq.push({pos:[x,-.67,z],rot:[-1.15+rand()*.35,rand()*TAU,0],scale:[s*.7,s*.8,s],color:'#7a9560'})}let aqM=new T.MeshStandardMaterial({color:'#537846',vertexColors:true,side:T.DoubleSide,roughness:.9});
 applyWindShader(aqM,windUniforms,{axis:'z',len:0.45,amp:0.055,freq:1.15,push:0.12});
 instanced(scene,leafGeo(.45,.065,.09),aqM,aq);
 // Floating lotus / lily clusters, with veins in geometry and vein tint.
 const lilyMat=new T.MeshPhysicalMaterial({vertexColors:true,side:T.DoubleSide,color:'#507c35',roughness:.52,clearcoat:.38,clearcoatRoughness:.3}),petalMat=new T.MeshPhysicalMaterial({color:'#d68dac',side:T.DoubleSide,vertexColors:true,roughness:.55,clearcoat:.13}),centerMat=new T.MeshStandardMaterial({color:'#e2bb42',roughness:.6});
 const lily=lilyGeom(),pads=[],flowers=[];for(const center of [[-2.67,-1.47],[2.95,-1.03],[-3.1,.85],[.5,-2.03]]){
  for(let j=0;j<9;j++){const a=rand()*TAU,d=rand()*.62,x=center[0]+Math.cos(a)*d,z=center[1]+Math.sin(a)*d,sz=.17+rand()*.17,baseY=.026+rand()*.016,pad=new T.Mesh(lily,lilyMat);pad.position.set(x,baseY,z);pad.scale.set(sz,sz,sz);pad.rotation.y=rand()*TAU;pad.receiveShadow=true;pad.castShadow=true;pad.userData.lilyIndex=pads.length;scene.add(pad);pads.push({mesh:pad,baseY,x,z,phase:rand()*TAU,bob:0,bobVel:0,tiltX:0,tiltZ:0,tiltVx:0,tiltVz:0})}
  const flower=new T.Group(),petal=leafGeo(.22,.1,.095),fIdx=flowers.length;for(let j=0;j<22;j++){let a=j*TAU/11,pet=new T.Mesh(petal,petalMat);pet.rotation.set(j<11?-.30:-.92,a+(j<11?0:.24),0,'YXZ');pet.scale.setScalar(j<11?1:.72);pet.position.y=j<11?.03:.055;pet.userData.flowerIndex=fIdx;flower.add(pet)}let mid=new T.Mesh(new T.SphereGeometry(.047,12,8),centerMat);mid.scale.y=.65;mid.position.y=.09;mid.userData.flowerIndex=fIdx;flower.add(mid);flower.position.set(center[0],.045,center[1]);scene.add(flower);scene.add(cylinderBetween([center[0],-.58,center[1]],[center[0],.035,center[1]],.012,stemMat));flowers.push({group:flower,baseY:.045,x:center[0],z:center[1],phase:rand()*TAU,bob:0,bobVel:0,tiltX:0,tiltZ:0,tiltVx:0,tiltVz:0});
 }
 // Taller cattails behind the pond, grouped for wind and touch sway.
 const cattailMat=new T.MeshStandardMaterial({color:'#64502d',roughness:.94}),cattails=[];
 for(let i=0;i<22;i++){
  let a=3.7+rand()*1.5,[x,z]=rim(a,1.07+rand()*.08),h=.51+rand()*.44;
  const g=new T.Group();g.position.set(x,.12,z);
  const localH=h-.12;
  g.add(cylinderBetween([0,0,0],[0,localH,0],.012,stemMat));
  const cap=new T.Mesh(new T.CapsuleGeometry(.035,.13,5,8),cattailMat);cap.position.set(0,localH,0);g.add(cap);
  scene.add(g);
  cattails.push({group:g,x,z,localH,phase:rand()*TAU,bendX:0,bendZ:0,velX:0,velZ:0});
 }
 return {pads,flowers,cattails};
}
function barkTexture(){
 return canvasTex(512,(ctx,n)=>{
  const rng=seeded(809),low=noiseField(811,10,n),hi=noiseField(823,36,n);
  const img=ctx.createImageData(n,n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const warp=(low(x,y)-0.5)*26+(hi(x,y)-0.5)*9;
   const ridge=Math.sin((x+warp)*0.21)*0.5+0.5;
   const furrow=Math.pow(ridge,0.58);
   const fine=Math.sin((x+warp*0.6)*0.72+y*0.04)*0.12;
   const streak=(low(x*0.5+17,y*0.25)-0.5)*0.24;
   const moss=Math.max(0,low(x*0.7+90,y*0.5+40)-0.66)*1.2;
   let v=clamp(0.42+furrow*0.44+fine+streak+(rng()-0.5)*0.07,0.18,0.96);
   let r=v*118+moss*18,g=v*96+moss*48,b=v*74+moss*12;
   const i=(y*n+x)*4;
   img.data[i]=clamp(r,0,255);img.data[i+1]=clamp(g,0,255);img.data[i+2]=clamp(b,0,255);img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
  // Subtle horizontal bark lenticels.
  for(let i=0;i<110;i++){
   const x=rng()*n,y=rng()*n,w=8+rng()*26,h=1.2+rng()*1.8;
   ctx.fillStyle=`rgba(38,28,20,${0.18+rng()*0.25})`;
   ctx.fillRect(x,y,w,h);
  }
 },{srgb:true,repeat:2});
}
function barkBumpTexture(){
 return canvasTex(256,(ctx,n)=>{
  const rng=seeded(853),low=noiseField(857,10,n),hi=noiseField(863,32,n);
  const img=ctx.createImageData(n,n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const warp=(low(x,y)-0.5)*16+(hi(x,y)-0.5)*6;
   const ridge=Math.sin((x+warp)*0.42)*0.5+0.5;
   const v=clamp(Math.pow(ridge,0.62)*195+(hi(x,y)-0.5)*50+(rng()-0.5)*18,0,255);
   const i=(y*n+x)*4;
   img.data[i]=img.data[i+1]=img.data[i+2]=v;img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
 },{repeat:2});
}
function leafSprigTexture(kind='broadleaf'){
 const c=document.createElement('canvas');c.width=c.height=512;
 const ctx=c.getContext('2d');
 ctx.clearRect(0,0,512,512);
 const rng=seeded(kind==='maple'?911:kind==='willow'?929:kind==='cypress'?947:907);
 const drawOvalLeaf=(x,y,ang,len,wid,lum)=>{
  ctx.save();ctx.translate(x,y);ctx.rotate(ang);
  const g=ctx.createLinearGradient(0,0,0,-len);
  const l0=Math.round(lum*0.86),l1=Math.round(Math.min(250,lum*1.04));
  g.addColorStop(0,`rgb(${l0},${l0+4},${Math.max(120,l0-8)})`);
  g.addColorStop(1,`rgb(${l1},${Math.min(255,l1+6)},${Math.max(135,l1-10)})`);
  ctx.fillStyle=g;
  ctx.beginPath();
  ctx.moveTo(0,0);
  ctx.bezierCurveTo(-wid*0.95,-len*0.24,-wid*0.82,-len*0.72,0,-len);
  ctx.bezierCurveTo(wid*0.82,-len*0.72,wid*0.95,-len*0.24,0,0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle=`rgba(${Math.round(lum*0.72)},${Math.round(lum*0.78)},${Math.round(lum*0.64)},0.55)`;
  ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(0,-len*0.08);ctx.lineTo(0,-len*0.84);ctx.stroke();
  ctx.restore();
 };
 const drawPalmateLeaf=(x,y,ang,sz,lum)=>{
  ctx.save();ctx.translate(x,y);ctx.rotate(ang);
  const lobes=[-1.22,-0.58,0,0.58,1.22];
  const lens=[0.56,0.88,1.0,0.88,0.56];
  const g=ctx.createRadialGradient(0,-sz*0.18,sz*0.05,0,-sz*0.35,sz);
  const c0=Math.round(lum*0.84),c1=Math.round(Math.min(252,lum*1.05));
  g.addColorStop(0,`rgb(${c0},${Math.max(120,c0-6)},${Math.max(110,c0-14)})`);
  g.addColorStop(1,`rgb(${c1},${Math.max(135,c1-4)},${Math.max(120,c1-12)})`);
  ctx.fillStyle=g;
  ctx.beginPath();
  ctx.moveTo(0,sz*0.06);
  for(let i=0;i<lobes.length;i++){
   const a=lobes[i],l=sz*lens[i],hw=0.22;
   const lx1=Math.sin(a-hw)*l*0.56,ly1=-Math.cos(a-hw)*l*0.56;
   const tx=Math.sin(a)*l,ty=-Math.cos(a)*l;
   const lx2=Math.sin(a+hw)*l*0.56,ly2=-Math.cos(a+hw)*l*0.56;
   ctx.quadraticCurveTo(lx1,ly1,tx,ty);
   ctx.quadraticCurveTo(lx2,ly2,Math.sin(a+0.29)*sz*0.26,-Math.cos(a+0.29)*sz*0.26);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle=`rgba(${Math.round(lum*0.72)},${Math.round(lum*0.66)},${Math.round(lum*0.60)},0.48)`;
  ctx.lineWidth=1.3;
  for(let i=0;i<lobes.length;i++){
   ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(Math.sin(lobes[i])*sz*lens[i]*0.78,-Math.cos(lobes[i])*sz*lens[i]*0.78);ctx.stroke();
  }
  ctx.restore();
 };
 if(kind==='willow'){
  // Hanging vertical weeping willow curtain (anchored near top y = 0).
  for(let s=0;s<6;s++){
   const bx=54+s*78+(rng()-0.5)*28;
   const drift=(rng()-0.5)*34;
   const stemLen=370+rng()*125;
   ctx.strokeStyle='rgb(138,146,112)';
   ctx.lineWidth=3.2;
   ctx.beginPath();ctx.moveTo(bx,0);ctx.quadraticCurveTo(bx+drift*0.45,stemLen*0.5,bx+drift,stemLen);ctx.stroke();
   const leaves=14+Math.floor(rng()*4);
   for(let j=0;j<leaves;j++){
    const f=(j+0.4)/leaves;
    const lx=bx+drift*f*0.85,ly=f*stemLen;
    const side=j%2===0?-1:1;
    const ang=PI+side*(0.24+rng()*0.26);
    const len=54+rng()*34*(1-f*0.25),wid=8.5+rng()*4.5;
    drawOvalLeaf(lx,ly,ang,len,wid,186+rng()*54);
   }
  }
 }else if(kind==='maple'){
  // Delicate forked Japanese maple spray with palmate leaves.
  const twigs=[
   [[256,472],[232,330],[190,148]],
   [[238,370],[146,282],[78,195]],
   [[242,352],[348,266],[424,192]],
   [[226,274],[292,162],[338,88]],
   [[216,256],[138,158],[108,84]]
  ];
  ctx.strokeStyle='rgb(142,118,108)';ctx.lineCap='round';
  twigs.forEach((t,ti)=>{
   ctx.lineWidth=ti===0?5.5:3.4;
   ctx.beginPath();ctx.moveTo(t[0][0],t[0][1]);ctx.quadraticCurveTo(t[1][0],t[1][1],t[2][0],t[2][1]);ctx.stroke();
  });
  twigs.forEach(t=>{
   for(let i=0;i<5;i++){
    const f=0.22+i*0.19;
    const qx=(1-f)*(1-f)*t[0][0]+2*(1-f)*f*t[1][0]+f*f*t[2][0];
    const qy=(1-f)*(1-f)*t[0][1]+2*(1-f)*f*t[1][1]+f*f*t[2][1];
    const ang=(rng()-0.5)*2.1;
    drawPalmateLeaf(qx+(rng()-0.5)*26,qy+(rng()-0.5)*22,ang,56+rng()*32,190+rng()*55);
   }
  });
 }else if(kind==='cypress'){
  // Dense upward-fanning conifer scale-leaf sprays.
  ctx.strokeStyle='rgb(112,118,96)';ctx.lineWidth=5;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(256,488);ctx.lineTo(256,66);ctx.stroke();
  for(let i=0;i<16;i++){
   const f=i/15,y=450-f*350,spread=(1-f*0.62)*145+38;
   for(const side of [-1,1]){
    const tx=256+side*spread*(0.7+rng()*0.3),ty=y-42-rng()*40;
    ctx.strokeStyle='rgb(122,130,104)';ctx.lineWidth=2.6;
    ctx.beginPath();ctx.moveTo(256,y);ctx.quadraticCurveTo(256+side*spread*0.45,y-18,tx,ty);ctx.stroke();
    for(let k=0;k<5;k++){
     const kf=(k+0.5)/5;
     const lx=256+(tx-256)*kf,ly=y+(ty-y)*kf;
     drawOvalLeaf(lx,ly,side*(0.28+rng()*0.55),38+rng()*26,11+rng()*5,176+rng()*64);
    }
   }
  }
  drawOvalLeaf(256,112,(rng()-0.5)*0.2,64,18,225);
 }else{
  // Broadleaf shade tree / garden shrub spray with ~42 overlapping leaves.
  const twigs=[
   [[256,482],[252,320],[256,98]],
   [[254,412],[168,342],[88,248]],
   [[254,404],[344,334],[426,242]],
   [[252,306],[154,224],[106,126]],
   [[254,296],[352,216],[404,122]],
   [[256,216],[198,142],[166,72]],
   [[256,214],[318,140],[352,70]]
  ];
  ctx.strokeStyle='rgb(128,116,96)';ctx.lineCap='round';
  twigs.forEach((t,ti)=>{
   ctx.lineWidth=ti===0?6.5:3.8;
   ctx.beginPath();ctx.moveTo(t[0][0],t[0][1]);ctx.quadraticCurveTo(t[1][0],t[1][1],t[2][0],t[2][1]);ctx.stroke();
  });
  twigs.forEach(t=>{
   for(let i=0;i<6;i++){
    const f=0.22+i*0.16;
    const qx=(1-f)*(1-f)*t[0][0]+2*(1-f)*f*t[1][0]+f*f*t[2][0];
    const qy=(1-f)*(1-f)*t[0][1]+2*(1-f)*f*t[1][1]+f*f*t[2][1];
    const side=i%2===0?-1:1;
    const ang=side*(0.38+rng()*0.95)+(rng()-0.5)*0.3;
    drawOvalLeaf(qx+(rng()-0.5)*16,qy+(rng()-0.5)*16,ang,64+rng()*32,26+rng()*12,184+rng()*62);
   }
  });
 }
 const tex=new T.CanvasTexture(c);
 tex.colorSpace=T.SRGBColorSpace;
 tex.anisotropy=4;
 tex.needsUpdate=true;
 return tex;
}
function foliageSprayGeo(seed=311,cards=7,flat=false){
 const rng=seeded(seed),p=[],uv=[],cols=[],idx=[];
 const dummy=new T.Object3D(),v=new T.Vector3(),n=new T.Vector3();
 const centerCol=new T.Color(0.74,0.78,0.72),tipCol=new T.Color(1.0,1.0,0.98),cTmp=new T.Color();
 for(let c=0;c<cards;c++){
  const base=p.length/3;
  const rxA=flat?(0.92+rng()*0.48)*(rng()<0.5?1:-1)*0.65:((rng()-0.5)*1.45);
  const ryA=c*(TAU/cards)+(rng()-0.5)*0.45;
  const rzA=(rng()-0.5)*(flat?0.32:0.85);
  const cw=flat?1.25+rng()*0.25:1.05+rng()*0.25;
  const ch=flat?1.15+rng()*0.22:1.12+rng()*0.24;
  const arch=flat?0.16+rng()*0.1:0.22+rng()*0.12;
  dummy.position.set((rng()-0.5)*(flat?0.42:0.32),(rng()-0.5)*(flat?0.14:0.28),(rng()-0.5)*(flat?0.42:0.32));
  dummy.rotation.set(rxA,ryA,rzA,'YXZ');
  dummy.updateMatrix();
  // 2x2 subdivided gently curved leaf card.
  for(let iy=0;iy<=2;iy++)for(let ix=0;ix<=2;ix++){
   const fx=ix/2,fy=iy/2;
   const lx=(fx-0.5)*cw;
   const ly=(fy-0.5)*ch;
   const lz=-arch*(Math.pow(fx-0.5,2)*2.6+Math.pow(fy-0.5,2)*1.8);
   v.set(lx,ly,lz).applyMatrix4(dummy.matrix);
   p.push(v.x,v.y,v.z);
   uv.push(fx,fy);
   const ao=clamp(Math.hypot(v.x,v.y*0.9,v.z)*0.85,0,1);
   cTmp.copy(centerCol).lerp(tipCol,ao*0.85+fy*0.2);
   cols.push(cTmp.r,cTmp.g,cTmp.b);
  }
  for(let iy=0;iy<2;iy++)for(let ix=0;ix<2;ix++){
   const a=base+iy*3+ix,b=a+3;
   idx.push(a,a+1,b,a+1,b+1,b);
  }
 }
 const g=meshGeo(p,idx,uv,cols);
 // Outward-upward spherical normal transfer for lush seamless foliage lighting.
 const pos=g.attributes.position,norm=g.attributes.normal;
 for(let i=0;i<pos.count;i++){
  n.set(pos.getX(i),pos.getY(i)+0.55,pos.getZ(i)).normalize();
  norm.setXYZ(i,n.x,n.y,n.z);
 }
 norm.needsUpdate=true;
 return g;
}
function willowCurtainGeo(seed=419){
 const rng=seeded(seed),p=[],uv=[],cols=[],idx=[];
 const dummy=new T.Object3D(),v=new T.Vector3(),n=new T.Vector3();
 for(let c=0;c<3;c++){
  const base=p.length/3,yaw=c*(PI/3)+(rng()-0.5)*0.22;
  const w=0.92+rng()*0.18,h=1.55,bend=0.14+rng()*0.08;
  dummy.position.set((rng()-0.5)*0.08,0,(rng()-0.5)*0.08);
  dummy.rotation.set(0,yaw,0);
  dummy.updateMatrix();
  for(let iy=0;iy<=4;iy++)for(let ix=0;ix<=2;ix++){
   const fx=ix/2,fy=iy/4;
   const lx=(fx-0.5)*w;
   const ly=-fy*h;
   const lz=Math.sin(fy*PI)*bend-Math.abs(fx-0.5)*0.12;
   v.set(lx,ly,lz).applyMatrix4(dummy.matrix);
   p.push(v.x,v.y,v.z);
   uv.push(fx,1-fy);
   const shade=0.84+fy*0.16;
   cols.push(shade,shade,shade*0.97);
  }
  for(let iy=0;iy<4;iy++)for(let ix=0;ix<2;ix++){
   const a=base+iy*3+ix,b=a+3;
   idx.push(a,b,a+1,a+1,b,b+1);
  }
 }
 const g=meshGeo(p,idx,uv,cols);
 const pos=g.attributes.position,norm=g.attributes.normal;
 for(let i=0;i<pos.count;i++){
  n.set(pos.getX(i),0.45,pos.getZ(i)).normalize();
  norm.setXYZ(i,n.x,n.y,n.z);
 }
 norm.needsUpdate=true;
 return g;
}
function buildTrees(scene,windUniforms){
 const rng=seeded(4217);
 const barkMat=new T.MeshStandardMaterial({color:'#c8bdb0',map:barkTexture(),bumpMap:barkBumpTexture(),bumpScale:.065,roughness:.93});
 const mkFoliageMat=(kind,opts)=> {
  const mat=new T.MeshStandardMaterial({
   color:'#ffffff',
   map:leafSprigTexture(kind),
   alphaTest:0.44,
   transparent:false,
   side:T.DoubleSide,
   vertexColors:true,
   roughness:0.78,
   metalness:0
  });
  applyWindShader(mat,windUniforms,opts);
  return mat;
 };
 const broadleafMat=mkFoliageMat('broadleaf',{axis:'canopy',amp:0.12,freq:1.2,push:0.0});
 const mapleMat=mkFoliageMat('maple',{axis:'canopy',amp:0.11,freq:1.3,push:0.0});
 const cypressMat=mkFoliageMat('cypress',{axis:'canopy',amp:0.09,freq:1.05,push:0.0});
 const willowDrapeMat=mkFoliageMat('willow',{axis:'drape',len:1.55,amp:0.19,freq:1.45,push:0.0});

 // Continuous curved Bezier wood geometry accumulator.
 const wPos=[],wUv=[],wIdx=[];
 const _p=new T.Vector3(),_t=new T.Vector3(),_n=new T.Vector3(),_b=new T.Vector3(),_ref=new T.Vector3();
 const _v0=new T.Vector3(),_v1=new T.Vector3(),_v2=new T.Vector3();
 const appendBranchTube=(p0,ctrl,p1,r0,r1,rings=5,radSegs=7,uvScale=1)=>{
  _v0.set(...p0);_v1.set(...ctrl);_v2.set(...p1);
  const base=wPos.length/3;
  let prevN=null;
  let accLen=0;
  const prevP=new T.Vector3().copy(_v0);
  for(let i=0;i<=rings;i++){
   const t=i/rings,it=1-t;
   _p.set(
    it*it*_v0.x+2*it*t*_v1.x+t*t*_v2.x,
    it*it*_v0.y+2*it*t*_v1.y+t*t*_v2.y,
    it*it*_v0.z+2*it*t*_v1.z+t*t*_v2.z
   );
   if(i>0)accLen+=_p.distanceTo(prevP);
   prevP.copy(_p);
   _t.set(
    2*it*(_v1.x-_v0.x)+2*t*(_v2.x-_v1.x),
    2*it*(_v1.y-_v0.y)+2*t*(_v2.y-_v1.y),
    2*it*(_v1.z-_v0.z)+2*t*(_v2.z-_v1.z)
   ).normalize();
   if(!prevN){
    _ref.set(Math.abs(_t.y)>0.92?1:0,Math.abs(_t.y)>0.92?0:1,0);
    _n.crossVectors(_t,_ref).normalize();
    prevN=_n.clone();
   }else{
    _n.copy(prevN).addScaledVector(_t,-prevN.dot(_t));
    if(_n.lengthSq()<1e-5){_ref.set(1,0,0);_n.crossVectors(_t,_ref)}
    _n.normalize();
    prevN.copy(_n);
   }
   _b.crossVectors(_t,_n).normalize();
   const r=T.MathUtils.lerp(r0,r1,t)*(i===0?1.12:1.0);
   for(let j=0;j<=radSegs;j++){
    const ang=(j/radSegs)*TAU,ca=Math.cos(ang),sa=Math.sin(ang);
    wPos.push(_p.x+(_n.x*ca+_b.x*sa)*r,_p.y+(_n.y*ca+_b.y*sa)*r,_p.z+(_n.z*ca+_b.z*sa)*r);
    wUv.push(j/radSegs,accLen*uvScale*0.65);
   }
  }
  for(let i=0;i<rings;i++)for(let j=0;j<radSegs;j++){
   const a=base+i*(radSegs+1)+j,b=a+radSegs+1;
   wIdx.push(a,b,a+1,a+1,b,b+1);
  }
 };
 const addRoots=(x,z,baseY,rBase,count=4)=>{
  for(let i=0;i<count;i++){
   const a=i*(TAU/count)+(rng()-0.5)*0.45;
   const len=rBase*(2.8+rng()*1.4);
   const tx=x+Math.cos(a)*len,tz=z+Math.sin(a)*len;
   const ty=groundHeightAt(tx,tz)-0.12;
   appendBranchTube(
    [x+Math.cos(a)*rBase*0.32,baseY+0.34+rng()*0.14,z+Math.sin(a)*rBase*0.32],
    [x+Math.cos(a)*len*0.55,baseY+0.12,z+Math.sin(a)*len*0.55],
    [tx,ty,tz],
    rBase*0.42,rBase*0.14,3,5,1.2
   );
  }
 };

 const shadeSprays=[],mapleSprays=[],cypressSprays=[],willowDrapeItems=[],treePerches=[],shrubPerches=[],treeObstacles=[],placed=[];
 const shadePalette=['#3a6331','#4a763a','#588440','#699145','#6f9646'];
 const willowPalette=['#587f44','#68904f','#4c703a','#749a54'];
 const maplePalettes={
  crimson:['#9e3c2c','#b24732','#8e3429','#c45738'],
  copper:['#b85b35','#c96b3d','#a44e2f','#cf7942'],
  olive:['#7f853c','#928f42','#6e7a3a','#a49044']
 };
 const shrubPalette=['#3b6232','#4c753b','#5a8344','#33542b','#6a8c47'];
 const cypressPalette=['#2b5031','#355e38','#41693e','#466e40'];
 const pick=arr=>arr[Math.floor(rng()*arr.length)];
 const shadeColor=(hex,mul)=>{const c=new T.Color(hex).multiplyScalar(mul);return '#'+c.getHexString()};
 const inCameraCorridor=(x,z)=>x>=0.5&&x<=9.8&&z>=4.2&&z<=11.5;
 const evalQuadBezier=(p0,ctrl,p1,t)=>{const it=1-t;return [it*it*p0[0]+2*it*t*ctrl[0]+t*t*p1[0],it*it*p0[1]+2*it*t*ctrl[1]+t*t*p1[1],it*it*p0[2]+2*it*t*ctrl[2]+t*t*p1[2]]};
 const maybeAddBranchPerch=(p0,ctrl,p1,r0,r1,t,allow,maxPerTree,tracker)=>{
  if(!allow||tracker.count>=maxPerTree||treePerches.length>=22)return;
  const pt=evalQuadBezier(p0,ctrl,p1,t);
  const rHere=T.MathUtils.lerp(r0,r1,t);
  treePerches.push({x:pt[0],topY:pt[1]+rHere,z:pt[2],kind:'tree'});
  tracker.count++;
 };

 const addTree=(type,x,z,scale=1,yaw=0,tone='crimson',allowPerch=false)=>{
  const baseY=groundHeightAt(x,z)-0.1;
  placed.push({x,z,r:type==='cypress'?1.4*scale:2.4*scale});
  const trBase=(type==='cypress'?0.14:type==='maple'?0.18:0.25)*scale;
  treeObstacles.push({x,z,r:Math.max(0.48,trBase*1.65+0.28),h:3.5,topY:baseY+3.5,traversable:false,kind:'tree'});
  if(type==='cypress'){
   const h=(5.0+rng()*1.4)*scale,rBase=0.14*scale;
   const leanX=Math.cos(yaw)*0.12*scale,leanZ=Math.sin(yaw)*0.12*scale;
   appendBranchTube([x,baseY,z],[x+leanX*0.5,baseY+h*0.48,z+leanZ*0.5],[x+leanX,baseY+h*0.92,z+leanZ],rBase,rBase*0.18,5,6,1.1);
   const tiers=7;
   for(let i=0;i<tiers;i++){
    const f=i/(tiers-1),cy=baseY+h*(0.24+f*0.66);
    const rad=(0.76*(1-f*0.64)+0.16)*scale;
    const cards=i===tiers-1?1:2;
    for(let k=0;k<cards;k++){
     const a=yaw+i*1.9+k*PI+(rng()-0.5)*0.45;
     const bx=x+leanX*f+Math.cos(a)*rad*0.18,bz=z+leanZ*f+Math.sin(a)*rad*0.18;
     appendBranchTube([x+leanX*f,cy-0.15*scale,z+leanZ*f],[bx,cy+0.05*scale,bz],[bx+Math.cos(a)*rad*0.32,cy+0.32*scale,bz+Math.sin(a)*rad*0.32],rBase*0.24*(1-f*0.5),rBase*0.08,2,4,1);
     cypressSprays.push({pos:[bx,cy+0.12*scale,bz],rot:[(rng()-0.5)*0.22,a,(rng()-0.5)*0.22],scale:[rad*1.12,(0.95-f*0.25)*scale,rad*1.06],color:shadeColor(pick(cypressPalette),0.88+f*0.2)});
    }
   }
   return;
  }
  if(type==='willow'){
   const trunkH=(2.95+rng()*0.4)*scale,rBase=0.25*scale;
   const leanX=Math.cos(yaw)*0.65*scale,leanZ=Math.sin(yaw)*0.65*scale;
   const crown=[x+leanX,baseY+trunkH,z+leanZ];
   appendBranchTube([x,baseY,z],[x+leanX*0.38,baseY+trunkH*0.56,z+leanZ*0.38],crown,rBase,rBase*0.54,6,8,0.9);
   addRoots(x,z,baseY,rBase,5);
   const boughs=6,pondDir=Math.atan2(-z,-x),perchTrack={count:0};
   for(let i=0;i<boughs;i++){
    const a=yaw+i*TAU/boughs+(rng()-0.5)*0.3;
    const reach=(1.65+rng()*0.55)*scale,rise=(1.05+rng()*0.5)*scale;
    const ctrl=[crown[0]+Math.cos(a)*reach*0.48,crown[1]+rise*0.95,crown[2]+Math.sin(a)*reach*0.48];
    const tip=[crown[0]+Math.cos(a)*reach,crown[1]+rise*0.65,crown[2]+Math.sin(a)*reach];
    appendBranchTube(crown,ctrl,tip,rBase*0.36,rBase*0.14,5,6,1);
    const angDiff=Math.abs(Math.atan2(Math.sin(a-pondDir),Math.cos(a-pondDir)));
    if(angDiff<1.4)maybeAddBranchPerch(crown,ctrl,tip,rBase*0.36,rBase*0.14,0.72,allowPerch,3,perchTrack);
    const mid=[crown[0]+Math.cos(a)*reach*0.62,crown[1]+rise*0.86,crown[2]+Math.sin(a)*reach*0.62];
    shadeSprays.push({pos:[mid[0],mid[1]+0.32*scale,mid[2]],rot:[(rng()-0.5)*0.28,a,(rng()-0.5)*0.28],scale:[1.15*scale,0.88*scale,1.12*scale],color:shadeColor(pick(willowPalette),0.84)});
    shadeSprays.push({pos:[tip[0],tip[1]+0.34*scale,tip[2]],rot:[(rng()-0.5)*0.3,a+0.4,(rng()-0.5)*0.25],scale:[1.02*scale,0.78*scale,0.98*scale],color:shadeColor(pick(willowPalette),1.05)});
    // Secondary arched twigs carrying hanging willow curtains.
    for(let s=0;s<2;s++){
     const sa=a+(s===0?-0.42:0.42)+(rng()-0.5)*0.2;
     const sl=(0.68+rng()*0.4)*scale;
     const stip=[tip[0]+Math.cos(sa)*sl,tip[1]-0.08*scale,tip[2]+Math.sin(sa)*sl];
     appendBranchTube(tip,[tip[0]+Math.cos(sa)*sl*0.5,tip[1]+0.22*scale,tip[2]+Math.sin(sa)*sl*0.5],stip,rBase*0.14,rBase*0.05,3,4,1);
     const dScale=(0.82+rng()*0.38)*scale;
     willowDrapeItems.push({pos:[stip[0],stip[1]+0.06*scale,stip[2]],rot:[0,rng()*TAU,0],scale:[dScale,dScale*(0.92+rng()*0.38),dScale],color:shadeColor(pick(willowPalette),0.92+rng()*0.16)});
    }
    willowDrapeItems.push({pos:[tip[0],tip[1]+0.12*scale,tip[2]],rot:[0,rng()*TAU,0],scale:[0.85*scale,1.05*scale,0.85*scale],color:shadeColor(pick(willowPalette),0.86)});
   }
   shadeSprays.push({pos:[crown[0],crown[1]+1.18*scale,crown[2]],rot:[0,rng()*TAU,0],scale:[1.35*scale,0.95*scale,1.28*scale],color:shadeColor(pick(willowPalette),1.06)});
   return;
  }
  if(type==='maple'){
   const pal=maplePalettes[tone]||maplePalettes.crimson;
   const trunkH=(2.2+rng()*0.35)*scale,rBase=0.18*scale;
   const leanX=Math.cos(yaw)*0.32*scale,leanZ=Math.sin(yaw)*0.32*scale;
   const fork=[x+leanX,baseY+trunkH*0.58,z+leanZ];
   appendBranchTube([x,baseY,z],[x+leanX*0.35,baseY+trunkH*0.32,z+leanZ*0.35],fork,rBase,rBase*0.62,5,7,1);
   addRoots(x,z,baseY,rBase,4);
   const boughs=5,pondDir=Math.atan2(-z,-x),perchTrack={count:0};
   for(let i=0;i<boughs;i++){
    const a=yaw+i*TAU/boughs+(rng()-0.5)*0.34;
    const reach=(1.35+rng()*0.72)*scale,rise=(0.55+rng()*0.88)*scale;
    const ctrl=[fork[0]+Math.cos(a)*reach*0.46,fork[1]+rise*0.28,fork[2]+Math.sin(a)*reach*0.46];
    const tip=[fork[0]+Math.cos(a)*reach,fork[1]+rise,fork[2]+Math.sin(a)*reach];
    appendBranchTube(fork,ctrl,tip,rBase*0.42,rBase*0.18,5,6,1);
    const subCount=2;
    for(let s=0;s<subCount;s++){
     const subA=a+(s===0?-0.52:0.52)+(rng()-0.5)*0.32;
     const subReach=(0.68+rng()*0.35)*scale;
     const subCtrl=[tip[0]+Math.cos(subA)*subReach*0.5,tip[1]+0.06*scale,tip[2]+Math.sin(subA)*subReach*0.5];
     const subTip=[tip[0]+Math.cos(subA)*subReach,tip[1]+(0.14+rng()*0.34)*scale,tip[2]+Math.sin(subA)*subReach];
     appendBranchTube(tip,subCtrl,subTip,rBase*0.18,rBase*0.06,3,5,1);
     mapleSprays.push({pos:[subTip[0],subTip[1]+0.16*scale,subTip[2]],rot:[(rng()-0.5)*0.16,subA,(rng()-0.5)*0.16],scale:[(0.96+rng()*0.26)*scale,(0.65+rng()*0.18)*scale,(0.92+rng()*0.24)*scale],color:shadeColor(pick(pal),1.05)});
    }
    mapleSprays.push({pos:[tip[0],tip[1]+0.24*scale,tip[2]],rot:[(rng()-0.5)*0.15,a,(rng()-0.5)*0.15],scale:[(0.84+rng()*0.2)*scale,0.58*scale,(0.8+rng()*0.2)*scale],color:shadeColor(pick(pal),0.78)});
    const angDiff=Math.abs(Math.atan2(Math.sin(a-pondDir),Math.cos(a-pondDir)));
    if(angDiff<1.45)maybeAddBranchPerch(fork,ctrl,tip,rBase*0.42,rBase*0.18,0.78,allowPerch,3,perchTrack);
   }
   mapleSprays.push({pos:[fork[0],fork[1]+1.26*scale,fork[2]],rot:[0,rng()*TAU,0],scale:[1.24*scale,0.72*scale,1.16*scale],color:shadeColor(pick(pal),1.06)});
   return;
  }
  // Sturdy spreading garden shade tree with root flare & 3-level branching.
  const trunkH=(3.2+rng()*0.85)*scale,rBase=0.25*scale;
  const fx=x+(rng()-0.5)*0.26*scale,fz=z+(rng()-0.5)*0.26*scale;
  const fork=[fx,baseY+trunkH*0.54,fz];
  const crown=[fx+(rng()-0.5)*0.34*scale,baseY+trunkH,fz+(rng()-0.5)*0.34*scale];
  appendBranchTube([x,baseY,z],[x+(fx-x)*0.4,baseY+trunkH*0.28,z+(fz-z)*0.4],fork,rBase,rBase*0.66,5,8,0.9);
  appendBranchTube(fork,[(fork[0]+crown[0])*0.5+(rng()-0.5)*0.2,(fork[1]+crown[1])*0.5,(fork[2]+crown[2])*0.5+(rng()-0.5)*0.2],crown,rBase*0.62,rBase*0.32,4,6,0.95);
  addRoots(x,z,baseY,rBase,5);
  const boughs=5,pondDir=Math.atan2(-z,-x),perchTrack={count:0};
  for(let i=0;i<boughs;i++){
   const a=yaw+i*TAU/boughs+(rng()-0.5)*0.35;
   const reach=(1.35+rng()*0.55)*scale,rise=(0.55+rng()*0.72)*scale+(i%2)*0.42*scale;
   const ctrl=[fork[0]+Math.cos(a)*reach*0.48,fork[1]+rise*0.38,fork[2]+Math.sin(a)*reach*0.48];
   const tip=[fork[0]+Math.cos(a)*reach,fork[1]+rise,fork[2]+Math.sin(a)*reach];
   appendBranchTube(fork,ctrl,tip,rBase*0.38,rBase*0.16,4,6,1);
   const angDiff=Math.abs(Math.atan2(Math.sin(a-pondDir),Math.cos(a-pondDir)));
   if(angDiff<1.45)maybeAddBranchPerch(fork,ctrl,tip,rBase*0.38,rBase*0.16,0.75,allowPerch,3,perchTrack);
   shadeSprays.push({pos:[tip[0]*0.72+fork[0]*0.28,tip[1]+0.16*scale,tip[2]*0.72+fork[2]*0.28],rot:[(rng()-0.5)*0.3,a,(rng()-0.5)*0.3],scale:[1.05*scale,0.92*scale,1.02*scale],color:shadeColor(pick(shadePalette),0.76)});
   for(let s=0;s<2;s++){
    const sa=a+(s===0?-0.48:0.48)+(rng()-0.5)*0.25;
    const sl=(0.58+rng()*0.38)*scale;
    const stip=[tip[0]+Math.cos(sa)*sl,tip[1]+(0.18+rng()*0.34)*scale,tip[2]+Math.sin(sa)*sl];
    appendBranchTube(tip,[tip[0]+Math.cos(sa)*sl*0.5,tip[1]+0.12*scale,tip[2]+Math.sin(sa)*sl*0.5],stip,rBase*0.15,rBase*0.05,3,4,1);
    shadeSprays.push({pos:[stip[0],stip[1]+0.22*scale,stip[2]],rot:[(rng()-0.5)*0.32,sa,(rng()-0.5)*0.32],scale:[(0.95+rng()*0.25)*scale,(0.85+rng()*0.22)*scale,(0.92+rng()*0.24)*scale],color:shadeColor(pick(shadePalette),1.06)});
   }
  }
  shadeSprays.push({pos:[crown[0],crown[1]+0.72*scale,crown[2]],rot:[(rng()-0.5)*0.2,rng()*TAU,(rng()-0.5)*0.2],scale:[1.42*scale,1.15*scale,1.34*scale],color:shadeColor(pick(shadePalette),1.06)});
  shadeSprays.push({pos:[crown[0]+0.45*scale,crown[1]+0.38*scale,crown[2]-0.38*scale],rot:[(rng()-0.5)*0.25,rng()*TAU,(rng()-0.5)*0.25],scale:[1.12*scale,0.95*scale,1.08*scale],color:shadeColor(pick(shadePalette),0.96)});
 };
 // Hero pondside trees framing the pond while keeping camera sightlines clear.
 addTree('willow',-6.4,-4.6,1.12,0.55,'sage',true);
 addTree('willow',8.2,-0.8,1.06,-1.95,'sage',true);
 addTree('maple',6.2,-4.8,1.08,-2.35,'crimson',true);
 addTree('maple',-7.5,1.4,0.96,0.25,'olive',true);
 addTree('maple',-6.9,6.1,1.02,0.85,'copper',true);
 addTree('shade',-1.8,-6.9,1.24,1.15,'sage',true);
 // Outer park woodland ring across expanded rolling terrain.
 const ringTypes=['shade','shade','maple','cypress','cypress','willow'];
 const tones=['crimson','copper','olive'];
 let outerAdded=0;
 for(let i=0;i<36&&outerAdded<18;i++){
  const a=(i/36)*TAU+(rng()-0.5)*0.14;
  const rr=2.35+rng()*2.15;
  const [x,z]=rim(a,rr);
  if(Math.abs(x)>27||Math.abs(z)>27)continue;
  if(rAt(x,z)<1.45||inCameraCorridor(x,z)||isInsideGazebo(x,z,4.1))continue;
  if(placed.some(t=>Math.hypot(t.x-x,t.z-z)<3.35))continue;
  const type=ringTypes[(i+Math.floor(rng()*ringTypes.length))%ringTypes.length];
  addTree(type,x,z,0.88+rng()*0.52,rng()*TAU,pick(tones),Math.hypot(x,z)<12);
  outerAdded++;
 }
 // Leafy garden shrubs tucked around tree roots and outer rocks.
 let shrubsAdded=0;
 for(let i=0;i<90&&shrubsAdded<34;i++){
  let x,z;
  if(i<22&&placed.length){
   const host=placed[i%placed.length];
   const a=rng()*TAU,d=1.15+rng()*1.35;
   x=host.x+Math.cos(a)*d;z=host.z+Math.sin(a)*d;
  }else{
   const a=rng()*TAU,[rxp,rzp]=rim(a,1.35+rng()*2.1);
   x=rxp;z=rzp;
  }
  if(rAt(x,z)<1.26||inCameraCorridor(x,z)||isInsideGazebo(x,z,2.5)||Math.abs(x)>24||Math.abs(z)>24)continue;
  const gy=groundHeightAt(x,z)-0.04,baseS=0.38+rng()*0.32;
  const stems=2+Math.floor(rng()*2);
  for(let k=0;k<stems;k++){
   const sa=rng()*TAU,sl=baseS*0.55;
   appendBranchTube([x,gy,z],[x+Math.cos(sa)*sl*0.4,gy+baseS*0.24,z+Math.sin(sa)*sl*0.4],[x+Math.cos(sa)*sl,gy+baseS*0.48,z+Math.sin(sa)*sl],0.032*baseS+0.014,0.012,2,4,1.2);
  }
  const sprays=5+Math.floor(rng()*3);
  for(let k=0;k<sprays;k++){
   const ka=k*TAU/sprays+rng()*0.5,kd=k===0?0:baseS*0.52;
   const lower=k%2===1;
   const sx=baseS*(0.78+rng()*0.36),sy=baseS*(lower?0.58:0.74+rng()*0.22),sz=baseS*(0.76+rng()*0.34);
   shadeSprays.push({
    pos:[x+Math.cos(ka)*kd,gy+sy*(lower?0.42:0.58),z+Math.sin(ka)*kd],
    rot:[(rng()-0.5)*0.35,ka,(rng()-0.5)*0.35],
    scale:[sx,sy,sz],
    color:shadeColor(pick(shrubPalette),lower?0.78:1.02)
   });
  }
  if(shrubPerches.length<10&&rAt(x,z)<2.3){
   shrubPerches.push({x,topY:gy+baseS*0.92,z,kind:'shrub'});
  }
  treeObstacles.push({x,z,r:baseS*0.95+0.16,h:baseS*0.9,topY:gy+baseS*0.9,traversable:true,kind:'shrub'});
  shrubsAdded++;
 }
 const woodGeo=meshGeo(wPos,wIdx,wUv);
 const woodMesh=new T.Mesh(woodGeo,barkMat);
 woodMesh.castShadow=true;woodMesh.receiveShadow=true;
 scene.add(woodMesh);
 if(shadeSprays.length)instanced(scene,foliageSprayGeo(311,7,false),broadleafMat,shadeSprays);
 if(mapleSprays.length)instanced(scene,foliageSprayGeo(353,7,true),mapleMat,mapleSprays);
 if(cypressSprays.length)instanced(scene,foliageSprayGeo(389,6,false),cypressMat,cypressSprays);
 if(willowDrapeItems.length){
  const drapes=instanced(scene,willowCurtainGeo(419),willowDrapeMat,willowDrapeItems);
  drapes.castShadow=true;drapes.receiveShadow=true;
 }
 return {treePerches,shrubPerches,obstacles:treeObstacles};
}
function woodPlankTexture(){
 return canvasTex(512,(ctx,n)=>{
  const rng=seeded(1103),grain=noiseField(1109,18,n);
  const img=ctx.createImageData(n,n);
  const planks=6,pw=n/planks;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const pi=Math.floor(x/pw);
   const px=x-pi*pw;
   const seam=px<2.5||px>pw-2.5?0.42:1.0;
   const tone=0.86+((pi*37)%11)*0.024;
   const fibers=Math.sin(x*0.65+grain(x*0.8,y*0.18)*12)*0.11+Math.sin(y*0.04+pi*2.1)*0.04;
   const v=clamp((0.68+fibers+(grain(x,y*0.25)-0.5)*0.22+(rng()-0.5)*0.05)*tone*seam,0.16,1.0);
   const i=(y*n+x)*4;
   img.data[i]=clamp(v*138,0,255);
   img.data[i+1]=clamp(v*96,0,255);
   img.data[i+2]=clamp(v*62,0,255);
   img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
  for(let k=0;k<7;k++){
   const kx=(Math.floor(rng()*planks)+0.3+rng()*0.4)*pw,ky=rng()*n;
   ctx.fillStyle='rgba(44,28,16,0.34)';
   ctx.beginPath();ctx.ellipse(kx,ky,5+rng()*5,10+rng()*10,0.08,0,TAU);ctx.fill();
  }
 },{srgb:true,repeat:2});
}
function woodBumpTexture(){
 return canvasTex(256,(ctx,n)=>{
  const rng=seeded(1123),grain=noiseField(1129,16,n);
  const img=ctx.createImageData(n,n);
  const pw=n/6;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const px=x%pw;
   const seam=px<2||px>pw-2?45:145;
   const f=Math.sin(x*0.9+grain(x,y*0.2)*10)*32+(rng()-0.5)*14;
   const v=clamp(seam+f,0,255);
   const i=(y*n+x)*4;
   img.data[i]=img.data[i+1]=img.data[i+2]=v;img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
 },{repeat:2});
}
function thatchRoofTexture(){
 return canvasTex(512,(ctx,n)=>{
  const rng=seeded(1201),nField=noiseField(1213,14,n);
  ctx.fillStyle='#594329';
  ctx.fillRect(0,0,n,n);
  const rows=7,rh=n/rows;
  for(let r=0;r<rows;r++){
   const y0=r*rh;
   const g=ctx.createLinearGradient(0,y0,0,y0+rh);
   g.addColorStop(0,'#46331e');
   g.addColorStop(0.28,'#7c613b');
   g.addColorStop(0.82,'#8d7045');
   g.addColorStop(1,'#3a2917');
   ctx.fillStyle=g;
   ctx.fillRect(0,y0,n,rh+2);
   for(let s=0;s<220;s++){
    const sx=rng()*n,sy=y0+rng()*rh*0.25,len=rh*(0.72+rng()*0.38);
    const shade=Math.round(92+rng()*75+(nField(sx,sy)-0.5)*36);
    ctx.strokeStyle=`rgb(${Math.min(210,shade+24)},${Math.min(180,shade+4)},${Math.max(30,shade-30)})`;
    ctx.lineWidth=1.0+rng()*1.7;
    ctx.beginPath();
    ctx.moveTo(sx,sy);
    ctx.lineTo(sx+(rng()-0.5)*7,sy+len);
    ctx.stroke();
   }
  }
 },{srgb:true,repeat:2});
}
function thatchBumpTexture(){
 return canvasTex(256,(ctx,n)=>{
  const rng=seeded(1237);
  ctx.fillStyle='#505050';ctx.fillRect(0,0,n,n);
  const rh=n/7;
  for(let r=0;r<7;r++){
   const y0=r*rh;
   ctx.fillStyle='#363636';ctx.fillRect(0,y0,n,5);
   for(let s=0;s<180;s++){
    const sx=rng()*n,sy=y0+rng()*rh*0.2,v=Math.round(115+rng()*125);
    ctx.strokeStyle=`rgb(${v},${v},${v})`;
    ctx.lineWidth=1.1+rng()*1.4;
    ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(sx+(rng()-0.5)*4,sy+rh*0.92);ctx.stroke();
   }
  }
 },{repeat:2});
}
function buildGazebo(scene){
 const group=new T.Group();
 const baseY=groundHeightAt(GAZEBO_POS.x,GAZEBO_POS.z);
 const yaw=Math.atan2(-GAZEBO_POS.x,-GAZEBO_POS.z);
 group.position.set(GAZEBO_POS.x,baseY,GAZEBO_POS.z);
 group.rotation.y=yaw;

 const woodMap=woodPlankTexture(),woodBump=woodBumpTexture();
 const thatchMap=thatchRoofTexture(),thatchBump=thatchBumpTexture();
 const darkTimber=new T.MeshStandardMaterial({color:'#6a4930',map:woodMap,bumpMap:woodBump,bumpScale:0.032,roughness:0.86});
 const warmDeck=new T.MeshStandardMaterial({color:'#8b6442',map:woodMap,bumpMap:woodBump,bumpScale:0.025,roughness:0.82});
 const railWood=new T.MeshStandardMaterial({color:'#7a5536',map:woodMap,bumpMap:woodBump,bumpScale:0.022,roughness:0.84});
 const thatchMat=new T.MeshStandardMaterial({color:'#d8c29a',map:thatchMap,bumpMap:thatchBump,bumpScale:0.055,roughness:0.96,side:T.DoubleSide});
 const stoneBaseMat=new T.MeshStandardMaterial({color:'#7e7d75',map:noiseTex([185,182,172],48,1301),bumpMap:bumpTex(1307),bumpScale:0.03,roughness:0.94});
 const matMat=new T.MeshStandardMaterial({color:'#c2a56d',map:noiseTex([210,190,145],34,1321),roughness:0.91});
 const cupMat=new T.MeshStandardMaterial({color:'#e5ded2',roughness:0.35});
 const ironMat=new T.MeshStandardMaterial({color:'#2c2e30',roughness:0.55,metalness:0.65});
 const lanternMat=new T.MeshStandardMaterial({color:'#fff2cf',emissive:'#ffb35c',emissiveIntensity:0.12,roughness:0.4});

 const W=3.1,D=2.6,deckY=0.36,postH=2.15,hw=W/2-0.16,hd=D/2-0.16;
 const addBox=(w,h,d,x,y,z,mat,rxA=0,ryA=0,rzA=0)=>{
  const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
  m.position.set(x,y,z);m.rotation.set(rxA,ryA,rzA);
  m.castShadow=true;m.receiveShadow=true;
  group.add(m);return m;
 };

 // Terraced stone foundation plinth & corner stone footings (umpak).
 addBox(W+0.34,0.88,D+0.34,0,-0.11,0,stoneBaseMat);
 addBox(W+0.52,0.44,D+0.52,0,-0.36,0,stoneBaseMat);
 const corners=[[-hw,-hd],[hw,-hd],[-hw,hd],[hw,hd]];
 for(const [cx,cz] of corners){
  const u=new T.Mesh(new T.CylinderGeometry(0.14,0.18,0.16,6),stoneBaseMat);
  u.position.set(cx,deckY+0.08,cz);u.castShadow=true;u.receiveShadow=true;group.add(u);
 }

 // Timber fascia frame & 12 planked deck boards with subtle shadow gaps.
 addBox(W+0.08,0.12,0.12,0,deckY-0.06,D/2,darkTimber);
 addBox(W+0.08,0.12,0.12,0,deckY-0.06,-D/2,darkTimber);
 addBox(0.12,0.12,D,W/2,deckY-0.06,0,darkTimber);
 addBox(0.12,0.12,D,-W/2,deckY-0.06,0,darkTimber);
 const boards=12,gap=0.015,bw=(D-gap*(boards-1))/boards;
 for(let i=0;i<boards;i++){
  const bz=-D/2+bw/2+i*(bw+gap);
  addBox(W,0.055,bw,0,deckY-0.025,bz,warmDeck);
 }
 // Two front wooden entry steps descending toward the pond rim.
 addBox(1.38,0.06,0.3,0,0.2,D/2+0.19,warmDeck);
 addBox(1.38,0.18,0.08,0,0.11,D/2+0.08,darkTimber);
 addBox(1.38,0.06,0.32,0,0.06,D/2+0.47,warmDeck);
 addBox(1.38,0.12,0.08,0,0.01,D/2+0.34,darkTimber);

 // Four corner timber posts + top wall-plate beams (belandar).
 const plateY=deckY+postH;
 for(const [cx,cz] of corners){
  addBox(0.16,postH,0.16,cx,deckY+postH/2,cz,darkTimber);
 }
 addBox(W+0.18,0.14,0.14,0,plateY,hd,darkTimber);
 addBox(W+0.18,0.14,0.14,0,plateY,-hd,darkTimber);
 addBox(0.14,0.14,D+0.18,hw,plateY,0,darkTimber);
 addBox(0.14,0.14,D+0.18,-hw,plateY,0,darkTimber);

 // Eight diagonal 45° wooden knee braces under the eaves.
 const braceLen=0.58;
 for(const [cx,cz] of corners){
  const sx=cx<0?1:-1,sz=cz<0?1:-1;
  addBox(braceLen,0.08,0.08,cx+sx*0.23,plateY-0.23,cz,darkTimber,0,0,sx*PI/4);
  addBox(0.08,0.08,braceLen,cx,plateY-0.23,cz+sz*0.23,darkTimber,-sz*PI/4,0,0);
 }

 // 3-sided balustrade railing (left, right, back — open front facing the pond).
 const railH=0.72,topRailY=deckY+railH,botRailY=deckY+0.18;
 addBox(W-0.32,0.065,0.09,0,topRailY,-hd,railWood);
 addBox(W-0.32,0.05,0.065,0,botRailY,-hd,railWood);
 for(let i=0;i<9;i++){
  const bx=-hw+0.28+i*((hw*2-0.56)/8);
  addBox(0.045,railH-0.18,0.045,bx,deckY+0.18+(railH-0.18)/2,-hd,railWood);
 }
 for(const side of [-1,1]){
  const rxP=side*hw;
  addBox(0.09,0.065,D-0.32,rxP,topRailY,0,railWood);
  addBox(0.065,0.05,D-0.32,rxP,botRailY,0,railWood);
  for(let i=0;i<7;i++){
   const bz=-hd+0.26+i*((hd*2-0.52)/6);
   addBox(0.045,railH-0.18,0.045,rxP,deckY+0.18+(railH-0.18)/2,bz,railWood);
  }
 }

 // Interior built-in L-shaped wooden bench, woven mat (tikar), tea table & cups.
 addBox(W-0.46,0.06,0.48,0,deckY+0.36,-hd+0.28,warmDeck);
 addBox(0.48,0.06,D-0.78,-hw+0.28,deckY+0.36,0.16,warmDeck);
 for(const [lx,lz] of [[-hw+0.3,-hd+0.3],[hw-0.3,-hd+0.3],[0,-hd+0.3],[-hw+0.3,hd-0.35]]){
  addBox(0.09,0.34,0.09,lx,deckY+0.17,lz,darkTimber);
 }
 addBox(1.96,0.018,1.56,0.24,deckY+0.012,0.22,matMat);
 addBox(0.68,0.045,0.50,0.06,deckY+0.32,0.18,darkTimber);
 for(const [tx,tz] of [[-0.22,-0.02],[0.34,-0.02],[-0.22,0.38],[0.34,0.38]]){
  addBox(0.05,0.3,0.05,tx,deckY+0.16,tz,darkTimber);
 }
 for(const [cx,cz] of [[-0.04,0.16],[0.20,0.22]]){
  const cup=new T.Mesh(new T.CylinderGeometry(0.032,0.024,0.055,10),cupMat);
  cup.position.set(cx,deckY+0.37,cz);cup.castShadow=true;group.add(cup);
 }
 // Woven linen sleeping pillow aligned to Lin's exact Sleep FK Head offset (0, 0.129, -1.003).
 const pillowMat=new T.MeshStandardMaterial({color:'#e8e0d2',roughness:0.9});
 const pillow=new T.Mesh(new T.SphereGeometry(0.23,14,10),pillowMat);
 pillow.scale.set(1.22,0.32,0.92);
 pillow.position.set(0.88,deckY+0.055,-0.40);
 pillow.castShadow=true;pillow.receiveShadow=true;
 group.add(pillow);

 // Folded resting umbrella leaning against the front-right gazebo post (hidden while carried by Lin).
 const gazeboUmbrella=new T.Group();
 const umbShaftMat=new T.MeshStandardMaterial({color:'#6e4b2e',roughness:0.62});
 const umbClothMat=new T.MeshStandardMaterial({color:'#dce6df',roughness:0.68});
 const umbBandMat=new T.MeshStandardMaterial({color:'#4a6150',roughness:0.78});
 const uShaft=new T.Mesh(new T.CylinderGeometry(0.011,0.012,0.88,8),umbShaftMat);
 uShaft.position.y=0.44;uShaft.castShadow=true;
 const uCone=new T.Mesh(new T.ConeGeometry(0.068,0.62,10),umbClothMat);
 uCone.rotation.x=PI;uCone.position.y=0.39;uCone.castShadow=true;
 const uBand=new T.Mesh(new T.TorusGeometry(0.044,0.008,6,12),umbBandMat);
 uBand.rotation.x=PI/2;uBand.position.y=0.46;
 const uHook=new T.Mesh(new T.TorusGeometry(0.042,0.011,7,10,PI),umbShaftMat);
 uHook.position.set(0.042,0.88,0);
 gazeboUmbrella.add(uShaft,uCone,uBand,uHook);
 gazeboUmbrella.position.set(hw-0.16,deckY,hd-0.18);
 gazeboUmbrella.rotation.set(-0.08,0,0.16);
 group.add(gazeboUmbrella);

 // Exposed roof underside rafters & eaves beams.
 const roofOverW=W+1.25,roofOverD=D+1.25;
 for(let i=0;i<5;i++){
  const rzP=-hd+i*(hd*2/4);
  addBox(roofOverW-0.18,0.075,0.075,0,plateY+0.12,rzP,darkTimber);
 }
 addBox(0.12,0.12,0.12,0,plateY+1.45,0,darkTimber);

 // Layered 3-tier overhanging thatched roof (palm/ijuk) with ridge pole & finial.
 const tiers=[
  {w:roofOverW,d:roofOverD,h:0.86,y:plateY+0.44},
  {w:roofOverW*0.79,d:roofOverD*0.79,h:0.78,y:plateY+0.88},
  {w:roofOverW*0.52,d:roofOverD*0.52,h:0.68,y:plateY+1.28}
 ];
 for(const tr of tiers){
  const g=new T.ConeGeometry(Math.SQRT1_2,tr.h,4,1);
  g.rotateY(PI/4);
  const m=new T.Mesh(g,thatchMat);
  m.position.set(0,tr.y,0);
  m.scale.set(tr.w,1,tr.d);
  m.castShadow=true;m.receiveShadow=true;
  group.add(m);
 }
 addBox(0.56,0.12,0.12,0,plateY+1.6,0,darkTimber);
 const finial=new T.Mesh(new T.SphereGeometry(0.085,8,6),darkTimber);
 finial.scale.set(0.85,1.45,0.85);
 finial.position.set(0,plateY+1.72,0);finial.castShadow=true;group.add(finial);

 // Hanging wooden lattice lantern with warm night PointLight.
 const lanternY=plateY-0.36;
 const rod=new T.Mesh(new T.CylinderGeometry(0.012,0.012,0.44,6),ironMat);
 rod.position.set(0,plateY-0.14,0);group.add(rod);
 addBox(0.24,0.04,0.24,0,lanternY+0.13,0,darkTimber);
 addBox(0.24,0.04,0.24,0,lanternY-0.13,0,darkTimber);
 const core=new T.Mesh(new T.BoxGeometry(0.15,0.22,0.15),lanternMat);
 core.position.set(0,lanternY,0);group.add(core);
 for(const [lx,lz] of [[-0.085,-0.085],[0.085,-0.085],[-0.085,0.085],[0.085,0.085]]){
  addBox(0.022,0.24,0.022,lx,lanternY,lz,darkTimber);
 }
 const lanternLight=new T.PointLight('#ffb866',0,7.5,1.8);
 lanternLight.position.set(0,lanternY-0.02,0);
 group.add(lanternLight);

 scene.add(group);
 group.updateMatrixWorld(true);

 // Stepping stones curving from the front timber steps toward the pond rim.
 const stoneMat=new T.MeshStandardMaterial({color:'#a4a197',map:noiseTex([192,188,178],54,1361),bumpMap:bumpTex(1367),bumpScale:0.025,roughness:0.93});
 const stepGeo=rockGeo(1373);
 for(let i=0;i<4;i++){
  const localPt=new T.Vector3((i%2===0?-0.14:0.14)+Math.sin(i*1.1)*0.12,0,D/2+0.92+i*0.64);
  const wp=group.localToWorld(localPt);
  if(rAt(wp.x,wp.z)<1.03)continue;
  const sm=new T.Mesh(stepGeo,stoneMat);
  const gy=groundHeightAt(wp.x,wp.z);
  sm.position.set(wp.x,gy+0.025,wp.z);
  sm.scale.set(0.28+0.04*(i%2),0.065,0.22);
  sm.rotation.y=yaw+(i-1.5)*0.28;
  sm.castShadow=true;sm.receiveShadow=true;
  scene.add(sm);
 }

 // Compute world-space gazebo perches strictly after updateMatrixWorld(true).
 const localPerchSpecs=[
  {pos:[-hw,topRailY+0.04,hd-0.16],low:true},
  {pos:[hw,topRailY+0.04,hd-0.16],low:true},
  {pos:[-roofOverW*0.44,plateY+0.26,roofOverD*0.44],low:false},
  {pos:[roofOverW*0.44,plateY+0.26,roofOverD*0.44],low:false},
  {pos:[-roofOverW*0.44,plateY+0.26,-roofOverD*0.44],low:false},
  {pos:[roofOverW*0.44,plateY+0.26,-roofOverD*0.44],low:false},
  {pos:[0,plateY+1.84,0],low:false}
 ];
 const gazeboPerches=localPerchSpecs.map(spec=>{
  const wp=group.localToWorld(new T.Vector3(...spec.pos));
  return {x:wp.x,topY:wp.y,z:wp.z,kind:'gazebo',low:spec.low};
 });
 const benchSeat=group.localToWorld(new T.Vector3(0.86,deckY,-0.56));
 const sleepSpot=group.localToWorld(new T.Vector3(0.88,deckY,0.62));
 const pillowWorld=group.localToWorld(new T.Vector3(0.88,deckY+0.055,-0.40));
 const deckAisle=group.localToWorld(new T.Vector3(0.90,deckY,0.56));
 const deckExit=group.localToWorld(new T.Vector3(0.18,deckY,D/2-0.12));
 const stepsBottom=group.localToWorld(new T.Vector3(0,0.04,D/2+0.72));
 const stepsEntry=group.localToWorld(new T.Vector3(0,0.02,D/2+1.28));
 const gazeboNav={cx:GAZEBO_POS.x,cz:GAZEBO_POS.z,yaw,cosY:Math.cos(-yaw),sinY:Math.sin(-yaw),baseY,deckY:baseY+deckY,halfW:W/2,halfD:D/2,roofBounds:{roofHalfW:roofOverW/2,roofHalfD:roofOverD/2,eavesY:baseY+plateY,peakY:baseY+plateY+1.72}};
 const caretakerAnchors={
  deckY:baseY+deckY,
  gazeboNav,
  benchSeat:{x:benchSeat.x,y:benchSeat.y,z:benchSeat.z},
  sleepSpot:{x:sleepSpot.x,y:sleepSpot.y,z:sleepSpot.z},
  pillowPos:{x:pillowWorld.x,y:pillowWorld.y,z:pillowWorld.z},
  sleepYaw:yaw,
  deckAisle:{x:deckAisle.x,y:deckAisle.y,z:deckAisle.z},
  deckExit:{x:deckExit.x,y:deckExit.y,z:deckExit.z},
  stepsBottom:{x:stepsBottom.x,y:stepsBottom.y,z:stepsBottom.z},
  stepsEntry:{x:stepsEntry.x,y:stepsEntry.y,z:stepsEntry.z},
  facingYaw:yaw
 };

 return {group,gazeboPerches,caretakerAnchors,lanternLight,lanternMat,gazeboUmbrella};
}
export function checkRainDropCollision(x,y,z,prevY,colliders){
 if(!colliders)return null;
 const gr=colliders.gazeboRoof;
 if(gr&&gr.roofBounds){
  const dx=x-gr.cx,dz=z-gr.cz;
  const lx=dx*gr.cosY+dz*gr.sinY;
  const lz=-dx*gr.sinY+dz*gr.cosY;
  const rb=gr.roofBounds;
  if(Math.abs(lx)<=rb.roofHalfW&&Math.abs(lz)<=rb.roofHalfD){
   const edge=Math.max(Math.abs(lx)/rb.roofHalfW,Math.abs(lz)/rb.roofHalfD);
   const roofY=rb.eavesY+(1-edge)*(rb.peakY-rb.eavesY);
   if(y<=roofY){
    return {hit:'gazebo',x,y:roofY,z,surfaceHit:prevY>=roofY-0.45};
   }
  }
 }
 const u=colliders.umbrella;
 if(u&&u.active){
  const dx=x-u.x,dz=z-u.z,dSq=dx*dx+dz*dz;
  if(dSq<=u.r*u.r){
   const domeY=u.rimY+Math.sqrt(Math.max(0,1-dSq/(u.r*u.r)))*(u.apexY-u.rimY);
   if(y<=domeY){
    const inv=1/Math.max(0.08,u.r);
    return {hit:'umbrella',x,y:domeY,z,nx:dx*inv,nz:dz*inv,surfaceHit:prevY>=u.rimY-0.15};
   }
  }
 }
 const b=colliders.body;
 if(b&&b.active){
  const dx=x-b.x,dz=z-b.z,dSq=dx*dx+dz*dz;
  if(dSq<=b.r*b.r&&y<=b.topY&&y>=b.baseY-0.05){
   const inv=1/Math.max(0.08,b.r);
   return {hit:'body',x,y:Math.min(b.topY,Math.max(y,b.topY-0.35)),z,nx:dx*inv,nz:dz*inv,surfaceHit:prevY>=b.topY-0.55};
  }
 }
 return null;
}
const SOURCE_HUD_TEXT='https://rogue-dev-studio.github.io/ecosystem-simulator/';
function createSourceHud(text){
 const dpr=Math.min(typeof devicePixelRatio==='number'?devicePixelRatio:1,2);
 const font='600 13px Inter,"Segoe UI",Arial,sans-serif';
 const probe=document.createElement('canvas').getContext('2d');
 probe.font=font;
 const textW=Math.ceil(probe.measureText(text).width);
 const padX=8,padY=6,w=textW+padX*2,h=14+padY*2;
 const c=document.createElement('canvas');c.width=Math.ceil(w*dpr);c.height=Math.ceil(h*dpr);
 const ctx=c.getContext('2d');ctx.scale(dpr,dpr);
 ctx.font=font;ctx.textBaseline='middle';
 ctx.shadowColor='rgba(8,16,12,0.34)';ctx.shadowBlur=3;ctx.shadowOffsetY=1;
 ctx.fillStyle='rgba(244,252,242,0.28)';
 ctx.fillText(text,padX,h/2);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.minFilter=T.LinearFilter;tex.magFilter=T.LinearFilter;
 const mat=new T.MeshBasicMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
 const mesh=new T.Mesh(new T.PlaneGeometry(w,h),mat);
 const scene=new T.Scene();scene.add(mesh);
 const camera=new T.OrthographicCamera(0,w,h,0,-10,10);
 return {scene,camera,mesh,width:w,height:h};
}
export class PondView{
 #hud;
 constructor(canvas,wrap,onSelect){this.canvas=canvas;this.wrap=wrap;this.onSelect=onSelect;this.#hud=createSourceHud(SOURCE_HUD_TEXT);this.scene=new T.Scene();this.scene.background=new T.Color('#64806b');this.scene.fog=new T.FogExp2('#819185',.026);
 this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFShadowMap;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05;
 this.camera=new T.PerspectiveCamera(40,1,.05,130);this.camera.position.set(1.6,7.5,6.5);this.controls=new OrbitControls(this.camera,canvas);this.controls.target.set(0,-.18,0);this.controls.enableDamping=true;this.controls.dampingFactor=.09;this.controls.minDistance=2.5;this.controls.maxDistance=38;this.controls.maxPolarAngle=PI*.485;this.controls.minPolarAngle=.001;this.controls.update();
 let sky=skyTexture();let pmrem=new T.PMREMGenerator(this.renderer);this.env=pmrem.fromEquirectangular(sky);this.scene.environment=this.env.texture;this.scene.environmentIntensity=.56;sky.dispose();pmrem.dispose();
 this.hemi=new T.HemisphereLight('#e3f4ff','#566849',1.65);this.scene.add(this.hemi);this.sun=new T.DirectionalLight('#fff1c9',3.0);this.sun.position.set(-5,8,4);this.sun.castShadow=true;this.sun.shadow.mapSize.set(2048,2048);Object.assign(this.sun.shadow.camera,{left:-13,right:13,top:12,bottom:-12,near:.5,far:36});this.sun.shadow.normalBias=.035;this.sun.shadow.bias=-.0003;this.scene.add(this.sun);
 const noise=noiseTex([180,178,166],47),bump=bumpTex();let groundMat=new T.MeshStandardMaterial({vertexColors:true,map:noise,bumpMap:bump,bumpScale:.012,roughness:.96});this.caustics={value:0};this.sunFactor={value:1};
 groundMat.onBeforeCompile=s=>{s.uniforms.pondTime=this.caustics;s.uniforms.uSunFactor=this.sunFactor;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vPondPos;').replace('#include <begin_vertex>','#include <begin_vertex>\nvPondPos=position;');s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform float pondTime; uniform float uSunFactor; varying vec3 vPondPos; vec2 pondHash(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);} float pondCaustic(vec2 p){vec2 i=floor(p),f=fract(p);float d1=9.0,d2=9.0;for(int y=-1;y<=1;y++){for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 o=pondHash(i+g);o=0.5+0.40*sin(6.283*o+pondTime*0.37);vec2 r=g+o-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2){d2=d;}}}return 1.0-smoothstep(0.012,0.14,sqrt(d2)-sqrt(d1));}').replace('#include <dithering_fragment>',`float zone=1.0-smoothstep(0.84,1.02,length(vec2(vPondPos.x/4.47,vPondPos.z/3.05)));vec2 pp=vPondPos.xz*3.2;pp+=vec2(sin(pp.y*1.8+pondTime*.25),cos(pp.x*1.7-pondTime*.22))*.20;float caust=(pondCaustic(pp)*.08+pondCaustic(pp*1.57+vec2(7.3,4.1))*.035)*zone;gl_FragColor.rgb+=vec3(.75,.95,.82)*caust*(0.28+uSunFactor*1.15);\n#include <dithering_fragment>`)}
 let ground=new T.Mesh(terrainGeometry(),groundMat);ground.receiveShadow=true;this.scene.add(ground);
 const stoneMat=new T.MeshStandardMaterial({color:'#ccc8bf',map:noiseTex([195,191,180],64,33),bumpMap:bumpTex(70),bumpScale:.022,roughness:.92});let rockLists=[[],[],[],[]];this.perchRocks=[];this.walkableSurfaces=[];
 for(let i=0;i<132;i++){let t=i/132*TAU+(rand()-.5)*.035,[x,z]=rim(t,.98+(rand()-.5)*.12);let a=.15+rand()*.25,sy=.13+rand()*.20,posY=.005+sy*.43,sx=a*(1+rand()*.5),sz=a*.7+rand()*.13;rockLists[i%4].push({pos:[x,posY,z],scale:[sx,sy,sz],rot:[rand()*.6,rand()*TAU,rand()*.5],color:['#96948c','#b4b0a5','#8c928c','#b5aa98','#a09c8f'][Math.floor(rand()*5)]});if(sy>=0.16&&i%6===0&&this.perchRocks.length<28)this.perchRocks.push({x,topY:posY+sy*.88,z});if(sy>=0.12)this.walkableSurfaces.push({x,z,rx:sx*0.92,rz:sz*0.92,topY:posY+sy*0.88,kind:'rock'})}
 for(let i=0;i<210;i++){let t=rand()*TAU,[x,z]=rim(t,.88+rand()*.31),a=.028+rand()*.092;rockLists[i%4].push({pos:[x,rAt(x,z)<.96?-.24:.12,z],scale:[a*1.5,a*.75,a],rot:[rand(),rand()*TAU,rand()],color:'#9d9b88'})}
 for(let i=0;i<18;i++){let t=rand()*TAU,[x,z]=rim(t,1.17+rand()*.19);if(isInsideGazebo(x,z,2.3))continue;let a=.25+rand()*.38;rockLists[i%4].push({pos:[x,.22,z],scale:[a*1.3,a*.64,a],rot:[rand()*.4,rand()*TAU,rand()*.4],color:'#a5a79b'});if(i%3===0)this.perchRocks.push({x,topY:.22+a*.56,z,kind:'rock'});this.walkableSurfaces.push({x,z,rx:a*1.3*0.92,rz:a*0.92,topY:0.22+a*0.56,kind:'boulder'})}
 this.rockData=rockLists;this.rockMeshes=rockLists.map((items,index)=>{const mesh=instanced(this.scene,rockGeo(8+index*35),stoneMat,items);mesh.userData.rockSet=index;return mesh});
 const underwaterStone=new T.MeshStandardMaterial({color:'#687665',roughness:.93,bumpMap:bump,bumpScale:.035});let gravel=[];for(let i=0;i<92;i++){let t=rand()*TAU,[x,z]=rim(t,.18+rand()*.65),a=.018+rand()*.053;gravel.push({pos:[x,-.80+Math.min(.22,rAt(x,z)**2*.2),z],rot:[rand(),rand()*TAU,rand()],scale:[a*1.5,a*.5,a],color:'#a1a487'})}instanced(this.scene,rockGeo(52),underwaterStone,gravel).castShadow=false;
 this.windUniforms={uWindTime:{value:0},uWindStrength:{value:0.45},uWindDir:{value:new T.Vector2(0.85,0.52)},uTouchPos:{value:new T.Vector2(99,99)},uTouchStrength:{value:0},uTouchRadius:{value:1.15}};
 this.weatherState=resolveWeatherState('clear',0);
 this.baseLight={sunInt:3.55,hemiInt:1.95,envInt:0.78,exposure:1.16,bgHex:'#8eb09b',fogHex:'#a9c2b2',fogBase:0.017,moteOpacity:0.46,night:false,evening:false};
 this.windState=computeWindState(0,this.weatherState);
 this.touchSpring={strength:0,vel:0,radius:1.15,x:99,z:99};
 this.waterImpulses=Array.from({length:6},()=>new T.Vector4(0,0,-10,0));
 this.impulseCursor=0;
 this.rainAgitation={value:0};
 this.waterUniforms={uWaterTime:{value:0},uWindStrength:this.windUniforms.uWindStrength,uWindDir:this.windUniforms.uWindDir,uRainAgitation:this.rainAgitation,uWaterImpulses:{value:this.waterImpulses}};
 const fData=flora(this.scene,this.windUniforms);
 this.pads=fData.pads;this.flowers=fData.flowers;this.cattails=fData.cattails;
 this.waterNormal=normalWater();
 this.waterMat=new T.MeshPhysicalMaterial({color:'#397f75',transparent:true,opacity:.21,roughness:.24,metalness:.07,clearcoat:.47,clearcoatRoughness:.20,normalMap:this.waterNormal,normalScale:new T.Vector2(.18,.18),depthWrite:false,side:T.DoubleSide});
 this.waterMat.customProgramCacheKey=()=>'roguepond-water-v1';
 this.waterMat.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,this.waterUniforms);
  sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
uniform float uWaterTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uRainAgitation;
uniform vec4 uWaterImpulses[6];`).replace('#include <begin_vertex>',`#include <begin_vertex>
float wEdge = 1.0 - smoothstep(0.76, 0.99, length(vec2(transformed.x / 4.47, transformed.z / 3.05)));
float wDirP = dot(transformed.xz, uWindDir);
float wWave = (sin(wDirP * 2.1 - uWaterTime * 1.65) * 0.008 + sin(transformed.x * 2.9 + transformed.z * 2.3 + uWaterTime * 1.35) * 0.005) * (0.45 + uWindStrength * 0.85 + uRainAgitation * 0.75);
float wImp = 0.0;
for (int i = 0; i < 6; i++) {
 vec4 imp = uWaterImpulses[i];
 if (imp.z >= 0.0 && imp.z < 3.6) {
  float d = length(transformed.xz - imp.xy);
  float front = imp.z * 1.45;
  float env = exp(-imp.z * 1.05) * exp(-abs(d - front) * 2.6);
  wImp += sin((d - front) * 14.0) * env * imp.w;
 }
}
transformed.y += (wWave + wImp) * wEdge;`);
 };
 this.water=new T.Mesh(waterGeometry(),this.waterMat);this.water.renderOrder=7;this.scene.add(this.water);
 // Pooled expanding ripple rings.
 this.rippleGeo=new T.RingGeometry(.06,.082,40);
 this.rippleGeo.rotateX(-PI/2);
 this.ripples=[];
 for(let i=0;i<32;i++){
  const mat=new T.MeshBasicMaterial({color:'#e5f7ed',transparent:true,opacity:0,side:T.DoubleSide,depthWrite:false});
  const mesh=new T.Mesh(this.rippleGeo,mat);
  mesh.visible=false;mesh.renderOrder=8;this.scene.add(mesh);
  this.ripples.push({mesh,active:false,age:0,life:1.3,maxScale:1.6,speed:1.25,opacity:0.55});
 }
 // Pooled 3D water splash droplets.
 this.dropDummy=new T.Object3D();
 this.dropMat=new T.MeshPhysicalMaterial({color:'#e6f7f2',transparent:true,opacity:.78,roughness:.12,clearcoat:1,depthWrite:false});
 this.dropletsMesh=new T.InstancedMesh(new T.SphereGeometry(.015,6,5),this.dropMat,64);
 this.dropletsMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 this.dropletsMesh.frustumCulled=false;this.dropletsMesh.renderOrder=9;
 this.droplets=Array.from({length:64},()=>{const o={active:false,x:0,y:0,z:0,vx:0,vy:0,vz:0,scale:0,rippleOnHit:false};return o});
 this.dropDummy.scale.setScalar(0);this.dropDummy.updateMatrix();
 for(let i=0;i<64;i++)this.dropletsMesh.setMatrixAt(i,this.dropDummy.matrix);
 this.dropletsMesh.instanceMatrix.needsUpdate=true;
 this.scene.add(this.dropletsMesh);
 // Aerator rising bubbles.
 this.bubbleMat=new T.MeshPhysicalMaterial({color:'#e9fbf8',transparent:true,opacity:.52,roughness:.08,clearcoat:1,depthWrite:false});
 this.bubblesMesh=new T.InstancedMesh(new T.SphereGeometry(.022,7,5),this.bubbleMat,44);
 this.bubblesMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 this.bubblesMesh.frustumCulled=false;this.bubblesMesh.renderOrder=8;
 this.bubbles=Array.from({length:44},()=>({x:1.85+(rand()-.5)*.28,y:-.76+rand()*.76,z:-.65+(rand()-.5)*.28,speed:.28+rand()*.34,phase:rand()*TAU,size:.35+rand()*.65}));
 this.scene.add(this.bubblesMesh);
 this.filterRippleTimer=0.8;
 // Atmospheric wind particles (pollen in day, fireflies at night).
 const moteCount=55,motePos=new Float32Array(moteCount*3);
 this.moteVel=[];
 for(let i=0;i<moteCount;i++){
  motePos[i*3]=(rand()-.5)*14;
  motePos[i*3+1]=.25+rand()*2.1;
  motePos[i*3+2]=(rand()-.5)*10;
  this.moteVel.push({vx:0,vz:0,phase:rand()*TAU,speed:.25+rand()*.45});
 }
 const moteGeo=new T.BufferGeometry();moteGeo.setAttribute('position',new T.BufferAttribute(motePos,3));
 this.moteMat=new T.PointsMaterial({color:'#fff2bd',size:.07,transparent:true,opacity:.48,depthWrite:false,sizeAttenuation:true});
 this.motes=new T.Points(moteGeo,this.moteMat);this.motes.renderOrder=10;this.scene.add(this.motes);
 // Sun halo sprite + gentle diagonal sunbeams (visible on clear/mild-windy days).
 this.sunGroup=new T.Group();
 this.sunGlowMat=new T.SpriteMaterial({map:sunGlowTexture(),color:'#fff3cc',transparent:true,opacity:0.48,depthWrite:false,blending:T.AdditiveBlending});
 const sunSprite=new T.Sprite(this.sunGlowMat);sunSprite.position.set(-10.5,11.5,-7.5);sunSprite.scale.set(11,11,1);sunSprite.renderOrder=1;
 this.sunGroup.add(sunSprite);
 this.sunBeamMats=[];
 const beamTex=sunBeamTexture();
 for(let i=0;i<3;i++){
  const bm=new T.MeshBasicMaterial({map:beamTex,color:'#fff4cc',transparent:true,opacity:0.13,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending});
  const plane=new T.Mesh(new T.PlaneGeometry(3.4+i*0.6,12.5),bm);
  plane.position.set(-4.2+i*2.6,4.8,-2.2+i*1.1);
  plane.rotation.set(0.18,0.42+i*0.18,-0.52);
  plane.renderOrder=6;
  this.sunGroup.add(plane);this.sunBeamMats.push(bm);
 }
 this.scene.add(this.sunGroup);
 // 3D falling rain streaks (1200 max: inner pond + wide outer garden coverage).
 const rainCount=1200,rainPos=new Float32Array(rainCount*6);
 this.rainDrops=Array.from({length:rainCount},(_,i)=>{
  const inner=i<480;
  return {
   inner,
   x:(rand()-.5)*(inner?17:38),
   y:rand()*(inner?11.5:13.5),
   z:(rand()-.5)*(inner?14:34),
   speed:0.8+rand()*0.4,
   len:0.8+rand()*0.4
  };
 });
 const rainGeo=new T.BufferGeometry();rainGeo.setAttribute('position',new T.BufferAttribute(rainPos,3));
 this.rainMat=new T.LineBasicMaterial({color:'#d4e9ee',transparent:true,opacity:0,depthWrite:false});
 this.rainMesh=new T.LineSegments(rainGeo,this.rainMat);this.rainMesh.frustumCulled=false;this.rainMesh.visible=false;this.rainMesh.renderOrder=10;this.scene.add(this.rainMesh);
 // Pooled 3D raindrop impact splash & rim drip beads for umbrella, Lin & gazebo roof eaves.
 this.rainImpactMesh=new T.InstancedMesh(new T.SphereGeometry(0.013,5,4),new T.MeshBasicMaterial({color:'#e6f5fa',transparent:true,opacity:0.78,depthWrite:false}),96);
 this.rainImpactMesh.frustumCulled=false;this.rainImpactMesh.renderOrder=11;
 this.rainImpacts=Array.from({length:96},()=>({active:false,x:0,y:-10,z:0,vx:0,vy:0,vz:0,age:0,life:0.35,scale:1,drip:false}));
 this.umbrellaSplashAccum=0;this.bodySplashAccum=0;this.rainImpactDummy=new T.Object3D();
 for(let i=0;i<96;i++){this.rainImpactDummy.scale.setScalar(0);this.rainImpactDummy.updateMatrix();this.rainImpactMesh.setMatrixAt(i,this.rainImpactDummy.matrix)}
 this.scene.add(this.rainImpactMesh);
 // Glowing 3D branching lightning bolt (pooled cylinder segments, fog:false so never hidden by storm fog).
 this.lightningGroup=new T.Group();this.lightningGroup.visible=false;
 this.boltCoreMat=new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:1,depthWrite:false,fog:false,blending:T.AdditiveBlending});
 this.boltGlowMat=new T.MeshBasicMaterial({color:'#74c4ff',transparent:true,opacity:0.65,depthWrite:false,fog:false,blending:T.AdditiveBlending});
 this.boltCoreGeo=new T.CylinderGeometry(0.055,0.048,1,5);
 this.boltGlowGeo=new T.CylinderGeometry(0.18,0.16,1,5);
 this.boltMainCore=[];this.boltMainGlow=[];
 for(let i=0;i<12;i++){
  const mc=new T.Mesh(this.boltCoreGeo,this.boltCoreMat);mc.frustumCulled=false;mc.renderOrder=12;
  const mg=new T.Mesh(this.boltGlowGeo,this.boltGlowMat);mg.frustumCulled=false;mg.renderOrder=11;
  this.lightningGroup.add(mg,mc);
  this.boltMainCore.push(mc);this.boltMainGlow.push(mg);
 }
 this.boltBranchCore=[];this.boltBranchGlow=[];
 for(let i=0;i<10;i++){
  const bc=new T.Mesh(this.boltCoreGeo,this.boltCoreMat);bc.frustumCulled=false;bc.visible=false;bc.renderOrder=12;
  const bg=new T.Mesh(this.boltGlowGeo,this.boltGlowMat);bg.frustumCulled=false;bg.visible=false;bg.renderOrder=11;
  this.lightningGroup.add(bg,bc);
  this.boltBranchCore.push(bc);this.boltBranchGlow.push(bg);
 }
 this.scene.add(this.lightningGroup);
 this.tmpUp=new T.Vector3(0,1,0);this.tmpSegA=new T.Vector3();this.tmpSegB=new T.Vector3();this.tmpSegDiff=new T.Vector3();
 this.lightningTimer=2.0;this.lightningFlash=0;this.lightningSecondTimer=-1;this.lightningBoltLife=0;this.wasStorm=false;this.boltHasLine=false;this.stormFirstStrike=true;
 this.tmpColorA=new T.Color();this.tmpColorB=new T.Color();this.tmpFlashColor=new T.Color('#dceeff');
 const treeData=buildTrees(this.scene,this.windUniforms);
 const gazeboData=buildGazebo(this.scene);
 this.gazeboLantern={light:gazeboData.lanternLight,mat:gazeboData.lanternMat};
 this.gazeboUmbrella=gazeboData.gazeboUmbrella;
 this.gazeboRoofNav=gazeboData.caretakerAnchors?.gazeboNav||null;
 this.wildlife=new WildlifeSystem(this.scene,{pads:this.pads,flowers:this.flowers,cattails:this.cattails,perchRocks:this.perchRocks,treePerches:treeData.treePerches,gazeboPerches:gazeboData.gazeboPerches,shrubPerches:treeData.shrubPerches,rimFn:rim,rAtFn:rAt,spawnRipple:(...a)=>this.spawnRipple(...a),spawnSplash:(...a)=>this.spawnSplash(...a),onEvent:(t,i)=>this.onPondEvent?.(t,i)});
 this.obstacles=[...treeData.obstacles];
 this.tmpCamPos=new T.Vector3();this.tmpCamLook=new T.Vector3();
 this.caretaker=new CaretakerSystem(this.scene,{gazeboAnchors:gazeboData.caretakerAnchors,rimFn:rim,rAtFn:rAt,groundHeightAt,isInsideGazebo,obstacles:this.obstacles,walkableSurfaces:this.walkableSurfaces,getWildlifePos:()=>this.wildlife?.getVisibleNear?.(this.caretaker.pos)||null,lowQuality:false,onFeedThrow:(fromPos,targetPos,onDeliver)=>this.spawnThrownFood(fromPos,targetPos,onDeliver),onWave:()=>this.onPondEvent?.('caretaker-wave',{x:this.caretaker.pos.x,z:this.caretaker.pos.z}),onSpeak:(key,opts)=>this.onPondEvent?.('caretaker-speak',{key,...opts})});
 this.fishes=new Map();this.eggs=new Map();this.food=[];this.foodMat=new T.MeshStandardMaterial({color:'#aa7138',roughness:.86});this.foodGeo=new T.SphereGeometry(.011,7,5);this.eggGeo=new T.SphereGeometry(.012,6,5);this.eggMat=new T.MeshPhysicalMaterial({color:'#e5c989',roughness:.35,clearcoat:.6});
 this.marker=new T.Mesh(new T.RingGeometry(.25,.265,64),new T.MeshBasicMaterial({color:'#d6f7b5',transparent:true,opacity:.86,side:T.DoubleSide,depthWrite:false}));this.marker.rotation.x=-PI/2;this.marker.renderOrder=9;this.scene.add(this.marker);this.marker.visible=false;
 this.ray=new T.Raycaster();this.pointer=new T.Vector2();this.selected=null;this.mode='orbit';this.targetPosition=null;this.down=null;this.isDragging=false;this.feedMode=false;this.onPondEvent=null;
 this.lastHoverCheck=0;this.lastWaterTrail=0;this.lastWaterPos=new T.Vector2(99,99);this.lastGrassSound=0;this.lastLilyHover=-1;this.lastFlowerHover=-1;
 const waterPlane=new T.Plane(new T.Vector3(0,1,0),0),grassPlane=new T.Plane(new T.Vector3(0,1,0),-.14);
 const updatePointer=e=>{const rec=canvas.getBoundingClientRect();this.pointer.set((e.clientX-rec.left)/rec.width*2-1,-(e.clientY-rec.top)/rec.height*2+1);this.ray.setFromCamera(this.pointer,this.camera)};
 canvas.addEventListener('pointerdown',e=>{this.down=[e.clientX,e.clientY];this.isDragging=false});
 canvas.addEventListener('pointercancel',()=>{this.down=null;this.isDragging=false});
 canvas.addEventListener('pointermove',e=>{
  if(this.down&&Math.hypot(e.clientX-this.down[0],e.clientY-this.down[1])>6)this.isDragging=true;
  if(e.buttons!==0||this.isDragging||this.feedMode)return;
  const now=performance.now();if(now-this.lastHoverCheck<45)return;this.lastHoverCheck=now;
  updatePointer(e);
  const cObjs=this.caretaker?.getInteractiveObjects()||[];
  if(cObjs.length&&this.ray.intersectObjects(cObjs,true)[0]){
   canvas.style.cursor='pointer';
   return;
  }
  const wObjs=this.wildlife.getInteractiveObjects();
  if(wObjs.length&&this.ray.intersectObjects(wObjs,true)[0]){
   canvas.style.cursor='pointer';
   return;
  }
  const fishObjs=[...this.fishes.values()].map(x=>x.group);
  const fishHit=this.ray.intersectObjects(fishObjs,true)[0];
  if(fishHit){
   canvas.style.cursor='pointer';
   const fo=this.fishes.get(fishHit.object.userData.fishId);
   if(fo)fo.hover=Math.max(fo.hover,0.55);
   return;
  }
  if(this.rockMeshes.length&&this.ray.intersectObjects(this.rockMeshes,false)[0]){
   canvas.style.cursor='pointer';
   return;
  }
  const padObjs=this.pads.map(x=>x.mesh);
  const padHit=this.ray.intersectObjects(padObjs,false)[0];
  if(padHit){
   canvas.style.cursor='pointer';
   const idx=padHit.object.userData.lilyIndex;
   if(idx!=null&&idx!==this.lastLilyHover){this.lastLilyHover=idx;this.touchLily(idx,false,false)}
   return;
  }
  this.lastLilyHover=-1;
  const flowerObjs=this.flowers.map(x=>x.group);
  const flHit=this.ray.intersectObjects(flowerObjs,true)[0];
  if(flHit){
   canvas.style.cursor='pointer';
   const idx=flHit.object.userData.flowerIndex;
   if(idx!=null&&idx!==this.lastFlowerHover){this.lastFlowerHover=idx;this.touchLily(idx,true,false)}
   return;
  }
  this.lastFlowerHover=-1;
  canvas.style.cursor='';
  const p=new T.Vector3();
  if(this.ray.ray.intersectPlane(waterPlane,p)&&rAt(p.x,p.z)<.92){
   const d=Math.hypot(p.x-this.lastWaterPos.x,p.z-this.lastWaterPos.y);
   if(d>0.18&&now-this.lastWaterTrail>120){
    this.lastWaterTrail=now;this.lastWaterPos.set(p.x,p.z);
    this.touchWater(p.x,p.z,false);
   }
  }else if(this.ray.ray.intersectPlane(grassPlane,p)){
   const r=rAt(p.x,p.z);
   if(r>=0.95&&r<7.5&&!isInsideGazebo(p.x,p.z,1.85)){
    this.touchSpring.x=p.x;this.touchSpring.z=p.z;
    this.touchSpring.radius=0.95;
    this.touchSpring.strength=Math.max(this.touchSpring.strength,0.52);
    this.nudgeCattails(p.x,p.z,0.35);
    if(now-this.lastGrassSound>340){this.lastGrassSound=now;this.onPondEvent?.('grass-brush',{x:p.x,z:p.z})}
   }
  }
 });
 canvas.addEventListener('pointerup',e=>{
  const down=this.down;this.down=null;this.isDragging=false;
  if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;
  updatePointer(e);
  if(!this.feedMode){
   const cObjs=this.caretaker?.getInteractiveObjects()||[];
   const cHit=cObjs.length?this.ray.intersectObjects(cObjs,true)[0]:null;
   if(cHit){
    this.onSelect(this.selected==='character:lin'?null:'character:lin');
    this.caretaker.handleTouch();
    return;
   }
   const wObjs=this.wildlife.getInteractiveObjects();
   const wHit=wObjs.length?this.ray.intersectObjects(wObjs,true)[0]:null;
   if(wHit){
    const id=this.wildlife.getSelectionId(wHit.object);
    if(id)this.onSelect(id===this.selected?null:id);
    this.wildlife.handleTouch(wHit.object);
    return;
   }
  }
  const fishObjs=[...this.fishes.values()].map(x=>x.group);
  const fishHit=this.ray.intersectObjects(fishObjs,true)[0];
  if(fishHit){
   const id=fishHit.object.userData.fishId;
   if(this.feedMode){
    this.onSelect(id);
   }else{
    this.touchFish(id);
    this.onSelect(id===this.selected?null:id);
   }
   return;
  }
  if(!this.feedMode){
   const rockHit=this.rockMeshes.length?this.ray.intersectObjects(this.rockMeshes,false)[0]:null;
   if(rockHit&&rockHit.instanceId!=null){
    const id=`object:rock:${rockHit.object.userData.rockSet}:${rockHit.instanceId}`;
    this.onSelect(id===this.selected?null:id);
    return;
   }
   const flHit=this.ray.intersectObjects(this.flowers.map(x=>x.group),true)[0];
   if(flHit&&flHit.object.userData.flowerIndex!=null){const id=`object:flower:${flHit.object.userData.flowerIndex}`;this.onSelect(id===this.selected?null:id);this.touchLily(flHit.object.userData.flowerIndex,true,true);return}
   const padHit=this.ray.intersectObjects(this.pads.map(x=>x.mesh),false)[0];
   if(padHit&&padHit.object.userData.lilyIndex!=null){const id=`object:pad:${padHit.object.userData.lilyIndex}`;this.onSelect(id===this.selected?null:id);this.touchLily(padHit.object.userData.lilyIndex,false,true);return}
  }
  const p=new T.Vector3();
  if(this.ray.ray.intersectPlane(waterPlane,p)&&rAt(p.x,p.z)<.92){
   if(this.feedMode)this.onSelect(null,p);
   else{this.touchWater(p.x,p.z,true);if(this.selected!=null)this.onSelect(null)}
   return;
  }
  if(!this.feedMode&&this.ray.ray.intersectPlane(grassPlane,p)&&rAt(p.x,p.z)>=0.92&&rAt(p.x,p.z)<7.5&&!isInsideGazebo(p.x,p.z,1.85)){
   this.touchGrass(p.x,p.z,true);
   if(this.selected!=null)this.onSelect(null);
  }
 });
 this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(wrap);this.resize()
 }
 resize(){const w=this.wrap.clientWidth,h=this.wrap.clientHeight;if(w<10||h<10)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.fov=w/h<1.03?49:40;this.camera.updateProjectionMatrix();if(this.#hud){const hc=this.#hud.camera;hc.left=0;hc.right=w;hc.top=h;hc.bottom=0;hc.updateProjectionMatrix();const sc=Math.min(1,Math.max(0.38,(w*0.84)/this.#hud.width));this.#hud.mesh.scale.set(sc,sc,1);this.#hud.mesh.position.set(w*0.5,h*0.30,0)}}
 setQuality(q){this.renderer.setPixelRatio(q==='low'?1:Math.min(devicePixelRatio,1.6));this.renderer.shadowMap.enabled=q!=='low';this.sun.castShadow=q!=='low';this.resize()}
 setCamera(mode){this.mode=mode;const isLinPov=mode==='lin-pov';this.controls.enableRotate=!isLinPov;this.controls.minDistance=mode==='follow'?.9:mode.startsWith('lin-')?0.2:2.5;if(mode==='follow'){let g=this.fishes.get(this.selected)?.group;if(g){this.controls.target.copy(g.position);this.camera.position.copy(g.position).add(new T.Vector3(1.0,1.65,1.65))}}else if(mode==='top'){this.camera.position.set(0,11.0,.001);this.controls.target.set(0,0,0)}else if(mode==='water'){this.camera.position.set(7.2,3.4,6.7);this.controls.target.set(0,-.17,0)}else if(mode==='orbit'){this.camera.position.set(1.6,7.5,6.5);this.controls.target.set(0,-.18,0)}else if(mode.startsWith('lin-')&&this.caretaker){this.applyLinCamera(0,0,true)}this.controls.update()}
 applyLinCamera(dt,time,snap=false){
  if(!this.caretaker)return;
  const a=this.caretaker.getCameraAnchor();
  const fx=Math.sin(a.yaw),fz=Math.cos(a.yaw);
  const rxC=Math.cos(a.yaw),rzC=-Math.sin(a.yaw);
  if(this.mode==='lin-front'){
   const fa=a.yaw+0.36;
   this.tmpCamPos.set(a.pos.x+Math.sin(fa)*2.35,a.pos.y+1.52,a.pos.z+Math.cos(fa)*2.35);
   this.tmpCamLook.set(a.pos.x,a.pos.y+1.25,a.pos.z);
  }else if(this.mode==='lin-back'){
   this.tmpCamPos.set(a.pos.x-fx*2.55+rxC*0.42,a.pos.y+1.85,a.pos.z-fz*2.55+rzC*0.42);
   this.tmpCamLook.set(a.pos.x+fx*2.2,a.pos.y+1.15,a.pos.z+fz*2.2);
  }else if(this.mode==='lin-side'){
   this.tmpCamPos.set(a.pos.x+rxC*2.75,a.pos.y+1.45,a.pos.z+rzC*2.75);
   this.tmpCamLook.set(a.pos.x,a.pos.y+1.15,a.pos.z);
  }else if(this.mode==='lin-orbit'){
   const oa=time*0.24;
   this.tmpCamPos.set(a.pos.x+Math.sin(oa)*2.95,a.pos.y+1.88,a.pos.z+Math.cos(oa)*2.95);
   this.tmpCamLook.set(a.pos.x,a.pos.y+1.15,a.pos.z);
  }else if(this.mode==='lin-pov'){
   this.tmpCamPos.set(a.headPos.x+fx*0.22,a.headPos.y+0.04,a.headPos.z+fz*0.22);
   this.tmpCamLook.set(a.headPos.x+fx*4.5,a.headPos.y-0.42,a.headPos.z+fz*4.5);
  }else{
   return;
  }
  const k=snap||dt<=0?1:1-Math.exp(-dt*(this.mode==='lin-pov'?6.5:4.5));
  this.camera.position.lerp(this.tmpCamPos,k);
  this.controls.target.lerp(this.tmpCamLook,k);
 }
 commandLin(action){return this.caretaker?.commandAction?.(action)||false}
 getLinStatus(){return this.caretaker?.getStatusLabel?.()||''}
 getSelectionInfo(id){
  if(typeof id!=='string')return null;
  if(id==='character:lin')return{name:'Lin',category:'Penjaga kolam',icon:'user-round',details:[['Aktivitas',this.getLinStatus()||'Beraktivitas']],position:this.caretaker?.pos};
  if(id.startsWith('wildlife:'))return this.wildlife.getSelectionInfo(id);
  const parts=id.split(':');
  if(parts[0]!=='object')return null;
  if(parts[1]==='rock'){
   const set=Number(parts[2]),index=Number(parts[3]),item=this.rockData[set]?.[index];
   if(!item)return null;
   const large=Math.max(item.scale[0],item.scale[2])>=0.42;
   return{name:large?'Batu besar':'Batu tepi kolam',category:'Bebatuan',icon:'mountain',details:[['Tinggi',item.scale[1].toFixed(2)+' m'],['Material','Batu alami']],position:{x:item.pos[0],y:item.pos[1]+item.scale[1]*0.5+0.025,z:item.pos[2]}};
  }
  const index=Number(parts[2]);
  if(parts[1]==='pad'){
   const item=this.pads[index];
   return item?{name:`Daun teratai ${index+1}`,category:'Tanaman air',icon:'leaf',details:[['Peran','Permukaan tempat hinggap satwa']],position:{x:item.x,y:item.mesh.position.y,z:item.z}}:null;
  }
  if(parts[1]==='flower'){
   const item=this.flowers[index];
   return item?{name:`Bunga air ${index+1}`,category:'Tanaman kolam',icon:'flower-2',details:[['Peran','Sumber nektar satwa taman']],position:{x:item.x,y:item.group.position.y,z:item.z}}:null;
  }
  return null;
 }
 getSelectionPosition(id){return this.getSelectionInfo(id)?.position||null}
 setLight(mode){let hour=new Date().getHours();let night=mode==='night'||(mode==='real'&&(hour<6||hour>=18));let evening=mode==='real'&&(hour===6||hour===17);this.baseLight={sunInt:night?.42:evening?2.7:3.55,hemiInt:night?1.08:evening?1.7:1.95,envInt:night?.38:evening?.64:.78,exposure:night?1.0:evening?1.08:1.16,bgHex:night?'#283c48':evening?'#8b7b6e':'#8eb09b',fogHex:night?'#2c3e49':evening?'#a48e7e':'#a9c2b2',fogBase:night?0.024:0.017,moteOpacity:night?0.84:0.48,night,evening};this.sun.intensity=this.baseLight.sunInt;this.sun.color.set(night?'#aec6ff':evening?'#ffb77c':'#fff4cf');this.hemi.intensity=this.baseLight.hemiInt;this.hemi.color.set(night?'#779ad0':'#eaf6ff');this.scene.environmentIntensity=this.baseLight.envInt;this.renderer.toneMappingExposure=this.baseLight.exposure;this.scene.background.set(this.baseLight.bgHex);this.scene.fog.color.set(this.baseLight.fogHex);this.scene.fog.density=this.baseLight.fogBase;if(this.moteMat){this.moteMat.color.set(night?'#d6f589':evening?'#ffd59b':'#fff2bd');this.moteMat.size=night?0.105:0.068;this.moteMat.opacity=this.baseLight.moteOpacity}if(this.gazeboLantern){this.gazeboLantern.light.intensity=night?3.2:evening?1.6:0;this.gazeboLantern.mat.emissiveIntensity=night?1.65:evening?0.95:0.12}}
 positionBoltSeg(mesh,a,b,radScale=1){
  this.tmpSegDiff.subVectors(b,a);
  const len=this.tmpSegDiff.length();
  if(len<1e-4){mesh.visible=false;return}
  mesh.visible=true;
  mesh.position.addVectors(a,b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(this.tmpUp,this.tmpSegDiff.multiplyScalar(1/len));
  mesh.scale.set(radScale,len,radScale);
 }
 triggerLightning(withBolt=true){
  const origin=computeLightningOrigin(this.camera.position,this.controls.target,rand);
  this.boltHasLine=!!withBolt;
  if(!withBolt){
   this.lightningGroup.visible=false;
   this.lightningBoltLife=0;
   this.lightningSecondTimer=-1;
   this.lightningFlash=0.58;
   this.onPondEvent?.('lightning',{hasBolt:false,x:origin.x,z:origin.z});
   return;
  }
  const pts=[];
  const segs=12;
  let x=origin.x,y=origin.topY,z=origin.z;
  const endX=origin.isTopDown?origin.x+(rand()-.5)*4.2:origin.x+(rand()-.5)*1.4;
  const endZ=origin.isTopDown?origin.z+(rand()-.5)*3.4:origin.z+(rand()-.5)*1.2;
  for(let i=0;i<=segs;i++){
   const t=i/segs;
   const jx=i===0||i===segs?0:(rand()-.5)*1.85;
   const jz=i===0||i===segs?0:(rand()-.5)*1.45;
   pts.push(new T.Vector3(T.MathUtils.lerp(x,endX,t)+jx,T.MathUtils.lerp(y,origin.botY,t),T.MathUtils.lerp(z,endZ,t)+jz));
  }
  for(let i=0;i<segs;i++){
   const rScale=1.0-i*0.03;
   this.positionBoltSeg(this.boltMainCore[i],pts[i],pts[i+1],rScale);
   this.positionBoltSeg(this.boltMainGlow[i],pts[i],pts[i+1],rScale);
  }
  for(let i=0;i<this.boltBranchCore.length;i++){
   this.boltBranchCore[i].visible=false;this.boltBranchGlow[i].visible=false;
  }
  let bi=0;
  const branchCount=2+Math.floor(rand()*2);
  for(let k=0;k<branchCount&&bi<this.boltBranchCore.length-2;k++){
   const startIdx=2+Math.floor(rand()*6);
   this.tmpSegA.copy(pts[startIdx]);
   const dirSign=rand()<.5?-1:1;
   const branchLen=2+Math.floor(rand()*2);
   for(let j=0;j<branchLen&&bi<this.boltBranchCore.length;j++){
    this.tmpSegB.set(
     this.tmpSegA.x+dirSign*(0.65+rand()*0.85),
     this.tmpSegA.y-(0.65+rand()*0.6),
     this.tmpSegA.z+(rand()-.5)*0.95
    );
    const bs=0.58-j*0.14;
    this.positionBoltSeg(this.boltBranchCore[bi],this.tmpSegA,this.tmpSegB,bs);
    this.positionBoltSeg(this.boltBranchGlow[bi],this.tmpSegA,this.tmpSegB,bs);
    this.tmpSegA.copy(this.tmpSegB);
    bi++;
   }
  }
  this.lightningGroup.visible=true;
  this.lightningBoltLife=0.4;
  this.boltCoreMat.opacity=1.0;
  this.boltGlowMat.opacity=0.68;
  this.lightningFlash=1.0;
  this.lightningSecondTimer=0.13;
  const intensity=0.85+rand()*0.3;
  const delaySec=0.06+rand()*0.16;
  this.caretaker?.reactToLightning?.();
  this.onPondEvent?.('lightning',{hasBolt:true,x:origin.x,z:origin.z,intensity,delaySec});
 }
 spawnRipple(x,z,{maxScale=1.6,speed=1.25,opacity=0.55,waveAmp=0.018}={}){
  if(rAt(x,z)>0.96)return;
  const slot=this.ripples.find(r=>!r.active)||this.ripples.reduce((a,b)=>a.age>b.age?a:b);
  slot.active=true;slot.age=0;slot.speed=speed;slot.maxScale=maxScale;slot.opacity=opacity;slot.life=maxScale/Math.max(0.2,speed);
  slot.mesh.position.set(x,.014,z);slot.mesh.scale.setScalar(0.35);slot.mesh.material.opacity=opacity;slot.mesh.visible=true;
  if(waveAmp>0){
   const imp=this.waterImpulses[this.impulseCursor%this.waterImpulses.length];
   this.impulseCursor++;
   imp.set(x,z,0,waveAmp);
  }
  this.nudgeFloraAt(x,z,Math.min(1,waveAmp*30+0.25));
 }
 spawnSplash(x,z,count=8,power=1.0){
  let spawned=0;
  for(const d of this.droplets){
   if(d.active)continue;
   const a=rand()*TAU,spd=(0.45+rand()*0.85)*power;
   d.active=true;d.x=x+(rand()-.5)*.08;d.y=0.03;d.z=z+(rand()-.5)*.08;
   d.vx=Math.cos(a)*spd;d.vy=(1.65+rand()*1.45)*power;d.vz=Math.sin(a)*spd;
   d.scale=(0.65+rand()*0.75)*clamp(power,0.6,1.3);d.rippleOnHit=spawned%2===0;
   spawned++;if(spawned>=count)break;
  }
 }
 spawnRainImpact(x,y,z,{nx=0,nz=0,mode='bounce',count=2}={}){
  if(!this.rainImpacts)return;
  let spawned=0;
  for(const p of this.rainImpacts){
   if(p.active)continue;
   p.active=true;p.age=0;p.x=x;p.y=y;p.z=z;
   if(mode==='drip'){
    const w=this.windState||{dirX:0,dirZ:0,strength:0};
    p.vx=nx*0.18+w.dirX*w.strength*0.35+(rand()-.5)*0.08;
    p.vy=-0.35-rand()*0.5;
    p.vz=nz*0.18+w.dirZ*w.strength*0.35+(rand()-.5)*0.08;
    p.life=0.65+rand()*0.35;
    p.scale=1.05+rand()*0.45;
    p.drip=true;
   }else{
    const a=rand()*TAU,spd=0.32+rand()*0.55;
    p.vx=nx*0.42+Math.cos(a)*spd;
    p.vy=0.45+rand()*0.7;
    p.vz=nz*0.42+Math.sin(a)*spd;
    p.life=0.26+rand()*0.18;
    p.scale=0.62+rand()*0.48;
    p.drip=false;
   }
   spawned++;if(spawned>=count)break;
  }
 }
 nudgeFloraAt(x,z,strength=0.6){
  for(const p of this.pads){
   const d=Math.hypot(p.x-x,p.z-z);
   if(d<1.35){
    const w=(1-d/1.35)*strength;
    p.bobVel-=w*0.24;
    const dx=p.x-x,dz=p.z-z,inv=d>1e-3?1/d:0;
    p.tiltVx+=dz*inv*w*1.6;p.tiltVz-=dx*inv*w*1.6;
   }
  }
  for(const fl of this.flowers){
   const d=Math.hypot(fl.x-x,fl.z-z);
   if(d<1.35){
    const w=(1-d/1.35)*strength;
    fl.bobVel-=w*0.22;
    const dx=fl.x-x,dz=fl.z-z,inv=d>1e-3?1/d:0;
    fl.tiltVx+=dz*inv*w*1.3;fl.tiltVz-=dx*inv*w*1.3;
   }
  }
 }
 nudgeCattails(x,z,strength=0.8){
  for(const c of this.cattails){
   const d=Math.hypot(c.x-x,c.z-z);
   if(d<1.65){
    const w=(1-d/1.65)*strength;
    const dx=c.x-x,dz=c.z-z,inv=d>1e-3?1/d:0;
    c.velX+=dx*inv*w*2.6;c.velZ+=dz*inv*w*2.6;
   }
  }
 }
 touchFish(id){
  const o=this.fishes.get(id);if(!o)return;
  const f=o.fishRef;const fx=f?f.x:o.group.position.x,fz=f?f.z:o.group.position.z;
  o.excite=1.0;o.dartTimer=1.15;o.pitch=0.14;
  if(f){
   const rr=rAt(fx,fz);
   o.dartAngle=rr>0.65?Math.atan2(-fz,-fx):f.heading+(rand()<.5?1:-1)*(1.05+rand()*0.85);
   o.curious=null;
  }
  this.spawnRipple(fx,fz,{maxScale:1.95,speed:1.45,opacity:0.65,waveAmp:0.022});
  this.spawnRipple(fx,fz,{maxScale:1.15,speed:1.1,opacity:0.45,waveAmp:0});
  this.spawnSplash(fx,fz,9,0.95);
  for(const [otherId,oo] of this.fishes){
   if(otherId===id||!oo.fishRef)continue;
   const d=Math.hypot(oo.fishRef.x-fx,oo.fishRef.z-fz);
   if(d<0.95){
    oo.excite=Math.max(oo.excite,0.65);oo.dartTimer=Math.max(oo.dartTimer,0.75);
    oo.dartAngle=Math.atan2(oo.fishRef.z-fz,oo.fishRef.x-fx);
   }
  }
  this.onPondEvent?.('fish-touch',{id,x:fx,z:fz});
 }
 touchWater(x,z,strong=true){
  if(strong){
   this.spawnRipple(x,z,{maxScale:2.15,speed:1.35,opacity:0.68,waveAmp:0.026});
   setTimeout(()=>this.spawnRipple(x,z,{maxScale:1.35,speed:1.15,opacity:0.42,waveAmp:0}),120);
   this.spawnSplash(x,z,10,1.0);
  }else{
   this.spawnRipple(x,z,{maxScale:1.05,speed:1.15,opacity:0.36,waveAmp:0.008});
   this.spawnSplash(x,z,2,0.45);
  }
  for(const o of this.fishes.values()){
   const f=o.fishRef;if(!f)continue;
   const react=computeFishInteraction({x:f.x,z:f.z},{x,z},f.hunger);
   if(!react)continue;
   if(react.kind==='startle'){
    o.excite=Math.max(o.excite,strong?react.excite:react.excite*0.5);
    o.dartTimer=Math.max(o.dartTimer,strong?react.duration:0.45);
    o.dartAngle=react.angle;o.curious=null;
   }else if(react.kind==='curious'&&strong){
    o.curious={x,z,timer:react.duration};
    o.excite=Math.max(o.excite,react.excite);
   }
  }
  this.onPondEvent?.(strong?'water':'water-skim',{x,z});
 }
 touchGrass(x,z,strong=true){
  this.touchSpring.x=x;this.touchSpring.z=z;
  this.touchSpring.radius=strong?1.45:0.95;
  this.touchSpring.strength=strong?1.05:0.45;
  this.touchSpring.vel=strong?2.4:0.8;
  this.nudgeCattails(x,z,strong?1.05:0.45);
  const pos=this.motes.geometry.attributes.position.array;
  for(let i=0;i<this.moteVel.length;i++){
   const dx=pos[i*3]-x,dz=pos[i*3+2]-z,d=Math.hypot(dx,dz);
   if(d<2.4&&d>1e-3){
    const push=(1-d/2.4)*(strong?1.1:0.45);
    this.moteVel[i].vx+=dx/d*push;
    this.moteVel[i].vz+=dz/d*push;
   }
  }
  this.onPondEvent?.(strong?'grass':'grass-brush',{x,z});
 }
 touchLily(index,isFlower=false,strong=true){
  const list=isFlower?this.flowers:this.pads;
  const item=list[index];if(!item)return;
  item.bobVel-=strong?0.42:0.18;
  const a=rand()*TAU;
  item.tiltVx+=Math.cos(a)*(strong?2.2:0.95);
  item.tiltVz+=Math.sin(a)*(strong?2.2:0.95);
  this.spawnRipple(item.x,item.z,{maxScale:strong?1.35:0.85,speed:1.15,opacity:strong?0.52:0.32,waveAmp:strong?0.015:0.005});
  if(strong)this.spawnSplash(item.x,item.z,5,0.62);
  this.onPondEvent?.('leaf',{x:item.x,z:item.z,strong});
 }
 spawnFishEntry(x,z){
  this.spawnRipple(x,z,{maxScale:1.9,speed:1.4,opacity:0.65,waveAmp:0.022});
  this.spawnSplash(x,z,8,0.85);
 }
 addFood(p=null){const center=p||new T.Vector3((rand()-.5)*1.5,0,(rand()-.5)*1.2);for(let i=0;i<46;i++){let mesh=new T.Mesh(this.foodGeo,this.foodMat);mesh.position.set(center.x+(rand()-.5)*.7,.025,center.z+(rand()-.5)*.7);this.scene.add(mesh);this.food.push({mesh,life:14+rand()*8,air:null})}while(this.food.length>110)this.scene.remove(this.food.shift().mesh);this.spawnRipple(center.x,center.z,{maxScale:1.65,speed:1.25,opacity:0.55,waveAmp:0.016});setTimeout(()=>this.spawnRipple(center.x+(rand()-.5)*.35,center.z+(rand()-.5)*.35,{maxScale:1.15,speed:1.1,opacity:0.38,waveAmp:0.008}),140);this.spawnSplash(center.x,center.z,5,0.55)}
 requestFeed(point=null,onDeliver=null){
  let tx=point?point.x:(rand()-.5)*1.8,tz=point?point.z:(rand()-.5)*1.2;
  const rr=rAt(tx,tz);
  if(rr>0.76){const sc=0.76/rr;tx*=sc;tz*=sc}
  const target={x:tx,z:tz};
  if(this.caretaker&&!this.caretaker.failed){
   this.caretaker.requestFeed(target,onDeliver);
   return 'caretaker';
  }
  this.addFood(new T.Vector3(tx,0,tz));
  onDeliver?.(target);
  return 'instant';
 }
 spawnThrownFood(fromPos,targetPos,onDeliver=null){
  const g=9.8,count=44;
  let impactFired=false;
  let impactCount=0;
  const fireImpact=()=>{
   if(impactFired)return;
   impactFired=true;
   this.spawnRipple(targetPos.x,targetPos.z,{maxScale:1.65,speed:1.25,opacity:0.55,waveAmp:0.016});
   this.spawnSplash(targetPos.x,targetPos.z,6,0.58);
   onDeliver?.(targetPos);
  };
  for(let i=0;i<count;i++){
   const mesh=new T.Mesh(this.foodGeo,this.foodMat);
   mesh.position.copy(fromPos);
   mesh.visible=false;
   const landX=targetPos.x+(rand()-.5)*0.88;
   const landZ=targetPos.z+(rand()-.5)*0.88;
   const lr=rAt(landX,landZ);
   const fx=lr>0.85?landX*(0.85/lr):landX;
   const fz=lr>0.85?landZ*(0.85/lr):landZ;
   const Tflight=0.55+rand()*0.25;
   const vx=(fx-fromPos.x)/Tflight;
   const vz=(fz-fromPos.z)/Tflight;
   const vy=(0.02-fromPos.y+0.5*g*Tflight*Tflight)/Tflight;
   const delay=rand()*0.30;
   this.scene.add(mesh);
   this.food.push({
    mesh,
    life:14+rand()*8,
    air:{delay,vx,vy,vz,landed:false,onHit:lx=>{
     if(!impactFired)fireImpact();
     else if(impactCount<5){impactCount++;this.spawnRipple(lx.x,lx.z,{maxScale:0.75+rand()*0.4,speed:1.15,opacity:0.36,waveAmp:0.007})}
    }}
   });
  }
  while(this.food.length>120)this.scene.remove(this.food.shift().mesh);
 }
 sync(s){const ids=new Set(s.fish.map(f=>f.id));for(const [id,o] of this.fishes)if(!ids.has(id)){this.scene.remove(o.group);o.group.traverse(x=>{if(x.userData.base)x.geometry.dispose();if(x.isMesh&&x.material.vertexColors)x.material.dispose()});this.fishes.delete(id)}
 for(const f of s.fish){let o=this.fishes.get(f.id),low=lengthOf(f)<12;if(o&&o.low!==low){this.scene.remove(o.group);o.group.traverse(x=>{if(x.userData.base)x.geometry.dispose();if(x.isMesh&&x.material.vertexColors)x.material.dispose()});this.fishes.delete(f.id);o=null}if(!o){let group=buildFish(f,{low});group.position.set(f.x,f.depth,f.z);group.rotation.y=-f.heading;this.scene.add(group);o={group,fishRef:f,low,phase:rand()*TAU,swimPhase:rand()*TAU,turn:(rand()-.5)*.4,speed:.24+rand()*.19,excite:0,dartTimer:0,dartAngle:f.heading,curious:null,hover:0,roll:0,pitch:0};this.fishes.set(f.id,o)}o.fishRef=f;let size=Math.max(.038,lengthOf(f)/100)/1.40;o.group.scale.setScalar(size)}
 const es=new Set(s.eggs.map(e=>e.id));for(const [id,m] of this.eggs)if(!es.has(id)){this.scene.remove(m);this.eggs.delete(id)}for(const e of s.eggs)if(!this.eggs.has(e.id)){let g=new T.Group();for(let n=0;n<e.count;n++){let m=new T.Mesh(this.eggGeo,this.eggMat);m.position.set((rand()-.5)*.15,0,(rand()-.5)*.13);g.add(m)}g.position.set(e.x,-.59,e.z);this.scene.add(g);this.eggs.set(e.id,g)}
 }
 frame(s,dt,time){
 const paused=!!s.settings.paused;
 const targetW=resolveWeatherState(s.settings.weather||'auto',time);
 const wLerp=dt===0?1:1-Math.exp(-dt*1.6);
 for(const k of ['rain','windScale','gustBoost','windTone','clouds','sunGlow','fogBoost','birds','crickets','frogs','thunder','lightning']){
  this.weatherState[k]+=(targetW[k]-this.weatherState[k])*wLerp;
 }
 this.weatherState.id=targetW.id;this.weatherState.label=targetW.label;this.weatherState.isAuto=targetW.isAuto;
 // Storm lightning: bolt strikes emit thunderclap; sky sheet flashes remain silent.
 const isStorm=this.weatherState.lightning>0.35;
 if(isStorm&&!this.wasStorm){this.lightningTimer=2.0;this.stormFirstStrike=true}
 this.wasStorm=isStorm;
 if(isStorm&&!paused){
  this.lightningTimer-=dt;
  if(this.lightningTimer<=0){
   const withBolt=this.stormFirstStrike||Math.random()<0.72;
   this.stormFirstStrike=false;
   this.triggerLightning(withBolt);
   this.lightningTimer=6+rand()*7;
  }
 }else if(!isStorm){this.lightningTimer=Math.min(this.lightningTimer,2.0)}
 if(this.lightningSecondTimer>0){
  this.lightningSecondTimer-=dt;
  if(this.lightningSecondTimer<=0){
   this.lightningFlash=0.78;
   if(this.boltHasLine){this.lightningBoltLife=0.2;this.boltCoreMat.opacity=0.95;this.boltGlowMat.opacity=0.6;this.lightningGroup.visible=true}
  }
 }
 if(this.lightningFlash>0)this.lightningFlash=Math.max(0,this.lightningFlash-dt*4.6);
 if(this.lightningBoltLife>0){
  this.lightningBoltLife-=dt;
  const fade=Math.max(0,this.lightningBoltLife/0.38);
  this.boltCoreMat.opacity=Math.min(1,fade*1.35);
  this.boltGlowMat.opacity=Math.min(0.7,fade*0.92);
  if(this.lightningBoltLife<=0)this.lightningGroup.visible=false;
 }
 const bl=this.baseLight;
 if(bl){
  const clouds=clamp(this.weatherState.clouds,0,1);
  const glow=clamp(this.weatherState.sunGlow,0,1)*(bl.night?0:bl.evening?0.65:1);
  const flash=this.lightningFlash;
  this.sunFactor.value=glow;
  this.sun.intensity=bl.sunInt*(1-clouds*0.64)+flash*3.2;
  this.hemi.intensity=bl.hemiInt*(1-clouds*0.18)+flash*2.1;
  this.scene.environmentIntensity=bl.envInt*(1-clouds*0.3)+flash*0.6;
  this.renderer.toneMappingExposure=bl.exposure-clouds*0.1+flash*0.2;
  this.tmpColorA.set(bl.bgHex);this.tmpColorB.set(bl.night?'#1c2b36':'#4b5d61');
  this.scene.background.copy(this.tmpColorA).lerp(this.tmpColorB,clouds*0.82);
  if(flash>0.01)this.scene.background.lerp(this.tmpFlashColor,flash*0.58);
  this.tmpColorA.set(bl.fogHex);this.tmpColorB.set(bl.night?'#1f303c':'#5a6b6e');
  this.scene.fog.color.copy(this.tmpColorA).lerp(this.tmpColorB,clouds*0.85);
  if(flash>0.01)this.scene.fog.color.lerp(this.tmpFlashColor,flash*0.48);
  this.scene.fog.density=(bl.fogBase??0.02)+this.weatherState.fogBoost;
  if(this.moteMat)this.moteMat.opacity=bl.moteOpacity*Math.max(0,1-this.weatherState.rain*1.4);
  if(this.sunGroup){
   this.sunGroup.visible=glow>0.02;
   this.sunGlowMat.opacity=glow*0.48;
   const shimmer=0.88+0.12*Math.sin(time*0.7);
   for(let i=0;i<this.sunBeamMats.length;i++)this.sunBeamMats[i].opacity=glow*0.12*shimmer*(0.85+0.15*Math.sin(time*0.45+i*2.1));
  }
 }
 const wState=computeWindState(time,this.weatherState);
 this.windState=wState;
 this.rainAgitation.value=clamp(this.weatherState.rain,0,1);
 this.windUniforms.uWindTime.value=time;
 this.windUniforms.uWindStrength.value=wState.strength;
 this.windUniforms.uWindDir.value.set(wState.dirX,wState.dirZ);
 this.waterUniforms.uWaterTime.value=time;
 stepTouchSpring(this.touchSpring,dt);
 this.windUniforms.uTouchPos.value.set(this.touchSpring.x,this.touchSpring.z);
 this.windUniforms.uTouchStrength.value=Math.max(0,this.touchSpring.strength);
 this.windUniforms.uTouchRadius.value=this.touchSpring.radius;
 for(const imp of this.waterImpulses){if(imp.z>=0){imp.z+=dt;if(imp.z>3.6)imp.z=-10}}
 this.caustics.value=time;
 const wFlow=.65+wState.strength*.75;
 this.waterNormal.offset.set(time*.013*wState.dirX*wFlow,time*.011*wState.dirZ*wFlow);
 // Update lily pads and lotus flowers with wave bob + spring reaction.
 const stepFloating=(item,isFlower)=>{
  const k=18,damp=5.0;
  item.bobVel+=(-k*item.bob-damp*item.bobVel)*dt;item.bob+=item.bobVel*dt;
  item.tiltVx+=(-22*item.tiltX-5.2*item.tiltVx)*dt;item.tiltX+=item.tiltVx*dt;
  item.tiltVz+=(-22*item.tiltZ-5.2*item.tiltVz)*dt;item.tiltZ+=item.tiltVz*dt;
  const wave=Math.sin(time*1.7+item.x*.9+item.phase)*.007*(.6+wState.strength*.7);
  const obj=isFlower?item.group:item.mesh;
  obj.position.y=item.baseY+wave+item.bob;
  obj.rotation.x=item.tiltX+Math.sin(time*1.1+item.phase)*.022*wState.strength;
  obj.rotation.z=item.tiltZ+Math.cos(time*1.3+item.phase)*.022*wState.strength;
 };
 for(const pad of this.pads)stepFloating(pad,false);
 for(const fl of this.flowers)stepFloating(fl,true);
 // Update swaying cattails.
 for(const c of this.cattails){
  const sway=Math.sin(time*1.85+c.phase+c.x*.6)*.065*wState.strength;
  const targetX=wState.dirZ*sway;
  const targetZ=-wState.dirX*sway;
  c.velX+=(-16*(c.bendX-targetX)-4.2*c.velX)*dt;c.bendX+=c.velX*dt;
  c.velZ+=(-16*(c.bendZ-targetZ)-4.2*c.velZ)*dt;c.bendZ+=c.velZ*dt;
  c.group.rotation.x=c.bendZ;
  c.group.rotation.z=-c.bendX;
 }
 // Update pooled ripple rings.
 for(const r of this.ripples){
  if(!r.active)continue;
  r.age+=dt;
  const t=r.age/r.life;
  if(t>=1){r.active=false;r.mesh.visible=false;continue}
  r.mesh.scale.setScalar(0.35+r.maxScale*t);
  r.mesh.material.opacity=r.opacity*(1-t)*(1-t);
 }
 // Update pooled 3D water splash droplets.
 let dropChanged=false;
 for(let i=0;i<this.droplets.length;i++){
  const d=this.droplets[i];
  if(!d.active)continue;
  dropChanged=true;
  d.vy-=8.8*dt;d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt;
  if(d.y<=0.008){
   d.active=false;
   if(d.rippleOnHit&&rAt(d.x,d.z)<0.95)this.spawnRipple(d.x,d.z,{maxScale:0.7,speed:1.1,opacity:0.32,waveAmp:0.005});
   this.dropDummy.scale.setScalar(0);
  }else{
   this.dropDummy.position.set(d.x,d.y,d.z);
   this.dropDummy.scale.setScalar(d.scale);
  }
  this.dropDummy.updateMatrix();
  this.dropletsMesh.setMatrixAt(i,this.dropDummy.matrix);
 }
 if(dropChanged)this.dropletsMesh.instanceMatrix.needsUpdate=true;
 // Update aerator rising bubbles.
 const aerOn=!!s.settings.aerator&&!paused;
 for(let i=0;i<this.bubbles.length;i++){
  const b=this.bubbles[i];
  if(aerOn){
   b.y+=b.speed*dt;
   const wob=Math.sin(time*4.5+b.phase)*.045;
   if(b.y>=0.005){
    if(Math.random()<.16)this.spawnRipple(b.x+wob,b.z,{maxScale:0.62,speed:1.05,opacity:0.28,waveAmp:0.004});
    b.y=-.76;b.x=1.85+(rand()-.5)*.28;b.z=-.65+(rand()-.5)*.28;
   }
   this.dropDummy.position.set(b.x+wob,b.y,b.z+Math.cos(time*3.8+b.phase)*.035);
   this.dropDummy.scale.setScalar(b.size*(0.65+(b.y+.76)*0.7));
  }else{
   this.dropDummy.scale.setScalar(0);
  }
  this.dropDummy.updateMatrix();
  this.bubblesMesh.setMatrixAt(i,this.dropDummy.matrix);
 }
 this.bubblesMesh.instanceMatrix.needsUpdate=true;
 // Filter return gentle ripples.
 if(s.settings.filter&&!paused){
  this.filterRippleTimer-=dt;
  if(this.filterRippleTimer<=0){
   this.filterRippleTimer=0.75+rand()*0.55;
   this.spawnRipple(-3.25+(rand()-.5)*.22,-0.55+(rand()-.5)*.22,{maxScale:1.15,speed:0.95,opacity:0.32,waveAmp:0.008});
  }
 }
 // Atmospheric wind particles (pollen / fireflies).
 const mPos=this.motes.geometry.attributes.position;
 for(let i=0;i<this.moteVel.length;i++){
  const mv=this.moteVel[i];
  mv.vx*=Math.exp(-2.2*dt);mv.vz*=Math.exp(-2.2*dt);
  let x=mPos.array[i*3]+(wState.dirX*wState.strength*mv.speed+mv.vx)*dt;
  let y=mPos.array[i*3+1]+Math.sin(time*1.3+mv.phase)*0.12*dt;
  let z=mPos.array[i*3+2]+(wState.dirZ*wState.strength*mv.speed+mv.vz)*dt;
  if(x>7.5)x=-7.5;if(x<-7.5)x=7.5;
  if(z>5.5)z=-5.5;if(z<-5.5)z=5.5;
  y=clamp(y,0.22,2.45);
  mPos.array[i*3]=x;mPos.array[i*3+1]=y;mPos.array[i*3+2]=z;
 }
 mPos.needsUpdate=true;
 // Update visiting pond wildlife & Lin caretaker BEFORE rain so rain occlusion uses exact frame pose.
 const isNightNow=!!this.baseLight?.night;
 const isBedtimeNow=isLinBedtime(s.settings?.lighting,s.simTime);
 this.wildlife?.update(dt,time,this.weatherState,isNightNow,paused);
 this.caretaker?.update(dt,time,this.weatherState,isNightNow,paused,isBedtimeNow);
 if(this.gazeboUmbrella)this.gazeboUmbrella.visible=!this.caretaker?.hasUmbrella;
 const carColliders=this.caretaker?.getRainColliders?.()||{umbrella:{active:false},body:{active:false}};
 const rainColliders={gazeboRoof:this.gazeboRoofNav,umbrella:carColliders.umbrella,body:carColliders.body};
 // Intensity-scaled 3D falling rain streaks covering pond + full outer garden with solid occlusion.
 const rp=computeRainParams(this.weatherState.rain,wState.strength);
 if(rp.count>0){
  this.rainMesh.visible=true;
  this.rainMat.opacity=rp.opacity;
  const rAttr=this.rainMesh.geometry.attributes.position;
  const rArr=rAttr.array;
  const dxS=wState.dirX*rp.slant;
  const dzS=wState.dirZ*rp.slant;
  const cx=clamp(this.controls.target.x,-5,5);
  const cz=clamp(this.controls.target.z,-5,5);
  for(let i=0;i<this.rainDrops.length;i++){
   const dr=this.rainDrops[i];
   const o=i*6;
   if(i>=rp.count){
    rArr[o]=rArr[o+1]=rArr[o+2]=rArr[o+3]=rArr[o+4]=rArr[o+5]=0;
    continue;
   }
   const halfX=dr.inner?8.5:19;
   const halfZ=dr.inner?7:17;
   const minX=cx-halfX,maxX=cx+halfX;
   const minZ=cz-halfZ,maxZ=cz+halfZ;
   const topMin=dr.inner?9.5:11.0;
   const dropSpd=rp.speed*dr.speed;
   const dropLen=rp.length*dr.len;
   if(!paused){
    const prevY=dr.y;
    dr.x+=wState.dirX*wState.strength*1.35*dt;
    dr.y-=dropSpd*dt;
    dr.z+=wState.dirZ*wState.strength*1.35*dt;
    const hit=checkRainDropCollision(dr.x,dr.y,dr.z,prevY,rainColliders);
    if(hit){
     if(hit.surfaceHit){
      if(hit.hit==='umbrella'){
       this.spawnRainImpact(hit.x,hit.y,hit.z,{nx:hit.nx,nz:hit.nz,mode:'bounce',count:2});
       if(rand()<0.35)this.spawnRainImpact(carColliders.umbrella.x+hit.nx*0.61,carColliders.umbrella.rimY,carColliders.umbrella.z+hit.nz*0.61,{nx:hit.nx,nz:hit.nz,mode:'drip',count:1});
      }else if(hit.hit==='body'){
       this.spawnRainImpact(hit.x,hit.y,hit.z,{nx:hit.nx,nz:hit.nz,mode:'bounce',count:1});
      }else if(hit.hit==='gazebo'&&rand()<0.22){
       this.spawnRainImpact(hit.x,hit.y,hit.z,{mode:rand()<0.5?'drip':'bounce',count:1});
      }
     }
     dr.x=cx+(rand()-.5)*halfX*2;dr.y=topMin+rand()*2.5;dr.z=cz+(rand()-.5)*halfZ*2;
    }else if(dr.y<=0.01){
     if(rAt(dr.x,dr.z)<0.92&&Math.random()<rp.rippleProb){
      this.spawnRipple(dr.x,dr.z,{maxScale:0.42+this.weatherState.rain*0.58,speed:1.1+rand()*0.4,opacity:0.24+this.weatherState.rain*0.28,waveAmp:0.004+this.weatherState.rain*0.008});
      if(Math.random()<rp.splashProb)this.spawnSplash(dr.x,dr.z,1,0.35+this.weatherState.rain*0.25);
     }
     dr.x=cx+(rand()-.5)*halfX*2;dr.y=topMin+rand()*2.5;dr.z=cz+(rand()-.5)*halfZ*2;
    }
    if(dr.x>maxX)dr.x=minX+(dr.x-maxX);else if(dr.x<minX)dr.x=maxX-(minX-dr.x);
    if(dr.z>maxZ)dr.z=minZ+(dr.z-maxZ);else if(dr.z<minZ)dr.z=maxZ-(minZ-dr.z);
   }
   const tipX=dr.x+dxS*dropLen*2,tipY=dr.y+dropLen,tipZ=dr.z+dzS*dropLen*2;
   const occludedNow=checkRainDropCollision(dr.x,dr.y,dr.z,tipY,rainColliders);
   if(occludedNow){
    rArr[o]=rArr[o+1]=rArr[o+2]=rArr[o+3]=rArr[o+4]=rArr[o+5]=0;
   }else{
    rArr[o]=dr.x;rArr[o+1]=dr.y;rArr[o+2]=dr.z;
    rArr[o+3]=tipX;rArr[o+4]=tipY;rArr[o+5]=tipZ;
   }
  }
  rAttr.needsUpdate=true;
  if(!paused){
   if(carColliders.umbrella?.active){
    this.umbrellaSplashAccum+=dt*(16+this.weatherState.rain*42);
    while(this.umbrellaSplashAccum>=1){
     this.umbrellaSplashAccum-=1;
     const u=carColliders.umbrella;
     const a=rand()*TAU;
     if(rand()<0.34){
      this.spawnRainImpact(u.x+Math.cos(a)*0.61,u.rimY,u.z+Math.sin(a)*0.61,{nx:Math.cos(a),nz:Math.sin(a),mode:'drip',count:1});
     }else{
      const rr=Math.sqrt(rand())*0.56;
      const domeY=u.rimY+Math.sqrt(Math.max(0,1-(rr*rr)/(u.r*u.r)))*(u.apexY-u.rimY);
      this.spawnRainImpact(u.x+Math.cos(a)*rr,domeY,u.z+Math.sin(a)*rr,{nx:Math.cos(a)*0.5,nz:Math.sin(a)*0.5,mode:'bounce',count:1});
     }
    }
   }else if(carColliders.body?.active){
    this.bodySplashAccum+=dt*(8+this.weatherState.rain*22);
    while(this.bodySplashAccum>=1){
     this.bodySplashAccum-=1;
     const b=carColliders.body;
     const a=rand()*TAU,rr=rand()*0.24;
     this.spawnRainImpact(b.x+Math.cos(a)*rr,b.topY-rand()*0.22,b.z+Math.sin(a)*rr,{nx:Math.cos(a)*0.6,nz:Math.sin(a)*0.6,mode:'bounce',count:1});
    }
   }
  }
 }else{
  this.rainMesh.visible=false;
  this.umbrellaSplashAccum=0;this.bodySplashAccum=0;
 }
 // Step pooled raindrop impact splash & drip beads.
 if(this.rainImpacts){
  let impDirty=false;
  for(let i=0;i<this.rainImpacts.length;i++){
   const p=this.rainImpacts[i];
   if(!p.active)continue;
   impDirty=true;
   if(!paused){
    p.age+=dt;
    p.vy-=(p.drip?6.8:7.8)*dt;
    p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
   }
   if(p.age>=p.life||p.y<=0.01){
    p.active=false;
    this.rainImpactDummy.scale.setScalar(0);
   }else{
    const fade=p.drip?1:(1-p.age/p.life);
    this.rainImpactDummy.position.set(p.x,p.y,p.z);
    this.rainImpactDummy.scale.setScalar(p.scale*(0.45+fade*0.65));
   }
   this.rainImpactDummy.updateMatrix();
   this.rainImpactMesh.setMatrixAt(i,this.rainImpactDummy.matrix);
  }
  if(impDirty)this.rainImpactMesh.instanceMatrix.needsUpdate=true;
 }
 // Fish swimming and touch reactions.
 for(const f of s.fish){
  let o=this.fishes.get(f.id);if(!o)continue;
  o.excite=Math.max(0,o.excite-dt*0.72);
  o.hover=Math.max(0,o.hover-dt*1.8);
  o.pitch+=(0-o.pitch)*dt*3.5;
  const activeEx=Math.max(o.excite,o.hover*0.55);
  let sp=o.speed*(f.health/100*.6+.4);
  if(!paused){
   let target=null;
   if(this.food.length&&f.hunger>5){let closest=1.8;for(const pellet of this.food){if(pellet.air&&!pellet.air.landed)continue;let d=Math.hypot(f.x-pellet.mesh.position.x,f.z-pellet.mesh.position.z);if(d<closest){target=pellet.mesh.position;closest=d}}}
   let rr=rAt(f.x,f.z),wish=f.heading+Math.sin(time*.45+o.phase)*dt*.43+o.turn*dt;
   if(rr>.81)wish=Math.atan2(-f.z,-f.x);
   if(target)wish=Math.atan2(target.z-f.z,target.x-f.x);
   if(o.dartTimer>0){o.dartTimer=Math.max(0,o.dartTimer-dt);wish=rr>.78?Math.atan2(-f.z,-f.x):o.dartAngle}
   else if(o.curious){o.curious.timer-=dt;const dc=Math.hypot(o.curious.x-f.x,o.curious.z-f.z);if(o.curious.timer<=0||dc<0.45)o.curious=null;else if(!target)wish=Math.atan2(o.curious.z-f.z,o.curious.x-f.x)}
   let turnRate=o.dartTimer>0?4.6:1.65;
   let delta=Math.atan2(Math.sin(wish-f.heading),Math.cos(wish-f.heading));f.heading+=clamp(delta,-dt*turnRate,dt*turnRate);
   sp=o.speed*(target?1.65:1)*(o.dartTimer>0?2.6:1+o.excite*0.5)*(f.health/100*.6+.4);
   f.x+=Math.cos(f.heading)*sp*dt;f.z+=Math.sin(f.heading)*sp*dt;
   if(rAt(f.x,f.z)>.92){f.x*=.995;f.z*=.995}
   let targetDepth=target?-.085:o.dartTimer>0?-.11:-.25+Math.sin(time*.42+o.phase)*.11;
   f.depth+=(targetDepth-f.depth)*dt*(o.dartTimer>0?1.8:.5);
   o.roll+=(clamp(delta*0.35,-0.28,0.28)-o.roll)*dt*4.5;
   o.swimPhase+=dt*(5.1+activeEx*7.5);
   o.group.position.set(f.x,f.depth,f.z);
   o.group.rotation.set(o.roll+Math.sin(time*2+o.phase)*.025,-f.heading,o.pitch);
  }else if(activeEx>0.01){
   o.swimPhase+=dt*(4.5+activeEx*6.5);
   o.group.rotation.z=o.pitch*0.5;
  }
  deformFish(o.group,o.swimPhase,sp,o.phase,activeEx,true);
 }
 for(let i=this.food.length-1;i>=0;i--){
  let o=this.food[i];
  if(o.air&&!o.air.landed){
   if(!paused){
    if(o.air.delay>0){o.air.delay-=dt;continue}
    o.mesh.visible=true;
    o.air.vy-=9.8*dt;
    o.mesh.position.x+=o.air.vx*dt;
    o.mesh.position.y+=o.air.vy*dt;
    o.mesh.position.z+=o.air.vz*dt;
    if(o.mesh.position.y<=0.02){
     o.mesh.position.y=0.02;
     o.air.landed=true;
     o.air.onHit?.(o.mesh.position);
     o.air=null;
    }
   }
   continue;
  }
  if(!paused)o.life-=dt;
  o.mesh.position.y=.02+Math.sin(time*2+i)*.008;
  let eaten=!paused&&s.fish.some(f=>Math.hypot(f.x-o.mesh.position.x,f.z-o.mesh.position.z)<.11);
  if(o.life<0||eaten){if(eaten){this.spawnRipple(o.mesh.position.x,o.mesh.position.z,{maxScale:0.95,speed:1.25,opacity:0.48,waveAmp:0.012});this.onPondEvent?.('bite',{x:o.mesh.position.x,z:o.mesh.position.z})}this.scene.remove(o.mesh);this.food.splice(i,1)}
 }
 const selected=this.fishes.get(this.selected),selectedInfo=selected?null:this.getSelectionInfo(this.selected),markerPos=selected?.group.position||selectedInfo?.position;this.marker.visible=!!markerPos;if(markerPos){this.marker.position.set(markerPos.x,selected?0.049:markerPos.y,markerPos.z);this.marker.scale.setScalar(selected?Math.max(.6,selected.group.scale.x*2.7):selectedInfo?.category==='Bebatuan'?1.0:.68);if(this.mode==='follow'&&selected){let target=selected.group.position;let diff=target.clone().sub(this.controls.target).multiplyScalar(.04);this.controls.target.add(diff);this.camera.position.add(diff)}}
 if(this.mode&&this.mode.startsWith('lin-'))this.applyLinCamera(dt,time,false);
 this.controls.update();this.renderer.autoClear=false;this.renderer.clear();this.renderer.render(this.scene,this.camera);if(this.#hud){this.renderer.clearDepth();this.renderer.render(this.#hud.scene,this.#hud.camera)}
 }
}
