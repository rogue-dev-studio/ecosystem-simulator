import * as T from '../vendor/three.module.js';
import { seeded, SPECIES, lengthOf } from './sim.js';
const TAU=Math.PI*2;
const lerp=(a,b,t)=>a+(b-a)*t;
export function meshGeo(p,ind,uv,colors){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ind);if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));if(colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingSphere();return g}
const profiles={
 koi:[[-.56,0,0],[-.50,.029,.024],[-.40,.068,.038],[-.25,.123,.071],[-.05,.164,.108],[.14,.165,.117],[.28,.127,.103],[.40,.087,.076],[.49,.055,.053],[.54,0,0]],
 goldfish:[[-.49,0,0],[-.43,.037,.031],[-.33,.096,.058],[-.19,.185,.111],[.01,.225,.145],[.18,.206,.139],[.34,.139,.103],[.44,.079,.072],[.50,0,0]],
 shubunkin:[[-.54,0,0],[-.49,.026,.023],[-.38,.065,.039],[-.19,.138,.087],[.01,.173,.108],[.20,.164,.108],[.35,.106,.082],[.46,.067,.059],[.53,0,0]],
 carp:[[-.56,0,0],[-.5,.031,.027],[-.38,.085,.045],[-.20,.159,.091],[.03,.19,.133],[.23,.178,.129],[.38,.11,.093],[.48,.066,.064],[.54,0,0]]
};
function interp(prof,x,k){let i=0;while(i<prof.length-2&&x>prof[i+1][0])i++;let a=prof[i],b=prof[i+1],t=(x-a[0])/(b[0]-a[0]),prev=prof[Math.max(0,i-1)],next=prof[Math.min(prof.length-1,i+2)],d=(b[0]-a[0]),m1=(b[k]-prev[k])/(b[0]-prev[0])*d,m2=(next[k]-a[k])/(next[0]-a[0])*d;return Math.max(0,(2*t**3-3*t**2+1)*a[k]+(t**3-2*t**2+t)*m1+(-2*t**3+3*t**2)*b[k]+(t**3-t**2)*m2)}
export function bodyGeometry(f,{low=false}={}){const pr=profiles[f.species]||profiles.koi,seg=low?20:40,rad=low?16:32,p=[],uv=[],c=[],ind=[],r=seeded(f.genes.seed),patches=Array.from({length:8},(_,i)=>({x:-.48+r()*.95,t:r()*TAU,rx:.09+r()*.17,rt:.45+r()*.8,accent:i%3===0})),base=new T.Color(f.genes.base),patch=new T.Color(f.genes.patch),accent=new T.Color(f.genes.accent);
 function color(x,t){let col=base.clone(),dorsal=(Math.cos(t)+1)/2;if(f.genes.pattern.trim()!=='solid')for(const a of patches){let dtheta=Math.atan2(Math.sin(t-a.t),Math.cos(t-a.t)),d=((x-a.x)/a.rx)**2+(dtheta/a.rt)**2;const wig=.12*Math.sin(x*39+t*13)+.08*Math.cos(x*54-t*9);const w=T.MathUtils.smoothstep(1-d+wig,-.14,.16);if(w>0)col.lerp(a.accent?accent:patch,w)}col.multiplyScalar(lerp(.82,1.06,dorsal));if(dorsal<.17)col.lerp(new T.Color('#e9d8bc'),(.17-dorsal)*1.35);return col}
 function v(x,t,i){let ry=interp(pr,x,1),rz=interp(pr,x,2),y=ry*Math.cos(t),z=rz*Math.sin(t); // more rounded dorsal, flatter belly
 if(y<0)y*=.86;p.push(x,y,z);uv.push(i,t/TAU);let q=color(x,t);c.push(q.r,q.g,q.b)}
 const start=pr[0][0],end=pr.at(-1)[0];v(start,0,0);
 for(let i=1;i<seg;i++){let x=lerp(start,end,i/seg);for(let j=0;j<=rad;j++)v(x,j/rad*TAU,i/seg)}
 const endId=p.length/3;v(end,0,1);
 for(let j=0;j<rad;j++)ind.push(0,2+j,1+j);
 for(let i=0;i<seg-2;i++)for(let j=0;j<rad;j++){let a=1+i*(rad+1)+j,b=a+rad+1;ind.push(a,a+1,b,b,a+1,b+1)}
 let row=1+(seg-2)*(rad+1);for(let j=0;j<rad;j++)ind.push(row+j,row+j+1,endId);
 const g=meshGeo(p,ind,uv,c);
 // seam vertex normals averaged, so UV seams do not cause lighting discontinuity
 const n=g.attributes.normal;for(let i=0;i<seg-1;i++){let a=1+i*(rad+1),b=a+rad;let v=new T.Vector3().fromBufferAttribute(n,a).add(new T.Vector3().fromBufferAttribute(n,b)).normalize();n.setXYZ(a,v.x,v.y,v.z);n.setXYZ(b,v.x,v.y,v.z)}
 return g
}
// Anatomical fins: radial mesh from root, piecewise spline outer edge; real membrane with rib colour.
export function fanGeometry(root,outline,colA,colB,{ribs=20,rows=8,bow=.012}={}){const curve=new T.CatmullRomCurve3(outline.map(x=>new T.Vector3(...x)),false,'centripetal'),a=new T.Color(colA),b=new T.Color(colB),p=[...root],uv=[.5,0],colors=[a.r,a.g,a.b],ind=[],origin=new T.Vector3(...root);
 for(let i=1;i<=rows;i++){let t=i/rows;for(let j=0;j<=ribs;j++){let u=j/ribs,edge=curve.getPoint(u),q=origin.clone().lerp(edge,t);q.z+=bow*Math.sin(Math.PI*t)*Math.sin(u*Math.PI)*Math.cos(u*TAU*3);p.push(q.x,q.y,q.z);uv.push(u,t);let c=a.clone().lerp(b,t*.78);c.multiplyScalar(.86+.14*Math.pow(Math.abs(Math.sin(u*Math.PI*12)),.5));colors.push(c.r,c.g,c.b)}}
 for(let j=0;j<ribs;j++)ind.push(0,1+j,2+j);for(let i=0;i<rows-1;i++)for(let j=0;j<ribs;j++){let a=1+i*(ribs+1)+j,b=a+ribs+1;ind.push(a,b,a+1,b,b+1,a+1)}return meshGeo(p,ind,uv,colors)
}
let scaleTex=null;
function scaleNormal(){if(scaleTex||typeof document==='undefined')return scaleTex;const dim=256,c=document.createElement('canvas');c.width=c.height=dim;const ctx=c.getContext('2d');ctx.fillStyle='#808080';ctx.fillRect(0,0,dim,dim);for(let y=-1;y<15;y++)for(let x=-1;x<15;x++){let xx=x*22+(y%2)*11,yy=y*18;ctx.beginPath();ctx.ellipse(xx,yy,11,9,0,0,Math.PI);ctx.strokeStyle='#aaa';ctx.lineWidth=1.35;ctx.stroke();ctx.beginPath();ctx.ellipse(xx,yy+1.7,10,8.5,0,0,Math.PI);ctx.strokeStyle='#626262';ctx.lineWidth=.9;ctx.stroke()}// Convert the authored scale relief into a tangent-space normal texture, portable in glTF.
const h=ctx.getImageData(0,0,dim,dim),data=ctx.createImageData(dim,dim),at=(x,y)=>h.data[(((y+dim)%dim)*dim+(x+dim)%dim)*4]/255;
for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){let dx=(at(x+1,y)-at(x-1,y))*1.8,dy=(at(x,y+1)-at(x,y-1))*1.8,n=new T.Vector3(-dx,dy,1).normalize(),i=(y*dim+x)*4;data.data[i]=Math.round((n.x*.5+.5)*255);data.data[i+1]=Math.round((n.y*.5+.5)*255);data.data[i+2]=Math.round((n.z*.5+.5)*255);data.data[i+3]=255}ctx.putImageData(data,0,0);scaleTex=new T.CanvasTexture(c);scaleTex.wrapS=scaleTex.wrapT=T.RepeatWrapping;scaleTex.repeat.set(3.3,1.5);return scaleTex}
const eyeM=new T.MeshPhysicalMaterial({color:'#221b13',roughness:.17,clearcoat:1}),pupilM=new T.MeshPhysicalMaterial({color:'#080b0b',roughness:.08,clearcoat:1}),irisM=new T.MeshStandardMaterial({color:'#8f7450',roughness:.35,metalness:.25}),gillM=new T.MeshStandardMaterial({color:'#675a4a',roughness:.55});
const eyeGeo=new T.SphereGeometry(1,16,12);
function tube(points,r,mat){return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),16,r,6,false),mat)}
export function buildFish(f,{exporting=false,low=false}={}){const group=new T.Group();group.name=SPECIES[f.species].name+' '+f.name;const bodyMat=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.34,metalness:.06,clearcoat:.52,clearcoatRoughness:.24,iridescence:.12,iridescenceIOR:1.34,normalMap:scaleNormal(),normalScale:new T.Vector2(.42,.42),side:T.FrontSide});let body=new T.Mesh(bodyGeometry(f,{low}),bodyMat);body.name='Body';
 if(exporting){const g=body.geometry;g.computeTangents();const ta=g.attributes.tangent,no=g.attributes.normal;for(let i=0;i<ta.count;i++){const n=new T.Vector3().fromBufferAttribute(no,i),t=new T.Vector3(ta.getX(i),ta.getY(i),ta.getZ(i));t.addScaledVector(n,-t.dot(n));if(!Number.isFinite(t.lengthSq())||t.lengthSq()<1e-8){t.set(0,0,1);if(Math.abs(n.z)>.9)t.set(0,1,0);t.addScaledVector(n,-t.dot(n))}t.normalize();ta.setXYZW(i,t.x,t.y,t.z,ta.getW(i)<0?-1:1)}ta.needsUpdate=true}
 group.add(body);
 const fm=new T.MeshPhysicalMaterial({vertexColors:true,side:T.DoubleSide,roughness:.44,metalness:0,clearcoat:.26,iridescence:.1});const pale=new T.Color(f.genes.patch).lerp(new T.Color('#ddd0b6'),.44).getHexString();const primary=f.genes.base,tip='#'+pale;
 const add=(name,root,outline,bow)=>{let o=new T.Mesh(fanGeometry(root,outline,primary,tip,{bow,ribs:low?10:20,rows:low?4:8}),fm);o.name=name;group.add(o);return o};
 let gold=f.species==='goldfish',tail=gold?-.94:-.86;
 add('Caudal fin',[-.48,0,0],[[-.54,.023,0],[tail+.08,.19,0],[tail,.24,0],[tail+.07,.10,.005],[tail+.15,0,0],[tail+.07,-.10,-.005],[tail,-.22,0],[tail+.08,-.17,0],[-.54,-.021,0]],.019);
 add('Dorsal fin',[.06,.15,0],[[.12,.145,0],[.02,.24,0],[-.10,.26,0],[-.25,.155,0],[-.40,.065,0]],.007);
 add('Anal fin',[-.17,-.112,0],[[-.17,-.10,0],[-.22,-.21,.002],[-.36,-.16,0],[-.43,-.06,0]],.007);
 for(const side of [-1,1]){
  add('Pectoral '+side,[.25,-.025,side*.088],[[.26,-.02,side*.087],[.11,-.065,side*.264],[-.065,-.09,side*.25],[-.12,-.048,side*.13],[.12,-.04,side*.1]],.015*side);
  add('Pelvic '+side,[-.09,-.12,side*.045],[[-.12,-.137,side*.06],[-.21,-.19,side*.15],[-.31,-.13,side*.115],[-.27,-.10,side*.04]],.008*side);
  let eye=new T.Mesh(eyeGeo,eyeM);eye.position.set(gold?.34:.38,.034,side*(gold?.085:.075));eye.scale.set(.036,.035,.022);group.add(eye);
  if(low)continue;let iris=new T.Mesh(eyeGeo,irisM);iris.position.copy(eye.position);iris.position.z+=side*.017;iris.scale.set(.025,.024,.012);group.add(iris);
  let pupil=new T.Mesh(eyeGeo,pupilM);pupil.position.copy(iris.position);pupil.position.z+=side*.009;pupil.scale.set(.016,.018,.008);group.add(pupil);
  let gill=tube([[.19,.105,side*.082],[.16,.037,side*.114],[.16,-.055,side*.102],[.22,-.105,side*.061]],.0033,gillM);gill.name='Operculum';group.add(gill);
  if(['koi','carp'].includes(f.species)){let barbel=tube([[.477,-.02,side*.042],[.455,-.041,side*.07],[.42,-.047,side*.084]],.0043,gillM);barbel.name='Barbel';group.add(barbel)}
 }
 if(!low){const mouth=tube([[.511,-.023,-.029],[.526,-.029,0],[.511,-.023,.029]],.0045,gillM);mouth.name='Mouth';group.add(mouth);}
 group.traverse(o=>{if(o.isMesh){o.userData.fishId=f.id;o.castShadow=true;o.receiveShadow=true;if(!exporting&&o.geometry.attributes.position&&o.name!=='Operculum'&&o.name!=='Barbel'&&o.name!=='Mouth'&&o.geometry!==eyeGeo){o.userData.base=new Float32Array(o.geometry.attributes.position.array)}}});
 const size=Math.max(.035,lengthOf(f)/100)/1.40;group.scale.setScalar(size);return group
}
export function deformFish(group,timeOrPhase,speed,phase,excitement=0,rawPhase=false){const p=rawPhase?timeOrPhase:timeOrPhase*5.1;const ex=Math.max(0,Math.min(1.5,Number.isFinite(excitement)?excitement:0));group.children.forEach(o=>{const base=o.userData.base;if(!base)return;const pos=o.geometry.attributes.position;for(let i=0;i<base.length;i+=3){const x=base[i],y=base[i+1],z=base[i+2],amp=Math.pow(Math.max(0,(.24-x)/1.05),2)*(.035+speed*.055+ex*.065),bend=amp*Math.sin(p+phase-x*7.9);let flap=o.name.startsWith('Pectoral')?Math.sin(p*1.15+phase)*Math.abs(z)*(.13+ex*.22):0;pos.array[i]=x;pos.array[i+1]=y+flap;pos.array[i+2]=z+bend}pos.needsUpdate=true})}
