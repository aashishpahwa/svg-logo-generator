import React from 'react';
import { cn } from "@/lib/utils";

interface VectorCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  showAnchors?: boolean;
}

export function VectorCard({ children, className, showAnchors = true, ...props }: VectorCardProps) {
  return (
    <div 
      className={cn(
        "relative group bg-white border-2 border-black p-6 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]", 
        className
      )} 
      {...props}
    >
      {children}
      
      {/* Corner Anchors */}
      {showAnchors && (
        <>
          <span className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
          <span className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
          <span className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
          <span className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
          
          {/* Midpoint Anchors */}
          <span className="absolute top-1/2 -translate-y-1/2 -left-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
          <span className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
          <span className="absolute left-1/2 -translate-x-1/2 -top-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
          <span className="absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-3 h-3 bg-white border-2 border-blue-500 z-20" />
        </>
      )}
    </div>
  );
}
