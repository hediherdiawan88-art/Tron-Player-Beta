import type {VisualizerMode} from '../types/media';
export const VISUALIZER_MODES:{id:VisualizerMode;label:string}[]=[
 {id:'bars',label:'Spektrum'},{id:'wave',label:'Gelombang'},
 {id:'radial',label:'Radial'},{id:'particles',label:'Partikel'},
 {id:'spectrum-eq',label:'EQ Live'},{id:'ribbons',label:'Pita Aurora'},
 {id:'milkdrop',label:'MilkDrop Studio'},
];
export function normalizeVisualizerMode(value:unknown):VisualizerMode{
 return VISUALIZER_MODES.some(m=>m.id===value)?value as VisualizerMode:'bars';
}
