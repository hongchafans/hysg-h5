import {atLevel,troopLevel} from '../src/core/level-values';
import {quests} from '../src/core/quest-catalog';
import {RESOURCE_IDS} from '../src/core/ids';
import {troopSpace} from '../src/core/city-stock';
import type {Catalog} from '../src/catalog';

// The client supplies only an ID. Resource rewards can exceed storage just
// as in BASE.Fund(..., true). Never discard troops when housing is full.
export function claimQuest(home:Record<string,any>,catalog:Catalog,id:unknown){
  const q=quests.find(item=>item.id===id);
  if(!q||q.weapon)throw Error('任务尚未开放');
  if(home.quests[q.id]===2)throw Error('奖励已经领取');
  if(home.quests[q.id]!==1)throw Error('任务尚未完成');
  let value=q.reward.reduce((total,n)=>total+n,0);
  if(q.unit&&q.count){
    const {free,size}=troopSpace(home,catalog);
    const required=q.count*size(q.unit);
    if(required>free)throw Error('兵营剩余容量不足，还需 '+(required-free)+' 个位置。奖励已保留。');
    home.monsters[q.unit]=(home.monsters[q.unit]??0)+q.count;
    const costs=catalog.monsters[q.unit].props.cResource;
    value+=q.count*atLevel(costs,troopLevel(home,q.unit));
  }
  RESOURCE_IDS.forEach((key,i)=>home.resources[key]+=q.reward[i]);
  home.credits+=q.reward[4];
  home.points=Number(home.points)+Math.ceil(value/50);
  home.quests[q.id]=2;
}
