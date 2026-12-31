/** Software GL often costs more than Canvas on remote/basic-driver devices.
 * Do not require a browser flag or system setting to make the game playable. */
export function isSoftwareWebGL(adapter:string):boolean {
  return /SwiftShader|llvmpipe|softpipe|Microsoft Basic Render Driver|software (?:adapter|rasterizer)|Mesa OffScreen/i.test(adapter);
}
