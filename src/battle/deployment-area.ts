/** Native ATTACK.BucketUpdate -> DROPZONE.Drop -> ATTACK.Spawn sizing.
 * BucketUpdate sizes the drop zone from population, not sprite/head count;
 * Drop halves that size, and Spawn samples half of its int parameter. */
export function deploymentDiameter(population:number){return Math.max(200,Math.trunc(population/4));}
// Full outer ellipse painted by the deployment cursor, in projected map pixels.
export function deploymentRing(population:number){
  const width=deploymentDiameter(population)*1.2;
  return {width,height:width/2};
}
export function nativeDeploymentRadius(population:number):number {
  const diameter=deploymentDiameter(population);
  return Math.trunc(diameter/2)/2;
}

