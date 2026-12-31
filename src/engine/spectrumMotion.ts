/** Normalized spectrum envelope. Time constants are real seconds, independent of refresh rate. */
export interface SpectrumBand {
  level: number;
  peak: number;
  hold: number;
}
export const freshBand = (): SpectrumBand => ({level:0,peak:0,hold:0});
const clamp = (x:number) => Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
export function stepBand(band:SpectrumBand,target:number,seconds:number):SpectrumBand {
  const dt=Math.max(0,Math.min(0.2,seconds));
  const value=clamp(target);
  const tau=value>band.level?0.038:0.145;
  band.level=clamp(band.level+(value-band.level)*(-Math.expm1(-dt/tau)));
  if(band.level>=band.peak) {
    band.peak=band.level;
    band.hold=.085;
  } else {
    // Hold briefly and release continuously toward the live bar, never below it.
    const remaining=Math.max(0,dt-band.hold);
    band.hold=Math.max(0,band.hold-dt);
    band.peak=Math.max(band.level,band.peak+(band.level-band.peak)*(-Math.expm1(-remaining/.30)));
  }
  return band;
}
/** Emerald through amber to coral; the cap reflects normalized visual level, not clipping. */
export function peakColor(level:number):string {
  const stops=[[0,25,153,95],[.43,37,184,112],[.68,230,168,49],[.86,232,80,70],[1,197,43,54]];
  const v=clamp(level);
  let i=1;while(i<stops.length-1&&v>stops[i][0])i++;
  const a=stops[i-1],b=stops[i],u=(v-a[0])/(b[0]-a[0]);
  const mix=(k:number)=>Math.round(a[k]+(b[k]-a[k])*u);
  return `rgb(${mix(1)}, ${mix(2)}, ${mix(3)})`;
}
/** Keep a deadline rather than resetting to 'now': 59–60 Hz must not fall to 30 Hz. */
export function frameDeadline(now:number,next:number,interval:number):number|null {
  if(next>0&&now+.8<next)return null;
  if(next<=0||now-next>interval*2)return now+interval;
  return next+interval;
}
