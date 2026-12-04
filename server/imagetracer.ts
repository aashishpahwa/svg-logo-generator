import { vectorize, ColorMode, Hierarchical, PathSimplifyMode } from "@neplex/vectorizer";

interface VtracerOptions {
  colorMode?: "color" | "binary";
  hierarchical?: "stacked" | "cutout";
  mode?: "spline" | "polygon" | "none";
  filterSpeckle?: number;
  colorPrecision?: number;
  layerDifference?: number;
  cornerThreshold?: number;
  lengthThreshold?: number;
  maxIterations?: number;
  spliceThreshold?: number;
  pathPrecision?: number;
}

export async function imageToSVG(imageBuffer: Buffer, options: VtracerOptions = {}): Promise<string> {
  const colorModeMap = {
    "color": ColorMode.Color,
    "binary": ColorMode.Binary,
  };
  
  const hierarchicalMap = {
    "stacked": Hierarchical.Stacked,
    "cutout": Hierarchical.Cutout,
  };
  
  const modeMap = {
    "spline": PathSimplifyMode.Spline,
    "polygon": PathSimplifyMode.Polygon,
    "none": PathSimplifyMode.None,
  };

  const svg = await vectorize(imageBuffer, {
    colorMode: colorModeMap[options.colorMode || "color"],
    hierarchical: hierarchicalMap[options.hierarchical || "stacked"],
    mode: modeMap[options.mode || "spline"],
    filterSpeckle: options.filterSpeckle ?? 4,
    colorPrecision: options.colorPrecision ?? 6,
    layerDifference: options.layerDifference ?? 8,
    cornerThreshold: options.cornerThreshold ?? 30,
    lengthThreshold: options.lengthThreshold ?? 3,
    maxIterations: options.maxIterations ?? 15,
    spliceThreshold: options.spliceThreshold ?? 30,
    pathPrecision: options.pathPrecision ?? 8,
  });

  return svg;
}

export function cleanSvgSlivers(svgString: string, minArea: number = 50): string {
  const pathRegex = /<path[^>]*d="([^"]*)"[^>]*\/>/g;
  
  let removedCount = 0;
  const result = svgString.replace(pathRegex, (match, pathData) => {
    const metrics = analyzePathMetrics(pathData);
    
    if (metrics.area < minArea) {
      removedCount++;
      return '';
    }
    
    if (metrics.aspectRatio > 15 && metrics.area < minArea * 3) {
      removedCount++;
      return '';
    }
    
    if (metrics.perimeter > 0 && metrics.area / metrics.perimeter < 0.5) {
      removedCount++;
      return '';
    }
    
    return match;
  });
  
  if (removedCount > 0) {
    console.log(`Removed ${removedCount} sliver paths`);
  }
  
  return result;
}

function analyzePathMetrics(pathData: string): { area: number; aspectRatio: number; perimeter: number } {
  const points: Array<{x: number, y: number}> = [];
  const moveToRegex = /[ML]\s*(-?\d+\.?\d*)\s+(-?\d+\.?\d*)/g;
  let match;
  
  while ((match = moveToRegex.exec(pathData)) !== null) {
    points.push({ x: parseFloat(match[1]), y: parseFloat(match[2]) });
  }
  
  if (points.length < 3) {
    return { area: 0, aspectRatio: 999, perimeter: 0 };
  }
  
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let perimeter = 0;
  let shoelaceArea = 0;
  
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const pNext = points[(i + 1) % points.length];
    
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    
    shoelaceArea += (p.x * pNext.y) - (pNext.x * p.y);
    perimeter += Math.sqrt(Math.pow(pNext.x - p.x, 2) + Math.pow(pNext.y - p.y, 2));
  }
  
  shoelaceArea = Math.abs(shoelaceArea) / 2;
  
  const width = maxX - minX;
  const height = maxY - minY;
  const boundingArea = width * height;
  const aspectRatio = Math.max(width, height) / Math.max(Math.min(width, height), 0.1);
  
  const area = Math.max(shoelaceArea, boundingArea * 0.3);
  
  return { area, aspectRatio, perimeter };
}

export function removeTinyPaths(svgContent: string, thresholdChars: number = 50): string {
  const pattern = /<path[^>]*d="([^"]*)"[^>]*>/g;
  let removedCount = 0;
  
  const result = svgContent.replace(pattern, (match, pathD) => {
    if (pathD.length < thresholdChars) {
      removedCount++;
      return "";
    }
    return match;
  });
  
  if (removedCount > 0) {
    console.log(`Removed ${removedCount} tiny paths (< ${thresholdChars} chars)`);
  }
  
  return result;
}

