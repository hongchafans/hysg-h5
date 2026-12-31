import {TROOP_IDS} from './core/ids';
import {FRAME_MS} from './core/time';
import type {Selection} from './battle/army';
import type {PracticeRules} from './battle/practice';
import {SANGUO_TROOP_NAMES} from './sanguo-names';
import {classic,list,problem,text} from './panel';
import './practice-panel.css';

// MONSTERBAITERPOPUP_CLIP, frame 1. Each transform points inward at the
// diamond. The order matches the saved attack direction in the old yard.
const arrows=[
  [0.243713, -0.448486, 0.448486, 0.243713, -197.0, -171.1],
  [0.277985, 0.42804, -0.42804, 0.277985, -165.25, -169.35],
  [-0.247253, 0.446503, -0.446503, -0.247253, -165.65, -150.75],
  [-0.252136, -0.443756, 0.443756, -0.252136, -195.85, -150.4],
  [0.510925, -0.002441, 0.002045, 0.429291, -180.1, -178.5],
  [-0.000443, 0.45752, -0.51091, -0.000397, -144.55, -161.85],
  [-0.510895, 0.000122, -0.000107, -0.421295, -180.1, -143.55],
  [0.005569, -0.457428, 0.510834, 0.00499, -215.5, -160.95]
];

function control(parent:HTMLElement,label:string,style:string){
  const b=document.createElement('button');
  b.type='button';b.className=style;b.setAttribute('aria-label',label);b.title=label;
  parent.append(b);
  return b;
}

// Repeat after 12 authored frames, then every two frames up to 60 changes.
function repeat(b:HTMLButtonElement,active:()=>boolean,change:()=>void){
  let timer=0,held=0;
  const stop=()=>{clearTimeout(timer);timer=0;};
  const step=()=>{
    if(!active()||b.disabled||document.hidden){stop();return;}
    change();held++;
    if(!b.disabled)timer=window.setTimeout(step,(held===1?12:held>60?1:2)*FRAME_MS);
  };
  b.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||b.disabled)return;
    stop();b.setPointerCapture(e.pointerId);held=0;step();
  };
  b.onpointermove=e=>{
    if(!timer)return;
    const r=b.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)stop();
  };
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=b.onblur=stop;
  b.onclick=e=>{if(!e.detail&&!b.disabled&&active())change();};
}

export function openPractice(rules:PracticeRules,start:(army:Selection,direction:number)=>void){
  const active=classic('演武场 · 基地防守演练','practice',590,470);
  let direction=0;
  const army:Selection={};
  const compass=text(list,'','div');compass.className='practice-compass';
  compass.setAttribute('role','group');compass.setAttribute('aria-label','进攻方向');
  const choices=rules.directions.map(({name},i)=>{
    const b=control(compass,'从'+name+'方进攻','practice-arrow');
    b.style.transform='matrix('+arrows[i].join(',')+')';
    b.setAttribute('aria-pressed',String(i===direction));
    b.onclick=()=>{
      choices[direction].setAttribute('aria-pressed','false');
      direction=i;b.setAttribute('aria-pressed','true');
    };
    return b;
  });

  text(list,'演练规模：','strong').className='practice-size';
  const meter=text(list,'','div');meter.className='practice-meter';
  meter.setAttribute('role','progressbar');meter.setAttribute('aria-label','演练规模');
  meter.setAttribute('aria-valuemax',String(rules.capacity));
  const fill=text(meter,'','div');
  text(list,'升级演武场可增加演练规模','span').className='practice-upgrade';
  const clear=control(list,'清空兵力','practice-clear');
  const send=control(list,'开始演练','practice-send');
  clear.textContent=clear.title;send.textContent=send.title;

  const grid=text(list,'','div');grid.className='practice-roster';
  const rows=TROOP_IDS.map(key=>{
    army[key]=0;
    const item=text(grid,'','div'),name=SANGUO_TROOP_NAMES[key];
    const portrait=document.createElement('img');
    portrait.alt='';portrait.draggable=false;
    portrait.src='/bym-original/assets/monsters/'+key+'-medium.jpg';
    item.append(portrait);
    text(item,name,'strong');
    const label=text(item,'','span');
    const plus=control(item,'增加'+name,'practice-more');
    const minus=control(item,'减少'+name,'practice-less');
    repeat(plus,active,()=>{army[key]++;update();});
    repeat(minus,active,()=>{army[key]--;update();});
    return {key,label,plus,minus};
  });
  function update(){
    const used=TROOP_IDS.reduce((sum,key)=>sum+army[key]*rules.costs[key],0);
    clear.disabled=used===0;send.disabled=used===0||used>rules.capacity;
    meter.setAttribute('aria-valuenow',String(used));
    meter.title='演练规模 '+used+' / '+rules.capacity;
    fill.style.width=used/rules.capacity*100+'%';
    for(const {key,label,plus,minus} of rows){
      const count=army[key],info=count?'已选择'+count:'';
      if(label.textContent!==info)label.textContent=info;
      plus.disabled=rules.costs[key]>rules.capacity-used;
      minus.disabled=count===0;
    }
  }
  clear.onclick=()=>{for(const key of TROOP_IDS)army[key]=0;update();};
  send.onclick=()=>{
    if(!active()||send.disabled)return;
    try{start({...army},direction);}catch(e){problem(e);}
  };
  update();
}
