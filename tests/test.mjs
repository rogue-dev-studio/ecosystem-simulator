import assert from 'node:assert/strict';
import {newState,advance,stage,lengthOf,createFish,validateState,seeded,SPECIES,DAY,LIMIT,feed} from '../src/sim.js';
import {bodyGeometry,buildFish} from '../src/geometry.js';
const s=newState(1760000000000),r=seeded(13);
assert.equal(s.fish.length,12);assert.ok(validateState(s));let before=s.fish[0].hunger;feed(s,.035);assert.ok(s.fish[0].hunger<before);assert.ok(s.feedKg>0);
let initial=s.simTime;for(let i=0;i<120;i++)advance(s,DAY,r);
assert.equal(s.simTime,initial+120*DAY*1000);assert.ok(s.births>0,'breeding and hatch occurred');assert.ok(s.fish.length+s.eggs.reduce((n,e)=>n+e.count,0)<=LIMIT);assert.ok(validateState(s));assert.ok(s.fish.some(f=>f.generation>1&&f.parents.length===2));
let restored=JSON.parse(JSON.stringify(s));assert.ok(validateState(restored));assert.equal(restored.births,s.births);assert.ok(!validateState({...restored,fish:[{id:1}]}));let f=createFish(newState(),'koi',{age:0});assert.equal(stage(f),'Fry');assert.ok(lengthOf(f)<15);
const res=[];function inspect(g,label,closed=false){const p=g.attributes.position,uv=g.attributes.uv,n=g.attributes.normal,idx=g.index?.array??Array.from({length:p.count},(_,i)=>i);assert.ok(p.array.every(Number.isFinite));assert.ok(n.array.every(Number.isFinite));assert.ok(uv?.array.every(Number.isFinite));assert.ok([...idx].every(x=>x>=0&&x<p.count&&Number.isInteger(x)));let deg=0,badN=0,edges=new Map(),ids=new Map(),vertexMap=[];
 for(let i=0;i<p.count;i++){let key=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e6)).join(',');if(!ids.has(key))ids.set(key,ids.size);vertexMap.push(ids.get(key));let len=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));if(Math.abs(len-1)>.015)badN++}
 for(let i=0;i<idx.length;i+=3){let a=idx[i],b=idx[i+1],c=idx[i+2],x=p.getX(b)-p.getX(a),y=p.getY(b)-p.getY(a),z=p.getZ(b)-p.getZ(a),u=p.getX(c)-p.getX(a),v=p.getY(c)-p.getY(a),w=p.getZ(c)-p.getZ(a);if(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)<1e-10)deg++;
 for(let [x,y] of [[a,b],[b,c],[c,a]]){let q=vertexMap[x],r=vertexMap[y],k=[Math.min(q,r),Math.max(q,r)].join(',');edges.set(k,(edges.get(k)||0)+1)}}
 let boundary=[...edges.values()].filter(c=>c===1).length,nonmanifold=[...edges.values()].filter(c=>c>2).length;
 assert.equal(deg,0,label+' degenerate faces');assert.equal(badN,0,label+' invalid normals');assert.equal(nonmanifold,0,label+' nonmanifold edges');if(closed)assert.equal(boundary,0,label+' body must be closed');
 return {label,vertices:p.count,triangles:idx.length/3,degenerate:deg,badNormals:badN,boundaryEdges:boundary,nonmanifoldEdges:nonmanifold}
}
for(const species of Object.keys(SPECIES)){let f=createFish(newState(),species,{age:800},seeded(4)),g=bodyGeometry(f);let o=inspect(g,species+' body',true);let positive=0,negative=0,p=g.attributes.position,n=g.attributes.normal;for(let i=1;i<p.count-1;i++){if(p.getY(i)*n.getY(i)+p.getZ(i)*n.getZ(i)>0)positive++;else negative++}assert.ok(positive>negative*10,'body normals outward');res.push(o);
 let fish=buildFish(f,{exporting:true});let tang=fish.children[0].geometry.attributes.tangent;assert.ok(tang.array.every(Number.isFinite));for(let i=0;i<tang.count;i++)assert.ok(Math.abs(Math.hypot(tang.getX(i),tang.getY(i),tang.getZ(i))-1)<.0001);for(let o of fish.children.filter(x=>x.name.includes('fin')||x.name.startsWith('Pectoral')||x.name.startsWith('Pelvic'))){res.push(inspect(o.geometry,species+' '+o.name));assert.equal(o.material.side,2,'fin should be double-sided')}
}
console.log(JSON.stringify({simulation:{days:120,births:s.births,population:s.fish.length,eggs:s.eggs.reduce((n,e)=>n+e.count,0),deaths:s.deaths,passed:true},geometry:res},null,2));
