type Progress=(value:number)=>void;
export type PrepareScene=(progress:Progress,signal:AbortSignal)=>Promise<()=>void>;

// A separate modal keeps the previous menu intact on failure or cancellation.
// Only the currently visible attempt may commit a scene change.
export async function loadScene(title:string,lifetime:AbortSignal,prepare:PrepareScene){
  if(lifetime.aborted)return;
  const dialog=document.createElement('dialog');
  dialog.className='scene-loading';
  dialog.setAttribute('aria-label',title);
  const line=document.createElement('span'),percent=document.createElement('strong');
  line.append(title+'… ',percent);
  const bar=document.createElement('progress');
  bar.max=100;bar.setAttribute('aria-label','载入进度');
  const issue=document.createElement('div');
  issue.setAttribute('role','alert');
  const actions=document.createElement('div');
  const retry=document.createElement('button'),back=document.createElement('button');
  retry.textContent='重试';back.textContent='取消';
  actions.append(retry,back);
  dialog.append(line,bar,issue,actions);
  document.body.append(dialog);
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  back.onclick=cancel;
  dialog.oncancel=e=>{e.preventDefault();cancel();};
  lifetime.addEventListener('abort',cancel,{once:true});
  const stopped=new Promise<undefined>(resolve=>controller.signal.addEventListener('abort',()=>resolve(undefined),{once:true}));
  let attempt=0;
  try{
    dialog.showModal();
    while(!controller.signal.aborted){
      const current=++attempt;
      retry.hidden=issue.hidden=true;
      bar.value=0;percent.textContent='0%';
      const progress:Progress=value=>{
        if(current!==attempt||controller.signal.aborted)return;
        bar.value=Math.max(bar.value,Math.min(99,Math.floor(value*100)));
        percent.textContent=bar.value+'%';
      };
      let enter:(()=>void)|undefined;
      try{
        enter=await Promise.race([prepare(progress,controller.signal),stopped]);
      }catch{
        if(controller.signal.aborted)return;
        attempt++;
        issue.textContent='载入失败，请检查网络后重试。';
        retry.hidden=issue.hidden=false;
        await Promise.race([stopped,new Promise<void>(resolve=>{retry.onclick=()=>resolve();})]);
        continue;
      }
      if(!enter||controller.signal.aborted)return;
      bar.value=100;percent.textContent='100%';
      enter();
      return;
    }
  }finally{
    controller.abort();
    lifetime.removeEventListener('abort',cancel);
    dialog.close();dialog.remove();
  }
}
