export {warehouseFillSkins} from './skin-definitions';

export type WarehouseFillState='empty'|'medium'|'full';
type ResourceValue=number|{Get():number};
export type WarehouseResources=Partial<Record<`r${1|2|3|4}`|`r${1|2|3|4}max`,ResourceValue>>;
/** Only stored resources r1..r4; premium currency is not warehouse stock. */
export function warehouseFillState(resources:WarehouseResources|undefined):WarehouseFillState {
  const read=(value:ResourceValue|undefined):number=>{
    const n=Number(typeof value==='object'&&value!==null?value.Get():value);
    return Number.isFinite(n)?Math.max(0,n):0;
  };
  let amount=0,capacity=0;
  for(const id of [1,2,3,4] as const){amount+=read(resources?.[`r${id}`]);capacity+=read(resources?.[`r${id}max`]);}
  if(!(capacity>0))return 'empty';
  return amount>capacity*.75?'full':amount>capacity*.5?'medium':'empty';
}
