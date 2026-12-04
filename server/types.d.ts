declare module 'imagetracerjs' {
  interface ImageData {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  }

  interface TracerOptions {
    ltres?: number;
    qtres?: number;
    pathomit?: number;
    colorsampling?: number;
    numberofcolors?: number;
    mincolorratio?: number;
    colorquantcycles?: number;
    scale?: number;
    simplifytolerance?: number;
    roundcoords?: number;
    lcpr?: number;
    qcpr?: number;
    desc?: boolean;
    viewbox?: boolean;
    blurradius?: number;
    blurdelta?: number;
    pal?: Array<{ r: number; g: number; b: number; a: number }>;
  }

  function imagedataToSVG(imgd: ImageData, options?: TracerOptions): string;
  
  export default {
    imagedataToSVG: imagedataToSVG
  };
}

declare module 'colorthief' {
  type RGB = [number, number, number];
  
  function getColor(imagePath: string, quality?: number): Promise<RGB>;
  function getPalette(imagePath: string, colorCount?: number, quality?: number): Promise<RGB[]>;
  
  const ColorThief: {
    getColor: typeof getColor;
    getPalette: typeof getPalette;
  };
  
  export default ColorThief;
}

declare module 'waifu2x' {
  interface UpscaleOptions {
    scale?: number;
    noise?: number;
    mode?: 'noise' | 'scale' | 'noise-scale';
    upscaler?: 'waifu2x' | 'real-esrgan' | 'real-cugan' | 'anime4k';
  }
  
  type ProgressCallback = (current: number, total: number) => void;
  
  function upscaleImage(
    input: string,
    output: string,
    options?: UpscaleOptions,
    progress?: ProgressCallback
  ): Promise<void>;
  
  function upscaleImages(
    inputDir: string,
    outputDir: string,
    options?: UpscaleOptions,
    progress?: ProgressCallback
  ): Promise<void>;
  
  const waifu2x: {
    upscaleImage: typeof upscaleImage;
    upscaleImages: typeof upscaleImages;
  };
  
  export default waifu2x;
}
