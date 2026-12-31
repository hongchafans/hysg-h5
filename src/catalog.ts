import {SANGUO_BUILDING_NAMES,SANGUO_TROOP_NAMES} from './sanguo-names';
export type Point = { x: number; y: number; width?: number; height?: number };
export type ImageEntry = [string, Point, number?];
export type ImageSet = Record<string, ImageEntry>;
export type BuildingCost=Partial<Record<'r1'|'r2'|'r3'|'r4'|'time',number>>&{
  re?:[building:number,count:number,level:number][];
};
export type Building = {
  id: number; displayName: string; name: string; size: number; group?: number;
  hp?: number[]; health?: number[]; capacity?: number[]; quantity?: number[];
  produce?: number[]; cycleTime?: number[]; repairTime?: number[]; stats?: Record<string, number>[];
  costs?: BuildingCost[]; imageData?: { baseurl: string; [level: string]: ImageSet | string };
  [field: string]: unknown;
};
export type Monster = {
  displayName:string;name:string;props:Record<string,number[]>;
  level?:number;resource?:number;time?:number;trainingCosts?:number[][];
  [field:string]:unknown;
};
export type Catalog = {
  provenance: { repository: string; commit: string; client: string; license: string };
  buildings: Record<string, Building>; monsters: Record<string, Monster>;
  sprites: Record<string, {url:string;width:number;height:number}>;
  mr2Overrides: Record<string, Partial<Building>>;
  counts: { buildings: number; monsters: number; actionScriptFiles: number; originalAssets: number };
};
export const catalog: Catalog = await fetch('/bym-original/catalog.json').then(r => {
  if (!r.ok) throw new Error(`原版目录加载失败：${r.status}`);
  return r.json();
});
for(const [id,name]of Object.entries(SANGUO_BUILDING_NAMES))catalog.buildings[id].displayName=name;
for(const [id,name]of Object.entries(SANGUO_TROOP_NAMES))catalog.monsters[id].displayName=name;
export type ArtState = 'normal' | 'damaged' | 'destroyed';
