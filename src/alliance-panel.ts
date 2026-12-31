import {formatAmount} from './format';
import type {AllianceAction,AllianceOrder} from './protocol/game';
import {block,button,classic,list,row,framed,text} from './panel';

type Data=Record<string,any>;
type Request=(...args:['alliance/roster']|['alliance/manage',AllianceOrder])=>Promise<Data>;
const emblemUrl=(n:number)=>'/bym-original/assets/alliances/'+n+'_small.png';
function emblem(parent:HTMLElement,n:number){
  const img=document.createElement('img');
  img.src=emblemUrl(n);img.alt='军团徽记 '+n;img.width=38;img.height=38;
  parent.prepend(img);
  return img;
}
function field(label:string,value:string,max:number){
  const input=document.createElement('input');
  input.setAttribute('aria-label',label);input.value=value;input.maxLength=max;
  row(label).append(input);
  return input;
}
const errors:Record<string,string>={
  'The alliance name is already taken.':'此军团名称已被使用',
  'The alliance name is not allowed.':'请更换军团名称',
  'The alliance description is not allowed.':'请修改军团简介',
  'You already have a request pending.':'入团申请正在等待处理',
  'They already have an invite pending.':'已经发出邀请',
  'Invite has already been resolved.':'此邀请已处理',
  'The alliance is already full.':'军团人数已满',
  'You are already a member of an alliance.':'你已加入军团',
  'User is already in an alliance.':'该城主已加入军团',
};

