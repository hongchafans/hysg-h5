/** The governor's separately restored original window and empty content layout. */
export type GovernorRect=readonly [number,number,number,number];
export const GOVERNOR_ART='/assets/ui/governor/frame.png';
export const GOVERNOR_SLOT_ART='/assets/ui/governor/roster-slot.png';
export const GOVERNOR_MASTER={width:1350,height:1165} as const;
export const GOVERNOR_SIZE={width:760,height:1165*760/1350} as const;
export const GOVERNOR_TABS=[
  {key:'generals',label:'武将',rect:[161,193,184,54]},
  {key:'training',label:'训练',rect:[367,193,180,54]},
  {key:'skills',label:'技能',rect:[558,185,209,62]},
  {key:'garrison',label:'驻防',rect:[780,193,181,54]},
  {key:'equipment',label:'装备',rect:[982,193,184,54]},
] as const;
/** Every tab uses the reference skills tab's larger selected geometry. */
export function governorTabRect(index:number,selected:boolean):GovernorRect {
  const [x,,w]=GOVERNOR_TABS[index].rect,center=x+w/2;
  // End above the fixed content frame: its horizontal gold line is not a tab.
  return selected?[center-209/2,185,209,55]:[center-184/2,193,184,47];
}
export function governorTabOutline(selected:boolean):ReadonlyArray<readonly [number,number]> {
  const w=selected?209:184,h=selected?55:47;
  return [[6,0],[w-6,0],[w-6,11],[w,11],[w,h],[0,h],[0,11],[6,11]];
}
export function governorTabClip(selected:boolean):string {
  const w=selected?209:184,h=selected?55:47;
  return `polygon(${governorTabOutline(selected).map(([x,y])=>`${x/w*100}% ${y/h*100}%`).join(',')})`;
}
export const GOVERNOR_LAYOUT={
  originalSkillsTab:[558,185,209,55],
  close:[1182,97,96,96],count:[145,134,365,40],roster:[132,253,280,752],
  portrait:[418,253,405,534],description:[834,253,375,534],
  talent:[421,807,66,197],learned:[758,809,68,197],
  skills:[[507,797,173,211],[845,797,171,211],[1040,797,174,211]],
  previous:[154,1028,52,65],next:[299,1028,51,65],
  learn:[495,1027,259,75],forget:[856,1027,255,75],
} as const;
export function governorWindowScale(width:number,height:number):number {
  return Math.max(0,Math.min(1,(width-16)/GOVERNOR_SIZE.width,(height-16)/GOVERNOR_SIZE.height));
}
function place(el:HTMLElement,rect:GovernorRect):void {
  const [x,y,w,h]=rect;
  el.style.left=`${x/GOVERNOR_MASTER.width*100}%`;
  el.style.top=`${y/GOVERNOR_MASTER.height*100}%`;
  el.style.width=`${w/GOVERNOR_MASTER.width*100}%`;
  el.style.height=`${h/GOVERNOR_MASTER.height*100}%`;
}

