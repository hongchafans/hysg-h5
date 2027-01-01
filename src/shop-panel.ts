import {formatAmount} from './format';
import {RESOURCE_NAMES} from './sanguo-names';
import type {CityOrder} from './protocol/city-order';
import {activeBoost,boosts} from './core/recruitment';
import {goods,price,resourceOffer,ordinaryYardBounds,yardExpansionCount,workersOwned,type Good} from './core/city-rules';
import {RESOURCE_IDS} from './core/ids';
import {block,button,classic,list,text} from './panel';

type Data=Record<string,any>;
const tiers=['10%','50%','补满'];

export function shop(h:Data,focus:number,open:(n:number)=>void,order:(cmd:CityOrder)=>Promise<void>,inventory:()=>void,now:number,back?:()=>void){
  const active=classic('商店','shop',720,490);
  const tabs=block(list,'shop-tabs');
  for(const [index,name] of ['城池建设','资源','加速'].entries()){
    const tab=button(name,()=>open(index===2?-1:index),tabs);
    tab.setAttribute('aria-pressed',String(index===(focus<0?2:Number(focus>0))));
  }
  const items=block(list,'shop-items');
  function draw(item:string,name:string,status:string,tier:string,cost?:number,amount?:number){
    const card=block(items,'shop-item '+item);
    text(card,name,'strong');text(card,status);
    block(card,'shop-icon');block(card,'shop-tier',tier);
    block(card,'shop-price',cost===undefined?'已达上限':formatAmount(cost)+' 急速令');
    const buy=button('购买',async()=>{
      if(cost===undefined)return;
      const scroll=items.scrollTop;
      await order({kind:'buy',item,price:cost,amount});
      if(active()){
        open(focus);
        const next=list.querySelector('.shop-items');
        if(next)next.scrollTop=scroll;
      }
    },card);
    buy.disabled=cost===undefined||h.credits<cost||!!h.settings?.shinyLocked;
    buy.setAttribute('aria-label','购买'+name);
    return card;
  }
  if(focus<0){
    const boosted=activeBoost(h.storedata,now);
    for(const {item,power,cost} of boosts){
      const card=draw(item,'招兵加速 '+power+' 倍','所有招兵场的招募速度提升至 '+power+' 倍，持续 1 小时。加速效果不能叠加。',
        power+' 倍',cost);
      if(boosted){
        card.querySelector('button')!.disabled=true;
        card.querySelector('.shop-price')!.textContent='加速中';
      }
    }
  }else if(focus){
    RESOURCE_IDS.forEach((key,i)=>{
      const current=h.resources[key],max=h.resources[key+'max'],name=RESOURCE_NAMES[i];
      tiers.forEach((tier,j)=>{
        const item='BR'+(i+1)+(j+1),offer=resourceOffer(h.resources,item);
        const title=j===2?'补满'+name:name+'增加 '+tier;
        const status=offer?'增加 '+formatAmount(offer.amount)+' '+name+'，补充后库存 '+formatAmount(current+offer.amount)+'。':
          current>=max?name+'仓库已满。':'剩余空间不足，请选择补满或升级仓库。';
        const card=draw(item,title,status,tier,offer?.price,offer?.amount);
        if(i+1===focus)card.className+=' featured';
      });
    });
    items.scrollTop=(focus-1)*158;
  }else{
    const area=ordinaryYardBounds(h.storedata),count=yardExpansionCount(h.storedata);
    const next=count<goods.ENL.prices.length?ordinaryYardBounds({ENL:{q:count+1}}):undefined;
    for(const item of Object.keys(goods) as Good[]){
      const status=item==='BEW'?'现有 '+workersOwned(h.storedata)+' 人，每人可同时负责一项工程。':
        '当前 '+area.width+' × '+area.height+(next?'，扩建后 '+next.width+' × '+next.height+'。':'。');
      const tier=item==='ENL'?count:Number(h.storedata?.[item]?.q??0);
      draw(item,goods[item].name,status,tier+' / '+goods[item].prices.length,price(h.storedata,item));
    }
  }
  button(back?'返回招兵场':'城池资源',back??inventory,list).className='shop-inventory';
  block(list,'shop-balance','急速令 '+formatAmount(h.credits??0));
}
