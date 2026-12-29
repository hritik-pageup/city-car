import type {RunningGear} from '../simulation/gt'
let exhaust:OscillatorNode,load:GainNode,crash:GainNode,brakes:GainNode
let ctx:AudioContext,engine:OscillatorNode,volume:GainNode,hiss:GainNode,skid:GainNode,splash:GainNode,thunder:GainNode
export function unlock(){
 if(!ctx){
 ctx=new AudioContext()
 volume=ctx.createGain();volume.gain.value=0;volume.connect(ctx.destination)
 load=ctx.createGain();load.connect(volume)
 // Unequal exhaust pulses and a quieter, higher induction harmonic.
 engine=ctx.createOscillator()
 engine.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(10),new Float32Array([0,.58,.18,.31,.76,.16,.14,.09,.21,.06])))
 engine.connect(load);engine.start()
 exhaust=ctx.createOscillator();exhaust.type='triangle'
 const intake=ctx.createGain();intake.gain.value=.19
 exhaust.connect(intake).connect(load);exhaust.start()
 const buf=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
 const data=buf.getChannelData(0)
 for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
 function noise(freq:number){
 const node=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain()
 node.buffer=buf;node.loop=true;filter.type='bandpass';filter.frequency.value=freq
 node.connect(filter).connect(gain).connect(volume);node.start()
 return gain
 }
 brakes=noise(2650);crash=noise(145);brakes.gain.value=crash.gain.value=0
 hiss=noise(4300);skid=noise(1350);splash=noise(750);thunder=noise(90);splash.gain.value=thunder.gain.value=0;noise(180).gain.value=.55
 }
 void ctx.resume()
}
/** Short tones for the countdown, checkpoints and the result. */
export function chime(on:boolean,notes:number[],gap=.12,dur=.18){
 if(!ctx||!on)return
 notes.forEach((freq,i)=>{
  const at=ctx.currentTime+i*gap,osc=ctx.createOscillator(),gain=ctx.createGain()
  osc.type='square';osc.frequency.value=freq
  gain.gain.setValueAtTime(.07,at);gain.gain.exponentialRampToValueAtTime(.001,at+dur)
  osc.connect(gain).connect(ctx.destination);osc.start(at);osc.stop(at+dur)
 })
}
export function sound(on:boolean,v=0,slip=0,rain=0,water=0,rumble=0,gear?:RunningGear,impact=0){
 if(!ctx)return
 const t=ctx.currentTime
 volume.gain.setTargetAtTime(on?.105:0,t,.04)
 const hz=(gear?.rpm??850)/60
 engine.frequency.setTargetAtTime(hz,t,.038)
 exhaust.frequency.setTargetAtTime(hz*4.015,t,.025)
 load.gain.setTargetAtTime((gear?.shift??0)>.06?.27:gear?.throttle?1.15:.56,t,.032)
 brakes.gain.setTargetAtTime(gear?.braking?Math.min(.75,Math.abs(v)/30):0,t,.035)
 if(impact>0&&on){
  crash.gain.cancelScheduledValues(t)
  crash.gain.setValueAtTime(Math.min(7,impact*.36),t)
  crash.gain.exponentialRampToValueAtTime(.001,t+.37)
 }
 hiss.gain.value=.12*rain;splash.gain.value=Math.min(1.2,water*Math.abs(v)/220);thunder.gain.setTargetAtTime(rumble*3,t,.15);skid.gain.value=Math.min(1,slip/30,Math.abs(v)/6)
}