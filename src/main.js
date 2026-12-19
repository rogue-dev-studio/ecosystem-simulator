import * as T from '../vendor/three.module.js';
import {PondView} from './pond.js';
import {buildFish} from './geometry.js';
import {NatureAudio,DEFAULT_AUDIO_CHANNELS} from './audio.js';
import {LinVoice} from './voice.js';
import {WEATHER_MODES,ASPECT_RATIOS,computeAspectSize} from './effects.js';
import {GLTFExporter} from '../vendor/GLTFExporter.js';
import {SPECIES,LIMIT,DAY,advance,createFish,feed,newState,validateState,lengthOf,stage,event} from './sim.js';
const $=id=>document.getElementById(id),fmt=n=>Number(n).toLocaleString('id-ID'),KEY='roguepond-v1-state';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=n=>'<i data-lucide="'+n+'"></i>',icons=()=>window.lucide?.createIcons();
function dateText(ms){const d=new Date(ms),pad=x=>String(x).padStart(2,'0');return pad(d.getDate())+'-'+pad(d.getMonth()+1)+'-'+d.getFullYear()+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds())}
function ageText(f){return f.age>=365?Math.floor(f.age/365)+' th '+Math.floor((f.age%365)/30)+' bln':f.age>=30?Math.floor(f.age/30)+' bln '+Math.floor(f.age%30)+' hr':Math.floor(f.age)+' hari'}
let s=newState(),loadNotice='',selected=null,view=null,activeTab='fish',feedPoint=false,toastTimer,dirty=true,lastListHash='',lastInspectHash='',lastEggHash='',lastLogHash='',lastWeatherBadge='',lastTime=0,lastUI=0,lastSave=0;
const audio=new NatureAudio();
const voice=new LinVoice({onSubtitle:text=>{const box=$('lin-subtitle'),span=$('lin-subtitle-text');if(!box||!span)return;if(text){span.textContent=text;box.classList.remove('hidden')}else{box.classList.add('hidden')}}});
const AUDIO_CHANNEL_KEYS=['lin','water','weather','wildlife','sfx'];
function normalizeAudioSettings(settings){if(typeof settings.sound!=='boolean')settings.sound=true;if(!Number.isFinite(settings.volume))settings.volume=.65;else settings.volume=T.MathUtils.clamp(settings.volume,0,1);if(!WEATHER_MODES.includes(settings.weather))settings.weather='auto';if(!ASPECT_RATIOS.includes(settings.aspect))settings.aspect='free';for(const k of ['hideLeft','hideRight','hideBottom'])if(typeof settings[k]!=='boolean')settings[k]=false;if(!settings.audioChannels||typeof settings.audioChannels!=='object'||Array.isArray(settings.audioChannels))settings.audioChannels={};for(const k of AUDIO_CHANNEL_KEYS){const def=DEFAULT_AUDIO_CHANNELS[k],cur=settings.audioChannels[k];settings.audioChannels[k]={enabled:typeof cur?.enabled==='boolean'?cur.enabled:def.enabled,volume:Number.isFinite(cur?.volume)?T.MathUtils.clamp(cur.volume,0,1):def.volume}}if(typeof settings.linSubtitle!=='boolean')settings.linSubtitle=true}
try{let raw=localStorage.getItem(KEY);if(raw){let old=JSON.parse(raw);if(validateState(old)){s=old;selected=null;if(!s.settings.paused&&s.settings.speed===1&&Number.isFinite(s.savedAt)){let elapsed=Math.max(0,Math.min(7*DAY,(Date.now()-s.savedAt)/1000));if(elapsed>10){advance(s,elapsed);loadNotice='Progres real-time dipulihkan ('+Math.round(elapsed/60)+' menit).'}}}}}catch{loadNotice='Penyimpanan lokal tidak tersedia atau rusak.'}
normalizeAudioSettings(s.settings);
function cameraDistance(){return view?.camera&&view?.controls?view.camera.position.distanceTo(view.controls.target):10}
function pushAudioMix(dt=0){audio.update(s,cameraDistance(),view?.mode||'orbit',dt,view?.windState?.gust??0.4,view?.weatherState||null)}
const WEATHER_LABELS={auto:'Otomatis',clear:'Cerah',windy:'Berangin',drizzle:'Gerimis',rain:'Hujan',heavy:'Hujan lebat',storm:'Badai petir'};
const WEATHER_ICONS={auto:'cloud-sun',clear:'sun',windy:'wind',drizzle:'cloud-drizzle',rain:'cloud-rain',heavy:'cloud-rain-wind',storm:'cloud-lightning'};
function syncWeatherUI(force=false){
 const mode=WEATHER_MODES.includes(s.settings.weather)?s.settings.weather:'auto';
 const active=view?.weatherState?.id||(mode==='auto'?'clear':mode);
 const key=mode+'|'+active;
 if(!force&&key===lastWeatherBadge)return;
 lastWeatherBadge=key;
 $('weather').value=mode;
 const btn=$('weather-btn');
 const label=mode==='auto'?'Auto · '+(WEATHER_LABELS[active]||'Cerah'):(WEATHER_LABELS[mode]||'Cerah');
 btn.innerHTML=icon(WEATHER_ICONS[mode==='auto'?active:mode]||'cloud-sun')+'<span>'+label+'</span>';
 btn.title='Cuaca: '+label+' (klik untuk ubah)';
 btn.classList.toggle('weather-rain',active==='rain'||active==='drizzle'||active==='heavy');
 btn.classList.toggle('weather-storm',active==='storm');
 btn.classList.toggle('weather-wind',active==='windy');
 icons();
}
function syncAudioUI(){
 const vol=Math.round((s.settings.volume??.65)*100),enabled=!!s.settings.sound,playing=enabled&&audio.isPlaying()&&vol>0;
 const ch=s.settings.audioChannels||DEFAULT_AUDIO_CHANNELS;
 const linCh=ch.lin||DEFAULT_AUDIO_CHANNELS.lin;
 const linVol=T.MathUtils.clamp((s.settings.volume??.65)*(linCh.volume??.85),0,1);
 const linOn=enabled&&!!linCh.enabled&&linVol>0.01;
 voice.setAudio(linOn,linVol);
 voice.setSubtitleEnabled(!!s.settings.linSubtitle);
 $('sound-enabled').checked=enabled;$('sound-volume').value=String(vol);$('sound-volume-value').textContent=vol+'%';
 $('mix-master-enabled').checked=enabled;$('mix-master-volume').value=String(vol);$('mix-master-value').textContent=vol+'%';
 const btn=$('sound-btn');btn.classList.toggle('audio-on',playing);btn.setAttribute('aria-pressed',playing?'true':'false');
 if(playing){btn.innerHTML=icon(vol<35?'volume-1':'volume-2')+'<span>Suara</span>';btn.title='Matikan semua suara'}
 else if(enabled&&vol>0){btn.innerHTML=icon('volume-x')+'<span>Suara</span>';btn.title='Klik untuk mengaktifkan suara'}
 else{btn.innerHTML=icon('volume-x')+'<span>Senyap</span>';btn.title='Aktifkan suara alam'}
 const lBtn=$('lin-voice-btn');
 if(lBtn){
  const lActive=enabled&&!!linCh.enabled&&(linCh.volume??.85)>0;
  lBtn.classList.toggle('audio-on',lActive);
  lBtn.setAttribute('aria-pressed',lActive?'true':'false');
  lBtn.innerHTML=icon(linCh.enabled?'mic':'mic-off')+'<span>Lin</span>';
  lBtn.title=linCh.enabled?'Matikan suara Lin':'Aktifkan suara Lin';
 }
 $('lin-subtitle-enabled').checked=!!s.settings.linSubtitle;
 for(const k of AUDIO_CHANNEL_KEYS){
  const c=ch[k]||DEFAULT_AUDIO_CHANNELS[k];
  const pct=Math.round((c.volume??1)*100);
  $('ch-'+k+'-enabled').checked=!!c.enabled;
  $('ch-'+k+'-volume').value=String(pct);
  $('ch-'+k+'-value').textContent=pct+'%';
 }
 icons();
}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3000)}
function save(announce=false){try{s.savedAt=Date.now();localStorage.setItem(KEY,JSON.stringify(s));$('persist-status').innerHTML=icon('database')+' Lokal · Autosave';if(announce)toast('Progres tersimpan di browser.');}catch{$('persist-status').textContent='Autosave gagal';if(announce)toast('Gagal menyimpan. Gunakan Backup JSON.')}icons()}
function dl(name,bytes,type){let url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1200)}
function fitViewportAspect(){
 const stage=$('viewport-stage'),vp=$('viewport');
 if(!stage||!vp)return;
 const aspect=ASPECT_RATIOS.includes(s.settings.aspect)?s.settings.aspect:'free';
 if(aspect==='free'){
  vp.style.width='100%';vp.style.height='100%';vp.classList.remove('aspect-framed');
 }else{
  const sz=computeAspectSize(stage.clientWidth,stage.clientHeight,aspect);
  vp.style.width=sz.width+'px';vp.style.height=sz.height+'px';vp.classList.toggle('aspect-framed',sz.constrained);
 }
 view?.resize();
}
function syncLayoutUI(){
 const ws=document.querySelector('.workspace');
 const defs=[['hideLeft','hide-left','toggle-left','panel kiri'],['hideRight','hide-right','toggle-right','panel kanan'],['hideBottom','hide-bottom','toggle-bottom','bar kamera']];
 for(const [key,cls,id,label] of defs){
  const hidden=!!s.settings[key];
  ws?.classList.toggle(cls,hidden);
  const btn=$(id);
  if(btn){btn.classList.toggle('panel-shown',!hidden);btn.setAttribute('aria-pressed',hidden?'false':'true');btn.title=(hidden?'Tampilkan ':'Sembunyikan ')+label}
 }
 $('aspect-ratio').value=ASPECT_RATIOS.includes(s.settings.aspect)?s.settings.aspect:'free';
 fitViewportAspect();
}
function refreshControls(){for(const [key,id] of [['autoFeed','auto-feed'],['filter','filter'],['aerator','aerator'],['breeding','breeding']])$(id).checked=!!s.settings[key];$('speed').value=String(s.settings.speed);$('graphics').value=s.settings.quality||'high';$('lighting').value=s.settings.lighting||'day';$('feed-interval').value=String(s.settings.feedingHours);syncLighting();view?.setQuality(s.settings.quality);updatePause();pushAudioMix(0);syncWeatherUI(true);syncAudioUI();syncLayoutUI();dirty=true}
function syncLighting(){let l=s.settings.lighting||'day';$('lighting-btn').innerHTML=icon(l==='night'?'moon':l==='real'?'clock':'sun')+'<span>'+({day:'Siang',night:'Malam',real:'Lokal'}[l]||'Siang')+'</span>';view?.setLight(l);pushAudioMix(0);icons()}
function updatePause(){$('pause-btn').innerHTML=icon(s.settings.paused?'play':'pause');$('pause-btn').title=s.settings.paused?'Lanjutkan simulasi':'Jeda simulasi';$('live-status').textContent=s.settings.paused?'Simulasi dijeda':'Simulasi aktif';$('scene-status').textContent=s.settings.paused?'PAUSED':s.settings.speed===1?'REAL-TIME':fmt(s.settings.speed)+'× SIMULASI';icons()}
function select(id){if(id!==null&&typeof id!=='number'&&view?.mode==='follow')cameraMode('orbit');selected=id;view&&(view.selected=id);if(id===null&&view?.mode==='follow'){view.mode='orbit';document.querySelectorAll('[data-camera]').forEach(b=>b.classList.toggle('active',b.dataset.camera==='orbit'))}lastInspectHash='';lastListHash='';if(id!==null)tab('fish');renderUI(true)}
function tab(id){activeTab=id;document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));for(const x of ['fish','eggs','time','stats','audio','log'])$(x+'-tab').classList.toggle('hidden',x!==id);renderUI(true)}
function fishRow(f){let col=esc(f.genes.base),sex=f.sex==='M'?'Jantan':'Betina';return '<button class="fish-row '+(f.id===selected?'active':'')+'" data-fish="'+f.id+'" aria-label="Pilih '+esc(f.name)+'"><div class="fish-icon" style="color:'+col+'">'+icon('fish')+'</div><div class="fish-desc"><strong>'+esc(f.name)+'</strong><span>'+SPECIES[f.species].name+' · '+sex+'</span></div><div class="fish-meta">'+lengthOf(f).toFixed(1)+' cm<small>'+stage(f)+'</small></div></button>'}
function inspect(f,objectInfo=null){if(!f&&!objectInfo){$('inspector').innerHTML='<div class="empty-state">'+icon('mouse-pointer-click')+'<strong>Pilih objek ekosistem</strong><span>Klik ikan, satwa, Lin, bebatuan, atau tanaman di kolam untuk melihat informasinya.</span></div>';return}
 if(!f){const cell=(k,v)=>'<div class="inspect-cell"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>';$('inspector').innerHTML='<div class="inspector-head"><div class="fish-icon">'+icon(objectInfo.icon||'info')+'</div><div><h3>'+esc(objectInfo.name)+'</h3><p>'+esc(objectInfo.category)+'</p></div></div><div class="inspect-info">'+(objectInfo.details||[]).map(([k,v])=>cell(k,v)).join('')+'</div>';return}
 const sp=SPECIES[f.species],cell=(k,v)=>'<div class="inspect-cell"><span>'+k+'</span><strong>'+v+'</strong></div>',meter=(k,v,col)=>'<div class="inspect-meter"><span>'+k+'</span><b>'+v.toFixed(0)+'%</b><div class="meter"><div class="fill" style="width:'+v+'%;background:'+col+'"></div></div></div>';
 $('inspector').innerHTML='<div class="inspector-head"><div class="fish-icon" style="color:'+esc(f.genes.base)+'">'+icon('fish')+'</div><div><h3>'+esc(f.name)+' <span style="font-size:10px;color:#96b28e">#'+f.id+'</span></h3><p>'+sp.latin+'</p></div></div><div class="inspect-info">'+cell('Usia',ageText(f))+cell('Tahap hidup',stage(f))+cell('Panjang',lengthOf(f).toFixed(1)+' cm')+cell('Kelamin',f.sex==='M'?'Jantan':'Betina')+cell('Generasi','F'+f.generation)+cell('Induk',f.parents.length?f.parents.map(x=>'#'+x).join(' & '):'Pendiri')+cell('Reproduksi',stage(f)!=='Adult'?'Belum dewasa':f.cooldown>0?Math.ceil(f.cooldown)+' hari lagi':'Siap')+cell('Pola',f.genes.pattern.trim()==='solid'?'Solid':'Bercorak')+'</div><div class="inspect-meters">'+meter('Kesehatan',f.health,'#a7db85')+meter('Kenyang',100-f.hunger,'#e4bb72')+'</div><div class="swatches"><span>Gen warna</span>'+['base','patch','accent'].map(k=>'<span class="swatch" title="'+k+' '+esc(f.genes[k])+'" style="background:'+esc(f.genes[k])+'"></span>').join('')+'</div><div class="inspect-actions"><button class="btn subtle" id="inspect-follow">'+icon('focus')+' Ikuti</button><button class="btn subtle" id="rename-fish" title="Ubah nama">'+icon('pencil')+' Nama</button><button class="btn subtle" id="export-fish" title="Ekspor model GLB">'+icon('download')+' GLB</button><button class="btn subtle" id="remove-fish" title="Keluarkan ikan">'+icon('trash-2')+'</button></div>';
}
function renderUI(force=false){const w=s.water,f=typeof selected==='number'?s.fish.find(o=>o.id===selected):null;let objectInfo=f||selected==null?null:view?.getSelectionInfo?.(selected);if(selected!=null&&!f&&!objectInfo){selected=null;if(view)view.selected=null}
 $('local-time').textContent=dateText(Date.now());$('sim-time').textContent=dateText(s.simTime);let d=new Date(s.simTime);$('day-progress').style.width=((d.getHours()*60+d.getMinutes())/1440*100)+'%';
 $('quality-value').textContent=Math.round(w.quality);$('quality-bar').style.width=w.quality+'%';$('quality-status').textContent=w.quality>=80?'Baik':w.quality>=50?'Sedang':'Buruk';$('quality-label').textContent=w.quality>=80?'Stabil':w.quality>=50?'Perlu perhatian':'Kritis';$('temp').innerHTML=w.temp.toFixed(1)+'<small>°C</small>';$('oxygen').innerHTML=w.oxygen.toFixed(1)+'<small>mg/L</small>';$('ph').textContent=w.ph.toFixed(1);$('algae').innerHTML=Math.round(w.algae)+'<small>%</small>';
 const eggs=s.eggs.reduce((n,e)=>n+e.count,0);$('fish-count').textContent=s.fish.length;$('tab-count').textContent=s.fish.length;$('egg-count').textContent=eggs;$('tab-eggs').textContent=eggs;$('species-count').textContent=new Set(s.fish.map(f=>f.species)).size+' spesies';$('egg-clutches').textContent=s.eggs.length+' kelompok';$('birth-count').textContent=s.births;$('death-count').textContent=s.deaths+' kematian';$('avg-health').textContent=(s.fish.length?Math.round(s.fish.reduce((n,o)=>n+o.health,0)/s.fish.length):0)+'%';$('latest-event').textContent=s.events[0]?.text||'Tidak ada aktivitas.';$('speed-indicator').textContent=fmt(s.settings.speed)+'×';$('feed-mass').textContent=Math.round(s.fish.length*2.4)+' g';$('feeding-label').textContent='Setiap '+s.settings.feedingHours+' jam simulasi';const linLbl=$('lin-state-label');if(linLbl&&view?.getLinStatus)linLbl.textContent=view.getLinStatus();
 let query=$('search').value.trim().toLowerCase(),filter=$('species-filter').value,filtered=s.fish.filter(f=>(filter==='all'||f.species===filter)&&(!query||f.name.toLowerCase().includes(query)||SPECIES[f.species].name.toLowerCase().includes(query)||String(f.id)===query));let listHash=JSON.stringify([selected,query,filter,filtered.map(f=>[f.id,f.name,lengthOf(f).toFixed(1),stage(f)])]);if(force||listHash!==lastListHash){lastListHash=listHash;let scroll=$('fish-list').scrollTop;$('fish-list').innerHTML=filtered.length?filtered.map(fishRow).join(''):'<div class="empty-state">Tidak ada ikan yang cocok.</div>';$('fish-list').scrollTop=scroll;icons()}
 let iHash=f?JSON.stringify([f.id,f.name,ageText(f),lengthOf(f),Math.ceil(f.cooldown),Math.round(f.health),Math.round(f.hunger)]):objectInfo?JSON.stringify(objectInfo.details):'none';if(force||iHash!==lastInspectHash){lastInspectHash=iHash;inspect(f,objectInfo);icons()}
 const float=$('selected-float');float.classList.toggle('hidden',!f&&!objectInfo);if(f)float.textContent=f.name+' · '+SPECIES[f.species].name+' · '+lengthOf(f).toFixed(1)+' cm';else if(objectInfo)float.textContent=objectInfo.name+' · '+objectInfo.category;
 if(activeTab==='eggs'){let hash=JSON.stringify(s.eggs.map(e=>[e.id,e.count,e.remaining.toFixed(1)]));if(force||hash!==lastEggHash){lastEggHash=hash;$('eggs-list').innerHTML=s.eggs.length?s.eggs.map(e=>'<div class="egg-row"><strong>'+icon('egg')+' '+esc(SPECIES[e.species].name)+' · '+e.count+' telur</strong><span>Induk #'+e.mother.id+' & #'+e.father.id+'</span><div class="meter"><div class="fill" style="width:'+Math.max(0,100*(1-e.remaining/SPECIES[e.species].incubation))+'%"></div></div><span>Menetas dalam '+Math.max(0,e.remaining).toFixed(1)+' hari</span></div>').join(''):'<div class="empty-state">'+icon('egg')+'<strong>Belum ada telur</strong><span>Pasangan dewasa yang sehat dapat bertelur ketika kondisi air sesuai. Percepat waktu untuk melihat siklusnya.</span></div>';icons()}}
 if(activeTab==='log'){let hash=JSON.stringify(s.events);if(force||hash!==lastLogHash){lastLogHash=hash;$('log-list').innerHTML=s.events.map(e=>'<div class="event-row">'+icon(({feed:'utensils',egg:'egg',success:'check-circle',warning:'alert-triangle'})[e.type]||'activity')+'<div>'+esc(e.text)+'<small>'+dateText(e.at)+'</small></div></div>').join('')||'<div class="empty-state">Belum ada aktivitas.</div>';icons()}}
}
try{view=new PondView($('scene'),$('viewport'),(id,p)=>{if(feedPoint&&p){giveFeed(p);feedPoint=false;view&&(view.feedMode=false);$('feed-point').classList.remove('active-mode');$('scene').style.cursor='';return}if(id!=null)select(id);else if(!p)select(null)});view.onPondEvent=(type,info)=>{const pan=T.MathUtils.clamp((info?.x||0)/4.5,-.85,.85);if(type==='bite'&&s.settings.speed<=600)audio.playBite(pan);else if(type==='water')audio.playWaterTouch(pan,1);else if(type==='water-skim')audio.playWaterTouch(pan,.42);else if(type==='fish-touch')audio.playFishTouch(pan);else if(type==='grass')audio.playGrassRustle(pan,1);else if(type==='grass-brush')audio.playGrassRustle(pan,.45);else if(type==='leaf')audio.playLeafTap(pan,info?.strong?1:.45);else if(type==='lightning'&&info?.hasBolt)audio.playThunder(pan,info?.intensity??.95,info?.delaySec??.2);else if(type==='bird-visit')audio.playBirdVisit(pan);else if(type==='owl-hoot')audio.playOwlHoot(pan);else if(type==='frog-jump')audio.playFrogJump(pan);else if(type==='caretaker-wave')toast('Lin melambaikan tangan.');else if(type==='caretaker-speak'){if(s.settings.speed<=600)voice.speak(info.key,{priority:!!info.priority})}else if(type==='wildlife-touch'){if(info?.kind==='frog')audio.playFrogJump(pan);else if(info?.kind==='bird')audio.playBirdVisit(pan);else if(info?.kind==='owl')audio.playOwlHoot(pan);else audio.playGrassRustle(pan,.4)}};view.sync(s);view.selected=selected;refreshControls();view.frame(s,0,0);$('loading').classList.add('hidden')}catch(e){console.error(e);$('loading').innerHTML='<strong>WebGL tidak dapat dimulai</strong><span style="padding:0 25px;text-align:center">Aktifkan WebGL / hardware acceleration pada browser. Data simulasi masih dapat digunakan.</span>'}
function giveFeed(point=null){if(!s.fish.length){toast('Tambahkan ikan terlebih dahulu.');return}if(s.settings.speed<=600&&view?.requestFeed){const mode=view.requestFeed(point,landPos=>{feed(s,s.fish.length*.0024);lastAutoFeed=s.lastFeedTime;audio.playFeed(landPos?T.MathUtils.clamp(landPos.x/4.5,-.85,.85):0);renderUI(true);save();toast('Lin menebar pakan untuk ikan.')});if(mode==='caretaker')toast('Lin berjalan ke tepi kolam untuk memberi pakan...');return}feed(s,s.fish.length*.0024);lastAutoFeed=s.lastFeedTime;view?.addFood(point);audio.playFeed(point?T.MathUtils.clamp(point.x/4.5,-.85,.85):0);renderUI(true);toast('Pakan telah diberikan.');save()}
function cameraMode(mode){if(mode==='follow'&&typeof selected!=='number'){toast('Pilih ikan untuk diikuti.');return}const povSel=$('lin-pov'),povBox=$('lin-pov-box');if(povSel)povSel.value='off';povBox?.classList.remove('active-pov');view?.setCamera(mode);document.querySelectorAll('[data-camera]').forEach(b=>b.classList.toggle('active',b.dataset.camera===mode));pushAudioMix(0)}
$('lin-pov').onchange=e=>{const val=e.target.value;if(val==='off'){cameraMode('orbit');return}view?.setCamera(val);document.querySelectorAll('[data-camera]').forEach(b=>b.classList.remove('active'));$('lin-pov-box')?.classList.add('active-pov');pushAudioMix(0)};
$('feed-btn').onclick=()=>giveFeed();$('feed-point').onclick=()=>{feedPoint=!feedPoint;view&&(view.feedMode=feedPoint);$('feed-point').classList.toggle('active-mode',feedPoint);$('scene').style.cursor=feedPoint?'crosshair':'';toast(feedPoint?'Klik permukaan kolam untuk mengarahkan Lin menebar pakan.':'Mode sebar pakan dinonaktifkan.')};
const LIN_ACTION_TOASTS={stroll:'Lin berjalan di tepi kolam.',inspect:'Lin pergi memeriksa kejernihan air.',stretch:'Lin melakukan peregangan di taman.',dance:'Lin menari di taman!',rest:'Lin kembali beristirahat di gubuk.',sleep:'Lin menuju tikar gubuk untuk tidur.',wave:'Lin melambaikan tangan.',auto:'Lin kembali ke perilaku otomatis.'};
const bindLin=(id,act)=>{$(id).onclick=()=>{if(!view?.commandLin?.(act)){toast('Lin sedang dimuat, tunggu sebentar...');return}toast(LIN_ACTION_TOASTS[act]||'Aksi dikirim.');const linLbl=$('lin-state-label');if(linLbl)linLbl.textContent=view.getLinStatus()}};
bindLin('lin-stroll','stroll');bindLin('lin-inspect','inspect');bindLin('lin-stretch','stretch');bindLin('lin-dance','dance');bindLin('lin-rest','rest');bindLin('lin-sleep','sleep');bindLin('lin-wave','wave');bindLin('lin-auto','auto');
for(const [key,id] of [['autoFeed','auto-feed'],['filter','filter'],['aerator','aerator'],['breeding','breeding']])$(id).onchange=e=>{s.settings[key]=e.target.checked;pushAudioMix(0);save()};
$('speed').onchange=e=>{s.settings.speed=Number(e.target.value);updatePause();pushAudioMix(0);save();renderUI(true)};
$('pause-btn').onclick=()=>{s.settings.paused=!s.settings.paused;updatePause();pushAudioMix(0);save()};
$('skip-day').onclick=()=>{advance(s,DAY);lastBirths=s.births;lastAutoFeed=s.lastFeedTime;view?.sync(s);renderUI(true);save();toast('Waktu simulasi maju 1 hari.')};
$('save-btn').onclick=()=>save(true);$('show-log').onclick=()=>tab('log');
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
document.querySelectorAll('[data-camera]').forEach(b=>b.onclick=()=>cameraMode(b.dataset.camera));
for(const [id,m] of [['zoom-in',.83],['zoom-out',1.2]])$(id).onclick=()=>{if(view){let d=view.camera.position.clone().sub(view.controls.target);let len=d.length();d.setLength(T.MathUtils.clamp(len*m,view.controls.minDistance,view.controls.maxDistance));view.camera.position.copy(view.controls.target).add(d);view.controls.update()}};
$('full-btn').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('viewport-stage').requestFullscreen()}catch{toast('Mode layar penuh tidak didukung browser.')}};
for(const [key,id] of [['hideLeft','toggle-left'],['hideRight','toggle-right'],['hideBottom','toggle-bottom']])$(id).onclick=()=>{s.settings[key]=!s.settings[key];syncLayoutUI();save()};
$('aspect-ratio').onchange=e=>{s.settings.aspect=ASPECT_RATIOS.includes(e.target.value)?e.target.value:'free';fitViewportAspect();save()};
new ResizeObserver(()=>fitViewportAspect()).observe($('viewport-stage'));
$('lighting-btn').onclick=()=>{let l=['day','real','night'];s.settings.lighting=l[(l.indexOf(s.settings.lighting)+1)%l.length];$('lighting').value=s.settings.lighting;syncLighting();save()};
$('weather-btn').onclick=()=>{const cur=WEATHER_MODES.includes(s.settings.weather)?s.settings.weather:'auto';s.settings.weather=WEATHER_MODES[(WEATHER_MODES.indexOf(cur)+1)%WEATHER_MODES.length];syncWeatherUI(true);pushAudioMix(0);save();toast('Cuaca: '+(WEATHER_LABELS[s.settings.weather]||s.settings.weather)+'.')};
$('weather').onchange=e=>{s.settings.weather=WEATHER_MODES.includes(e.target.value)?e.target.value:'auto';syncWeatherUI(true);pushAudioMix(0);save()};
$('search').oninput=()=>renderUI(true);$('species-filter').onchange=()=>renderUI(true);$('fish-list').onclick=e=>{let b=e.target.closest('[data-fish]');if(b){const id=Number(b.dataset.fish);select(id===selected?null:id)}};
$('inspector').onclick=async e=>{let b=e.target.closest('button');if(!b)return;let f=s.fish.find(o=>o.id===selected);if(!f)return;
 if(b.id==='inspect-follow')cameraMode('follow');
 if(b.id==='rename-fish'){let name=prompt('Nama ikan:',f.name);if(name?.trim()){f.name=name.trim().slice(0,32);renderUI(true);save()}}
 if(b.id==='remove-fish'&&confirm('Keluarkan '+f.name+' dari kolam?')){s.fish=s.fish.filter(o=>o.id!==f.id);event(s,f.name+' dikeluarkan dari kolam.');view?.sync(s);select(null);save()}
 if(b.id==='export-fish'){b.disabled=true;try{const model=buildFish(f,{exporting:true});model.updateMatrixWorld(true);const exporter=new GLTFExporter(),glb=await exporter.parseAsync(model,{binary:true,onlyVisible:true});dl('RoguePond-'+f.species+'-'+f.id+'.glb',glb,'model/gltf-binary');toast('Model GLB berhasil diekspor.')}catch(err){console.error(err);toast('Ekspor GLB gagal.')}finally{b.disabled=false}}
};
$('add-btn').onclick=()=>{$('capacity').textContent='Kapasitas: '+s.fish.length+' ikan + '+s.eggs.reduce((n,e)=>n+e.count,0)+' telur dari '+LIMIT+'.';$('add-dialog').showModal()};
$('add-species').onchange=()=>{$('add-color').value=SPECIES[$('add-species').value].colors[0];$('add-pattern').value=$('add-species').value==='carp'?'solid':'spotted'};
$('add-form').onsubmit=e=>{e.preventDefault();let species=$('add-species').value,sp=SPECIES[species],num=Number($('add-count').value),sex=$('add-sex').value,age=$('add-age').value,added=[],remaining=LIMIT-s.fish.length-s.eggs.reduce((n,e)=>n+e.count,0);
 for(let i=0;i<Math.min(num,remaining);i++){const f=createFish(s,species,{sex:sex==='mixed'?(i%2===0?'F':'M'):sex,age:age==='adult'?sp.maturity+180:age==='juvenile'?90:0,genes:{base:$('add-color').value,patch:sp.colors[1],accent:sp.colors[2],pattern:$('add-pattern').value,seed:Math.floor(Math.random()*2**31)}});if(f)added.push(f)}if(!added.length){toast('Kapasitas kolam penuh.');return}event(s,added.length+' ikan '+sp.name+' ditambahkan.','success');audio.playAddFish(added.length);view?.sync(s);added.slice(0,3).forEach(f=>view?.spawnFishEntry(f.x,f.z));$('add-dialog').close();renderUI(true);save();toast(added.length+' ikan ditambahkan.')};
