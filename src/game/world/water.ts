// Puddle map shared by the physics and the road shader, so what you see is what the tyres hit.
export const SIZE=256      // texels per side
export const TILE=128      // metres covered before the pattern repeats
function hash(x:number,y:number){
 let h=(x*374761393+y*668265263)|0
 h=Math.imul(h^(h>>>13),1274126177)
 return ((h^(h>>>16))>>>0)/4294967295
}
function noise(x:number,y:number,period:number){
 const xi=Math.floor(x),yi=Math.floor(y),fx=x-xi,fy=y-yi
 const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy)
 const at=(i:number,j:number)=>hash(((i%period)+period)%period+period*31,((j%period)+period)%period)
 return (at(xi,yi)*(1-u)+at(xi+1,yi)*u)*(1-v)+(at(xi,yi+1)*(1-u)+at(xi+1,yi+1)*u)*v
}
export const field=new Uint8Array(SIZE*SIZE)
for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
 const u=x/SIZE,v=y/SIZE
 field[y*SIZE+x]=Math.round(255*(noise(u*10,v*10,10)*.62+noise(u*24,v*24,24)*.28+noise(u*64,v*64,64)*.1))
}
/** Noise level above which water pools, per weather (clear, rain, storm). */
export const level=[1,.6,.52]
const DEEPEST=[0,14,24] // mm
const FILM=[0,.5,1.2]   // mm of water everywhere while it rains
function sample(x:number,z:number){
 const u=((x/TILE%1)+1)%1*SIZE-.5,v=((z/TILE%1)+1)%1*SIZE-.5
 const i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j
 const at=(a:number,b:number)=>field[((b+SIZE)%SIZE)*SIZE+(a+SIZE)%SIZE]/255
 return (at(i,j)*(1-fx)+at(i+1,j)*fx)*(1-fy)+(at(i,j+1)*(1-fx)+at(i+1,j+1)*fx)*fy
}
/** Water depth in millimetres at a world position. */
export function depth(x:number,z:number,weather:number){
 if(!weather)return 0
 const t=Math.max(0,Math.min(1,(sample(x,z)-level[weather])/.22))
 return FILM[weather]+DEEPEST[weather]*t
}
