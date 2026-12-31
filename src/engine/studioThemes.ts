export const THEMES=[
 {id:'pearl',label:'Pearl Liquid',accent:'#de753c'},
 {id:'neon',label:'Tron Neon',accent:'#ff942e'},
 {id:'midnight',label:'Midnight',accent:'#79aaff'},
 {id:'aurora',label:'Aurora',accent:'#99f1d6'},
] as const;
export type StudioTheme=typeof THEMES[number]['id'];
export function normalizeTheme(value:unknown):StudioTheme{return THEMES.some(t=>t.id===value)?value as StudioTheme:'pearl';}
export const THEME_STORAGE='tron_player_theme_v1';
