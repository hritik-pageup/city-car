'use client'
import {useEffect,useRef,useState} from 'react'
import dynamic from 'next/dynamic'
import {useGame,usePrefs,set,save,keys,actions,recordKey} from './input/state'
import {cars,districts,paint,paintNames,loops} from './world/roads'
import {poster} from './rendering/poster'
import {time} from './events/trial'
import {unlock,sound} from './audio/audio'
import {REAL,getMap,resolve,load,car,toLatLng} from './world/realmap'
const Showroom=dynamic(()=>import('./rendering/Showroom'),{ssr:false})
const Scene=dynamic(()=>import('./rendering/Scene'),{ssr:false})
const paths={
 sound:'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
 mute:'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6',
 settings:'M4 7h6m4 0h6M4 17h10m4 0h2 M10 4h4v6h-4zM14 14h4v6h-4z',
 car:'M3 16v-5l2-1 2-5h10l2 5 2 1v5H3z M5 16v3m14-3v3M5 10h14M6 13h2m8 0h2',
 pin:'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13z M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 arrow:'M3 12h17m-7-7 7 7-7 7',close:'M5 5l14 14M5 19 19 5',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 6v6l4 2'}
function Icon({id}:{id:keyof typeof paths}){return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={paths[id]}/></svg>}
const controls=[['W / ↑','Accelerate'],['S / ↓','Brake & reverse'],['A D / ← →','Steer'],['Space','Handbrake'],['Q / E','Indicators'],['C','Camera'],['R','Recover'],['T','City tour'],['N','Navigate (real map)'],['Esc','Pause']]
function start(){
 if(usePrefs.getState().route===REAL&&!getMap()){set({overlay:'Real Map'});return}
 unlock();keys.clear();Object.assign(actions,{signal:0,camera:0,tour:false,recover:false})
 history.replaceState(null,'','/play')
 set(s=>({mode:'drive',session:s.session+1,overlay:'',ready:false,result:null}))
}
function home(){history.replaceState(null,'','/');set({mode:'home',overlay:''})}
function pause(){keys.clear();sound(false);set({mode:'pause'})}
function resume(){unlock();set({mode:'drive',overlay:''})}
function close(){set({overlay:''})}
export default function Game(){
 const {mode,overlay,result,ready,session}=useGame()
 const prefs=usePrefs(),{model,color,route,records,weather,quality}=prefs
 const canvas=useRef<HTMLCanvasElement>(null)
 const best=records[recordKey(route,model)]
 const [query,setQuery]=useState(''),[dest,setDest]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false)
 const place=route===REAL?(getMap()?.name||'Real map'):districts[route]
 async function go(text:string,to=''){
 setBusy(true);setStatus('Finding location…')
 try{
 const p=await resolve(text),d=to.trim()?await resolve(to):undefined
 setStatus('Loading roads & buildings around '+p.name+'…')
 await load(p,d);save({route:REAL});setBusy(false);setStatus('');start()
 }catch(e){setBusy(false);setStatus(e instanceof Error?e.message:'Something went wrong.')}
 }
 function navigate(){
 const {lat,lng}=toLatLng(car.x,car.z)
 setQuery(lat.toFixed(5)+', '+lng.toFixed(5));setDest('');setStatus('')
 if(useGame.getState().mode==='drive')pause()
 set({overlay:'Real Map'})
 }
 useEffect(()=>{
 usePrefs.persist.rehydrate()
 function blur(){keys.clear();if(useGame.getState().mode==='drive')pause()}
 function down(e:KeyboardEvent){
 const {mode,overlay}=useGame.getState()
 if(e.repeat)return
 if(e.code==='Escape'){if(overlay)close();else if(mode==='drive')pause();else if(mode==='pause')resume();return}
 if(overlay)return
 if(mode==='home'&&e.code==='Enter'&&!(e.target instanceof HTMLButtonElement))start()
 if(mode!=='drive')return
 e.preventDefault();keys.add(e.code)
 if(e.code==='KeyN'&&usePrefs.getState().route===REAL){navigate();return}
 if(e.code==='KeyQ'||e.code==='KeyE'){const side=e.code==='KeyQ'?-1:1;actions.signal=actions.signal===side?0:side}
 if(e.code==='KeyC')actions.camera=(actions.camera+1)%5
 if(e.code==='KeyR')actions.recover=true
 if(e.code==='KeyT')actions.tour=!actions.tour
 }
 function up(e:KeyboardEvent){keys.delete(e.code)}
 window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur)
 return ()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);sound(false)}
 },[])
 useEffect(()=>{if(canvas.current)poster(canvas.current,paint[color],model,weather>0)},[mode,model,color,weather])
 useEffect(()=>{if(mode!=='drive')sound(false)},[mode])
 const settings=<button className="square" aria-label="Settings" onClick={()=>set({overlay:'Settings'})}><Icon id="settings"/></button>
 const garage=()=>set({overlay:'Garage'})
 return <main>
 {mode==='home'?<>
 <canvas ref={canvas} className="art"/>
 <header><div className="brand"><i/>JBP</div><div className="flex gap-3"><button className="square" aria-label={prefs.sound?'Mute':'Enable sound'} onClick={()=>save({sound:!prefs.sound})}><Icon id={prefs.sound?'sound':'mute'}/></button>{settings}</div></header>
 <section className="hero">
 <div className="eyebrow"><span/> JABALPUR · MADHYA PRADESH</div>
 <h1>JABALPUR<br/><strong>RACING</strong></h1>
 <div className="buttons"><button className="primary" onClick={start}>Drive <Icon id="arrow"/></button><button onClick={garage}><Icon id="car"/> Garage</button><button onClick={()=>set({overlay:'Real Map'})}><Icon id="pin"/> Real map</button></div>
 </section>
 <footer>
 <button onClick={()=>set({overlay:'District'})}><Icon id="pin"/><div><small>District</small>{place}</div>⌄</button>
 <button onClick={garage}><Icon id="car"/><div><small>Vehicle</small>{cars[model].name}</div>⌄</button>
 <div><Icon id="clock"/><div><small>Personal best</small>{time(best)}</div></div>
 <button className="controls" onClick={()=>set({overlay:'Controls'})}><kbd>⌨</kbd> Controls</button>
 </footer></>:<>
 <Scene key={session}/>
 {!ready&&<div className="loading">Building city…</div>}
 </>}
 {(overlay||mode==='pause'||mode==='result')&&<div className="veil"><article className={overlay==='Garage'?'garage':undefined} role="dialog" aria-label={overlay||mode}>
 {overlay&&<button aria-label="Close" className="square close" onClick={close}><Icon id="close"/></button>}
 <h2>{overlay||(mode==='pause'?'Paused':result?.won?'You Win!':'You Lost – Time’s Up!')}</h2>
 {overlay==='Garage'?<>
 <div className="garageGrid"><Showroom model={model} color={color}/><div className="garageList">
 {cars.map((car,i)=><button key={i} aria-pressed={i===model} className={'row '+(i===model?'selected':'')} onClick={()=>save({model:i})}>{car.name}<small>{car.type}</small></button>)}
 </div></div><div className="finishChoice"><small>Paint / {paintNames[color]}</small><div className="paints">{paint.map((p,i)=><button key={i} aria-pressed={i===color} aria-label={paintNames[i]} className={'swatch '+(color===i?'chosen':'')} style={{background:p}} onClick={()=>save({color:i})}/>)}</div></div>
 <button className="primary" onClick={close}>Done</button></>:overlay==='Real Map'?<>
 <p>Drive anywhere in the real world. Search a place, paste a Google Maps link, or enter coordinates. Roads and buildings come from OpenStreetMap.</p>
 <form className="search" onSubmit={e=>{e.preventDefault();if(!busy)go(query,dest)}}>
 <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Start: place · 23.18, 79.95 · maps link" autoFocus disabled={busy}/>
 <input value={dest} onChange={e=>setDest(e.target.value)} placeholder="Destination (optional, up to ~2.8 km away)" disabled={busy}/>
 <button className="primary" disabled={busy}>{busy?'Loading…':dest.trim()?'Navigate':'Drive here'}</button>
 </form>
 {status&&<p className="status">{status}</p>}
 {[['Jabalpur Railway Station','Jabalpur'],['India Gate, Delhi','India Gate'],['Times Square, New York','Times Square'],['Shibuya Crossing, Tokyo','Shibuya'],['Piccadilly Circus, London','Piccadilly']].map(([q,n])=><button key={q} disabled={busy} className="row" onClick={()=>{setQuery(q);go(q,dest)}}>{n}<small>{q.split(', ').pop()}</small></button>)}
 </>:overlay==='District'?<>{districts.map((d,i)=><button key={i} className={'row '+(route===i?'selected':'')} onClick={()=>{save({route:i});close()}}>{d}<small>{((loops[i].length-1)/200).toFixed(2)} km</small></button>)}<button className="row" onClick={()=>set({overlay:'Real Map'})}>Real world map<small>Any location</small></button></>:overlay==='Settings'?<>
 <button className="row" onClick={()=>save({weather:(weather+1)%3})}>Weather <b>{['Clear','Rain','Storm'][weather]}</b></button>
 <button className="row" onClick={()=>save({quality:(quality+1)%3})}>Graphics <b>{['Lite','Balanced','High'][quality]}</b></button>
 <button className="row" onClick={()=>save({sound:!prefs.sound})}>Sound <b>{prefs.sound?'On':'Off'}</b></button>
 <button className="row" onClick={()=>save({blur:!prefs.blur})}>Speed blur <b>{prefs.blur?'On':'Off'}</b></button>
 <button className="row" onClick={()=>save({traffic:!prefs.traffic})}>Traffic &amp; obstacles <b>{prefs.traffic?'On':'Off'}</b></button></>:mode==='result'&&result?<>
 <p>{place} · {cars[model].name}</p>
 <h2>{result.won?time(result.time):result.passed+' of '+result.gates+' gates reached'}</h2>
 <dl className="stats">{[
  ['Time limit',time(result.limit)],
  result.won?['Time to spare',(result.limit-result.time).toFixed(2)+' s']:['Time used',time(result.time)],
  ['Gates',result.passed+' / '+result.gates],
  ['Top speed',Math.round(result.top*3.6)+' km/h'],
  ['Average speed',Math.round(result.distance/(result.time||1)*3.6)+' km/h'],
  ['Distance',(result.distance/1000).toFixed(2)+' km'],
  ['Drift points',result.points],
  ['Crashes',result.crashes],
  ['Damage',Math.round(result.damage*100)+'%'],
  ...(route===REAL?[]:[['Personal best',time(best)]]),
 ].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
 {result.splits.length>0&&<p>Splits: {result.splits.map((s,i)=>(i+1)+') '+time(s)).join('  ·  ')}</p>}
 <div className="buttons"><button className="primary" onClick={start}>Retry Race</button><button onClick={home}>Main Menu</button></div></>:<>
 <p>After the countdown, pass the checkpoints in order and reach the finish before the time runs out. On the real map, set a destination to race; without one you can roam the roads freely.</p>
 <div className="grid grid-cols-2 gap-3 my-6">{controls.map(([k,v])=><div key={v}><kbd>{k}</kbd> {v}</div>)}</div>
 {mode==='pause'&&<><div className="buttons"><button className="primary" onClick={resume}>Resume</button>{settings}</div>{route===REAL&&<button className="row" onClick={navigate}>Navigate to a place<small>Press N while driving</small></button>}{route===REAL&&<button className="row" onClick={()=>{const {lat,lng}=toLatLng(car.x,car.z);location.href='/street-view?lat='+lat.toFixed(6)+'&lng='+lng.toFixed(6)}}>Street view here<small>Real photos near your car</small></button>}<button className="row" onClick={start}>Retry Race</button><button className="row" onClick={home}>Main menu</button></>}
 </>}
 </article></div>}
 </main>
}