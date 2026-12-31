import {formatAmount} from './format';
import {block,button,classic,list,picture,text} from './panel';
import {quests} from './core/quest-catalog';
import {questCounters,questProgress} from './core/quests';
import {questGroups,questText} from './quest-text';
import {questImages} from './quest-images';
import {RESOURCE_NAMES,SANGUO_TROOP_NAMES as units} from './sanguo-names';

type Options={
  home:Record<string,any>;preview:(type:number,level:number)=>HTMLCanvasElement;
  collect:(id:string)=>Promise<void>;tasks:()=>void;refresh:(group:number,received:string)=>void;
};
export function questWindow(opts:Options,group?:number,received?:string){
  const active=classic('任务','quests',715,475);
  const counters=questCounters(opts.home);
  const entries=quests.map(q=>({q,...questProgress(q,opts.home,counters)}));
  const ready=entries.filter(e=>e.ready),claimed=entries.filter(e=>e.claimed);
  const categories=block(list,'quest-groups'),choices=block(list,'quest-list'),details=block(list,'quest-details');
  const tabs:HTMLButtonElement[]=[];
  const groups=[...questGroups,'可领取 '+ready.length,'已领取 '+claimed.length];
  for(const [i,label] of groups.entries()){
    const tab=button(label,()=>open(i),categories);
    tab.className='bare';
    if(ready.some(e=>e.q.group===i))text(tab,'✓','strong');
    tabs.push(tab);
  }
  const other=block(list,'quest-extra');
  button('城务',opts.tasks,other);
  function open(i:number){
    tabs.forEach((tab,n)=>tab.setAttribute('aria-pressed',String(n===i)));
    const rows=i===questGroups.length?ready:i===questGroups.length+1?claimed:
      entries.filter(e=>e.q.group===i&&!e.claimed).sort((a,b)=>Number(b.ready)-Number(a.ready)||a.q.order-b.q.order);
    choices.replaceChildren();details.replaceChildren();choices.scrollTop=0;
    let previous:HTMLButtonElement|undefined;
    if(!rows.length)text(details,i===questGroups.length?'暂无可领取的奖励':'暂无任务');
    for(const entry of rows){
      const [name,description]=questText(entry.q);
      const btn=button(name,()=>select(),choices);
      btn.className='bare';
      if(entry.ready)text(btn,'✓','strong');
      function select(){
        previous?.setAttribute('aria-pressed','false');previous=btn;
        btn.setAttribute('aria-pressed','true');
        const {q,ready,claimed,active:available,done,goal}=entry;
        details.replaceChildren();
        block(details,'quest-desc',description);
        const illustration=block(details,'quest-image');
        if(questImages[q.id])picture(illustration,questImages[q.id]);
        else{
          const key=Object.keys(q.rules).find(key=>/^b\d+lvl$/.test(key));
          if(key)illustration.append(opts.preview(Number(key.slice(1,-3)),Number(q.rules[key])));
        }
        const status=claimed?'已领取':ready?'已完成':available?formatAmount(done)+' / '+formatAmount(goal):'玩法未开放';
        block(details,'quest-progress',status);
        block(details,'quest-label','任务奖励');
        const rewards=block(details,'quest-rewards');
        const prizes:string[]=[];
        if(q.unit||q.weapon){
          const reward=q.unit?units[q.unit]+' × '+q.count:name.split(' ')[0]+' × 1';
          text(rewards,reward,'strong');prizes.push(reward);
        }else{
          q.reward.forEach((value,n)=>{
            const label=RESOURCE_NAMES[n]??'急速令';
            const cell=block(rewards,'cost-cell');
            text(cell,label,'span');text(cell,formatAmount(value),'strong');
            if(value)prizes.push(label+' '+formatAmount(value));
          });
        }
        if(ready)button('领取',async()=>{
          await opts.collect(q.id);
          if(active())opts.refresh(i,prizes.join('　'));
        },details);
      }
      if(!previous)select();
    }
  }
  open(group??ready[0]?.q.group??0);
  if(received)block(list,'quest-received','已领取　'+received);
}
