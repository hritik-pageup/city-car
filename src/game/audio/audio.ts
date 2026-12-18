let ctx:AudioContext,engine:OscillatorNode,volume:GainNode,hiss:GainNode,skid:GainNode
export function unlock(){
 if(!ctx){
 ctx=new AudioContext()
 volume=ctx.createGain();volume.gain.value=0;volume.connect(ctx.destination)
 engine=ctx.createOscillator();engine.type='triangle';engine.connect(volume);engine.start()
 const buf=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
 const data=buf.getChannelData(0)
 for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
 function noise(freq:number){
 const node=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain()
 node.buffer=buf;node.loop=true;filter.type='bandpass';filter.frequency.value=freq
 node.connect(filter).connect(gain).connect(volume);node.start()
 return gain
 }
 hiss=noise(4300);skid=noise(1350);noise(180).gain.value=.55
 }
 void ctx.resume()
}
export function sound(on:boolean,v=0,slip=0,rain=0){
 if(!ctx)return
 const t=ctx.currentTime
 volume.gain.setTargetAtTime(on?.105:0,t,.04)
 engine.frequency.setTargetAtTime(42+Math.abs(v)*2.1+(Math.abs(v)%13)*4,t,.07)
 hiss.gain.value=.12*rain;skid.gain.value=Math.min(1,slip/40)
}