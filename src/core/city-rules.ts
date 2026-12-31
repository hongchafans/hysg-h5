type Json=Record<string,any>;
// Permanent purchases in the local catalog. The server validates the price
// again on commit. The UI can only request the next tier.
export const goods={
  BEW:{name:'增雇苦工',prices:[250,500,1000,2000]},
  ENL:{name:'扩建城池',prices:[50,100,150,200,250,300]},
} as const;
export type Good=keyof typeof goods;
export function price(store:Json|undefined,key:Good):number|undefined{
  return goods[key].prices[Number(store?.[key]?.q??0)];
}
export function workersOwned(store:Json|undefined):number{
  return Math.min(5,1+Math.max(0,Number(store?.BEW?.q??0)));
}

export const ORDINARY_YARD_BOUNDS={width:1000,height:800} as const;
export type OrdinaryYardBounds={width:number;height:number};

// Apply each expansion with integer dimensions, then round up to the 20-unit grid.
export function ordinaryYardBounds(storeData:unknown):OrdinaryYardBounds {
  const store=storeData&&typeof storeData==='object'?storeData as Json:{};
  let width:number=ORDINARY_YARD_BOUNDS.width,height:number=ORDINARY_YARD_BOUNDS.height;
  for(const key of ['ENL','ENLI']){
    if(!store[key])continue;
    const quantity=Number(store[key].q);
    if(!Number.isSafeInteger(quantity)||quantity<0||quantity>20)throw new Error('Invalid yard expansion quantity');
    for(let count=0;count<quantity;count++){
      width=Math.trunc(width*1.1);height=Math.trunc(height*1.1);
    }
    width=Math.ceil(width/20)*20;height=Math.ceil(height/20)*20;
  }
  return {width,height};
}


// STORE's resource offers use a fraction of total storage. At exactly the
// remaining capacity only the fill offer is available.
export function resourceOffer(resources:Json,item:string){
  if(!/^BR[1-4][1-3]$/.test(item))return;
  const resource='r'+item[2],tier=Number(item[3]);
  const current=resources[resource],capacity=resources[resource+'max'];
  if(!Number.isSafeInteger(current)||current<0||!Number.isSafeInteger(capacity)||capacity<=0)return;
  const remaining=capacity-current;
  const quantity=tier===3?remaining:capacity*(tier===1?.1:.5);
  if(quantity<=0||(tier!==3&&quantity>=remaining))return;
  const price=resourceCost(quantity);
  return {resource,price,amount:Math.ceil(quantity),points:Math.ceil(quantity*.3)};
}

// STORE.GetTimeCost waives the last five minutes except for a hatchery queue.
export function timeCost(seconds:number,waiveLastMinutes=true){
  const s=Math.max(0,Math.floor(seconds));
  return waiveLastMinutes&&s<=300?0:Math.min(Math.ceil(s/180),Math.floor(Math.sqrt(s*.8)));
}
export const resourceCost=(amount:number)=>Math.ceil(Math.pow(Math.sqrt(amount/2),.75));
