import React from 'react';
import { cn } from "@/lib/utils";

interface TextRulerProps {
  children: React.ReactNode;
  className?: string;
  intensity?: 'low' | 'medium' | 'high';
}

export function TextRuler({ children, className, intensity = 'medium' }: TextRulerProps) {
  // Generate random-looking but deterministic tick patterns
  const horizontalTicks = Array.from({ length: 40 }).map((_, i) => ({
    height: i % 5 === 0 ? 'h-3' : i % 2 === 0 ? 'h-2' : 'h-1',
    opacity: i % 5 === 0 ? 'opacity-40' : 'opacity-20'
  }));

  const verticalTicks = Array.from({ length: 20 }).map((_, i) => ({
    width: i % 5 === 0 ? 'w-3' : i % 2 === 0 ? 'w-2' : 'w-1',
    opacity: i % 5 === 0 ? 'opacity-40' : 'opacity-20'
  }));

  return (
    <div className={cn("relative inline-block p-6", className)}>
      {/* Corners */}
      <div className="absolute top-0 left-0 w-4 h-4 border-l-2 border-t-2 border-black/30" />
      <div className="absolute top-0 right-0 w-4 h-4 border-r-2 border-t-2 border-black/30" />
      <div className="absolute bottom-0 left-0 w-4 h-4 border-l-2 border-b-2 border-black/30" />
      <div className="absolute bottom-0 right-0 w-4 h-4 border-r-2 border-b-2 border-black/30" />

      {/* Top Ruler */}
      <div className="absolute top-0 left-4 right-4 h-4 flex justify-between items-start overflow-hidden">
        {horizontalTicks.map((tick, i) => (
          <div 
            key={`t-${i}`} 
            className={cn("w-px bg-black", tick.height, tick.opacity)} 
          />
        ))}
      </div>

      {/* Bottom Ruler */}
      <div className="absolute bottom-0 left-4 right-4 h-4 flex justify-between items-end overflow-hidden">
        {horizontalTicks.map((tick, i) => (
          <div 
            key={`b-${i}`} 
            className={cn("w-px bg-black", tick.height, tick.opacity)} 
          />
        ))}
      </div>

      {/* Left Ruler */}
      <div className="absolute top-4 bottom-4 left-0 w-4 flex flex-col justify-between items-start overflow-hidden">
        {verticalTicks.map((tick, i) => (
          <div 
            key={`l-${i}`} 
            className={cn("h-px bg-black", tick.width, tick.opacity)} 
          />
        ))}
      </div>

      {/* Right Ruler */}
      <div className="absolute top-4 bottom-4 right-0 w-4 flex flex-col justify-between items-end overflow-hidden">
        {verticalTicks.map((tick, i) => (
          <div 
            key={`r-${i}`} 
            className={cn("h-px bg-black", tick.width, tick.opacity)} 
          />
        ))}
      </div>

      {/* Content */}
      <div className="relative z-10">
        {children}
      </div>
    </div>
  );
}
