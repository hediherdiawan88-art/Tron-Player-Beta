// Original procedural shaders by Tron Player, intentionally not copied from third-party preset packs.
// Butterchurn's public preset structure receives trusted, bundled functions only.
type Vars=Record<string,number>;
const identity=(v:Vars)=>v;
const shared=`vec2 pt=(uv-vec2(.5))*vec2(resolution.x/max(resolution.y,1.0),1.0);
float rr=length(pt);
float aa=atan(pt.y,pt.x);
float drive=clamp(bass_att*.32+mid_att*.12+treb_att*.08,0.0,1.0);
vec3 trail=texture(sampler_main,uv).rgb;
`;
const programs=[
 {name:'Tron Tunnel',body:`
 float z=1.0/max(rr,.055);
 float hoops=pow(.5+.5*cos(z*2.3-time*2.15+drive*.65),14.0);
 float beams=pow(.5+.5*cos(aa*10.0+time*.27+rr*3.0),16.0);
 float pulse=exp(-abs(rr-.39-drive*.05)*22.0);
 vec3 copper=vec3(1.0,.27,.035);
 vec3 cyan=vec3(.015,.68,1.0);
 ret=(hoops*copper + beams*cyan*.7)*smoothstep(.025,.18,rr)*(.60+drive*.9) + pulse*cyan*.28 + trail*.30;
 ret*=exp(-rr*.65);`},
 {name:'Aurora Plasma',body:`
 float f=sin(pt.x*5.4+time*.6)+sin(pt.y*8.0+time*.38)+sin(rr*12.0-time*.62);
 float ribbon=exp(-abs(pt.y-.13*sin(pt.x*4.1+time*.8))*10.0);
 float veil=pow(.5+.5*sin(f*2.7+drive*.95),4.0);
 vec3 color=mix(vec3(.33,.025,.78),vec3(.04,.85,.68),.5+.5*sin(f+time*.35));
 ret=color*(veil*.56+ribbon*(.28+.54*drive))+trail*.42;
 ret*=.9-smoothstep(.65,1.5,rr)*.65;`},
 {name:'Prismatic Bloom',body:`
 float petal=abs(cos(aa*6.0+time*.4));
 float edge=exp(-abs(rr-(.16+.24*petal+.055*drive))*31.0);
 float rings=pow(.5+.5*cos(rr*35.0-petal*5.0-time*1.1),12.0);
 vec3 color=.48+.48*cos(vec3(.0,2.13,4.2)+aa*3.0+rr*5.0+time*.35);
 ret=color*(edge*(.72+drive*.4)+rings*.35)*exp(-rr*1.8)+trail*.32;`},
 {name:'Cosmic Horizon',body:`
 float horizon=sin(pt.x*4.8+time*.8)*.11+sin(pt.x*8.5-time*.52)*.055;
 float line=exp(-abs(pt.y-horizon)*22.0);
 float other=exp(-abs(pt.y+horizon+.17)*16.0);
 float mist=exp(-abs(pt.y)*3.8)*(.3+.25*cos(pt.x*2.0+time*.25));
 float lanes=pow(.5+.5*sin(pt.x*22.0+pt.y*17.0+time*.8),18.0)*exp(-abs(pt.y)*5.0);
 ret=vec3(.05,.61,.97)*line*(.55+drive*.8)+vec3(1.0,.26,.05)*other*.65+vec3(.21,.12,.57)*(mist+lanes*.4)+trail*.4;`},
 {name:'Solar Vortex',body:`
 float spiral=pow(.5+.5*sin(aa*5.0-rr*19.0+time*.75),8.0);
 float corona=exp(-abs(rr-.30-drive*.06)*17.0);
 float streak=pow(.5+.5*sin(aa*22.0+rr*4.0-time*.3),14.0)*exp(-abs(rr-.42)*6.0);
 ret=vec3(1.0,.31,.035)*(spiral*.56+corona*.75)*(0.75+drive*.35)+vec3(.04,.4,.92)*streak*.45+trail*.26;`},
] as const;
export const MILKDROP_NAMES=programs.map(p=>p.name);
export function makeMilkdropPreset(index:number){
 const entry=programs[(index%programs.length+programs.length)%programs.length];
 return {
  baseVals:{decay:.92,gammaadj:1.02,wave_mode:index%4,wave_a:.36,wave_r:1,wave_g:.42,wave_b:.13,wave_scale:1.15,wave_thick:1,wave_brighten:0,additivewave:1,mv_a:0,zoom:1.018,warp:.08,rot:.005,wrap:0},
  init_eqs:identity,
  frame_eqs:(v:Vars)=>{v.zoom=1.005+Math.min(.03,Math.max(0,v.bass_att||0)*.007);v.rot=.005*Math.sin((v.time||0)*.33);return v;},
  pixel_eqs:'',
  waves:[],shapes:[],
  warp:'shader_body {ret=texture(sampler_main,uv).rgb*.94;}',
  comp:`shader_body {${shared}${entry.body} ret=clamp(ret,0.0,1.0);}`,
 };
}
