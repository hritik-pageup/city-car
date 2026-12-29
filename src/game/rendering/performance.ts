// Keep the HTML HUD at native resolution. Budget pixels only for the 3D canvas.
export function resolution(quality:number,width:number,height:number,device:number){
 const pixels=[330000,580000,1350000][quality]
 return Math.min(device,[.75,1,1.25][quality],Math.sqrt(pixels/Math.max(1,width*height)))
}

export class FrameBudget{
 private elapsed=0
 private frames=0
 private good=0
 private misses=0
 private warmup=3
 scale=1
 constructor(public quality:number){}
 sample(dt:number){
  if(this.warmup>0){this.warmup--;return}
  // Ignore tab suspension, but count genuinely slow frames.
  if(dt<=0||dt>1)return
  this.elapsed+=dt;this.frames++
  if(dt>1/38)this.misses++
  if(this.elapsed<.5||this.frames<4)return
  const average=this.elapsed/this.frames
  const uneven=this.misses>=3&&this.misses>this.frames*.09
  this.elapsed=this.frames=this.misses=0
  if(average>1/52||uneven){
   this.good=0
   if(this.quality===2)this.quality=1
   else if(this.scale>.71)this.scale=Math.max(.7,this.scale-.15)
   else this.quality=0
  }else if(average<1/58){
   // Avoid repeatedly switching expensive shader variants and shadow maps.
   if(++this.good>=10){this.good=0;this.scale=Math.min(1,this.scale+.1)}
  }else this.good=0
 }
}
