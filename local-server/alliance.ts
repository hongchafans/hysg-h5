import {LOCAL_PLAYER_AVATAR} from './social';
import type {AllianceAction} from '../src/protocol/game';
import {calculateBaseLevel,calculateEmpirePoints} from '../src/core/experience';
import {createOriginalAllianceRules} from './original-alliance-rules.js';
type Json=Record<string,any>;
const tables:Record<string,string>={Alliance:'alliances',AllianceInvite:'allianceInvites',AllianceMessage:'allianceMessages',AllianceRelationship:'allianceRelationships',AlliancePowerup:'alliancePowerups',Friendship:'friendRows',World:'worlds',Maproom:'maprooms'};
export type AllianceDelivery={kind:'shout';allianceId:number;entry:Json}|{kind:'evict';uid:number};

/** Infrastructure only: an entity adapter for the original alliance controllers.
 * The outer LocalPlayerWorld transaction owns rollback and the disk commit.
 * MR1's local world identity is account metadata; never convert/reseed a yard
 * merely to support alliances. MR2/MR3 registries start without map content. */
export function initializeAllianceWorld(world:Json):void {
  for(const table of Object.values(tables))world[table]??=[];
  world.allianceSequences??={};
  if(!world.worlds.length)world.worlds=[
    {uuid:'local-main',name:'Local Main Yards',map_version:1},
    {uuid:'local-mr2',name:'Local World 2',map_version:2},
    {uuid:'local-mr3',name:'Local World 3',map_version:3},
  ];
  // Historical configured friends had only a pair key. Materialize account
  // rows once so the frozen remove/respond/count rules can see them too.
  for(const pair of world.friendships??[]){const [a,b]=pair.split('/').map(Number);
    if(!world.friendRows.some((r:Json)=>[Number(r.requester),Number(r.recipient)].sort((a,b)=>a-b).join('/')===pair)){
      const id=world.nextFriendshipId??Math.max(0,...world.friendRows.map((r:Json)=>Number(r.id)||0))+1;
      world.friendRows.push({id,requester:a,recipient:b,status:'accepted',createdAt:0,respondedAt:0});world.nextFriendshipId=id+1;
    }
  }
}
function rawValue(row:Json,key:string):any{
  const [sql,params]=JSON.parse(key.slice(6));
  if(sql==='lower(local.username)')return String(row.username).toLowerCase();
  if(sql==='similarity(local.username, ?)')return trigramSimilarity(String(row.username),String(params[0]));
  throw new Error('Unsupported frozen raw expression '+sql);
}
// PostgreSQL pg_trgm's word padding and distinct trigram/Jaccard ordering.
function trigramSimilarity(a:string,b:string):number{
  const trigrams=(text:string)=>{const set=new Set<string>();for(const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]){const letters=Array.from('  '+word+' ');for(let i=0;i<letters.length-2;i++)set.add(letters.slice(i,i+3).join(''));}return set;};
  const x=trigrams(a),y=trigrams(b),common=[...x].filter(t=>y.has(t)).length;return common/(x.size+y.size-common)||0;
}
function scalar(value:any):any{return value&&typeof value==='object'&&!(value instanceof Date)?value.id??value.userid??value.uuid??value:value instanceof Date?value.getTime():value;}
function matches(row:any,where:any):boolean {
  if(where==null)return row==null;
  if(typeof where!=='object'||where instanceof Date)return scalar(row)===scalar(where);
  return Object.entries(where).every(([key,value]:[string,any])=>{
    if(key==='$and')return value.every((v:any)=>matches(row,v));
    if(key==='$or')return value.some((v:any)=>matches(row,v));
    const a=scalar(row),b=scalar(value);
    if(key==='$in')return value.some((v:any)=>a===scalar(v));
    if(key==='$nin')return !value.some((v:any)=>a===scalar(v));
    if(key==='$ne')return a!==b;
    if(key==='$lte')return a<=b;
    if(key==='$gt')return a>b;
    if(key==='$ilike'){
      // PostgreSQL LIKE: backslash escapes a literal wildcard.
      let pattern='^';for(let i=0;i<value.length;i++){let c=value[i];if(c==='\\'&&i+1<value.length)c=value[++i];else if(c==='%'){pattern+='.*';continue;}else if(c==='_'){pattern+='.';continue;}pattern+=c.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
      return new RegExp(pattern+'$','iu').test(String(row??''));
    }
    return matches(key.startsWith('__raw:')?rawValue(row,key):row?.[key],value);
  });
}
function compare(a:any,b:any,order:Json):number {
  if(Array.isArray(order)){for(const part of order){const result=compare(a,b,part);if(result)return result;}return 0;}
  for(const [key,direction] of Object.entries(order)){
    if(key.startsWith('__raw:')){const result=(rawValue(a,key)-rawValue(b,key))*(String(direction).toUpperCase()==='DESC'?-1:1);if(result)return result;continue;}
    const result=typeof direction==='object'?compare(a?.[key],b?.[key],direction as Json):
      (scalar(a?.[key])<scalar(b?.[key])?-1:scalar(a?.[key])>scalar(b?.[key])?1:0)*(String(direction).toUpperCase()==='DESC'?-1:1);
    if(result)return result;
  }return 0;
}
const controllers={
  createalliance:'createAlliance',editalliance:'editAlliance',requestjoin:'requestJoin',
  inviteuser:'inviteUser',changeinvitestatus:'changeInviteStatus',deletemessages:'deleteMessages',
  promotemember:'promoteMember',kickmember:'kickMember',leavealliance:'leaveAlliance',
} as const satisfies Record<AllianceAction,string>;

export function isAllianceAction(action:unknown):action is AllianceAction {
  return typeof action==='string'&&Object.hasOwn(controllers,action);
}

export class LocalAllianceBackend {
  private readonly rules:ReturnType<typeof createOriginalAllianceRules>;
  private readonly em:Json;
  private managed=new Map<any,{model:string;record:Json|null}>();
  private removed=new Set<any>();
  constructor(readonly world:Json,now:()=>number,readonly deliveries:AllianceDelivery[]=[]){
    initializeAllianceWorld(world);
    this.em={findOne:async(model:any,where:Json,opts:Json={})=>this.find(model,where,{...opts,limit:1})[0]??null,
      find:async(model:any,where:Json,opts:Json={})=>this.find(model,where,opts),
      findAndCount:async(model:any,where:Json,opts:Json={})=>[this.find(model,where,opts),this.find(model,where).length],
      count:async(model:any,where:Json)=>this.find(model,where).length,
      getReference:(model:any,id:number)=>model.name==='User'?this.user(id):this.find(model,{id})[0],
      populate:async(entity:any)=>entity,
      create:(model:any,values:Json)=>this.create(model,values),persist:(entity:any)=>this.persist(entity),flush:async()=>this.flush(),
      remove:(entity:any)=>{this.removed.add(entity);},
      nativeUpdate:async(model:any,where:Json,values:Json)=>{const rows=this.find(model,where);rows.forEach(row=>Object.assign(row,values));this.flush();return rows.length;},
      nativeDelete:async(model:any,where:Json)=>{const rows=this.find(model,where);rows.forEach(row=>this.removed.add(row));this.flush();return rows.length;},
      upsert:async(model:any,values:Json)=>{const key=model.name==='AllianceRelationship'?{alliance:values.alliance,targetAlliance:values.targetAlliance}:values;const row=this.find(model,key)[0]??this.create(model,values);Object.assign(row,this.relations(model.name,values));this.persist(row);this.flush();return row;},
      transactional:async(action:any)=>action(this.em),
    };
    // The original membership rules ask for a cached list of known worlds.
    // A single request owns this adapter, so it cannot outlive a world update.
    const lookup=new Map<string,string>();
    const redis={
      get:async(key:string)=>lookup.get(key)??null,
      setex:async(key:string,_ttl:number,value:string)=>{lookup.set(key,value);},
    };
    const clock=now;
    class RuleDate extends Date {constructor(...args:any[]){super(args.length?args[0]:clock()*1000);}static now(){return clock()*1000;}}
    this.rules=createOriginalAllianceRules({postgres:{em:this.em},redis,now,Date:RuleDate,
      calculateBaseLevel,calculateEmpirePoints,
      getLastSeen:async(ids:number[])=>new Map(ids.filter(id=>world.players[id]?.lastSeen>=now()-60).map(id=>[id,world.players[id].lastSeen])),
      publishAllianceShout:(allianceId:number,entry:Json)=>deliveries.push({kind:'shout',allianceId,entry}),
      disconnectAllianceChat:async(uid:number)=>{deliveries.push({kind:'evict',uid});},
      logger:{error(message:string){console.error(message);},info(){}},
    });
  }
  user(uid:number):any {
    const p=this.world.players[uid];if(!p)return null;
    for(const [entity,info] of this.managed)if(info.model==='User'&&entity.userid===uid)return entity;
    const home=p.state.home;
    const user=Object.assign(new this.rules.models.User(),{userid:p.uid,username:p.name,pic_square:LOCAL_PLAYER_AVATAR,alliance_id:p.allianceId??null,alliance_role:p.allianceRole??null,
      banned:p.banned===true,blockedUsers:p.blockedUsers??[],friendcount:(this.world.friendships??[]).filter((pair:string)=>pair.split('/').map(Number).includes(uid)).length,
      shiny_locked:home.settings?.shinyLocked===true,save:new Proxy(home,{get:(target,key)=>key==='worldid'?(target.worldid&&String(target.worldid)!=='0'?target.worldid:p.worldId||({2:'local-mr2',3:'local-mr3'} as Json)[target.mapversion]||'local-main'):target[key as string]})});
    this.managed.set(user,{model:'User',record:p});return user;
  }
  private rows(model:string):Json[]{if(model==='User')return Object.values(this.world.players);if(model==='Save')return Object.values(this.world.players).map((p:any)=>p.state.home);const table=tables[model];if(!table)throw new Error('Unsupported alliance entity '+model);return this.world[table];}
  private relations(model:string,values:Json):Json {
    const result={...values};
    for(const key of ['created_at','updated_at','responded_at'])if(typeof result[key]==='string')result[key]=new Date(result[key]);
    if(model==='Friendship'){
      result.requester=typeof result.requester==='object'?result.requester:this.user(Number(result.requester));
      result.recipient=typeof result.recipient==='object'?result.recipient:this.user(Number(result.recipient));
      if(values.createdAt!==undefined)result.created_at=new Date(Number(values.createdAt)*1000);
      if(values.respondedAt!==undefined)result.responded_at=values.respondedAt==null?null:new Date(Number(values.respondedAt)*1000);
      delete result.createdAt;delete result.respondedAt;
    }
    const alliance=(value:any)=>value==null?null:typeof value==='object'?value:this.find(this.rules.models.Alliance,{id:value})[0]??{id:value};
    if(model==='AllianceRelationship'){result.alliance=alliance(result.alliance);result.targetAlliance=alliance(result.targetAlliance);}
    if(model==='AllianceMessage'){result.author=typeof result.author==='object'?result.author:this.user(Number(result.author));result.targetAlliance=alliance(result.targetAlliance);}
    return result;
  }
  private hydrate(model:string,record:Json):any {
    if(model==='User')return this.user(record.uid);
    if(model==='Save')return record;
    for(const [entity,info] of this.managed)if(info.model===model&&info.record===record)return entity;
    const entity=Object.assign(new (this.rules.models as Json)[model](),this.relations(model,record));
    this.managed.set(entity,{model,record});
    if(model==='Alliance')Object.defineProperty(entity,'stats',{get:()=>this.allianceStats()(entity.id),enumerable:false});
    return entity;
  }
  private find(model:any,where:Json,opts:Json={}):any[]{
    const rows=this.rows(model.name).map(record=>this.hydrate(model.name,record)).filter(entity=>!this.removed.has(entity)&&matches(entity,where));
    if(opts.orderBy)rows.sort((a,b)=>compare(a,b,opts.orderBy));return rows.slice(opts.offset??0,opts.limit===undefined?undefined:(opts.offset??0)+opts.limit);
  }
  private create(model:any,values:Json):any {return Object.assign(new model(),this.relations(model.name,values));}
  private persist(entity:any):void {
    if(Array.isArray(entity)){entity.forEach(e=>this.persist(e));return;}
    if(this.managed.has(entity))return;
    for(const player of Object.values(this.world.players) as Json[])if(player.state.home===entity||this.user(player.uid).save===entity){this.managed.set(entity,{model:'Save',record:player.state.home});return;}
    this.managed.set(entity,{model:entity.constructor.name,record:null});
  }
  private serialize(entity:any,model:string):Json {
    const row={...entity};delete row.stats;
    if(model==='AllianceRelationship'){row.alliance=scalar(row.alliance);row.targetAlliance=scalar(row.targetAlliance);}
    if(model==='AllianceMessage'){row.author=scalar(row.author);row.targetAlliance=scalar(row.targetAlliance);}
    if(model==='Friendship'){row.requester=scalar(row.requester);row.recipient=scalar(row.recipient);row.createdAt=row.created_at.getTime()/1000;row.respondedAt=row.responded_at==null?null:row.responded_at.getTime()/1000;delete row.created_at;delete row.responded_at;}
    for(const [key,value] of Object.entries(row))if(value instanceof Date)row[key]=value.toISOString();
    return row;
  }
  private flush():void {
    for(const [entity,info] of this.managed){
      const {model}=info;if(this.removed.has(entity)){
        if(model==='User')throw new Error('Alliance cannot delete a player');
        this.world[tables[model]]=this.world[tables[model]].filter((row:Json)=>row!==info.record);
        if(model==='Alliance')for(const table of ['allianceInvites','allianceMessages','alliancePowerups','allianceRelationships'])this.world[table]=this.world[table].filter((row:Json)=>row.alliance_id!==entity.id&&row.alliance!==entity.id&&row.targetAlliance!==entity.id);
        continue;
      }
      if(model==='User'){info.record!.allianceId=entity.alliance_id;info.record!.allianceRole=entity.alliance_role;continue;}
      if(model==='World'||model==='Save')continue;
      const row=this.serialize(entity,model),table=this.world[tables[model]];
      if(!info.record){
        if(model==='Alliance'&&table.some((r:Json)=>r.name===row.name))throw new this.rules.UniqueConstraintViolationException('Alliance name already exists');
        if(model==='AllianceInvite'&&row.status==='pending'&&table.some((r:Json)=>r.alliance_id===row.alliance_id&&r.user_id===row.user_id&&r.status==='pending'))throw new this.rules.UniqueConstraintViolationException('Pending invite already exists');
        if(model==='Friendship'){
          const pair=[row.requester,row.recipient].sort((a,b)=>a-b).join('/');
          if(table.some((r:Json)=>[r.requester,r.recipient].sort((a,b)=>a-b).join('/')===pair))throw new this.rules.UniqueConstraintViolationException('Friendship pair already exists');
          row.id=entity.id=this.world.nextFriendshipId??Math.max(0,...table.map((r:Json)=>Number(r.id)||0))+1;this.world.nextFriendshipId=row.id+1;
        }
        if(['Alliance','AllianceInvite','AllianceMessage'].includes(model)){
          const id=this.world.allianceSequences[model]??Math.max(0,...table.map((r:Json)=>Number(r.id)||0))+1;
          row.id=entity.id=id;this.world.allianceSequences[model]=id+1;
        }
        info.record=row;table.push(row);
      }else Object.assign(info.record,row);
    }
    this.world.friendships=this.world.friendRows.filter((r:Json)=>r.status==='accepted').map((r:Json)=>[r.requester,r.recipient].sort((a,b)=>a-b).join('/'));
  }
  allianceStats(){
    const totals=this.world.alliances.map((a:Json)=>{const members=Object.values(this.world.players).filter((p:any)=>p.allianceId===a.id) as Json[];
      return {id:a.id,world:a.world_id,version:a.map_version,count:members.length,ep:members.reduce((sum,p)=>sum+(p.state.home.type==='main'?calculateEmpirePoints(p.state.home.points??0,p.state.home.basevalue??0):0),0)};});
    return (id:number)=>{
      const self=totals.find((r:Json)=>r.id===id);if(!self)return {};
      return {member_count:self.count,empire_points:self.ep,
        world_rank:1+totals.filter((r:Json)=>r.world===self.world&&r.ep>self.ep).length,
        global_rank:1+totals.filter((r:Json)=>r.version===self.version&&r.ep>self.ep).length};
    };
  }
  messages(uid:number){return this.run(uid,this.rules.controllers.getMessages,{});}
  suggestions(uid:number){return this.run(uid,this.rules.controllers.suggestedMembers,{});}
  change(uid:number,action:AllianceAction,body:Json){
    return this.run(uid,this.rules.controllers[controllers[action]],body);
  }

  private async run(uid:number,fn:(ctx:Json)=>Promise<void>,body:Json):Promise<Json>{
    const ctx:Json={authUser:this.user(uid),request:{body},query:{},meetsDiscordAgeCheck:true};
    try{await fn(ctx);}catch(error:any){if(error.name==='ZodError')error.status=400;throw error;}
    this.flush();return ctx.body;
  }
}
