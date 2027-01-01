import type {Endpoint,RequestArgs,Result} from '../protocol/game';

type RequestFailure={error:1;message?:string;errorMessage?:string};
export function isRequestFailure(value:unknown):value is RequestFailure{
  return isRecord(value)&&!!value.error;
}
type Json=Record<string,unknown>;
const basePath='/local-game';

function isRecord(value:unknown):value is Json{
  return typeof value==='object'&&value!==null&&!Array.isArray(value);
}
function playerHome(data:Json,uid:number):Json{
  const home=data.savedHome;
  if(!isRecord(home)||(home.userid!==uid&&home.userid!==String(uid)))throw Error('本地城池与当前玩家不匹配');
  return home;
}

/** The local server selects the account. Only accept snapshots of its own city. */
export class LocalServerHost {
  private queue:Promise<unknown>=Promise.resolve();
  private constructor(
    readonly uid:number,
    private readonly token:string,
    private home:Json,
    private readonly fetcher:typeof fetch,
  ) {}
  static async connect(fetcher:typeof fetch=fetch):Promise<LocalServerHost>{
    const response=await fetcher(basePath+'/session');
    if(!response.ok)throw new Error('本地玩家服务未启动或 UID 不存在（'+response.status+'）。');
    const session:unknown=await response.json();
    if(!isRecord(session)||typeof session.uid!=='number'||!Number.isSafeInteger(session.uid)||session.uid<=0||
        typeof session.token!=='string'||!session.token)throw Error('无效的本地玩家会话');
    return new LocalServerHost(session.uid,session.token,playerHome(session,session.uid),fetcher);
  }
  get savedHome():Json{return structuredClone(this.home);}
  request<K extends Endpoint>(url:K,...args:RequestArgs<K>):Promise<Result<K>|RequestFailure>{
    const values=args[0]??{};
    // HTTP previews on a public IP may only expose getRandomValues.
    const requestId=crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    // Freeze the original save before it waits behind another request. If the
    // server commits but its reply is lost, retry this exact transaction once;
    // the world's receipt returns the first result without charging twice.
    const payload=JSON.stringify({uid:this.uid,url,values,requestId});
    const run=async():Promise<Result<K>|RequestFailure>=>{
      for(let attempt=0;;attempt++)try{
        const fetcher=this.fetcher;
        const response=await fetcher(basePath+'/request',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+this.token},
          body:payload});
        const envelope:unknown=await response.json();
        if(!isRecord(envelope))throw Error('无效的本地服务响应');
        if(!response.ok){
          if(response.status<500)return {error:1,message:typeof envelope.message==='string'?envelope.message:undefined};
          throw new Error(typeof envelope.message==='string'?envelope.message:'本地玩家服务异常');
        }
        const home=playerHome(envelope,this.uid);
        if(!isRecord(envelope.result))throw Error('无效的本地操作结果');
        this.home=home;
        return envelope.result as Result<K>;
      }catch(error){if(attempt>=1)throw error;}
    };
    const result=this.queue.then(run);this.queue=result.catch(()=>{});return result;
  }
}
