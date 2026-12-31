import {refreshPlacementKey} from './save';
import {BUILDING} from './ids';
type Obj=Record<string,any>;
export function mergeGovernorOffice(home:Record<string,any>):string[]{
  const changes:string[]=[],buildings=home.buildingdata??{};
  const entries=Object.entries(buildings) as Array<[string,Obj]>;
  const halls=entries.filter(([,b])=>Number(b.t)===BUILDING.governor),cages=entries.filter(([,b])=>Number(b.t)===114);
  const keep=halls[0]??cages[0];
  if(keep){
    const [key,building]=keep;
    if(Number(building.t)!==BUILDING.governor){building.t=BUILDING.governor;changes.push('convert:'+key);}
    home.champion??=[];
    // Old chamber exports may contain reserve progress absent from champion[].
    for(const [,old]of [...halls,...cages]){
      let frozen:Obj[]=[];
      try{frozen=typeof old.fz==='string'?JSON.parse(old.fz):old.fz??[];}catch{throw new Error('Invalid champion reserve data; migration stopped.');}
      for(const champion of frozen){
        if(!home.champion.some((g:Obj)=>Number(g.t)===Number(champion.t))){home.champion.push({...champion,status:1});changes.push('reserve:'+champion.t);}
      }
    }
    for(const [oldKey,old]of [...halls,...cages]){
      if(oldKey===key)continue;
      delete buildings[oldKey];changes.push('merge:'+oldKey);
      for(const field of ['buildinghealthdata','buildingresources']){
        for(const id of new Set([oldKey,String(old.id??oldKey),'b'+String(old.id??oldKey)]))if(home[field])delete home[field][id];
      }
    }
  }
  const stock=home.researchdata;
  if(stock&&('b114'in stock||'bl114'in stock)){
    stock.b119=keep?0:Math.min(1,Number(stock.b119??0)+Number(stock.b114??0));
    if('bl114'in stock)stock.bl119=Math.max(Number(stock.bl119??1),Number(stock.bl114));
    delete stock.b114;delete stock.bl114;changes.push('stored:114');
  }
  for(const template of home.savetemplate??[]){
    const data=typeof template.data==='string'?JSON.parse(template.data):template.data;
    if(!data||typeof data!=='object')continue;
    let edited=false,kept=false;
    for(const [key,node]of Object.entries(data) as Array<[string,Obj]>){
      if(![114,119].includes(Number(node?.type)))continue;
      if(kept){delete data[key];edited=true;}else{kept=true;if(Number(node.type)===114){node.type=119;edited=true;}}
    }
    if(edited){template.data=typeof template.data==='string'?JSON.stringify(data):data;changes.push('template:'+template.slotid);}
  }
  if(changes.some(c=>c.startsWith('merge:')))refreshPlacementKey(home);
  return changes;
}

