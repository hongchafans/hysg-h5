import type { ArtState } from './catalog';
import {ruinedTowerSkins} from './tower-ruin-skins';
import {ruinedResourceSkins} from './resource-ruin-skins';
import {ruinedWarehouseSkins} from './warehouse-ruin-skin';
import {ruinedGovernorSkins} from './governor-ruin-skin';
import {ruinedSupportSkins,ruinedWallLevelSkins} from './support-wall-ruin-skins';
import {ruinedBarracksTransportSkins} from './barracks-transport-ruin-skins';
import {ruinedWarDrillSkins} from './war-drill-ruin-skin';
export {ruinedWallLevelSkins} from './support-wall-ruin-skins';
export type Skin = { label: string; url: string; width: number; height: number; anchorX: number; anchorY: number };
// Display dimensions and anchors are independent of the placement footprint.
export const approvedSkins: Readonly<Record<number, Skin>> = Object.freeze({
  // Align resource buildings to the front edge of the grass plane, above the curb.
  1: { label:'伐木场', url:'/assets/buildings/lumber-mill/body.png', width:123, height:108, anchorX:676/1347, anchorY:1134/1183 },
  2: { label:'采石场', url:'/assets/buildings/quarry/body.png', width:123, height:123*948/1252, anchorX:620/1252, anchorY:896/948 },
  3: { label:'铁矿场', url:'/assets/buildings/iron-mine/body.png', width:123, height:123*1196/1363, anchorX:676.2524552563576/1363, anchorY:1165.577305595354/1196 },
  4: { label:'粮草场', url:'/assets/buildings/grain-farm/body.png', width:123, height:123*976/1405, anchorX:713.7712452121168/1405, anchorY:923.7749704025945/976 },
  5: { label:'运兵车', url:'/assets/buildings/troop-transport/body.png', width:108.55232100708103, height:101.61290322580645, anchorX:653.75/1314, anchorY:1268.675/1230 },
  6: { label:'仓库', url:'/assets/buildings/warehouse/body.png', width:100*1274/1131, height:100*1215/1131, anchorX:614.8597966849802/1274, anchorY:1176.9878748269543/1215 },
  7: { label:'宝箱', url:'/assets/buildings/treasure-chest/body.png', width:39, height:37, anchorX:0.4856366459627329, anchorY:0.8525798525798526 },
  8: { label:'兵法学院', url:'/assets/buildings/military-academy/body.png', width:181.12699822380108, height:160.33747779751332, anchorX:0.488137409403885, anchorY:0.9845083726054259 },
  19: { label:'演武场', url:'/assets/buildings/war-drill/body.png', width:141*1233/1192, height:141*1275/1192, anchorX:569.8670212765958/1233, anchorY:1268.80585106383/1275 },
  // Complete contact bounds include projecting steps and decorative stone posts.
  13: { label:'招兵场', url:'/assets/buildings/recruitment-ground/body.png', width:166.05298013245033*1440/1393, height:166.05298013245033*1104/1393, anchorX:654.6875/1440, anchorY:1152.46875/1104 },
  14: { label:'主城', url:'/assets/buildings/headquarters/body.png', width:1504*286/1384, height:1046*286/1384, anchorX:780/1504, anchorY:1021/1046 },
  15: { label:'兵营', url:'/assets/buildings/barracks/body.png', width:270*1641/1588, height:270*998/1588, anchorX:810.3158700431421/1641, anchorY:957.2814405747246/998 },
  20: { label:'抛石塔', url:'/assets/buildings/catapult/body.png', width:77.25774754346183, height:98.39758125472412, anchorX:0.5171738989311692, anchorY:0.9759340539712162 },
  21: { label:'弓箭塔', url:'/assets/buildings/archer-tower/body.png', width:87.4679802955665, height:102.57471264367817, anchorX:0.5038741087886403, anchorY:0.9342513524213845 },
  22: { label:'警卫营', url:'/assets/buildings/guard-post/body.png', width:160, height:160*1045/1470, anchorX:.5, anchorY:1 },
  23: { label:'火箭楼', url:'/assets/buildings/fire-tower/body.png', width:83, height:102.08045977011494, anchorX:0.5065154573929271, anchorY:0.946112504630703 },
  25: { label:'强弩楼', url:'/assets/buildings/crossbow/body.png', width:78.946875, height:85.8375, anchorX:0.502432632099863, anchorY:0.982771917244712 },
  26: { label:'训练场', url:'/assets/buildings/training-ground/body.png', width:148*1353/1301, height:148*1145/1301, anchorX:668.75/1353, anchorY:1159.2525337837837/1145 },
  119: { label:'都督府', url:'/assets/buildings/governor-office/body.png', width:213.45045045045046, height:214.47747747747746, anchorX:0.5016038492381716, anchorY:0.9886272944932163 },
  17: { label:'初始城墙', url:'/assets/buildings/wall/level-1/body.png', width:42, height:48.4, anchorX:.5, anchorY:0.998446080734482 }
});
/** All warehouse fill states share a single footprint and anchor. */
export const warehouseFillSkins:Readonly<Record<'empty'|'medium'|'full',Skin>>=Object.freeze({
  empty:approvedSkins[6],
  medium:{...approvedSkins[6],url:'/assets/buildings/warehouse/body-medium.png'},
  full:{...approvedSkins[6],url:'/assets/buildings/warehouse/body-full.png'},
});
export const wallVariants: Readonly<Record<string, Skin>> = Object.freeze({
  wood: approvedSkins[17],
  stone: { ...approvedSkins[17], label:'灰石城墙', url:'/assets/buildings/wall/level-2/body.png' },
  reinforcedStone: { ...approvedSkins[17], label:'深灰石城墙', url:'/assets/buildings/wall/level-3/body.png' },
  gold: { ...approvedSkins[17], label:'金色城墙', url:'/assets/buildings/wall/level-4/body.png' },
  green: { ...approvedSkins[17], label:'绿色城墙', url:'/assets/buildings/wall/level-5/body.png' }
});
export const destroyedSkins:Readonly<Record<number,Skin>>=Object.freeze({
  ...ruinedTowerSkins,
  ...ruinedResourceSkins,
  ...ruinedWarehouseSkins,
  ...ruinedGovernorSkins,
  ...ruinedSupportSkins,
  ...ruinedBarracksTransportSkins,
  ...ruinedWarDrillSkins,
  17:ruinedWallLevelSkins[1],
  14:{...approvedSkins[14],url:'/assets/buildings/headquarters/ruin.png'}
});
export const wallLevelSkins:Readonly<Record<number,Skin>> = Object.freeze({
  1:wallVariants.wood,2:wallVariants.stone,3:wallVariants.reinforcedStone,
  4:wallVariants.gold,5:wallVariants.green
});
/** Wall art follows actual level; explicit variants remain preview-only. */
export function skinForLevel(type:number,level:number,state:ArtState,wallVariant?:string):Skin|undefined {
  const wallLevel=Math.max(1,Math.min(5,Math.floor(Number(level)||1)));
  if(type===17&&state==='destroyed')return ruinedWallLevelSkins[wallLevel];
  const skin=type===17?(wallVariant?wallVariants[wallVariant]??wallLevelSkins[wallLevel]:wallLevelSkins[wallLevel]):approvedSkins[type];
  if(!skin)return undefined;
  return state==='destroyed'?destroyedSkins[type]??skin:skin;
}
