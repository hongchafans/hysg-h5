// Grid cells cover the normal battle map by direct address. Preserve signed
// world coordinates outside it (e.g. deployments) with sparse overflow cells.
const size=16,half=96,width=half*2;
export class TroopSpatialIndex {
  private words=0;
  private cells:(Uint32Array|undefined)[]=[];
  private used:number[]=[];
  private overflow=new Map<number,Map<number,Uint32Array>>();
  private free:Uint32Array[]=[];
  private membership:(Uint32Array|undefined)[]=[];
  private bits=new Uint32Array(0);
  private output=new Uint32Array(0);

  reset(count:number):void {
    const words=Math.ceil(count/32);
    if(count&&!this.cells.length)this.cells.length=width*width;
    for(const index of this.used){
      this.free.push(this.cells[index]!);
      this.cells[index]=undefined;
    }
    this.used.length=0;
    for(const column of this.overflow.values())for(const cell of column.values())this.free.push(cell);
    this.overflow.clear();
    this.membership.length=0;
    if(words>this.words){
      this.words=words;
      this.bits=new Uint32Array(words);
      this.output=new Uint32Array(words*32);
      this.free.length=0;
    }
  }

  // The last word marks occupied 32-soldier groups for rosters up to 1024.
  private allocate(){
    return this.free.pop()?.fill(0)??new Uint32Array(this.words+1);
  }

  move(index:number,x:number,y:number):number {
    const cx=Math.floor(x/size),cy=Math.floor(y/size);
    let cell:Uint32Array;
    if(cx>=-half&&cx<half&&cy>=-half&&cy<half){
      const k=(cy+half)*width+cx+half;
      if(!this.cells[k]){
        this.cells[k]=this.allocate();
        this.used.push(k);
      }
      cell=this.cells[k]!;
    }else{
      let column=this.overflow.get(cx);
      if(!column)this.overflow.set(cx,column=new Map());
      if(!column.has(cy))column.set(cy,this.allocate());
      cell=column.get(cy)!;
    }
    const previous=this.membership[index];
    if(previous!==cell){
      const word=index>>>5,bit=1<<(index&31);
      if(previous){
        previous[word]&=~bit;
        if(!previous[word])previous[this.words]&=~(1<<word);
      }
      cell[word]|=bit;
      cell[this.words]|=1<<word;
      this.membership[index]=cell;
    }
    return cx;
  }

  // Enumerate nonempty words and their bits in roster order, even if the
  // same word has members in multiple cells. Scratch space is borrowed.
  get indices(){return this.output;}

  private append(k:number,count:number){
    for(let word=this.bits[k];word;word&=word-1){
      this.output[count++]=(k<<5)+31-Math.clz32(word&-word);
    }
    this.bits[k]=0;
    return count;
  }

  query(x:number,y:number,reach:number):number {
    const bits=this.bits,words=this.words;
    const left=Math.floor((x-reach)/size),right=Math.floor((x+reach)/size);
    const top=Math.floor((y-reach)/size),bottom=Math.floor((y+reach)/size);
    const local=left>=-half&&right<half&&top>=-half&&bottom<half;
    let active=0;
    for(let j=top;j<=bottom;j++){
      const row=(j+half)*width+half;
      for(let i=left;i<=right;i++){
        const cell=local||(i>=-half&&i<half&&j>=-half&&j<half)
          ?this.cells[row+i]:this.overflow.get(i)?.get(j);
        if(!cell)continue;
        if(words>32){
          for(let k=0;k<words;k++)bits[k]|=cell[k];
          continue;
        }
        let mask=cell[words];
        active|=mask;
        for(;mask;mask&=mask-1){
          const k=31-Math.clz32(mask&-mask);
          bits[k]|=cell[k];
        }
      }
    }
    let count=0;
    if(words>32){
      // Larger rosters cannot pack all groups in one mask.
      for(let k=0;k<words;k++)if(bits[k])count=this.append(k,count);
    }else{
      for(;active;active&=active-1){
        count=this.append(31-Math.clz32(active&-active),count);
      }
    }
    return count;
  }
}
