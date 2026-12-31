import {createOriginalMailRules} from './original-mail-rules.js';
type Json=Record<string,any>;
const fields={
  Message:['id','threadid','updatetime','userid','targetid','messagetype','userUnread','targetUnread','message','subject','createdAt','reportid','truceid','trucestate','migratestate','coords','worldid','baseid'],
  Thread:['id','threadid','userid','targetid','messagecount','truce_id','trucestate','migrate_baseid','migratestate','createdAt','lastMessageId'],
  Truce:['id','initiator_userid','recipient_userid','status','expires_at','created_at']
};
/** Database adapter only. Request parsing, truce predicates, response assembly,
 * profanity filtering and unread rules execute the frozen server controllers. */
export function localMail(world:Json,now:number,avatar:string,isFriend:(a:number,b:number)=>boolean,error:(message:string,status?:number)=>Error){
  const managed=new Map<object,{kind:string;record:Json}>();let rules:any;
  const tables:Record<string,Json[]>={Message:world.messages,Thread:world.threads,Truce:world.truces};
  function kindOf(model:any):string {for(const [kind,value] of Object.entries(rules.models))if(value===model)return kind;throw error('Unsupported original mailbox model');}
  function matches(record:Json,query:Json):boolean {
    return Object.entries(query).every(([key,value])=>{
      if(key==='$or')return value.some((q:Json)=>matches(record,q));
      if(key==='$and')return value.every((q:Json)=>matches(record,q));
      const actual=record[key];
      if(value&&typeof value==='object')return Object.entries(value).every(([op,v]:[string,any])=>op==='$in'?v.includes(actual):op==='$gt'?actual>v:op==='$lte'?actual<=v:false);
      return String(actual)===String(value);
    });
  }
  function account(uid:number):Json|null {
    const player=world.players[uid];return player?{userid:uid,username:player.name,last_name:'',pic_square:avatar,blockedUsers:player.blockedUsers??=[],alliance_id:player.allianceId??0,save:player.state.home}:null;
  }
  function hydrate(kind:string,record:Json):Json {
    const obj=Object.assign(new rules.models[kind](),structuredClone(record));
    if(kind==='Message')Object.assign(obj,{reportid:record.reportid??'0',truceid:record.truceid??null,trucestate:record.trucestate??null,migratestate:record.migratestate??null,coords:record.coords??null,worldid:record.worldid??null,baseid:record.baseid??null});
    if(kind==='Thread'&&record.lastMessageId){const message=world.messages.find((m:Json)=>m.id===record.lastMessageId);if(message)obj.lastMessage=hydrate('Message',message);}
    managed.set(obj,{kind,record});return obj;
  }
  function rows(kind:string,query:Json):Json[] {
    if(kind==='User')return Object.keys(world.players).map(Number).map(account).filter((p:Json|null)=>p&&matches(p,query)) as Json[];
    if(kind==='Save')return Object.values(world.players).map((p:any)=>p.state.home).filter((p:Json)=>matches(p,query));
    if(kind==='WorldMapCell')return [];
    return tables[kind].filter(p=>matches(p,query)).map(p=>hydrate(kind,p));
  }
  function persist(value:any):void {
    if(Array.isArray(value)){value.forEach(persist);return;}
    if(managed.has(value))return;
    for(const kind of Object.keys(tables))if(value instanceof rules.models[kind]){
      const record:Json={};
      if(value.id===undefined)value.id=tables[kind].reduce((max,p)=>Math.max(max,Number(p.id)||0),0)+1;
      record.id=value.id;tables[kind].push(record);managed.set(value,{kind,record});return;
    }
    // User.save and Save records refer to the transaction's live player data.
  }
  const postgres={em:{
    create:(model:any,values:Json)=>{const object=Object.assign(new model(),values);persist(object);return object;},persist,
    findOne:async(model:any,query:Json)=>rows(kindOf(model),query)[0]??null,
    find:async(model:any,query:Json,options:Json={})=>{
      let result=rows(kindOf(model),query);
      if(options.orderBy)for(const [key,direction] of Object.entries(options.orderBy))result.sort((a,b)=>(a[key]<b[key]?-1:a[key]>b[key]?1:0)*(direction==='DESC'?-1:1));
      if(options.limit!==undefined)result=result.slice(0,options.limit);return result;
    },
    count:async(model:any,query:Json)=>rows(kindOf(model),query).length,
    populate:async()=>{},
    flush:async()=>{for(const [object,{kind,record}] of managed){
      const value=object as Json;if(kind==='Thread'&&value.lastMessage)value.lastMessageId=value.lastMessage.id;
      for(const key of fields[kind as keyof typeof fields])if(value[key]!==undefined)record[key]=structuredClone(value[key]);
    }}
  }};
  rules=createOriginalMailRules(postgres,()=>now,async(uid:number)=>new Set(Object.keys(world.players).map(Number).filter(id=>isFriend(uid,id))),
    ()=>error('Unable to complete the mailbox operation.',409),()=>error('You do not have permission to complete this operation.',403));
  return {
    active:(a:number,b:number)=>rules.isTruceActive(a,b),
    truces:(uid:number,ids:number[])=>rules.getTruces(uid,ids),
    request:async(uid:number,operation:string,body:Json)=>{
      if(operation==='sendMessage'&&['migraterequest','migraterevoke'].includes(String(body.type)))throw error('World-map migration is not yet implemented in the local core.',400);
      // Flash URLVariables stringifies each scalar before the original schemas.
      const values=Object.fromEntries(Object.entries(body).map(([k,v])=>[k,String(v)]));
      const ctx:any={authUser:account(uid),request:{body:values}};
      await rules[operation](ctx);return ctx.body;
    }
  };
}
