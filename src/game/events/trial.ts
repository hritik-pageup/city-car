export function time(s:number){return s?Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0'):'–:––.––'}