export class GovernorOfficeWindow {
  readonly root:HTMLElement;
  private dialog:HTMLElement;
  private tabs:HTMLButtonElement[]=[];
  private skillLabels:HTMLElement[]=[];
  private closeButton:HTMLButtonElement;
  private activeTab=2;
  private parent:HTMLElement|null=null;
  private observer:ResizeObserver|null=null;
  private previousFocus:HTMLElement|null=null;
  private destroyed=false;
  constructor(private onClose:()=>void){
    const root=this.root=document.createElement('section');
    root.className='governor-office-modal';
    root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
    root.setAttribute('aria-label','都督府');
    const dialog=this.dialog=document.createElement('div');dialog.className='governor-office-dialog';
    dialog.style.width=`${GOVERNOR_SIZE.width}px`;dialog.style.height=`${GOVERNOR_SIZE.height}px`;
    root.append(dialog);
    const frame=document.createElement('img');frame.className='governor-office-frame';
    frame.srcset=[1,1.25,1.5,1.75,2].map(d=>{
      const path=d===1?GOVERNOR_ART:GOVERNOR_ART.replace('/ui/','/ui/density-'+d*100+'/');
      return path+'?display=1 '+(d===2?1350/760:d)+'x';
    }).join(', ');
    frame.src=GOVERNOR_ART+'?display=1';frame.alt='';frame.draggable=false;dialog.append(frame);
    this.label('拥有武将数：',GOVERNOR_LAYOUT.count,'governor-office-count');
    // Only the larger baked skills tab needs a backing when deselected.
    // Clip it to that tab's own silhouette, preserving all surrounding paper.
    const backing=document.createElement('div');backing.className='governor-office-tab-backing';
    backing.setAttribute('aria-hidden','true');place(backing,GOVERNOR_LAYOUT.originalSkillsTab);
    backing.style.clipPath=governorTabClip(true);dialog.append(backing);
    const tablist=document.createElement('div');tablist.setAttribute('role','tablist');tablist.setAttribute('aria-label','都督府栏目');dialog.append(tablist);
    GOVERNOR_TABS.forEach((tab,index)=>{
      const button=this.button(tab.label,tab.rect,'governor-office-tab',tablist);
      button.setAttribute('role','tab');button.setAttribute('aria-controls','governor-office-content');
      button.id=`governor-office-tab-${tab.key}`;button.dataset.tab=tab.key;
      button.addEventListener('click',()=>this.selectTab(index));
      button.addEventListener('keydown',event=>{
        let next=index;
        if(event.key==='ArrowRight')next=(index+1)%GOVERNOR_TABS.length;
        else if(event.key==='ArrowLeft')next=(index+GOVERNOR_TABS.length-1)%GOVERNOR_TABS.length;
        else if(event.key==='Home')next=0;
        else if(event.key==='End')next=GOVERNOR_TABS.length-1;
        else return;
        event.preventDefault();this.selectTab(next);this.tabs[next].focus();
      });
      this.tabs.push(button);
    });
    const content=document.createElement('div');content.id='governor-office-content';
    content.setAttribute('role','tabpanel');dialog.append(content);
    const roster=document.createElement('div');roster.className='governor-office-roster';
    roster.setAttribute('role','group');roster.setAttribute('aria-label','空武将栏');
    place(roster,GOVERNOR_LAYOUT.roster);content.append(roster);
    for(let i=0;i<20;i++){
      const slot=document.createElement('span');slot.className='governor-office-roster-slot';
      slot.dataset.governorEmptySlot=String(i);slot.setAttribute('aria-hidden','true');roster.append(slot);
    }
    for(const [name,rect]of [['武将展示区',GOVERNOR_LAYOUT.portrait],['说明区',GOVERNOR_LAYOUT.description]] as const){
      const region=document.createElement('div');region.className='governor-office-empty-region';
      region.setAttribute('role','group');region.setAttribute('aria-label',name);place(region,rect);content.append(region);
    }
    GOVERNOR_LAYOUT.skills.forEach(rect=>{
      const slot=document.createElement('div');slot.className='governor-office-empty-region';
      slot.dataset.governorSkillSlot='';slot.setAttribute('role','group');slot.setAttribute('aria-label','空技能格');place(slot,rect);content.append(slot);
    });
    this.skillLabels.push(this.label('天赋技能',GOVERNOR_LAYOUT.talent,'governor-office-vertical'));
    this.skillLabels.push(this.label('领悟技能',GOVERNOR_LAYOUT.learned,'governor-office-vertical'));
    for(const [label,rect]of [['上一页',GOVERNOR_LAYOUT.previous],['下一页',GOVERNOR_LAYOUT.next]] as const){
      const button=this.button('',rect,'governor-office-page');button.setAttribute('aria-label',label);button.disabled=true;
    }
    for(const [label,rect]of [['领悟技能',GOVERNOR_LAYOUT.learn],['遗忘技能',GOVERNOR_LAYOUT.forget]] as const){
      const button=this.button(label,rect,'governor-office-action');button.disabled=true;this.skillLabels.push(button);
    }
    this.closeButton=this.button('',GOVERNOR_LAYOUT.close,'governor-office-close');
    this.closeButton.setAttribute('aria-label','关闭都督府');this.closeButton.addEventListener('click',onClose);
    // Keep DOM input inside the modal. The office also releases and suspends
    // the original map drag, whose Stage listeners precede this DOM tree.
    for(const type of ['pointerdown','pointerup','pointermove','pointercancel','mousedown','mouseup','mousemove','touchstart','touchmove','touchend','touchcancel','click','dblclick','contextmenu','wheel','keydown'])
      root.addEventListener(type,event=>event.stopPropagation());
    this.selectTab(2);
  }
  private button(text:string,rect:GovernorRect,className:string,parent=this.dialog):HTMLButtonElement {
    const el=document.createElement('button');el.type='button';el.className=className;
    const label=document.createElement('span');label.textContent=text;el.append(label);
    place(el,rect);parent.append(el);return el;
  }
  private label(text:string,rect:GovernorRect,className:string):HTMLElement {
    const el=document.createElement('div');el.className=className;el.textContent=text;
    place(el,rect);this.dialog.append(el);return el;
  }
  private selectTab(index:number):void {
    this.activeTab=index;this.root.dataset.tab=GOVERNOR_TABS[index].key;
    this.tabs.forEach((tab,i)=>{
      const selected=i===index;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;
      place(tab,governorTabRect(i,selected));
      tab.style.clipPath=governorTabClip(selected);
    });
    this.dialog.querySelector('[role="tabpanel"]')?.setAttribute('aria-labelledby',this.tabs[index].id);
    this.skillLabels.forEach(label=>{label.hidden=index!==2;});
  }
  private resize=():void=>{
    if(!this.parent)return;
    const rect=this.parent.getBoundingClientRect();
    this.dialog.style.setProperty('--governor-scale',String(governorWindowScale(rect.width,rect.height)));
  };
  private keydown=(event:KeyboardEvent):void=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.onClose();}
    else if(event.key==='Tab'){
      event.preventDefault();event.stopPropagation();
      (document.activeElement===this.closeButton?this.tabs[this.activeTab]:this.closeButton).focus();
    }
  };
  mount(parent:HTMLElement):void {
    if(this.parent||this.destroyed)return;
    this.previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.parent=parent;parent.append(this.root);this.resize();
    if(typeof ResizeObserver!=='undefined'){this.observer=new ResizeObserver(this.resize);this.observer.observe(parent);}
    window.addEventListener('resize',this.resize);
    document.addEventListener('keydown',this.keydown,true);
    this.tabs[this.activeTab].focus();
  }
  destroy():void {
    if(this.destroyed)return;this.destroyed=true;
    this.observer?.disconnect();this.observer=null;
    window.removeEventListener('resize',this.resize);document.removeEventListener('keydown',this.keydown,true);
    this.root.remove();this.parent=null;
    if(this.previousFocus?.isConnected)this.previousFocus.focus();
    this.previousFocus=null;
  }
}
