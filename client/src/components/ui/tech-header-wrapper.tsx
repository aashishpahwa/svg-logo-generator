import React from 'react';
import { cn } from "@/lib/utils";

interface TechHeaderWrapperProps {
  children: React.ReactNode;
  className?: string;
}

export function TechHeaderWrapper({ children, className }: TechHeaderWrapperProps) {
  return (
    <div className={cn("relative inline-block mx-auto", className)}>
      {/* Container for the grid lines */}
      <div className="absolute inset-0 pointer-events-none">
        {/* Outer Extension Lines (The 'Bleed') */}
        <div className="absolute -top-4 left-0 w-[1px] h-4 bg-gray-300"></div>
        <div className="absolute -top-4 right-0 w-[1px] h-4 bg-gray-300"></div>
        <div className="absolute -bottom-4 left-0 w-[1px] h-4 bg-gray-300"></div>
        <div className="absolute -bottom-4 right-0 w-[1px] h-4 bg-gray-300"></div>
        
        <div className="absolute top-0 -left-4 w-4 h-[1px] bg-gray-300"></div>
        <div className="absolute bottom-0 -left-4 w-4 h-[1px] bg-gray-300"></div>
        <div className="absolute top-0 -right-4 w-4 h-[1px] bg-gray-300"></div>
        <div className="absolute bottom-0 -right-4 w-4 h-[1px] bg-gray-300"></div>

        {/* The Main Box Border (Dashed/Tech) */}
        <div className="absolute inset-0 border border-black/10"></div>
        
        {/* Corner Brackets (Solid) */}
        <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-black"></div>
        <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-black"></div>
        <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-black"></div>
        <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-black"></div>

        {/* Center Ticks */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] h-2 bg-black"></div>
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[1px] h-2 bg-black"></div>
        <div className="absolute top-1/2 left-0 -translate-y-1/2 w-2 h-[1px] bg-black"></div>
        <div className="absolute top-1/2 right-0 -translate-y-1/2 w-2 h-[1px] bg-black"></div>
        
        {/* Inner 'Clear Space' Guides (Dashed) */}
        <div className="absolute inset-3 border border-dashed border-gray-300"></div>
      </div>
      
      {/* Content Padding to ensure lines don't touch text */}
      <div className="relative z-10 px-8 py-6">
        {children}
      </div>
    </div>
  );
}