export async function openAlliance(request:Request,view='browse',notice=''){
  let current=classic('军团','alliance',860,580);
  const pending=text(list,'正在读取军团…');
  const {mine,groups,messages,candidates,leader}=await request('alliance/roster');
  if(!current())return;
  pending.remove();
  const group=groups.find((g:Data)=>g.id===mine);
  const back=()=>openAlliance(request,view);
  const count=messages.filter((item:Data)=>item.status==='pending').length;
  const tabs=block(list,'alliance-tabs');
  function tab(label:string,name:string,width:number){
    const control=button(label,()=>openAlliance(request,name),tabs);
    control.style.width=width+'px';
    control.setAttribute('aria-pressed',String(view===name));
  }
  tab('浏览军团','browse',142);
  tab('我的军团','home',110);
  if(group)tab('成员 ('+group.count+')','members',126);
  if(leader)tab('推荐成员','invite',100);
  tab('申请与邀请'+(count?' ('+count+')':''),'inbox',100);
  const content=block(list,'alliance-content');
  async function change(action:AllianceAction,values:Data={},success=''){
    try{await request('alliance/manage',{...values,action});}
    catch(e){
      const reason=e instanceof Error?e.message:'';
      throw Error(errors[reason]??'军团操作未完成，请检查当前身份和申请状态');
    }
    if(current())await openAlliance(request,action==='leavealliance'||action==='requestjoin'?'browse':'home',success);
  }
  function confirmAction(question:string,action:()=>Promise<void>){
    current=framed('军团','alliance alliance-edit',440,210);
    text(list,question);
    button('取消',back);button('确定',action);
  }
  function edit(){
    current=framed(group?'修改军团':'创建军团','alliance alliance-edit',620,340);
    const name=group?undefined:field('军团名称','',30);
    if(name)name.placeholder='3～30 个字';
    const description=field('军团简介',group?.description??'',255);
    let image=group?.image??1;
    const line=row('军团徽记');
    const icon=emblem(line,image);
    const cycle=(delta:number)=>{
      image=(image+delta+40)%41+1;
      icon.alt='军团徽记 '+image;icon.src=emblemUrl(image);
    };
    button('上一个',()=>cycle(-1),line);button('下一个',()=>cycle(1),line);
    button('取消',back);
    button(group?'保存':'创建',async()=>{
      const title=name?.value.trim(),desc=description.value.trim();
      if(name&&(!title||title.length<3))throw Error('军团名称需要 3～30 个字');
      if(!desc)throw Error('请填写军团简介');
      await change(group?'editalliance':'createalliance',
        {alliance_name:title,alliance_desc:desc,alliance_image:image},group?'军团资料已保存':'已创建军团');
    });
  }
  if(notice)text(content,notice);
  if(view==='inbox'){
    if(!messages.length)text(content,'暂无入团申请或邀请');
    for(const item of messages){
      const invite=item.type==='invite',waiting=item.status==='pending';
      const subject=invite?item.alliance_name+' 邀请 '+item.user_name:item.user_name+' 申请加入 '+item.alliance_name;
      const status=waiting?'等待处理':item.status==='accepted'?'已同意':'已拒绝';
      const line=row(subject,status,content);
      if(waiting){
        const reply=(status:string)=>change('changeinvitestatus',{invite_id:item.invite_id,status},status==='accepted'?'已同意':'已拒绝');
        button('同意',()=>reply('accepted'),line);button('拒绝',()=>reply('declined'),line);
      }else button('移除',()=>change('deletemessages',{invite_ids:String(item.invite_id)}),line);
    }
    button('返回',()=>openAlliance(request,'home'));return;
  }
  if(view==='invite'&&leader){
    if(!candidates.length)text(content,'当前没有可以邀请的城主');
    for(const p of candidates){
      const line=row(p.display_name,p.level+' 级',content);
      button('邀请',()=>change('inviteuser',{userid:p.user_id},'已邀请 '+p.display_name),line);
    }
    button('返回',()=>openAlliance(request,'home'));return;
  }
  if(view==='browse'){
    const controls=block(content,'alliance-search');
    const input=document.createElement('input');
    input.type='search';input.placeholder='输入军团名称';input.setAttribute('aria-label','军团名称');
    button('全部军团',()=>{input.value='';render();},controls);
    controls.append(input);
    button('搜索',()=>render(),controls);
    input.onkeydown=e=>{if(e.key==='Enter')render();};
    const table=block(content,'alliance-table');
    function render(){
      table.replaceChildren();
      const header=block(table,'alliance-head');
      for(const label of ['排名','军团名称','成员','积分','军团长','操作'])text(header,label,'strong');
      const q=input.value?.trim().toLowerCase();
      const results=groups.filter((g:Data)=>!q||g.name.toLowerCase().includes(q)).sort((a:Data,b:Data)=>a.rank-b.rank);
      if(!results.length)block(table,'empty-alliance',q?'未找到该军团':'当前世界暂无军团，可创建军团后邀请其他城主。');
      for(const g of results){
        const line=block(table,'alliance-entry'+(mine===g.id?' mine':''));
        text(line,String(g.rank),'span');
        const title=block(line,'alliance-name',g.name);
        title.title=g.description;emblem(title,g.image);
        for(const value of [g.count,formatAmount(g.points),g.leader])text(line,String(value),'span');
        if(mine===g.id)button('查看',()=>openAlliance(request,'home'),line);
        else if(mine)text(line,'','span');
        else if(g.pending)text(line,g.pending==='invite'?'已收到邀请':'等待审批','span');
        else button('申请加入',()=>change('requestjoin',{alliance_id:g.id},'已提交申请'),line);
      }
    }
    render();
    if(!group)button('创建军团',edit);
    return;
  }
  if(!group){
    const empty=block(content,'empty-alliance','尚未加入军团');
    text(empty,'可以在军团列表中申请加入，也可以创建自己的军团。');
    button('创建军团',edit,empty);
    return;
  }
  if(view==='members'){
    for(const member of group.members){
      const line=row(member.name,member.leader?'军团长':'成员',content);
      if(leader&&!member.leader){
        button('转让',()=>confirmAction('将军团长转让给 '+member.name+'？',()=>change('promotemember',{userid:member.id})),line);
        button('移出',()=>confirmAction('将 '+member.name+' 移出军团？',()=>change('kickmember',{userid:member.id})),line);
      }
    }
    if(leader)button('邀请成员',()=>openAlliance(request,'invite'));
    return;
  }
  const profile=block(content,'alliance-profile');
  emblem(profile,group.image);
  text(profile,group.name,'strong');
  text(profile,'军团长　'+group.leader);
  text(profile,'成员　'+group.count+'　　排名　'+group.rank);
  text(profile,'积分　'+formatAmount(group.points));
  text(profile,group.description);
  if(leader)button('修改资料',edit,profile);
  const members=block(content,'alliance-members');
  for(const person of group.members)row(person.name,person.leader?'军团长':'成员',members);
  if(leader)button('邀请成员',()=>openAlliance(request,'invite'));
  if(!leader||group.count===1){
    const label=leader?'解散军团':'退出军团';
    button(label,()=>confirmAction('确定要'+label+'「'+group.name+'」？',()=>change('leavealliance')));
  }else text(members,'退出前请先转让军团长。');
}
