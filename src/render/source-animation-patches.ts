// Patch rectangles use integer coordinates in the full-size source image.
import type {HighResolutionBuildingFrames} from "./governor-flag-animation";
type Sheet={url:string;hd:HighResolutionBuildingFrames};

// Keep the integer frame metadata in a static asset. Browsers can decode it
// as JSON without compiling a large object literal on each code revision.
const response=await fetch('/assets/animation-frames.json');
if(!response.ok)throw Error('建筑动画数据加载失败');
export const SOURCE_ANIMATION_PATCHES:Readonly<Record<number,Sheet>>=await response.json();
