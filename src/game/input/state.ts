import {create} from 'zustand'
import {persist} from 'zustand/middleware'
export const usePrefs=create(persist(()=>({model:0,route:0,color:2,weather:1,quality:1,sound:true,blur:false,traffic:true,records:{} as Record<string,number>}),{name:'ncr-v1',version:3,migrate:(s:any)=>({...s,model:0,color:s?.color??2}),skipHydration:true}))
export type Mode='home'|'drive'|'pause'|'result'
export type Result={won:boolean,time:number,limit:number,points:number,passed:number,gates:number,top:number,distance:number,crashes:number,damage:number,splits:number[]}
export const useGame=create(()=>({mode:'home' as Mode,overlay:'',session:0,result:null as Result|null,ready:false}))
export const set=useGame.setState,save=usePrefs.setState
export const keys=new Set<string>()
export const actions={signal:0,recover:false,camera:0,tour:false}
export const recordKey=(route:number,model:number)=>'race-'+route+'-'+model
export function finish(result:Result){
 const {records,model,route}=usePrefs.getState(),key=recordKey(route,model)
 // Only wins on the fixed circuits count towards personal bests (real-map routes differ each time).
 if(result.won&&route<3)save({records:{...records,[key]:Math.min(records[key]||Infinity,result.time)}})
 set({mode:'result',result})
 keys.clear()
}