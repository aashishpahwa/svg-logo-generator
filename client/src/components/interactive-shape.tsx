import React, { useEffect, useRef } from 'react';
import paper from 'paper';

interface InteractiveShapeProps {
  type: 'circle' | 'square';
  label: string;
  className?: string;
  initialColor?: string;
}

export const InteractiveShape: React.FC<InteractiveShapeProps> = ({ 
  type, 
  label, 
  className = "",
  initialColor = "black"
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scopeRef = useRef<paper.PaperScope | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;

    // Initialize Paper.js scope for this specific canvas
    const scope = new paper.PaperScope();
    scopeRef.current = scope;
    scope.setup(canvasRef.current);

    // Determine center based on canvas view size
    const viewWidth = scope.view.viewSize.width;
    const viewHeight = scope.view.viewSize.height;
    const center = new scope.Point(viewWidth / 2, viewHeight / 2);
    const radius = Math.min(viewWidth, viewHeight) / 2 - 10; // Padding for handles

    let path: paper.Path;

    if (type === 'circle') {
      path = new scope.Path.Circle(center, radius);
    } else {
      // Square
      const size = radius * 1.8; // Adjust for visual balance
      path = new scope.Path.Rectangle(
        center.subtract(size / 2), 
        new scope.Size(size, size)
      );
    }

    path.fillColor = new scope.Color(initialColor);
    
    // Add text label
    const text = new scope.PointText(center);
    text.content = label;
    text.fillColor = new scope.Color('white');
    text.fontFamily = 'Inter, sans-serif'; // Match project font if possible
    text.fontWeight = 'bold';
    text.fontSize = 24;
    text.justification = 'center';
    // Vertically center alignment adjustment
    text.position.y += 8;
    
    // Make text unselectable/hittable so we don't drag it by accident
    text.locked = true;

    // Handles group
    const handlesGroup = new scope.Group();

    const updateHandles = () => {
      handlesGroup.removeChildren();
      path.segments.forEach((segment, index) => {
        const handle = new scope.Path.Circle(segment.point, 5);
        handle.fillColor = new scope.Color('white');
        handle.strokeColor = new scope.Color('black');
        handle.strokeWidth = 1.5;
        // Store index to know which segment to move
        handle.data = { index, isHandle: true };
        handlesGroup.addChild(handle);
      });
    };

    updateHandles();

    // Interaction
    let draggedSegment: paper.Segment | null = null;

    scope.view.onMouseDown = (event: paper.MouseEvent) => {
      const hitResult = handlesGroup.hitTest(event.point, { fill: true, tolerance: 5 });
      if (hitResult && hitResult.item.data.isHandle) {
        draggedSegment = path.segments[hitResult.item.data.index];
      }
    };

    scope.view.onMouseDrag = (event: paper.MouseEvent) => {
      if (draggedSegment) {
        draggedSegment.point = draggedSegment.point.add(event.delta);
        updateHandles();
      }
    };

    scope.view.onMouseUp = () => {
      draggedSegment = null;
    };

    // Clean up on unmount
    return () => {
      scope.view?.remove();
      scope.project?.remove();
    };
  }, [type, label, initialColor]);

  return (
    <canvas 
      ref={canvasRef} 
      className={`touch-none ${className}`} 
      width={120} 
      height={120} 
      style={{ width: '100%', height: '100%' }}
    />
  );
};
