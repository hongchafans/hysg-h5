/** One byte per logical pixel, including holes in the silhouette. */
export function spriteAlphaMask(rgba:ArrayLike<number>,width:number,height:number,threshold=16){
  const mask=new Uint8Array(width*height);
  for(let i=0;i<mask.length;i++)mask[i]=rgba[4*i+3]>=threshold?1:0;
  return mask;
}