$('settings-btn').onclick=()=>$('settings-dialog').showModal();document.querySelectorAll('.close-dialog').forEach(b=>b.onclick=()=>b.closest('dialog').close());
async function setSoundEnabled(enabled,announce=false){if(enabled&&!audio.isSupported()){toast('Audio tidak didukung browser ini.');syncAudioUI();return}s.settings.sound=enabled;if(enabled&&(s.settings.volume??.65)===0)s.settings.volume=.65;audio.setVolume(s.settings.volume??.65);audio.setEnabled(enabled);if(enabled)await audio.unlock();pushAudioMix(0);syncAudioUI();if(announce)toast(enabled?'Suara aktif.':'Semua suara dimatikan.');save()}
function setMasterVolume(raw){s.settings.volume=T.MathUtils.clamp(Number(raw)/100,0,1);audio.setVolume(s.settings.volume);pushAudioMix(0);syncAudioUI()}
$('sound-btn').onclick=async()=>{if(!audio.isSupported()){toast('Audio tidak didukung browser ini.');return}if(s.settings.sound&&(!audio.isPlaying()||(s.settings.volume??.65)===0)){await setSoundEnabled(true,true);return}await setSoundEnabled(!s.settings.sound,true)};
$('lin-voice-btn').onclick=()=>{const lc=s.settings.audioChannels.lin;lc.enabled=!lc.enabled;if(lc.enabled&&(lc.volume??0)===0)lc.volume=0.85;syncAudioUI();toast(lc.enabled?'Suara Lin aktif.':'Suara Lin dimatikan.');save()};
$('sound-enabled').onchange=async e=>{await setSoundEnabled(e.target.checked,false)};
$('mix-master-enabled').onchange=async e=>{await setSoundEnabled(e.target.checked,false)};
$('sound-volume').oninput=e=>setMasterVolume(e.target.value);
$('mix-master-volume').oninput=e=>setMasterVolume(e.target.value);
$('sound-volume').onchange=()=>save();
$('mix-master-volume').onchange=()=>save();
$('lin-subtitle-enabled').onchange=e=>{s.settings.linSubtitle=e.target.checked;syncAudioUI();save()};
for(const k of AUDIO_CHANNEL_KEYS){
 $('ch-'+k+'-enabled').onchange=e=>{const c=s.settings.audioChannels[k];c.enabled=e.target.checked;if(c.enabled&&(c.volume??0)===0)c.volume=DEFAULT_AUDIO_CHANNELS[k].volume;pushAudioMix(0);syncAudioUI();save()};
 $('ch-'+k+'-volume').oninput=e=>{s.settings.audioChannels[k].volume=T.MathUtils.clamp(Number(e.target.value)/100,0,1);pushAudioMix(0);syncAudioUI()};
 $('ch-'+k+'-volume').onchange=()=>save();
}
const gestureUnlock=e=>{if(e.target?.closest?.('#sound-btn')||e.target?.closest?.('#sound-enabled'))return;if(s.settings.sound&&!audio.isPlaying()){audio.unlock().then(()=>{pushAudioMix(0);syncAudioUI()})}};
window.addEventListener('pointerdown',gestureUnlock,{passive:true});window.addEventListener('keydown',gestureUnlock,{passive:true});window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&selected!=null)select(null)});
$('lighting').onchange=e=>{s.settings.lighting=e.target.value;syncLighting();save()};$('graphics').onchange=e=>{s.settings.quality=e.target.value;view?.setQuality(s.settings.quality);save()};$('feed-interval').onchange=e=>{s.settings.feedingHours=Number(e.target.value);renderUI(true);save()};
$('backup-btn').onclick=()=>{dl('RoguePond-backup.json',JSON.stringify(s,null,2),'application/json');toast('Backup diekspor.')};
$('import-btn').onclick=()=>$('import-file').click();$('import-file').onchange=async e=>{let f=e.target.files?.[0];if(!f)return;try{if(f.size>2*1024*1024)throw Error('File terlalu besar');let loaded=JSON.parse(await f.text());if(!validateState(loaded))throw Error('Format tidak valid');if(confirm('Ganti ekosistem saat ini dengan backup ini?')){replace(loaded);$('settings-dialog').close();toast('Backup dipulihkan.')}}catch(err){toast('Backup tidak valid: '+err.message)}finally{e.target.value=''}};
function replace(next){if(view){for(const o of view.fishes.values())view.scene.remove(o.group);view.fishes.clear();for(const o of view.eggs.values())view.scene.remove(o);view.eggs.clear();for(const o of view.food)view.scene.remove(o.mesh);view.food=[]}s=next;normalizeAudioSettings(s.settings);lastAutoFeed=s.lastFeedTime;lastBirths=s.births;selected=null;view?.sync(s);view&&(view.selected=selected);refreshControls();renderUI(true);save()}
$('reset-btn').onclick=()=>{if(confirm('Reset seluruh populasi, telur dan progres? Tindakan ini tidak dapat dibatalkan.')){replace(newState());$('settings-dialog').close();toast('Ekosistem telah direset.')}};
$('export-csv').onclick=()=>{const quote=x=>'"'+String(x).replace(/"/g,'""')+'"';let rows=[['ID','Nama','Spesies','Kelamin','Usia (hari)','Panjang (cm)','Tahap','Kesehatan (%)','Lapar (%)','Generasi','Induk','Gen dasar','Gen bercak','Gen aksen','Pola','Cooldown (hari)'],...s.fish.map(f=>[f.id,f.name,SPECIES[f.species].name,f.sex,f.age.toFixed(2),lengthOf(f),stage(f),f.health.toFixed(1),f.hunger.toFixed(1),f.generation,f.parents.join('|'),f.genes.base,f.genes.patch,f.genes.accent,f.genes.pattern,f.cooldown.toFixed(2)])];dl('RoguePond-population.csv','\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\n'),'text/csv;charset=utf-8');toast('Data populasi diekspor.')};
document.addEventListener('visibilitychange',()=>{if(document.hidden)save()});window.addEventListener('pagehide',()=>save());
let simAccumulator=0,frames=0,fpsStart=performance.now(),lastAutoFeed=s.lastFeedTime,lastBirths=s.births,elapsedVisual=0,frameCount=0;function loop(t){requestAnimationFrame(loop);let realDt=lastTime?Math.max(0,(t-lastTime)/1000):0,dt=Math.min(.15,realDt);lastTime=t;frameCount++;frames++;if(!s.settings.paused){simAccumulator+=(s.settings.speed===1?Math.min(realDt,7*DAY):Math.min(realDt,1))*s.settings.speed;elapsedVisual+=dt;if(simAccumulator>=1||s.settings.speed>1){advance(s,simAccumulator,Math.random,view?.weatherState?.id||s.settings.weather);simAccumulator=0}if(s.lastFeedTime!==lastAutoFeed){lastAutoFeed=s.lastFeedTime;if(s.settings.autoFeed){if(s.settings.speed<=600&&view?.requestFeed)view.requestFeed(null,landPos=>audio.playFeed(landPos?T.MathUtils.clamp(landPos.x/4.5,-.85,.85):0));else{view?.addFood();if(s.settings.speed<=600)audio.playFeed(0)}}}if(s.births>lastBirths){lastBirths=s.births;if(s.settings.speed<=3600)audio.playHatch()}if(t-lastUI>500)view?.sync(s)}
 try{view?.frame(s,dt,elapsedVisual)}catch(err){console.error(err);view=null;toast('Rendering dihentikan karena error WebGL.')}
 pushAudioMix(dt);
 if(t-lastUI>=500){lastUI=t;renderUI(dirty);syncWeatherUI();dirty=false}
 if(t-fpsStart>=2000){$('fps').textContent=Math.round(frames*1000/(t-fpsStart))+' FPS';fpsStart=t;frames=0;if(s.settings.lighting==='real')view?.setLight('real')}
 if(t-lastSave>=10000){lastSave=t;save()}
}
renderUI(true);syncWeatherUI(true);syncAudioUI();icons();requestAnimationFrame(loop);if(loadNotice)toast(loadNotice);
// Local testing/debug surface, read-only references for integration checks.
window.RoguePond={getState:()=>JSON.parse(JSON.stringify(s)),get selected(){return selected},get view(){return view},get audio(){return audio}};
