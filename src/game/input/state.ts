import {create} from 'zustand'
import {persist} from 'zustand/middleware'
export const usePrefs=create(persist(()=>({model:4,route:0,color:5,weather:1,quality:1,sound:true,blur:false,records:{} as Record<string,number>}),{name:'ncr-v1',version:2,migrate:(s:any)=>({...s,model:4,color:5}),skipHydration:true}))
export type Mode='home'|'drive'|'pause'|'result'
export const useGame=create(()=>({mode:'home' as Mode,overlay:'',session:0,elapsed:0,points:0,ready:false}))
export const set=useGame.setState,save=usePrefs.setState
export const keys=new Set<string>()
export const actions={recover:false,camera:0,tour:false}
export function finish(elapsed:number,points:number){
const {records,model,route}=usePrefs.getState(),key=route+'-'+model
save({records:{...records,[key]:Math.min(records[key]||Infinity,elapsed)}})
set({mode:'result',elapsed,points})
keys.clear()
}