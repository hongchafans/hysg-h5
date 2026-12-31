/** Filtered sprite pixels are immutable while shared. Bound both retained
 * output bytes and entry count; recipes contain weak source identities, so
 * discarded units and atlases are never retained by cache keys. */
export class BitmapFilterCache<T> {
  private entries=new Map<string,{value:T;bytes:number}>();
  private bytes=0;
  constructor(private maxBytes=8*1024*1024,private maxEntries=128){}
  get(key:string):T|undefined {
    const entry=this.entries.get(key);if(!entry)return;
    this.entries.delete(key);this.entries.set(key,entry);return entry.value;
  }
  set(key:string,value:T,bytes:number):void {
    if(bytes<=0||bytes>this.maxBytes)return;
    const previous=this.entries.get(key);if(previous){this.bytes-=previous.bytes;this.entries.delete(key);}
    this.entries.set(key,{value,bytes});this.bytes+=bytes;
    while(this.bytes>this.maxBytes||this.entries.size>this.maxEntries){
      const oldest=this.entries.entries().next().value!;
      this.entries.delete(oldest[0]);this.bytes-=oldest[1].bytes;
    }
  }
  get size():number{return this.entries.size;}
  get retainedBytes():number{return this.bytes;}
}
