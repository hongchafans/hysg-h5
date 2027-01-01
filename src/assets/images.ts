// Decode once per URL across scene and HUD bundles. Consumers keep their
// own references to active art. Derived sheets can be released after baking.
export class ImageStore {
  private entries=new Map<string,Promise<HTMLImageElement>>();
  constructor(private create:()=>HTMLImageElement=()=>new Image()){}

  load(url:string):Promise<HTMLImageElement>{
    const cached=this.entries.get(url);
    if(cached)return cached;
    const task=this.decode(url);
    this.entries.set(url,task);
    void task.catch(()=>{
      if(this.entries.get(url)===task)this.entries.delete(url);
    });
    return task;
  }

  private async decode(url:string){
    const image=this.create();
    image.src=url;
    try{await image.decode();}
    catch(cause){throw new Error('无法加载图片 '+url,{cause});}
    return image;
  }

  group(urls:readonly string[],progress?:(fraction:number)=>void){
    let ready=0;
    return Promise.all(urls.map(async url=>{
      const image=await this.load(url);
      progress?.(++ready/urls.length);
      return image;
    }));
  }
  release(urls:readonly string[]){
    for(const url of urls)this.entries.delete(url);
  }
  clear(){this.entries.clear();}
}

export const images=new ImageStore();

// Lossless display-size pixels. No resampling, colour filter or premultiplied
// alpha arithmetic takes place when restoring the offline render.
export function displayCanvas(width:number,height:number,rgba:Uint8Array){
  if(width*height*4!==rgba.length)throw Error('显示图尺寸错误');
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d')!,image=ctx.createImageData(width,height);
  image.data.set(rgba);ctx.putImageData(image,0,0);
  return canvas;
}
