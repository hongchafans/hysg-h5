import {BUILDING} from '../core/ids';
import {approvedSkins,destroyedSkins,wallVariants,ruinedWallLevelSkins} from '../skin-definitions';
import {warehouseFillSkins} from '../warehouse-fill-skins';
import {BUILDING_FLAG_SHEETS} from '../render/building-flag-sheets';
import {ROCKET_RECOIL_URLS} from '../render/rocket-body';
import {GOVERNOR_FLAG_SHEET} from '../render/governor-flag-animation';
import {CROSSBOW_DIRECTION_FRAMES,CROSSBOW_STATIONARY_URL,CROSSBOW_DIRECTIONS_ENABLED} from '../render/crossbow-direction';
import {
  SANGUO_SHADOWS, SANGUO_HQ_RUIN_SHADOW, SANGUO_TOWER_RUIN_SHADOWS, SANGUO_RESOURCE_RUIN_SHADOWS,
  SANGUO_WAREHOUSE_RUIN_SHADOWS, SANGUO_GOVERNOR_RUIN_SHADOWS, SANGUO_SUPPORT_RUIN_SHADOWS,
  SANGUO_WALL_RUIN_SHADOWS, SANGUO_BARRACKS_TRANSPORT_RUIN_SHADOWS, type SanguoShadow
} from '../render/sanguo-shadow-definitions';

export type BuildingAsset = {
  type:number;
  role:'body'|'ruin'|'shadow'|'ruin-shadow'|'level'|'fill'|'recoil'|'direction'|'animation'|'base'|'moving-shadow';
  url:string;
};

export const shadowGroups = [
  SANGUO_SHADOWS, SANGUO_TOWER_RUIN_SHADOWS, SANGUO_RESOURCE_RUIN_SHADOWS,
  SANGUO_WAREHOUSE_RUIN_SHADOWS, SANGUO_GOVERNOR_RUIN_SHADOWS, SANGUO_SUPPORT_RUIN_SHADOWS,
  SANGUO_BARRACKS_TRANSPORT_RUIN_SHADOWS
] as const;

const ruinedShadows:Readonly<Record<number,SanguoShadow>> = {
  ...SANGUO_SHADOWS, [BUILDING.headquarters]:SANGUO_HQ_RUIN_SHADOW,
  ...SANGUO_TOWER_RUIN_SHADOWS, ...SANGUO_RESOURCE_RUIN_SHADOWS, ...SANGUO_WAREHOUSE_RUIN_SHADOWS,
  ...SANGUO_GOVERNOR_RUIN_SHADOWS, ...SANGUO_SUPPORT_RUIN_SHADOWS, ...SANGUO_BARRACKS_TRANSPORT_RUIN_SHADOWS
};
export function staticShadow(type:number,wallLevel:number,destroyed:boolean) {
  if (!destroyed) return SANGUO_SHADOWS[type];
  return type===BUILDING.wall ? SANGUO_WALL_RUIN_SHADOWS[wallLevel] : ruinedShadows[type];
}

// Preserve the load order and the renderer's capability checks. Multiple roles may share a file.
export function buildingAssets(options:{paint:boolean;direct:boolean}):BuildingAsset[] {
  const rows:BuildingAsset[]=[];
  function add(type:number,role:BuildingAsset['role'],url:string) {
    rows.push({type,role,url});
  }
  const shadows=(group:Readonly<Record<number,SanguoShadow>>,ruin=true)=>{
    for(const [id,spec] of Object.entries(group))
      add(Number(id),ruin?'ruin-shadow':'shadow',spec.url);
  };
  for(const [id,skin] of Object.entries(approvedSkins)) add(Number(id),'body',skin.url);
  for(const [id,skin] of Object.entries(destroyedSkins)) add(Number(id),'ruin',skin.url);
  for(const skin of Object.values(wallVariants)) add(BUILDING.wall,'level',skin.url);
  for(const skin of Object.values(ruinedWallLevelSkins)) add(BUILDING.wall,'ruin',skin.url);
  shadows(SANGUO_SUPPORT_RUIN_SHADOWS);
  for(const spec of Object.values(SANGUO_WALL_RUIN_SHADOWS)) add(BUILDING.wall,'ruin-shadow',spec.url);
  shadows(SANGUO_SHADOWS,false);
  shadows(SANGUO_TOWER_RUIN_SHADOWS);
  shadows(SANGUO_RESOURCE_RUIN_SHADOWS);
  shadows(SANGUO_WAREHOUSE_RUIN_SHADOWS);
  shadows(SANGUO_GOVERNOR_RUIN_SHADOWS);
  add(BUILDING.headquarters,'ruin-shadow',SANGUO_HQ_RUIN_SHADOW.url);
  if(options.direct) for(const url of ROCKET_RECOIL_URLS) add(BUILDING.flame,'recoil',url);
  for(const skin of Object.values(warehouseFillSkins)) add(BUILDING.warehouse,'fill',skin.url);
  shadows(SANGUO_BARRACKS_TRANSPORT_RUIN_SHADOWS);
  if(CROSSBOW_DIRECTIONS_ENABLED) {
    add(BUILDING.crossbow,'direction',CROSSBOW_STATIONARY_URL);
    for(const frame of CROSSBOW_DIRECTION_FRAMES) add(BUILDING.crossbow,'direction',frame.url);
  }
  if(options.paint) {
    add(BUILDING.governor,'animation',GOVERNOR_FLAG_SHEET);
    for(const [id,spec] of Object.entries(BUILDING_FLAG_SHEETS)) {
      const type=Number(id);
      for(const url of spec.highResolution?.fullFrameUrls??[spec.url]) add(type,'animation',url);
      if(spec.baseUrl) add(type,'base',spec.baseUrl);
      if(spec.shadow && options.direct) add(type,'moving-shadow',spec.shadow.url);
    }
  }
  return rows;
}
