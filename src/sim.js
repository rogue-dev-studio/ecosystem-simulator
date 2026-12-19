export const SPECIES = {
 koi:{name:'Koi',latin:'Cyprinus carpio',max:75,min:5,maturity:730,life:9125,incubation:5,brood:8,colors:['#ed782d','#f0e7d5','#181d25','#d6a24c'],body:'koi'},
 goldfish:{name:'Goldfish',latin:'Carassius auratus',max:29,min:3,maturity:365,life:4380,incubation:4,brood:7,colors:['#e88b30','#fcce62','#eee4cf','#e34c26'],body:'goldfish'},
 shubunkin:{name:'Shubunkin',latin:'Carassius auratus',max:33,min:3,maturity:365,life:4380,incubation:4,brood:7,colors:['#a6bbc6','#d98243','#282c3c','#f1e9de'],body:'shubunkin'},
 carp:{name:'Common carp',latin:'Cyprinus carpio',max:65,min:5,maturity:730,life:7300,incubation:5,brood:8,colors:['#a89560','#8d7851','#525347','#cdad67'],body:'carp'}
};
export const LIMIT=84, DAY=86400;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function seeded(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
export function lengthOf(f){let s=SPECIES[f.species];return +(s.min+(s.max-s.min)*(1-Math.exp(-f.age/1000))).toFixed(1)}
export function stage(f){let s=SPECIES[f.species];return f.age<45?'Fry':f.age<s.maturity?'Juvenile':'Adult'}
const mix=(a,b)=>{const pa=parseInt(a.slice(1),16),pb=parseInt(b.slice(1),16);let v=0;for(let i=0;i<3;i++)v|=Math.round((((pa>>(i*8))&255)+((pb>>(i*8))&255))/2)<<(i*8);return '#'+v.toString(16).padStart(6,'0')};
const NAMES=['Aki','Sora','Hana','Kai','Nami','Yuki','Ren','Momo','Hoshi','Rin','Kohaku','Kumo','Rei','Mikan','Kiri','Aoi'];
export function event(s,text,type='info'){s.events.unshift({text,type,at:s.simTime});s.events=s.events.slice(0,60)}
export function createFish(s,species='koi',opts={},rng=Math.random){
 if(!SPECIES[species]||s.fish.length>=LIMIT)return null;
 const def=SPECIES[species],id=s.nextId++,sex=opts.sex==='M'||opts.sex==='F'?opts.sex:rng()<.5?'M':'F',g=opts.genes||{base:def.colors[0],patch:def.colors[1],accent:def.colors[2],pattern: species==='carp'?'solid':rng()<.75?'spotted':'solid',seed:Math.floor(rng()*2147483647)};
 const f={id,name:opts.name||NAMES[(id-1)%NAMES.length]+(id>NAMES.length?' '+id:''),species,sex,age:opts.age??(def.maturity+90+rng()*600),hunger:25+rng()*18,health:95+rng()*5,genes:g,parents:opts.parents||[],generation:opts.generation||1,cooldown:opts.cooldown??(3+rng()*12),x:(rng()-.5)*6,z:(rng()-.5)*3.8,depth:-.17-rng()*.4,heading:rng()*Math.PI*2};
 s.fish.push(f);return f
}
export const DEFAULT_AUDIO_CHANNELS={lin:{enabled:true,volume:.85},water:{enabled:true,volume:1},weather:{enabled:true,volume:1},wildlife:{enabled:true,volume:1},sfx:{enabled:true,volume:1}};
export function newState(now=Date.now(),rng=seeded(991)){
 const s={version:1,simTime:now,fish:[],eggs:[],nextId:1,nextEgg:1,events:[],water:{temp:24.5,oxygen:8.1,quality:96,algae:28,waste:7,ph:7.3},settings:{speed:1,autoFeed:true,feedingHours:8,filter:true,aerator:true,breeding:true,paused:false,lighting:'day',quality:'high',sound:true,volume:0.65,weather:'auto',aspect:'free',hideLeft:false,hideRight:false,hideBottom:false,audioChannels:{lin:{enabled:true,volume:0.85},water:{enabled:true,volume:1},weather:{enabled:true,volume:1},wildlife:{enabled:true,volume:1},sfx:{enabled:true,volume:1}},linSubtitle:true},lastFeedTime:now,feedKg:0,births:0,deaths:0};
 const start=[['koi','F','#f3eee1','#e66a31','#25292c'],['koi','M','#eed7aa','#d64927','#eeb34a'],['koi','F','#e8e8e2','#242c39','#db6530'],['koi','M','#e7a938','#f2e1be','#a56b2b'],['koi','F','#f0e4cf','#d43a23','#5a3932'],['koi','M','#e2ba87','#ce672a','#262b28'],['goldfish','M','#ef942a','#f2c447','#ed5030'],['goldfish','F','#f1742e','#fbd17a','#e84423'],['shubunkin','F','#adb8c2','#dc7835','#343b43'],['shubunkin','M','#d7ded9','#f4a347','#383849'],['carp','M','#a59566','#77694c','#4f5242'],['carp','F','#b29b64','#887b4e','#625e40']];
 start.forEach(([species,sex,base,patch,accent],i)=>createFish(s,species,{sex,age:SPECIES[species].maturity+200+i*90,genes:{base,patch,accent,pattern:species==='carp'?'solid':'spotted',seed:77+i*67}},rng));
 event(s,'Ekosistem kolam dimulai.','success');return s
}
export function feed(s,amount=.035,manual=true){
 if(!s.fish.length)return false;
 s.feedKg+=amount;s.lastFeedTime=s.simTime;
 const serving=clamp(amount/(s.fish.length*.0024),.1,2.7);
 s.fish.forEach(f=>f.hunger=clamp(f.hunger-38*serving,0,100));
 s.water.waste=clamp(s.water.waste+1.25*serving*(s.fish.reduce((v,f)=>v+lengthOf(f)/50,0)/9),0,100);
 if(manual)event(s,'Pakan diberikan ('+Math.round(amount*1000)+' g).','feed');
 return true
}
function inherit(a,b,rng){const pick=k=>rng()<.45?a.genes[k]:rng()<.82?b.genes[k]:mix(a.genes[k],b.genes[k]);return{base:pick('base'),patch:pick('patch'),accent:pick('accent'),pattern:rng()<.8?(rng()<.5?a.genes.pattern:b.genes.pattern):'spotted',seed:Math.floor(rng()*2147483647)}}
export function advance(s,seconds,rng=Math.random,weatherId=null){
 if(!Number.isFinite(seconds)||seconds<=0)return;
 // bounded integration at 1h or less; preserves growth and scheduled feeding at fast rates.
 const wMode=weatherId||s.settings.weather||'auto';
 const rainFactor=wMode==='storm'?1.1:wMode==='heavy'?1.0:wMode==='rain'?.7:wMode==='drizzle'?.35:wMode==='auto'?.15:0;
 let left=Math.min(seconds,DAY*120);
 while(left>0){const dt=Math.min(left,3600),d=dt/DAY,h=dt/3600;left-=dt;s.simTime+=dt*1000;
 const w=s.water,load=s.fish.reduce((v,f)=>v+lengthOf(f)/50,0),dayPhase=(new Date(s.simTime).getHours()+new Date(s.simTime).getMinutes()/60),target=23.7+1.6*Math.cos((dayPhase-14)*Math.PI/12)-rainFactor*1.1;
 w.temp+=(target-w.temp)*Math.min(1,h*.15);
 w.waste=clamp(w.waste+(load*.025-(s.settings.filter?.98:.03))*h,0,100);
 w.algae=clamp(w.algae+(w.waste*.002+.025-load*.007)*h,0,100);
 w.quality=clamp(100-w.waste*.86-w.algae*.10,0,100);
 w.oxygen=clamp(w.oxygen+((s.settings.aerator?8.6:6.9)+rainFactor*.45-load*.11-w.waste*.027-w.oxygen)*Math.min(1,h*.16),0,10);
 w.ph=clamp(7.35+(w.algae-25)*.008-w.waste*.004,6,9);
 if(s.settings.autoFeed&&s.simTime-s.lastFeedTime>=s.settings.feedingHours*3600000&&s.fish.length){feed(s,s.fish.length*.0024,false);event(s,'Auto feeder memberi pakan.','feed')}
 for(const f of s.fish){f.age+=d;f.cooldown=Math.max(0,f.cooldown-d);const grazed=Math.min(w.algae*.0016,h*.95);w.algae=Math.max(0,w.algae-grazed*.12);f.hunger=clamp(f.hunger+h*.95-grazed,0,100);let stress=(f.hunger>80?.35:0)+(w.oxygen<4?.6:0)+(w.quality<45?.35:0);f.health=clamp(f.health+(stress?-stress:.12)*h,0,100)}
 for(let i=s.fish.length-1;i>=0;i--){const f=s.fish[i];if(f.health<=0||f.age>=SPECIES[f.species].life){s.fish.splice(i,1);s.deaths++;event(s,f.name+' mati karena '+(f.health<=0?'kondisi buruk.':'usia.'),'warning')}}
 if(s.settings.breeding&&w.quality>75&&w.oxygen>5.5&&w.temp>19&&w.temp<28&&s.fish.length+s.eggs.reduce((n,e)=>n+e.count,0)<LIMIT-2){
 for(const mom of s.fish){if(mom.sex!=='F'||stage(mom)!=='Adult'||mom.cooldown>0||mom.health<80||mom.hunger>62)continue;
 const dad=s.fish.find(f=>f.species===mom.species&&f.sex==='M'&&stage(f)==='Adult'&&f.cooldown<=0&&f.health>80&&f.hunger<62);
 if(!dad||rng()>1-Math.exp(-d/3))continue;const sp=SPECIES[mom.species],count=Math.min(LIMIT-s.fish.length-s.eggs.reduce((n,e)=>n+e.count,0),Math.floor(2+rng()*(sp.brood-1)));if(count<1)break;
 s.eggs.push({id:s.nextEgg++,species:mom.species,count,remaining:sp.incubation,mother:{id:mom.id,genes:{...mom.genes},generation:mom.generation},father:{id:dad.id,genes:{...dad.genes},generation:dad.generation},x:mom.x,z:mom.z});mom.cooldown=32+rng()*24;dad.cooldown=17;event(s,mom.name+' & '+dad.name+' menghasilkan '+count+' telur.','egg');
 }}
 for(let i=s.eggs.length-1;i>=0;i--){const e=s.eggs[i];e.remaining-=d;if(e.remaining<=0){let n=0;for(let j=0;j<e.count&&s.fish.length<LIMIT;j++){if(w.quality<45&&rng()<.6)continue;let f=createFish(s,e.species,{age:0,genes:inherit(e.mother,e.father,rng),parents:[e.mother.id,e.father.id],generation:Math.max(e.mother.generation,e.father.generation)+1},rng);if(f){f.x=e.x;f.z=e.z;n++}}s.births+=n;event(s,n+' burayak '+SPECIES[e.species].name+' menetas.','success');s.eggs.splice(i,1)}}
 }
}
export function validateState(s){const num=x=>typeof x==='number'&&Number.isFinite(x),hex=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);if(!s||s.version!==1||!num(s.simTime)||!num(s.nextId)||!num(s.nextEgg)||!Array.isArray(s.fish)||s.fish.length>LIMIT||!Array.isArray(s.eggs)||!s.settings||!s.water||!Array.isArray(s.events))return false;
 const ids=new Set();for(const f of s.fish){if(!SPECIES[f.species]||!Number.isInteger(f.id)||ids.has(f.id)||typeof f.name!=='string'||!['M','F'].includes(f.sex)||!f.genes||!['base','patch','accent'].every(k=>hex(f.genes[k]))||!['age','hunger','health','cooldown','x','z','depth','heading','generation'].every(k=>num(f[k]))||!Array.isArray(f.parents)||!num(f.genes.seed))return false;ids.add(f.id);}
 if(!['temp','oxygen','quality','algae','waste','ph'].every(k=>num(s.water[k]))||!['lastFeedTime','feedKg','births','deaths'].every(k=>num(s[k])))return false;
 for(const e of s.eggs){if(!SPECIES[e.species]||!Number.isInteger(e.count)||e.count<0||e.count>LIMIT||!num(e.remaining)||!num(e.x)||!num(e.z)||!e.mother?.genes||!e.father?.genes||![e.mother,e.father].every(p=>['base','patch','accent'].every(k=>hex(p.genes[k]))&&num(p.id)&&num(p.generation)))return false}
 if(s.eggs.length>LIMIT||s.fish.length+s.eggs.reduce((n,e)=>n+e.count,0)>LIMIT||s.nextId<=Math.max(0,...ids)||!s.events.every(e=>typeof e.text==='string'&&num(e.at)))return false;
 const soundOk=s.settings.sound===undefined||typeof s.settings.sound==='boolean',volumeOk=s.settings.volume===undefined||(num(s.settings.volume)&&s.settings.volume>=0&&s.settings.volume<=1),weatherOk=s.settings.weather===undefined||['auto','clear','windy','drizzle','rain','heavy','storm'].includes(s.settings.weather),aspectOk=s.settings.aspect===undefined||['free','16:9','9:16','1:1','4:3'].includes(s.settings.aspect),layoutOk=['hideLeft','hideRight','hideBottom'].every(k=>s.settings[k]===undefined||typeof s.settings[k]==='boolean');
 const ch=s.settings.audioChannels;
 const channelsOk=ch===undefined||(ch&&typeof ch==='object'&&!Array.isArray(ch)&&['lin','water','weather','wildlife','sfx'].every(k=>ch[k]===undefined||(ch[k]&&typeof ch[k]==='object'&&typeof ch[k].enabled==='boolean'&&num(ch[k].volume)&&ch[k].volume>=0&&ch[k].volume<=1)));
 const subOk=s.settings.linSubtitle===undefined||typeof s.settings.linSubtitle==='boolean';
 return [1,60,600,3600,21600,86400].includes(s.settings.speed)&&num(s.settings.feedingHours)&&s.settings.feedingHours>0&&soundOk&&volumeOk&&weatherOk&&aspectOk&&layoutOk&&channelsOk&&subOk
}