export function mergeSimilarColors(svgContent: string, tolerance: number = 15): string {
  const colorRegex = /#([0-9a-fA-F]{6})/g;
  const colors: Map<string, number> = new Map();
  
  let match;
  while ((match = colorRegex.exec(svgContent)) !== null) {
    const hex = match[1].toLowerCase();
    colors.set(hex, (colors.get(hex) || 0) + 1);
  }
  
  const sortedColors = Array.from(colors.entries()).sort((a, b) => b[1] - a[1]);
  const colorGroups: Record<string, string> = {};
  const usedColors = new Set<string>();
  
  for (const [color] of sortedColors) {
    if (usedColors.has(color)) continue;
    
    const rgb = hexToRgb(color);
    for (const [otherColor] of sortedColors) {
      if (usedColors.has(otherColor)) continue;
      
      const otherRgb = hexToRgb(otherColor);
      const distance = Math.sqrt(
        Math.pow(rgb.r - otherRgb.r, 2) +
        Math.pow(rgb.g - otherRgb.g, 2) +
        Math.pow(rgb.b - otherRgb.b, 2)
      );
      
      if (distance < tolerance * 4.41) {
        colorGroups[otherColor] = color;
        usedColors.add(otherColor);
      }
    }
    usedColors.add(color);
  }
  
  let result = svgContent;
  for (const oldColor of Object.keys(colorGroups)) {
    const newColor = colorGroups[oldColor];
    if (oldColor !== newColor) {
      result = result.replace(new RegExp(`#${oldColor}`, 'gi'), `#${newColor}`);
    }
  }
  
  console.log(`Merged colors: ${colors.size} -> ${usedColors.size - Object.keys(colorGroups).length + colors.size}`);
  return result;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return { r, g, b };
}

export function removeBackgroundPaths(
  svgContent: string, 
  tolerance: number = 30, 
  minBackgroundSize: number = 150
): string {
  const pathRegex = /<path[^>]*>/g;
  const colorCounts: Map<string, { count: number; totalSize: number }> = new Map();
  
  let match;
  while ((match = pathRegex.exec(svgContent)) !== null) {
    const path = match[0];
    const fillMatch = path.match(/fill="#([0-9a-fA-F]{6})"/);
    const dMatch = path.match(/d="([^"]*)"/);
    
    if (fillMatch && dMatch) {
      const color = fillMatch[1].toLowerCase();
      const pathSize = dMatch[1].length;
      const existing = colorCounts.get(color) || { count: 0, totalSize: 0 };
      colorCounts.set(color, {
        count: existing.count + 1,
        totalSize: existing.totalSize + pathSize
      });
    }
  }
  
  let bgColor: string | null = null;
  let maxSize = 0;
  
  for (const [color, data] of Array.from(colorCounts.entries())) {
    const rgb = hexToRgb(color);
    const brightness = (rgb.r + rgb.g + rgb.b) / 3;
    const avgPathSize = data.totalSize / data.count;
    
    if (brightness > 200 && avgPathSize > minBackgroundSize && data.totalSize > maxSize) {
      maxSize = data.totalSize;
      bgColor = color;
    }
  }
  
  if (!bgColor) {
    console.log("No background color detected");
    return svgContent;
  }
  
  console.log(`Detected background color: #${bgColor}`);
  
  const bgRgb = hexToRgb(bgColor);
  let removedCount = 0;
  
  const result = svgContent.replace(/<path[^>]*>/g, (path) => {
    const fillMatch = path.match(/fill="#([0-9a-fA-F]{6})"/);
    const dMatch = path.match(/d="([^"]*)"/);
    
    if (fillMatch && dMatch) {
      const color = fillMatch[1].toLowerCase();
      const pathSize = dMatch[1].length;
      const rgb = hexToRgb(color);
      
      const distance = Math.sqrt(
        Math.pow(rgb.r - bgRgb.r, 2) +
        Math.pow(rgb.g - bgRgb.g, 2) +
        Math.pow(rgb.b - bgRgb.b, 2)
      );
      
      if (distance < tolerance * 4.41 && pathSize > minBackgroundSize) {
        removedCount++;
        return "";
      }
    }
    
    return path;
  });
  
  console.log(`Removed ${removedCount} background paths`);
  return result;
}
