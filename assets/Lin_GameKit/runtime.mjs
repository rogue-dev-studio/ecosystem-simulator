// Three.js. Call after mixer.update(dt) on each frame. Values 0..1.
export function customize(root,values={},hidden=[]){
 root.traverse(m=>{
 if(!m.isMesh)return
 const part=m.name.startsWith('Part_')?m.name:m.parent?.name||''
 if(part.startsWith('Part_'))m.visible=!hidden.includes(part)
 for(const [key,v] of Object.entries(values)){
 const i=m.morphTargetDictionary?.[key]
 if(i!=null)m.morphTargetInfluences[i]=Math.max(0,Math.min(1,v))
 }
 })
}
// customize(gltf.scene,{Waist:0.6,Build:0.4,Shoulders:0.2},['Part_Horns'])
