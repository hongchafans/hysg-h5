import {LocalWorldError} from './errors';
export {initializeAllianceWorld} from './alliance';
import {isAllianceAction,LocalAllianceBackend} from './alliance';

type Data=Record<string,any>;

export async function allianceMenu(world:Data,uid:number,now:number){
  const backend=new LocalAllianceBackend(world,()=>now);
  const actor=backend.user(uid),mine=actor.alliance_id;
  const groups=world.alliances.filter((a:Data)=>a.world_id===actor.save.worldid||a.id===mine);
  const users=Object.values<Data>(world.players),stats=backend.allianceStats();
  const pending=world.allianceInvites.filter((item:Data)=>item.user_id===uid&&item.status==='pending');
  const leader=actor.alliance_role==='leader'&&!!mine;
  const {messages}=await backend.messages(uid);
  const candidates=leader?(await backend.suggestions(uid)).members:[];
  return {mine,leader,messages,candidates,groups:groups.map((a:Data)=>{
    const members=users.filter(player=>player.allianceId===a.id);
    const info=stats(a.id);
    return {id:a.id,rank:info.world_rank,points:info.empire_points,name:a.name,image:a.image,description:a.description,leader:a.leader_name,count:members.length,
      pending:pending.find((item:Data)=>item.alliance_id===a.id)?.type,
      members:a.id===mine?members.map(p=>({id:p.uid,name:p.name,leader:p.uid===a.leader_userid})):[]};
  })};
}

export async function changeAlliance(world:Data,uid:number,now:number,body:Data){
  if(!isAllianceAction(body.action))throw new LocalWorldError('无效的军团操作',400);
  // Membership, roles, pending invitations and their ownership are all
  // validated by the original controllers on the transaction's draft world.
  const backend=new LocalAllianceBackend(world,()=>now);
  return backend.change(uid,body.action,body);
}
