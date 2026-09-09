import { Play, Pause, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
export default function FocusTimer() {
 const [seconds,setSeconds]=useState(1500); const [running,setRunning]=useState(false);
 const [sessions,setSessions]=useState(()=>Number(localStorage.getItem('learnito-focus-sessions')||0));
 useEffect(()=>{if(!running)return;const timer=setInterval(()=>setSeconds(value=>{if(value>1)return value-1;clearInterval(timer);setRunning(false);setSessions(count=>{const next=count+1;localStorage.setItem('learnito-focus-sessions',next);return next});return 0}),1000);return()=>clearInterval(timer)},[running]);
 const time=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'); const reset=()=>{setRunning(false);setSeconds(1500)};
 return <section className="premium-panel" aria-labelledby="focus-title"><p className="eyebrow">Study companion</p><h2 id="focus-title">Focus timer</h2><p className="muted">Focus on one topic for 25 minutes, then take a short break.</p><p style={{color:'#2563eb',fontSize:'2.2rem',fontWeight:900,letterSpacing:'0.06em',margin:'18px 0',textAlign:'center'}} aria-live="polite">{time}</p><div className="timer-actions"><button type="button" className="timer-start" onClick={()=>setRunning(value=>!value)} disabled={seconds===0}>{running?<Pause size={17}/>:<Play size={17}/>}{running?'Pause':'Start'}</button><button type="button" className="timer-reset" onClick={reset}><RotateCcw size={17}/> Reset</button></div><p className="muted" style={{fontSize:'0.8rem',margin:'14px 0 0',textAlign:'center'}}>{sessions} completed on this device</p></section>;
}
