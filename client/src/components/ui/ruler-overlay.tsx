import React, { useState, useRef, useEffect } from "react";

export const RulerOverlay = () => {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isHovering, setIsHovering] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setMousePos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    }
  };

  return (
    <div 
      ref={containerRef}
      className="absolute inset-0 z-10 cursor-crosshair"
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
    >
      {/* Top Ruler */}
      <div className="absolute top-0 left-0 w-full h-6 border-b border-black/20 bg-white/50 backdrop-blur-sm z-20 flex select-none pointer-events-none">
        <div className="w-8 border-r border-black/20 bg-black/5"></div>
        <div className="flex-1 relative overflow-hidden">
          {Array.from({ length: 20 }).map((_, i) => (
            <div
              key={i}
              className="absolute top-0 h-full border-l border-black/20 flex flex-col justify-end pb-1"
              style={{ left: `${(i + 1) * 5}%` }}
            >
              <span className="text-[8px] font-mono leading-none pl-1 text-black/40">
                {(i + 1) * 50}
              </span>
            </div>
          ))}
          {/* Sub-ticks */}
          {Array.from({ length: 100 }).map((_, i) => (
            <div
              key={`sub-${i}`}
              className="absolute bottom-0 h-2 border-l border-black/10"
              style={{ left: `${(i + 1) * 1}%` }}
            />
          ))}
          
          {/* Dynamic X Indicator */}
          {isHovering && (
             <div 
               className="absolute top-0 h-full w-[1px] bg-red-500/20 z-30 transition-none"
               style={{ left: Math.max(0, mousePos.x - 32) }} 
             />
          )}
        </div>
      </div>

      {/* Left Ruler */}
      <div className="absolute top-0 left-0 h-full w-8 border-r border-black/20 bg-white/50 backdrop-blur-sm z-20 flex flex-col select-none pointer-events-none">
        <div className="h-6 border-b border-black/20 bg-black/5"></div>
        <div className="flex-1 relative overflow-hidden">
          {Array.from({ length: 20 }).map((_, i) => (
            <div
              key={i}
              className="absolute left-0 w-full border-t border-black/20 flex justify-end pr-1 pt-0.5"
              style={{ top: `${(i + 1) * 5}%` }}
            >
              <span className="text-[8px] font-mono leading-none text-black/40 -rotate-90 origin-right translate-x-1">
                {(i + 1) * 50}
              </span>
            </div>
          ))}
          {/* Sub-ticks */}
          {Array.from({ length: 100 }).map((_, i) => (
            <div
              key={`sub-v-${i}`}
              className="absolute right-0 w-2 border-t border-black/10"
              style={{ top: `${(i + 1) * 1}%` }}
            />
          ))}
          
          {/* Dynamic Y Indicator */}
          {isHovering && (
             <div 
               className="absolute left-0 w-full h-[1px] bg-red-500/20 z-30 transition-none"
               style={{ top: Math.max(0, mousePos.y - 24) }} 
             />
          )}
        </div>
      </div>
      
      {/* Full Crosshair Lines */}
      {isHovering && (
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
           {/* Vertical Line */}
           <div 
             className="absolute top-0 bottom-0 w-[1px] bg-red-500/10"
             style={{ left: mousePos.x }}
           ></div>
           {/* Horizontal Line */}
           <div 
             className="absolute left-0 right-0 h-[1px] bg-red-500/10"
             style={{ top: mousePos.y }}
           ></div>
        </div>
      )}
      
      {/* Corner decoration */}
      <div className="absolute top-0 left-0 w-2 h-2 border-r border-b border-black z-30 pointer-events-none"></div>
    </div>
  );
};
