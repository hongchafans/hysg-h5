import type {CityHome} from '../core/city-layout';
import {HUD_RESOURCE_NAMES as RESOURCE_NAMES} from '../sanguo-names';
import {formatAmount} from '../format';
import {calculateEmpirePoints,levels} from '../core/experience';
import {RESOURCE_IDS} from '../core/ids';
import './sanguo-hud.css';
import {WORKER_GLOW_DEFS} from './worker-glow';
import {HUD_PIECES,RESOURCE_ART,FRIEND_ART,hudArt} from '../assets/hud';
import {NAVIGATION_ART} from './sanguo-hud-navigation';
import {RESOURCE_ADD_BUTTONS,hudControlState} from './sanguo-hud-controls';
import {applyCreditStyle,CREDIT_TEXT,DEFENSE_TEXT} from './typography';
import type {Contacts} from '../protocol/game';
export type HudFriend={id:number;name:string;pic:string;level?:number};
const number=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0;
const fraction=(value:number,max:number)=>max>0?Math.max(0,Math.min(1,value/max)):0;
type HudHome=Partial<Pick<CityHome,'name'|'pic_square'|'credits'|'resources'|'points'|'basevalue'>>;
export function hudSnapshot(home:HudHome,level:number,defense:number){
  const points=calculateEmpirePoints(number(home.points),number(home.basevalue));
  const lower=number(levels[level-1]),upper=number(levels[level]);
  const max=Math.max(0,upper-lower),value=Math.max(0,points-lower);
  const resources=RESOURCE_IDS.map(id=>number(home.resources?.[id]));
  const capacities=RESOURCE_IDS.map(id=>Math.max(0,number(home.resources?.[id+'max'])));
  return {name:home.name||'玩家',avatar:home.pic_square||'',level,credits:number(home.credits),
    resources,capacities,ratios:resources.map((v,i)=>fraction(v,capacities[i])),
    experience:{points,lower,upper,value,max,ratio:fraction(value,max)},defense};
}
export function hudFriends(result:Contacts):HudFriend[]{
  if(Array.isArray(result?.friends))return result.friends.filter((row)=>Number.isSafeInteger(Number(row.user_id))&&Number(row.user_id)>0)
    .map((row)=>({id:Number(row.user_id),name:String(row.username||'玩家 '+row.user_id),pic:String(row.pic_square??''),...(Number(row.level)>0?{level:Math.floor(Number(row.level))}:{})}));
  return Object.entries(result?.targets??{}).filter(([id,row])=>Number.isSafeInteger(Number(id))&&Number(id)>0&&row.friend===1)
    .map(([id,row])=>({id:Number(id),name:[row.first_name,row.last_name].filter(Boolean).join(' ')||'玩家 '+id,pic:String(row.pic_square??''),...(Number(row.level)>0?{level:Math.floor(Number(row.level))}:{})}));
}
export const hudFriendPages=(count:number)=>Math.max(1,Math.ceil(Math.max(0,count-3)/5));
export function hudWorkers(queue:readonly string[],owned:number){
  return Array.from({length:5},(_,index)=>{
    const active=index<queue.length,purchased=index<owned||active;
    return {index,purchased,active,state:purchased?(active?'working':'idle'):'empty',available:true,message:queue[index]??''};
  });
}
export const HUD_BOTTOM_FRAME_WIDTH=1216;
/** Keep the central worker-rail ornament registered to the controls. Only the
 * two plain horizontal stretches between it and the end caps change width. */
export function hudBottomFrameSlices(width:number){
  const cap=Math.min(248,width/2),core=Math.min(400,Math.max(0,width-cap*2)),gap=(width-cap*2-core)/2;
  return [[0,248,0,cap],[248,160,cap,gap],[408,400,cap+gap,core],[808,160,cap+gap+core,gap],[968,248,width-cap,cap]].map(([sourceX,sourceWidth,x,width])=>({sourceX,sourceWidth,x,width}));
}
const FRIEND_POSITIONS=[223,301,379,481,559,637,715,793] as const;
// Local accounts use the troop portrait as a placeholder until a player has an avatar.
const PLACEHOLDER_AVATAR='/bym-original/assets/archived/C1-portrait.jpg';
// Visible inner-slot bounds, after each icon and before its plus divider.
// Centre values in these bounds rather than one shared offset for all art.
const RESOURCE_VALUE_BOUNDS=[
  [38.25,7.9,110.4,25.55],
  [31.4,8.25,108.55,26.3],
  [36.3,8,109.65,26.05],
  [32.1,8.65,108.7,26.65],
] as const;
/** Fixed-size HUD components. Map zoom and
 * browser resizing change anchors, never the size of the UI artwork. */
