import {calculateBaseLevel} from '../src/core/experience';

export const LOCAL_PLAYER_AVATAR='/bym-original/assets/archived/C1-portrait.jpg';
type Account={uid:number;name:string;lastSeen?:number;state:{home:{points?:number|string;basevalue?:number|string}}};
type Contact={user_id:number;username:string;pic_square:string;level:number;online:boolean};
type Pending=Contact&{request_id:number;sent_at:Date};
type Friend=Contact&{since:Date|null;gift_ready_at:number|null};
export type SocialRecords={
  friendRows?:{id:number;requester:number;recipient:number;status:string;createdAt:number;respondedAt?:number|null}[];
  gifts?:{id:number;sender:number;recipient:number;createdAt:number}[];
  alliances?:{id:number;name:string;image:string|number}[];
};

export function friends(world:SocialRecords&{players:Record<string,Account>},uid:number,now:number){
  const friends:Friend[]=[],incoming:Pending[]=[],outgoing:Pending[]=[];
  const cooldowns=new Map<number,number>();
  for(const gift of world.gifts??[]){
    const ready=Number(gift.createdAt)+86400,id=Number(gift.recipient);
    if(Number(gift.sender)===uid&&gift.createdAt&&ready>(cooldowns.get(id)??now))cooldowns.set(id,ready);
  }
  const rows=(world.friendRows??[]).filter(r=>Number(r.requester)===uid||Number(r.recipient)===uid);
  rows.sort((a,b)=>b.createdAt-a.createdAt);
  for(const row of rows){
    const sent=Number(row.requester)===uid;
    const player=world.players[sent?row.recipient:row.requester];
    if(!player)continue;
    const {points,basevalue}=player.state.home;
    const contact:Contact={user_id:player.uid,username:player.name,pic_square:LOCAL_PLAYER_AVATAR,
      online:player.lastSeen!=null&&player.lastSeen>=now-60,
      level:points!=null&&basevalue!=null?calculateBaseLevel(points,basevalue):0};
    if(row.status==='accepted'){
      friends.push({...contact,since:row.respondedAt==null?null:new Date(row.respondedAt*1000),
        gift_ready_at:cooldowns.get(player.uid)??null});
    }else{
      (sent?outgoing:incoming).push({...contact,request_id:row.id,sent_at:new Date(row.createdAt*1000)});
    }
  }
  friends.sort((a,b)=>Number(b.online)-Number(a.online)||a.username.localeCompare(b.username));
  return {error:0,friends,incoming,outgoing};
}

export function withAllianceRoster(world:SocialRecords&{players:Record<string,{allianceId?:number|null}>},
    result:{bases?:{userid:number;alliance_id?:number}[]}){
  const ids=new Set<number>();
  for(const base of result.bases??[]){
    base.alliance_id=world.players[base.userid]?.allianceId??0;
    if(base.alliance_id)ids.add(Number(base.alliance_id));
  }
  const alliancedata=(world.alliances??[]).filter(a=>ids.has(a.id))
    .map(({id,name,image})=>({alliance_id:id,name,image,relationships:{}}));
  return {...result,alliancedata};
}
