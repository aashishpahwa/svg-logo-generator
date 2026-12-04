import React from 'react';
import { cn } from "@/lib/utils";

interface VectorWordProps {
  children: React.ReactNode;
  className?: string;
}

export function VectorWord({ children, className }: VectorWordProps) {
  return (
    <span className={cn("relative inline-block mx-1 group", className)}>
      {/* The Text */}
      <span className="relative z-10">{children}</span>
      
      {/* Selection Box (Visible always or on hover? User said "showcase", so probably always) */}
      <span className="absolute -inset-x-2 -inset-y-1 border border-blue-500 border-dashed pointer-events-none opacity-60" />
      
      {/* Corner Anchors */}
      <span className="absolute -top-2 -left-3 w-2 h-2 bg-white border border-blue-500 pointer-events-none" />
      <span className="absolute -top-2 -right-3 w-2 h-2 bg-white border border-blue-500 pointer-events-none" />
      <span className="absolute -bottom-2 -left-3 w-2 h-2 bg-white border border-blue-500 pointer-events-none" />
      <span className="absolute -bottom-2 -right-3 w-2 h-2 bg-white border border-blue-500 pointer-events-none" />
      
      {/* Midpoint Anchors */}
      <span className="absolute top-1/2 -translate-y-1/2 -left-3 w-2 h-2 bg-white border border-blue-500 pointer-events-none" />
      <span className="absolute top-1/2 -translate-y-1/2 -right-3 w-2 h-2 bg-white border border-blue-500 pointer-events-none" />
    </span>
  );
}
