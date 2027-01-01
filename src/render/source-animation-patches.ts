// Patch rectangles use integer coordinates in the full-size source image.
import type {HighResolutionBuildingFrames} from "./governor-flag-animation";
type Sheet={url:string;hd:HighResolutionBuildingFrames};

// Offline bake and art checks only. The player receives display-size frames.
import patches from '../../tools/data/animation-frames.json';
export const SOURCE_ANIMATION_PATCHES=patches as unknown as Readonly<Record<number,Sheet>>;