export class SanguoHud {
  private root:HTMLElement|null=null;
  private fields=new Map<string,HTMLElement>();
  private friends:HudFriend[]=[];
  private page=0;
  private bars=new Map<string,HTMLElement>();
  private avatar:HTMLElement|null=null;
  private bottomFrame:HTMLElement|null=null;
  private bottomFrameSlices:HTMLElement[]=[];
  private workerSlots:{root:HTMLElement;glow:HTMLElement;person:HTMLElement;empty:HTMLElement;plus:HTMLElement;button:HTMLButtonElement}[]=[];
  private utilitySlots=new Map<string,{art:HTMLElement;button:HTMLButtonElement}>();
  constructor(parent:HTMLElement,private action:(name:string)=>void){
    this.mount(parent);
    this.resize();
  }
  present(state:ReturnType<typeof hudSnapshot>,workers:ReturnType<typeof hudWorkers>,controls:ReturnType<typeof hudControlState>,home:boolean){
    this.render(state,workers,controls,home?'build':'attack',home,home);
  }
  contacts(list:HudFriend[]){
    this.friends=list;
    this.page=0;
    this.renderFriends();
  }
  private place(el:HTMLElement,x:number,y:number,w:number,h:number){Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});return el;}
  private piece(parent:HTMLElement,key:string,x:number,y:number,w:number,h:number,url?:string){
    const image=url??HUD_PIECES[key];
    if(!image)throw Error('缺少界面图片 '+key);
    const el=document.createElement('div');
    el.className='sanguo-hud-art';el.dataset.hudSkin=key;
    this.place(el,x,y,w,h);
    el.style.backgroundImage=hudArt(image);
    parent.append(el);return el;
  }
  private progress(parent:HTMLElement,id:string,label:string,x:number,y:number,w:number,h:number){
    const track=document.createElement('div');track.className='sanguo-hud-progress sanguo-hud-'+id;track.setAttribute('role','progressbar');track.setAttribute('aria-label',label);track.setAttribute('aria-valuemin','0');this.place(track,x,y,w,h);
    const fill=document.createElement('div');fill.className='sanguo-hud-fill';track.append(fill);parent.append(track);this.bars.set(id,track);return track;
  }
  private setProgress(id:string,value:number,max:number,ratio:number,text:string){const track=this.bars.get(id)!;track.setAttribute('aria-valuenow',String(value));track.setAttribute('aria-valuemax',String(max));track.setAttribute('aria-valuetext',text);track.title=text;track.style.setProperty('--progress',String(ratio));}
  private field(parent:HTMLElement,id:string,x:number,y:number,w:number,h=18){const el=document.createElement('span');el.className='sanguo-hud-value';this.place(el,x,y,w,h);parent.append(el);this.fields.set(id,el);return el;}
  private button(parent:HTMLElement,label:string,action:string,x:number,y:number,w:number,h:number){
    const el=document.createElement('button');el.type='button';el.className='sanguo-hud-button';el.title=label;el.setAttribute('aria-label',label);el.dataset.hudAction=action;this.place(el,x,y,w,h);
    if(action==='unavailable'){el.disabled=true;el.title=label+'（暂未开放）';}
    else el.onclick=e=>{e.stopPropagation();if(action.startsWith('friends-')){const last=hudFriendPages(this.friends.length)-1;this.page=action==='friends-first'?0:action==='friends-last'?last:Math.max(0,Math.min(last,this.page+(action==='friends-next'?1:-1)));this.renderFriends();return;}
      this.action(action);};
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','wheel'])el.addEventListener(type,e=>e.stopPropagation());
    parent.append(el);return el;
  }
  private mount(parent:HTMLElement){
    const root=document.createElement('div');root.id='sanguo-hud';root.setAttribute('aria-label','后院三国游戏界面');
    const glowDefs=document.createElement('div');glowDefs.className='sanguo-hud-glow-defs';glowDefs.setAttribute('aria-hidden','true');glowDefs.innerHTML=WORKER_GLOW_DEFS;root.append(glowDefs);
    const group=(name:string)=>{const el=document.createElement('div');el.className='sanguo-hud-group sanguo-hud-'+name;root.append(el);return el;};
    const trim=document.createElement('div');trim.className='sanguo-hud-top-row';trim.dataset.hudSkin='top-row';root.append(trim);
    const left=group('left');
    this.avatar=document.createElement('div');this.avatar.className='sanguo-hud-avatar';this.avatar.setAttribute('role','img');left.append(this.avatar);
    this.piece(left,'profile',0,0,225,107);
    // The background supplies the real green badge and gold
    // currency surface. Live experience paints only inside its exact mask.
    this.avatar.style.maskImage=hudArt('/assets/ui/hud/profile/avatar-mask.png');
    trim.style.backgroundImage=hudArt('/assets/ui/hud/profile/top-trim.png');
    this.progress(left,'experience','等级经验',101,16,110,20).style.maskImage=hudArt('/assets/ui/hud/profile/experience-mask.png');
    this.field(left,'name',108,18,96,15).classList.add('sanguo-hud-name');
    this.field(left,'level',75,16,26,18).classList.add('sanguo-hud-level');
    const currency=this.field(left,'credits',112,52,CREDIT_TEXT.width,CREDIT_TEXT.height);
    currency.classList.add('sanguo-hud-credits');
    applyCreditStyle(currency);
    this.button(left,'玩家信息','profile',7,8,94,87);this.button(left,'获取急速令','credits',181,51,26,26);
    const res=group('resources');
    // The outer blue/gold frame overlays the one independent shared row.
    this.piece(res,'resource-frame',0,0,560,33);
    for(let i=0;i<RESOURCE_IDS.length;i++){
      const x=22+i*134,w=i===3?136:134,art=RESOURCE_ART[i];
      this.piece(res,`resource-${i}-base`,x,0,w,33,art.base);
      const bar=this.progress(res,'resource'+i,RESOURCE_NAMES[i]+'仓储',x,0,w,33);
      bar.classList.add('sanguo-hud-resource-progress');bar.style.maskImage=hudArt(art.mask);
      this.piece(res,`resource-${i}-icon`,x,0,w,33,art.icon);
      this.piece(res,`resource-${i}-add`,x,0,w,33,art.add);
      const [left,top,right,bottom]=RESOURCE_VALUE_BOUNDS[i];
      this.field(res,'r'+i,x+left,top,right-left,bottom-top).classList.add('sanguo-hud-resource-value');
      const add=RESOURCE_ADD_BUTTONS[i];this.button(res,RESOURCE_NAMES[i]+'补充','resource-'+(i+1),x+add.x,add.y,add.width,add.height).classList.add('sanguo-hud-resource-add');
    }
    const right=group('right');
    this.piece(right,'defense',-10,-10,170,66);
    const {centerX,baseline,ascent,width,size}=DEFENSE_TEXT;
    const defense=this.field(right,'defense',centerX-width/2,baseline-ascent,width,size);
    defense.classList.add('sanguo-hud-defense-value');
    defense.style.fontSize=size+'px';
    defense.title='当前建筑耐久总比例';
    for(const [i,[action,key]]of ([['sound','sound-off'],['zoom','zoom-out'],['fullscreen','fullscreen'],['save','save']] as const).entries()){
      const art=this.piece(right,key,154,2+i*36,35,35),button=this.button(right,action,action,154,2+i*36,35,35);button.classList.add('sanguo-hud-round-button');button.dataset.utilityAction=action;this.utilitySlots.set(action,{art,button});
    }
    const bottom=group('bottom');this.bottomFrame=this.piece(bottom,'bottom-frame',-8,0,HUD_BOTTOM_FRAME_WIDTH,180);
    for(const slice of hudBottomFrameSlices(HUD_BOTTOM_FRAME_WIDTH)){const el=document.createElement('span');el.className='sanguo-hud-bottom-frame-slice';el.style.width=slice.sourceWidth+'px';el.style.backgroundPosition=-slice.sourceX+'px 0';this.bottomFrame.append(el);this.bottomFrameSlices.push(el);}
    for(const [i,[label,action]]of ([['建造','build'],['商店','store'],['包裹','gift'],['任务','quests'],['军团 · 联盟','alliance'],['称雄 · 副本','dungeon'],['争霸 · 出战','map'],['武将 · 都督府','governor']] as [string,string][]).entries()){
      const art=NAVIGATION_ART[i];
      this.piece(bottom,art.key,art.x,art.y,art.width,art.height,art.url+'?v='+art.revision);
      const hit=art.hitbox,frame=art.hoverFrame,button=this.button(bottom,label,action,hit.x,hit.y,hit.width,hit.height);
      button.className+=' sanguo-hud-navigation-button';button.dataset.navigationKey=art.key;
      const highlight=document.createElement('span');highlight.className='sanguo-hud-navigation-frame';highlight.setAttribute('aria-hidden','true');
      this.place(highlight,frame.x-hit.x,frame.y-hit.y,frame.width,frame.height);button.append(highlight);
    }
    for(let i=0;i<5;i++){
      const worker=document.createElement('div');worker.className='sanguo-hud-worker';worker.dataset.workerIndex=String(i);this.place(worker,231+i*49,23,51,51);bottom.append(worker);
      // Copy the same ordinary slot five times. The shared bottom frame has
      // no worker supports and no special fourth/fifth connector baked in.
      // The scaled support must overlap the lower gold rail, rather than
      // stop above it. Move its person/empty/halo registration together;
      // keep the root hit target; the plus has separate source registration.
      const artSize=51*.9,artInset=(51-artSize)/2,artTop=artInset+2,railTop=artTop;
      // The empty silhouette is translucent. Its lower body needs the same
      // dark slot backing as an occupied worker, so the gold rail cannot
      // shine through when the purchased state changes. Clip to the original
      // portrait alpha and just its lower 16%; the head stays translucent.
      // Align the backing with the visible worker. A lower offset exposes
      // a horizontal dark strip beneath the open bottom in either state.
      const cover=document.createElement('div');cover.className='sanguo-hud-art sanguo-hud-worker-rail-cover';cover.dataset.hudSkin='worker-rail-cover';this.place(cover,artInset,railTop,artSize,artSize);cover.style.maskImage=hudArt(HUD_PIECES['worker-person']);worker.append(cover);
      this.piece(worker,'worker-base',artInset,artTop,artSize,artSize);
      // Only the person, empty silhouette, plus and working halo change state.
      // The shared filter builds a bright outline, then orange-red light,
      // from this portrait alpha. It excludes the flat bottom clothing edge.
      // Only halo opacity animates; the face and fixed support stay steady.
      const glow=this.piece(worker,'worker-glow',artInset,artTop,artSize,artSize);glow.classList.add('sanguo-hud-worker-glow');glow.hidden=true;glow.setAttribute('aria-hidden','true');
      const person=this.piece(worker,'worker-person',artInset,artTop,artSize,artSize);person.classList.add('sanguo-hud-worker-person');
      const empty=this.piece(worker,'worker-empty',artInset,artTop,artSize,artSize),plus=this.piece(worker,'worker-plus',1,1,51,51);
      const button=this.button(worker,'苦工 '+(i+1),'worker-'+i,0,0,51,51);button.classList.add('sanguo-hud-worker-button');
      this.workerSlots.push({root:worker,glow,person,empty,plus,button});
    }
    for(let i=0;i<8;i++){
      const x=FRIEND_POSITIONS[i];this.piece(bottom,'friend-header',x,77,77,24);
      const name=this.field(bottom,'friend'+i,x+23,78,52,17);name.classList.add('sanguo-hud-friend-name');
      const level=this.field(bottom,'friend-level'+i,x+1,78,20,17);level.classList.add('sanguo-hud-friend-level');
      const card=this.button(bottom,'好友空位','invite',x+5,98,68,71);card.classList.add('sanguo-hud-friend');card.dataset.friendIndex=String(i);
      const rank=this.field(bottom,'friend-rank'+i,i<3?x:x+5,i<3?134:166,i<3?77:68,i<3?46:14);rank.classList.add('sanguo-hud-friend-rank');if(i<3)rank.classList.add('sanguo-hud-friend-medal');rank.hidden=true;
    }
    // Full canvases include the original black outline and soft shadow;
    // artwork and hit regions use the same bounds, including on the right.
    for(const [skin,y,h]of [['page-left',89,44],['page-first',130,45]] as const){this.piece(bottom,skin,451,y,38,h);const rightArrow=this.piece(bottom,skin,863,y,38,h);rightArrow.classList.add('sanguo-hud-flip');rightArrow.style.transformOrigin='19px center';}
    this.piece(bottom,'invite',900,77,80,103);this.button(bottom,'上一页好友','friends-prev',451,89,38,44);this.button(bottom,'下一页好友','friends-next',863,89,38,44);this.button(bottom,'第一页好友','friends-first',451,130,38,45);this.button(bottom,'最后一页好友','friends-last',863,130,38,45);this.button(bottom,'邀请好友','invite',900,77,80,103);
    parent.append(root);this.root=root;this.renderFriends();
  }
  private renderFriends(){if(!this.root)return;const cards=this.root.querySelectorAll<HTMLButtonElement>('[data-friend-index]');cards.forEach((card,i)=>{
    // The original empty icon is square; occupied portrait frames are taller.
    // Reset both states when paging so an empty slot never stretches a portrait.
    const occupied=!!this.friends[i<3?i:this.page*5+i];
    this.place(card,FRIEND_POSITIONS[i]+(occupied?5:4),98,occupied?68:70,occupied?71:70);
    const index=i<3?i:this.page*5+i,friend=this.friends[index];const label=this.fields.get('friend'+i)!;label.textContent=friend?.name??'';label.classList.toggle('sanguo-hud-friend-name-empty',!friend);this.fields.get('friend-level'+i)!.textContent=friend?.level?String(friend.level):'';card.textContent='';card.title=friend?'拜访 '+friend.name:'邀请好友';card.setAttribute('aria-label',card.title);card.dataset.hudAction=friend?'friend-'+friend.id:'invite';card.classList.toggle('sanguo-hud-friend-empty',!friend);const rank=this.fields.get('friend-rank'+i)!;rank.hidden=!friend;rank.textContent=friend&&i>=3?String(index+1):'';rank.dataset.rank=friend?String(index+1):'';rank.style.backgroundImage=friend&&i<3?hudArt(FRIEND_ART.medals[i]):'';rank.setAttribute('aria-label',friend?'第 '+(index+1)+' 位好友':'');
    card.onclick=e=>{e.stopPropagation();this.action(card.dataset.hudAction!);};
    // Display only local portraits. Placeholder accounts use the default icon.
    const pic=friend?.pic&&friend.pic!==PLACEHOLDER_AVATAR&&/^\/(?!\/)/.test(friend.pic)?friend.pic:'';card.style.backgroundImage=friend?`url('${FRIEND_ART.frame}'), url('${pic?pic.replace(/['\\]/g,''):FRIEND_ART.avatar}')`:hudArt(FRIEND_ART.empty);
  });for(const action of ['friends-prev','friends-next','friends-first','friends-last']){const button=this.root.querySelector<HTMLButtonElement>('[data-hud-action="'+action+'"]');if(button)button.disabled=action==='friends-prev'||action==='friends-first'?this.page===0:this.page>=hudFriendPages(this.friends.length)-1;}}
  /** Called synchronously after the stage resize, outside the 200ms
   * value refresh. Window fitting may move anchors but never shrink the art. */
  resize():void {
    if(!this.root)return;
    Object.assign(this.root.style,{left:'0',top:'0',width:'100%',height:'100%'});
    // The complete bottom bar keeps its authored size and bottom-centre
    // anchor. Narrow viewports crop its ends instead of squeezing the frame.
    if(this.bottomFrame){const w=HUD_BOTTOM_FRAME_WIDTH;this.bottomFrame.style.width=w+'px';this.bottomFrame.style.left=(1200-w)/2+'px';hudBottomFrameSlices(w).forEach((slice,i)=>{const el=this.bottomFrameSlices[i];el.style.left=slice.x+'px';el.style.transform=`scaleX(${slice.width/slice.sourceWidth})`;});}
  }
  private fieldText(id:string,value:string|number){
    const field=this.fields.get(id)!,text=String(value);
    if(field.textContent!==text)field.textContent=text;
    return field;
  }
  private presentValues(state:ReturnType<typeof hudSnapshot>){
    this.fieldText('name',state.name);
    this.fieldText('level',state.level);
    const defense=this.fields.get('defense')!;
    const percentage=Number.isFinite(state.defense)?Math.max(0,Math.min(100,Math.round(state.defense))):0;
    if(defense.textContent!==String(percentage)){
      defense.textContent=String(percentage);
      defense.setAttribute('aria-label','城防 '+percentage);
    }
    const amount=String(state.credits);
    const currency=this.fieldText('credits',amount);
    currency.dataset.compact=String(amount.length>=CREDIT_TEXT.compactAt);
    currency.title='急速令 '+amount;
    currency.setAttribute('aria-label',currency.title);

    const xp=state.experience;
    this.setProgress('experience',xp.value,xp.max,xp.ratio,
      `经验 ${xp.points.toLocaleString()} · 本级 ${xp.value.toLocaleString()} / ${xp.max.toLocaleString()}`);
    for(let i=0;i<RESOURCE_IDS.length;i++){
      const value=formatAmount(state.resources[i]),max=formatAmount(state.capacities[i]);
      const text=`${RESOURCE_NAMES[i]} ${value} / ${max}（${Math.round(state.ratios[i]*100)}%）`;
      this.fieldText('r'+i,value).title=text;
      this.setProgress('resource'+i,state.resources[i],state.capacities[i],state.ratios[i],text);
    }
  }
  private render(state:ReturnType<typeof hudSnapshot>,workers:ReturnType<typeof hudWorkers>,controls:ReturnType<typeof hudControlState>,mode:string,home:boolean,showBottom:boolean){
    this.root!.dataset.mode=mode;
    this.presentValues(state);
    const avatar=/^\/(?!\/)/.test(state.avatar)&&state.avatar!==PLACEHOLDER_AVATAR?state.avatar:'';
    this.avatar!.hidden=!avatar;this.avatar!.style.backgroundImage=avatar?`url('${avatar.replace(/['\\]/g,'')}')`:'';this.avatar!.setAttribute('aria-label',state.name+'的头像');
    this.root!.querySelector<HTMLElement>('.sanguo-hud-bottom')!.hidden=!home||!showBottom;
    this.workerSlots.forEach((slot,index)=>{
      const worker=workers[index];slot.root.hidden=!worker;if(!worker)return;
      slot.root.dataset.state=worker.state;slot.glow.hidden=!worker.active;slot.person.hidden=!worker.purchased;slot.empty.hidden=worker.purchased;slot.plus.hidden=worker.purchased;
      slot.button.disabled=!worker.available;slot.button.title='苦工 '+(index+1)+(worker.purchased?(worker.active?' · 正在工作':' · 空闲'):' · 尚未雇佣')+(worker.active&&worker.message?' · '+worker.message:'');slot.button.setAttribute('aria-label',slot.button.title);
    });
    this.root!.querySelectorAll<HTMLButtonElement>('.sanguo-hud-left button,.sanguo-hud-resources button,.sanguo-hud-right button').forEach(button=>{if(!['unavailable','sound','zoom','fullscreen','save'].includes(button.dataset.hudAction!))button.disabled=!home;});
    for(const [action,state]of Object.entries(controls)){const slot=this.utilitySlots.get(action)!;slot.art.dataset.hudSkin=state.key;slot.art.style.backgroundImage=hudArt(HUD_PIECES[state.key]);slot.button.title=state.label;slot.button.setAttribute('aria-label',state.label);slot.button.setAttribute('aria-pressed',String(state.pressed));slot.button.disabled=state.disabled;slot.button.dataset.state=state.key;}
  }
}
