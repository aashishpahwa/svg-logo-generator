import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Trash2, Save, Move, Hand, Undo, Redo, Layers, ChevronsUp, ChevronsDown, ChevronUp, ChevronDown, Combine, Copy, X, Minus, FileCode, Download, RotateCcw, Loader2 } from "lucide-react";
import paper from "paper";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

interface SvgEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  svgCode: string;
  onSave: (newSvgCode: string, newPngDataUrl: string) => void;
}

export function SvgEditor({ open, onOpenChange, svgCode, onSave }: SvgEditorProps) {
  const { toast } = useToast();
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggedElementsRef = useRef<SVGElement[]>([]);
  const hasDraggedRef = useRef(false);
  const toolRef = useRef<'select' | 'pan'>('select');
  const selectedElementRef = useRef<SVGElement | null>(null);
  const selectedElementsRef = useRef<SVGElement[]>([]);
  const [selectedElement, setSelectedElement] = useState<SVGElement | null>(null);
  const [selectedElements, setSelectedElements] = useState<SVGElement[]>([]);
  const [fillColor, setFillColor] = useState("#000000");
  const [strokeColor, setStrokeColor] = useState("#000000");
  const [strokeWidth, setStrokeWidth] = useState(1);
  const [opacity, setOpacity] = useState(100);
  const [hasFill, setHasFill] = useState(true);
  const [hasStroke, setHasStroke] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Undo/Redo state
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Merge dialog state
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [mergeColors, setMergeColors] = useState<string[]>([]);
  const [selectedMergeColor, setSelectedMergeColor] = useState<string>("");

  // Dragging state
  const [isDragging, setIsDragging] = useState(false);
  const [dragStartPoint, setDragStartPoint] = useState({ x: 0, y: 0 });
  const [elementsStartPos, setElementsStartPos] = useState<Map<SVGElement, { x: number, y: number }>>(new Map());

  // Pan/Zoom state
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, width: 512, height: 512 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [tool, setTool] = useState<'select' | 'pan'>('select');
  const [toolBeforeSpace, setToolBeforeSpace] = useState<'select' | 'pan'>('select');
  const [anchorPoints, setAnchorPoints] = useState<{ x: number; y: number; type?: 'bbox' | 'segment' | 'handleIn' | 'handleOut'; index?: number; segmentIndex?: number; itemId?: number }[]>([]);
  const anchorPointsRef = useRef(anchorPoints);
  const [editAnchors, setEditAnchors] = useState(false);
  const paperScopeRef = useRef<paper.PaperScope | null>(null);
  const paperItemRef = useRef<paper.Item | null>(null);
  const [draggedAnchor, setDraggedAnchor] = useState<{ index: number; point: any; startX: number; startY: number } | null>(null);

  // Drag start snapshots
  const anchorsStartPosRef = useRef<{ x: number; y: number; type?: 'bbox' | 'segment' | 'handleIn' | 'handleOut'; index?: number; segmentIndex?: number; itemId?: number }[]>([]);
  const paperStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const paperStartBoundsRef = useRef<paper.Rectangle | null>(null);
  const parentMatrixRef = useRef<paper.Matrix | null>(null);

  // Selection Box State
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionBox, setSelectionBox] = useState<{ startX: number; startY: number; currentX: number; currentY: number } | null>(null);

  // Sync refs
  useEffect(() => {
    anchorPointsRef.current = anchorPoints;
  }, [anchorPoints]);

  // Custom setTool that also updates the ref
  const updateTool = (newTool: 'select' | 'pan' | ((prev: 'select' | 'pan') => 'select' | 'pan')) => {
    setTool((prev) => {
      const tool = typeof newTool === 'function' ? newTool(prev) : newTool;
      toolRef.current = tool;
      return tool;
    });
  };

  // Custom setSelectedElement that also updates the ref
  const updateSelectedElement = (newElement: SVGElement | null | ((prev: SVGElement | null) => SVGElement | null)) => {
    setSelectedElement((prev) => {
      const element = typeof newElement === 'function' ? newElement(prev) : newElement;
      selectedElementRef.current = element;
      return element;
    });
  };

  // Custom setSelectedElements that also updates the ref
  const updateSelectedElements = (newElements: SVGElement[] | ((prev: SVGElement[]) => SVGElement[])) => {
    setSelectedElements((prev) => {
      const elements = typeof newElements === 'function' ? newElements(prev) : newElements;
      selectedElementsRef.current = elements;
      return elements;
    });
  };

  // Update anchors when selection or mode changes
  useEffect(() => {
    if (!selectedElement) {
      setAnchorPoints([]);
      paperItemRef.current = null;
      return;
    }

    if (editAnchors) {
      // Path editing mode using paper.js
      if (!paperScopeRef.current) {
        const canvas = document.createElement('canvas');
        canvas.width = 1000;
        canvas.height = 1000;
        paperScopeRef.current = new paper.PaperScope();
        paperScopeRef.current.setup(canvas);
      }

      const scope = paperScopeRef.current;
      scope.project.clear();

      // Import SVG to get segments - this gives us coordinates in element's local space
      const item = scope.project.importSVG(selectedElement, { expandShapes: true });

      // Paper.js automatically applies the transform attribute when importing
      // So we just need to bake it
      item.applyMatrix = true;

      // Store reference (no parent matrix needed for edit mode)
      parentMatrixRef.current = new scope.Matrix();
      
      // Simplify path to reduce number of anchors
      // We do this recursively for groups
       const simplifyItem = (itm: paper.Item) => {
         if (itm instanceof paper.Path) {
           itm.simplify(5.0); // Increased tolerance to reduce points by ~50%
         } else if (itm.children) {
           itm.children.forEach(simplifyItem);
         }
       };
       simplifyItem(item);

      paperItemRef.current = item;

      // Auto-convert shapes to paths in edit mode to allow node editing
      if (selectedElement.tagName !== 'path' && selectedElement.tagName !== 'g' && item instanceof paper.Path) {
         const pathSvg = item.exportSVG() as SVGElement;
         if (pathSvg.tagName === 'path') {
            const parent = selectedElement.parentNode;
            if (parent) {
               // Copy common style attributes if missing
               const copyAttrs = ['fill', 'stroke', 'stroke-width', 'opacity', 'style', 'class', 'id'];
               copyAttrs.forEach(attr => {
                  if (selectedElement.hasAttribute(attr) && !pathSvg.hasAttribute(attr)) {
                     pathSvg.setAttribute(attr, selectedElement.getAttribute(attr)!);
                  }
               });
               
               // Replace in DOM
               parent.replaceChild(pathSvg, selectedElement);
               
               // Re-attach listeners
               pathSvg.style.cursor = 'pointer';
               // Note: We need to use the functions from scope. But they are available here.
               // However, handleElementMouseDown depends on refs.
               pathSvg.addEventListener("mousedown", handleElementMouseDown);
               pathSvg.addEventListener("click", handleElementClick);
               pathSvg.addEventListener("contextmenu", handleContextMenu);
               
               // Update selection
               updateSelectedElement(pathSvg);
               updateSelectedElements([pathSvg]);
               return;
            }
         }
      }
      
      const points: any[] = [];
      
      const extractSegments = (itm: paper.Item) => {
        if (itm instanceof paper.Path) {
           itm.segments.forEach((seg, idx) => {
             points.push({
               x: seg.point.x,
               y: seg.point.y,
               type: 'segment',
               segmentIndex: idx,
               itemId: itm.id // We might need to identify which path in a group
             });
           });
        } else if (itm.children) {
           itm.children.forEach(extractSegments);
        }
      };
      
      extractSegments(item);

      // Debug: log first few points to check coordinates
      if (points.length > 0) {
        console.log('Edit anchors - first 3 points:', points.slice(0, 3));
        console.log('Edit anchors - item bounds:', item.bounds);
      }

      setAnchorPoints(points);

    } else {
      // BBox mode - use paper.js for consistent coordinate handling
      try {
        if (!paperScopeRef.current) {
          const canvas = document.createElement('canvas');
          canvas.width = 1000;
          canvas.height = 1000;
          paperScopeRef.current = new paper.PaperScope();
          paperScopeRef.current.setup(canvas);
        }

        const scope = paperScopeRef.current;
        scope.project.clear();

        // Import SVG element - paper.js automatically applies the transform attribute
        const item = scope.project.importSVG(selectedElement, { expandShapes: true });

        // Just bake the transform that paper.js imported
        item.applyMatrix = true;

        // Store for later use
        paperItemRef.current = item;
        parentMatrixRef.current = new scope.Matrix();

        // Get bounds and create anchor points
        const bounds = item.bounds;
        const anchors = [
          { x: bounds.x, y: bounds.y, type: 'bbox' as const, index: 0 }, // TL
          { x: bounds.x + bounds.width / 2, y: bounds.y, type: 'bbox' as const, index: 1 }, // TC
          { x: bounds.x + bounds.width, y: bounds.y, type: 'bbox' as const, index: 2 }, // TR
          { x: bounds.x, y: bounds.y + bounds.height / 2, type: 'bbox' as const, index: 3 }, // ML
          { x: bounds.x + bounds.width, y: bounds.y + bounds.height / 2, type: 'bbox' as const, index: 4 }, // MR
          { x: bounds.x, y: bounds.y + bounds.height, type: 'bbox' as const, index: 5 }, // BL
          { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height, type: 'bbox' as const, index: 6 }, // BC
          { x: bounds.x + bounds.width, y: bounds.y + bounds.height, type: 'bbox' as const, index: 7 }, // BR
        ];

        // Debug: log bbox anchors
        console.log('BBox mode - bounds:', bounds);
        console.log('BBox mode - first 3 anchors:', anchors.slice(0, 3));

        setAnchorPoints(anchors);
      } catch (e) {
        console.error("Error calculating bbox anchors:", e);
        setAnchorPoints([]);
      }
    }
  }, [selectedElement, editAnchors]);

  // Zoom with mouse wheel
  const handleWheel = useCallback((e: Event) => {
    const wheelEvent = e as WheelEvent;
    wheelEvent.preventDefault();

    setViewBox((currentViewBox) => {
      const zoomFactor = wheelEvent.deltaY > 0 ? 1.1 : 0.9;
      const newWidth = currentViewBox.width * zoomFactor;
      const newHeight = currentViewBox.height * zoomFactor;

      // Zoom towards mouse position
      if (svgRef.current) {
        const rect = svgRef.current.getBoundingClientRect();
        const mouseX = wheelEvent.clientX - rect.left;
        const mouseY = wheelEvent.clientY - rect.top;

        const svgX = currentViewBox.x + (mouseX / rect.width) * currentViewBox.width;
        const svgY = currentViewBox.y + (mouseY / rect.height) * currentViewBox.height;

        const newX = svgX - (mouseX / rect.width) * newWidth;
        const newY = svgY - (mouseY / rect.height) * newHeight;

        const newViewBox = { x: newX, y: newY, width: newWidth, height: newHeight };
        svgRef.current.setAttribute("viewBox", `${newX} ${newY} ${newWidth} ${newHeight}`);
        return newViewBox;
      }
      return currentViewBox;
    });
  }, []);

  // Handle element click
  const handleElementClick = useCallback((e: Event) => {
    const mouseEvent = e as MouseEvent;
    if (toolRef.current !== 'select') return;
    if (hasDraggedRef.current) return;
    mouseEvent.stopPropagation();

    const element = mouseEvent.currentTarget as SVGElement;

    // Multi-select with Shift key
    if (mouseEvent.shiftKey) {
      updateSelectedElements((prevElements) => {
        const isAlreadySelected = prevElements.includes(element);

        if (isAlreadySelected) {
          // Deselect if already selected
          element.style.outline = "";
          return prevElements.filter(el => el !== element);
        } else {
          // Add to selection
          element.style.outline = "2px dashed #3b82f6";
          element.style.outlineOffset = "2px";
          // Important: Return a new array reference
          return [...prevElements, element];
        }
      });

      // Update main selected element if needed, but don't clear others
      updateSelectedElement((prev) => {
         // If we just added this element, make it the primary one for property editing
         // If we deselected it, fallback to another one or null
         const isNowSelected = !selectedElementsRef.current.includes(element); // Logic inverse because ref is not updated yet inside the callback? 
         // Actually, state updates are batched. 
         // Let's rely on the fact that if we are here, we are interacting with `element`.
         
         // If it was already selected, we are deselecting it
         if (selectedElementsRef.current.includes(element)) {
             // Find another element to be primary
             const remaining = selectedElementsRef.current.filter(el => el !== element);
             return remaining.length > 0 ? remaining[remaining.length - 1] : null;
         } else {
             // We are selecting it
             return element;
         }
      });
      
    } else {
      // Single selection - clear multi-select
      selectedElementsRef.current.forEach(el => {
        el.style.outline = "";
      });
      updateSelectedElements([element]);

      updateSelectedElement((prevSelected) => {
        // Deselect previous
        if (prevSelected && prevSelected !== element) {
          prevSelected.style.outline = "";
          setAnchorPoints([]);
        }

        // Select new
        element.style.outline = "2px dashed #3b82f6";
        element.style.outlineOffset = "2px";

        return element;
      });
      
      // Update properties
      const fill = element.getAttribute("fill") || "#000000";
      const stroke = element.getAttribute("stroke") || "none";
      const sw = parseFloat(element.getAttribute("stroke-width") || "0");
      const op = parseFloat(element.getAttribute("opacity") || "1");

      setFillColor(fill !== "none" ? fill : "#000000");
      setStrokeColor(stroke !== "none" ? stroke : "#000000");
      setStrokeWidth(sw);
      setOpacity(op * 100);
      setHasFill(fill !== "none");
      setHasStroke(stroke !== "none");
    }
  }, []); // Removed selectedElements and selectedElement from dependencies

  // Start dragging element
  const handleElementMouseDown = useCallback((e: Event) => {
    const mouseEvent = e as MouseEvent;
    if (toolRef.current !== 'select') return;
    mouseEvent.stopPropagation();
    hasDraggedRef.current = false;

    const element = mouseEvent.currentTarget as SVGElement;

    // Don't initiate drag if shift is held (multi-select mode)
    if (mouseEvent.shiftKey) return;

    // Determine elements to drag
    let elementsToDrag: SVGElement[] = [];
    if (selectedElementsRef.current.includes(element)) {
      elementsToDrag = selectedElementsRef.current;
    } else {
      elementsToDrag = [element];
    }

    // Store the elements being dragged
    draggedElementsRef.current = elementsToDrag;

    setIsDragging(true);
    setDragStartPoint({ x: mouseEvent.clientX, y: mouseEvent.clientY });

    // Get current positions
    const startPositions = new Map<SVGElement, { x: number, y: number }>();
    elementsToDrag.forEach(el => {
      const transform = el.getAttribute("transform") || "";
      const match = transform.match(/translate\(\s*([^,\s]+)[\s,]+([^)]+)\)/);
      if (match) {
        startPositions.set(el, { x: parseFloat(match[1]), y: parseFloat(match[2]) });
      } else {
        startPositions.set(el, { x: 0, y: 0 });
      }
    });
    setElementsStartPos(startPositions);
    
    // Capture anchor and paper state
    anchorsStartPosRef.current = anchorPointsRef.current;
    if (paperItemRef.current) {
        paperStartPosRef.current = { 
            x: paperItemRef.current.position.x, 
            y: paperItemRef.current.position.y 
        };
    } else {
        paperStartPosRef.current = null;
    }
  }, []);

  // Handle SVG mousedown for panning or selection
  const handleSvgMouseDown = useCallback((e: Event) => {
    const mouseEvent = e as MouseEvent;
    
    // Check if we are in pan mode (either by tool selection or spacebar hold)
    if (toolRef.current === 'pan') {
      setIsPanning(true);
      setPanStart({ x: mouseEvent.clientX, y: mouseEvent.clientY });
      
      if (svgRef.current) {
        svgRef.current.style.cursor = 'grabbing';
      }
      
      // Prevent default to avoid text selection or other side effects
      mouseEvent.preventDefault();
      return;
    }

    // Selection Box Mode
    if (toolRef.current === 'select') {
       setIsSelecting(true);
       setSelectionBox({
         startX: mouseEvent.clientX,
         startY: mouseEvent.clientY,
         currentX: mouseEvent.clientX,
         currentY: mouseEvent.clientY
       });

       // If not holding shift, clear existing selection
       if (!mouseEvent.shiftKey) {
         updateSelectedElements([]);
         updateSelectedElement(null);
         setAnchorPoints([]);
         
         // Clear outlines visually
         if (svgRef.current) {
            const all = svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
            all.forEach(el => (el as SVGElement).style.outline = "");
         }
       }
    }
  }, []);

  // Handle keyboard selection for accessibility
  const handleElementKeyDown = useCallback((e: Event) => {
    const keyEvent = e as KeyboardEvent;
    if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      handleElementClick(e);
    }
  }, [handleElementClick]);

  // Load SVG
  useEffect(() => {
    if (!open || !svgCode) return;

    // Wait for the dialog to fully render
    const timer = setTimeout(() => {
      if (!svgContainerRef.current) return;

      const parser = new DOMParser();
      const doc = parser.parseFromString(svgCode, "image/svg+xml");
      const svg = doc.documentElement as unknown as SVGSVGElement;

      // Ungroup logic to flatten structure
      const groups = Array.from(svg.querySelectorAll("g"));
      groups.forEach(group => {
        // Skip if inside defs or other structural elements
        if (group.closest("defs, symbol, clipPath, mask, pattern, marker")) return;

        const parent = group.parentNode;
        if (!parent) return;

        const groupTransform = group.getAttribute("transform");
        const groupFill = group.getAttribute("fill");
        const groupStroke = group.getAttribute("stroke");
        const groupStrokeWidth = group.getAttribute("stroke-width");
        const groupOpacity = group.getAttribute("opacity");

        // Move children
        while (group.firstChild) {
          const child = group.firstChild;
          if (child instanceof SVGElement) {
            // Apply transform
            if (groupTransform) {
              const childTransform = child.getAttribute("transform") || "";
              child.setAttribute("transform", `${groupTransform} ${childTransform}`.trim());
            }
            // Apply styles if missing on child (inherit from group)
            if (groupFill && !child.hasAttribute("fill")) child.setAttribute("fill", groupFill);
            if (groupStroke && !child.hasAttribute("stroke")) child.setAttribute("stroke", groupStroke);
            if (groupStrokeWidth && !child.hasAttribute("stroke-width")) child.setAttribute("stroke-width", groupStrokeWidth);
            if (groupOpacity) {
              const childOp = child.getAttribute("opacity");
              if (!childOp) {
                child.setAttribute("opacity", groupOpacity);
              } else {
                child.setAttribute("opacity", (parseFloat(childOp) * parseFloat(groupOpacity)).toString());
              }
            }
          }
          parent.insertBefore(child, group);
        }
        parent.removeChild(group);
      });

      svgContainerRef.current.innerHTML = "";

      // Get original viewBox
      const vb = svg.getAttribute("viewBox");
      if (vb) {
        const [x, y, w, h] = vb.split(" ").map(Number);
        setViewBox({ x, y, width: w, height: h });
        svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
      } else {
        const w = parseFloat(svg.getAttribute("width") || "512");
        const h = parseFloat(svg.getAttribute("height") || "512");
        setViewBox({ x: 0, y: 0, width: w, height: h });
        svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      }

      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.style.display = "block";
      svg.style.cursor = 'default';
      
      // Accessibility for the canvas root
      svg.setAttribute("role", "application");
      svg.setAttribute("aria-label", "SVG Drawing Canvas");

      // Append to container
      svgContainerRef.current.appendChild(svg);
      svgRef.current = svg;

      // Check for and remove background layer (white rect/path filling the view)
      const removeBackgroundLayer = () => {
        const children = Array.from(svg.children);
        // Look at the first few elements
        for (let i = 0; i < Math.min(children.length, 3); i++) {
          const el = children[i] as SVGElement;
          if (['rect', 'path'].includes(el.tagName)) {
             const fill = el.getAttribute('fill')?.toLowerCase();
             // Check if white or very light
             if (fill && (fill === '#ffffff' || fill === 'white' || fill === 'rgb(255, 255, 255)' || fill === '#fff')) {
                // Check dimensions if it's a rect
                if (el.tagName === 'rect') {
                   const width = el.getAttribute('width');
                   const height = el.getAttribute('height');
                   // If it covers most of the viewbox or is 100%
                   if (width === '100%' || (parseFloat(width || '0') >= viewBox.width * 0.9)) {
                      el.remove();
                      console.log('Removed background layer:', el);
                      // Decrement i since we removed an element
                      i--;
                   }
                } 
                // If it's a path, it's harder to check bounds without getBBox(), but usually background is the first path
                else if (el.tagName === 'path' && i === 0) {
                   // Heuristic: if it's the very first element and white, it's likely a background
                   // We could check getBBox() but that might require the element to be rendered
                   try {
                     const bbox = (el as SVGGraphicsElement).getBBox();
                     if (bbox.width >= viewBox.width * 0.9 && bbox.height >= viewBox.height * 0.9) {
                        el.remove();
                        console.log('Removed background path:', el);
                        i--;
                     }
                   } catch (e) {
                     // getBBox might fail if not in DOM yet or other reasons, safe to ignore
                   }
                }
             }
          }
        }
      };
      
      // Run background removal
      setTimeout(removeBackgroundLayer, 0);

      // Make elements selectable
      const elements = svg.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
      elements.forEach((el, idx) => {
        const element = el as SVGElement;
        // Assign ID if missing for state restoration
        if (!element.id) {
          element.id = `svg-el-${Date.now()}-${idx}`;
        }
        
        // Accessibility attributes
        element.setAttribute("tabindex", "0");
        element.setAttribute("role", "button");
        element.setAttribute("aria-label", `${element.tagName} element ${idx + 1}`);
        
        element.style.cursor = 'default';
        element.addEventListener("mousedown", handleElementMouseDown);
        element.addEventListener("click", handleElementClick);
        element.addEventListener("contextmenu", handleContextMenu);
        element.addEventListener("keydown", handleElementKeyDown);
      });

      // Pan functionality - attach to container instead of just SVG to catch events better
      if (svgContainerRef.current) {
         svgContainerRef.current.addEventListener("mousedown", handleSvgMouseDown);
         svgContainerRef.current.addEventListener("wheel", handleWheel);
      } else {
         svg.addEventListener("mousedown", handleSvgMouseDown);
         svg.addEventListener("wheel", handleWheel);
      }

      // Initialize history with the loaded SVG
      const initialSvg = new XMLSerializer().serializeToString(svg);
      setHistory([initialSvg]);
      setHistoryIndex(0);
    }, 100); // Small delay to ensure dialog is rendered

    return () => {
      clearTimeout(timer);
      if (svgRef.current) {
        const elements = svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
        elements.forEach((el) => {
          const element = el as SVGElement;
          element.removeEventListener("mousedown", handleElementMouseDown);
          element.removeEventListener("click", handleElementClick);
          element.removeEventListener("contextmenu", handleContextMenu);
          element.removeEventListener("keydown", handleElementKeyDown);
        });
        svgRef.current.removeEventListener("mousedown", handleSvgMouseDown);
        svgRef.current.removeEventListener("wheel", handleWheel);
      }
      
      if (svgContainerRef.current) {
         svgContainerRef.current.removeEventListener("mousedown", handleSvgMouseDown);
         svgContainerRef.current.removeEventListener("wheel", handleWheel);
      }
    };
  }, [svgCode, open, handleElementClick, handleElementMouseDown, handleSvgMouseDown, handleWheel, handleElementKeyDown]);

  // Update cursors when tool changes
  useEffect(() => {
    if (!svgRef.current) return;

    const svg = svgRef.current;
    svg.style.cursor = tool === 'pan' ? 'grab' : 'default';

    const elements = svg.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
    elements.forEach((el) => {
      const element = el as SVGElement;
      element.style.cursor = tool === 'select' ? 'default' : 'grab';
    });
  }, [tool]);

  // Keyboard shortcuts for undo/redo and tool switching
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Undo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      }
      // Redo
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      }
      // Spacebar - switch to pan mode
      else if (e.code === 'Space' && !e.repeat) {
        // Only prevent default if we're not typing in an input
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea') return;

        e.preventDefault();
        setToolBeforeSpace((prevTool) => {
          updateTool('pan');
          return prevTool === 'pan' ? 'select' : prevTool;
        });
      }
      // Delete or Backspace
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        // Avoid deleting if user is editing text inputs
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea') return;
        
        e.preventDefault();
        // Use a ref to access latest selected elements without dependency issues
        if (selectedElementsRef.current.length > 0) {
            handleDelete();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      // Spacebar released - switch back to previous tool
      if (e.code === 'Space') {
        e.preventDefault();
        updateTool((currentTool) => {
          if (currentTool === 'pan') {
            return toolBeforeSpace;
          }
          return currentTool;
        });
      }
    };

    if (open) {
      // Attach to window to catch events even when not focused on specific element
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
      };
    }
  }, [open, historyIndex, history, toolBeforeSpace]);

  // Mouse move for dragging/panning/selection
  useEffect(() => {
    // Capture initial bounds for resizing when starting BBox drag
    if (draggedAnchor && draggedAnchor.point.type === 'bbox' && paperItemRef.current && !paperStartBoundsRef.current) {
        paperStartBoundsRef.current = paperItemRef.current.bounds.clone();
    }

    const handleMouseMove = (e: MouseEvent) => {
      // Anchor Dragging
      if (draggedAnchor && svgRef.current) {
        e.preventDefault();
        e.stopPropagation();
        
        const dx = (e.clientX - draggedAnchor.startX) * (viewBox.width / svgRef.current.clientWidth);
        const dy = (e.clientY - draggedAnchor.startY) * (viewBox.height / svgRef.current.clientHeight);
        
        // Handle BBox Resizing
        if (draggedAnchor.point.type === 'bbox' && paperItemRef.current && paperStartBoundsRef.current) {
            const initialBounds = paperStartBoundsRef.current;
            const idx = draggedAnchor.point.index || 0;
            
            // Calculate new bounds based on handle index
            // 0: TL, 1: T, 2: TR
            // 3: L,        4: R
            // 5: BL, 6: B, 7: BR
            
            let newX = initialBounds.x;
            let newY = initialBounds.y;
            let newW = initialBounds.width;
            let newH = initialBounds.height;
            
            // Horizontal changes
            if ([0, 3, 5].includes(idx)) { // Left side
                newX += dx;
                newW -= dx;
            } else if ([2, 4, 7].includes(idx)) { // Right side
                newW += dx;
            }
            
            // Vertical changes
            if ([0, 1, 2].includes(idx)) { // Top side
                newY += dy;
                newH -= dy;
            } else if ([5, 6, 7].includes(idx)) { // Bottom side
                newH += dy;
            }
            
            // Prevent negative width/height
            if (newW < 1) { newX -= (1 - newW); newW = 1; }
            if (newH < 1) { newY -= (1 - newH); newH = 1; }
            
            // Apply new bounds
            paperItemRef.current.bounds = new paper.Rectangle(newX, newY, newW, newH);
            
            // Transform back to local space for export
            const inv = parentMatrixRef.current ? parentMatrixRef.current.inverted() : null;
            if (inv) paperItemRef.current.transform(inv);
            
            // Update DOM
            const resultSvg = paperItemRef.current.exportSVG() as SVGElement;
            if (selectedElement && selectedElement.tagName === resultSvg.tagName) {
                selectedElement.removeAttribute('transform');
                
                if (selectedElement.tagName === 'path') {
                    selectedElement.setAttribute('d', resultSvg.getAttribute('d') || '');
                } else {
                    Array.from(resultSvg.attributes).forEach(attr => {
                        selectedElement.setAttribute(attr.name, attr.value);
                    });
                }
            }
            
            // Restore global space for UI
            if (parentMatrixRef.current) paperItemRef.current.transform(parentMatrixRef.current);
            
            // Update Anchor Points (re-calculate from new bounds)
            const bbox = paperItemRef.current.bounds;
            setAnchorPoints([
                { x: bbox.x, y: bbox.y, type: 'bbox', index: 0 },
                { x: bbox.x + bbox.width / 2, y: bbox.y, type: 'bbox', index: 1 },
                { x: bbox.x + bbox.width, y: bbox.y, type: 'bbox', index: 2 },
                { x: bbox.x, y: bbox.y + bbox.height / 2, type: 'bbox', index: 3 },
                { x: bbox.x + bbox.width, y: bbox.y + bbox.height / 2, type: 'bbox', index: 4 },
                { x: bbox.x, y: bbox.y + bbox.height, type: 'bbox', index: 5 },
                { x: bbox.x + bbox.width / 2, y: bbox.y + bbox.height, type: 'bbox', index: 6 },
                { x: bbox.x + bbox.width, y: bbox.y + bbox.height, type: 'bbox', index: 7 },
            ]);
            
            return;
        }
        
        const newX = draggedAnchor.point.x + dx;
        const newY = draggedAnchor.point.y + dy;
        
        if (editAnchors && paperItemRef.current) {
           const pointData = anchorPoints[draggedAnchor.index];
           if (pointData.type === 'segment' && typeof pointData.segmentIndex === 'number') {
             const segIndex = pointData.segmentIndex;
             let updated = false;
             const updateSegment = (itm: paper.Item) => {
               if (itm.id === pointData.itemId) {
                 const path = itm as paper.Path;
                 if (path.segments && path.segments[segIndex]) {
                   path.segments[segIndex].point.x = newX;
                   path.segments[segIndex].point.y = newY;
                   updated = true;
                 }
               } else if (itm.children) {
                 itm.children.forEach(updateSegment);
               }
             };
             
             updateSegment(paperItemRef.current);
             
             if (updated) {
              // Transform back to local space for export
              const inv = parentMatrixRef.current ? parentMatrixRef.current.inverted() : null;
              if (inv) paperItemRef.current.transform(inv);

              // Update DOM
              const resultSvg = paperItemRef.current.exportSVG() as SVGElement;
              if (selectedElement && selectedElement.tagName === resultSvg.tagName) {
                  // Since we baked the transform (applyMatrix=true), the new path data includes the position.
                  // We must remove the transform from the DOM element to avoid double-transforming.
                  selectedElement.removeAttribute('transform');
                  
                  if (selectedElement.tagName === 'path') {
                     selectedElement.setAttribute('d', resultSvg.getAttribute('d') || '');
                  } else {
                     Array.from(resultSvg.attributes).forEach(attr => {
                         selectedElement.setAttribute(attr.name, attr.value);
                      });
                  }
              }
              
              // Restore global space for UI
              if (parentMatrixRef.current) paperItemRef.current.transform(parentMatrixRef.current);
            }
             
             setAnchorPoints(prev => {
               const next = [...prev];
               next[draggedAnchor.index] = { ...next[draggedAnchor.index], x: newX, y: newY };
               return next;
             });
             
             setDraggedAnchor(prev => prev ? { ...prev, point: { x: newX, y: newY }, startX: e.clientX, startY: e.clientY } : null);
           }
        }
        return;
      }

      // Selection Box
      if (isSelecting && selectionBox) {
        setSelectionBox(prev => prev ? { ...prev, currentX: e.clientX, currentY: e.clientY } : null);
        return;
      }

      if (isDragging && draggedElementsRef.current.length > 0 && svgRef.current) {
        hasDraggedRef.current = true;
        const dx = (e.clientX - dragStartPoint.x) * (viewBox.width / svgRef.current.clientWidth);
        const dy = (e.clientY - dragStartPoint.y) * (viewBox.height / svgRef.current.clientHeight);

        draggedElementsRef.current.forEach(el => {
          const startPos = elementsStartPos.get(el) || { x: 0, y: 0 };
          const newX = startPos.x + dx;
          const newY = startPos.y + dy;

          // Preserve other transforms
          const currentTransform = el.getAttribute("transform") || "";
          const withoutTranslate = currentTransform.replace(/translate\([^)]+\)\s*/g, "");
          el.setAttribute("transform", `translate(${newX}, ${newY}) ${withoutTranslate}`.trim());
        });

        // Update Anchor Points and Paper Item
        if (anchorsStartPosRef.current.length > 0) {
            setAnchorPoints(anchorsStartPosRef.current.map(p => ({
                ...p,
                x: p.x + dx,
                y: p.y + dy
            })));
        }
        
        if (paperItemRef.current && paperStartPosRef.current) {
            paperItemRef.current.position.x = paperStartPosRef.current.x + dx;
            paperItemRef.current.position.y = paperStartPosRef.current.y + dy;
        }
      }

      if (isPanning && svgRef.current) {
        const dx = (panStart.x - e.clientX) * (viewBox.width / svgRef.current.clientWidth);
        const dy = (panStart.y - e.clientY) * (viewBox.height / svgRef.current.clientHeight);

        const newViewBox = {
          x: viewBox.x + dx,
          y: viewBox.y + dy,
          width: viewBox.width,
          height: viewBox.height
        };

        setViewBox(newViewBox);
        setPanStart({ x: e.clientX, y: e.clientY });
        svgRef.current.setAttribute("viewBox", `${newViewBox.x} ${newViewBox.y} ${newViewBox.width} ${newViewBox.height}`);
      }
    };

    const handleMouseUp = () => {
      // Handle Selection Box Finalization
      if (isSelecting && selectionBox && svgRef.current) {
          const rect = {
             left: Math.min(selectionBox.startX, selectionBox.currentX),
             top: Math.min(selectionBox.startY, selectionBox.currentY),
             right: Math.max(selectionBox.startX, selectionBox.currentX),
             bottom: Math.max(selectionBox.startY, selectionBox.currentY)
          };
          
          // Only process if box has some size (avoid accidental clicks treated as drag)
          if (Math.abs(rect.right - rect.left) > 2 && Math.abs(rect.bottom - rect.top) > 2) {
             const elements = svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
             const newSelected: SVGElement[] = [];
             
             elements.forEach(el => {
                 const element = el as SVGElement;
                 // Skip elements that are part of the UI (if any injected) or hidden
                 if (element.style.display === 'none') return;
                 
                 const bbox = element.getBoundingClientRect();
                 
                 // Check intersection (Simple AABB intersection)
                 // Intersection means: not outside
                 const isOutside = bbox.left > rect.right || bbox.right < rect.left || bbox.top > rect.bottom || bbox.bottom < rect.top;
                 
                 if (!isOutside) {
                     newSelected.push(element);
                 }
             });
             
             if (newSelected.length > 0) {
                 updateSelectedElements(prev => {
                    const combined = [...prev];
                    newSelected.forEach(el => {
                       if (!combined.includes(el)) {
                          combined.push(el);
                          el.style.outline = "2px dashed #3b82f6";
                          el.style.outlineOffset = "2px";
                       }
                    });
                    return combined;
                 });
                 
                 // If nothing was selected before, set the first one as primary
                 if (!selectedElement) {
                     updateSelectedElement(newSelected[0]);
                 }
             }
          }
      }

      // Save history when drag operation completes
      if (isDragging) {
        saveToHistory();
        draggedElementsRef.current = [];
      }
      
      if (draggedAnchor) {
         saveToHistory();
         setDraggedAnchor(null);
         paperStartBoundsRef.current = null;
      }

      setIsDragging(false);
      setIsPanning(false);
      setIsSelecting(false);
      setSelectionBox(null);

      if (svgRef.current && tool === 'pan') {
        svgRef.current.style.cursor = 'grab';
      }
    };

    if (isDragging || isPanning || draggedAnchor || isSelecting) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);

      return () => {
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };
    }
  }, [isDragging, isPanning, dragStartPoint, elementsStartPos, panStart, viewBox, selectedElement, tool, draggedAnchor, editAnchors, anchorPoints, isSelecting, selectionBox]);

  // Update properties (with history)
  const updateFill = (color: string) => {
    if (selectedElements.length === 0) return;
    saveToHistory();
    selectedElements.forEach(el => {
      el.setAttribute("fill", hasFill ? color : "none");
    });
    setFillColor(color);
  };

  const updateStroke = (color: string) => {
    if (selectedElements.length === 0) return;
    saveToHistory();
    selectedElements.forEach(el => {
      el.setAttribute("stroke", hasStroke ? color : "none");
    });
    setStrokeColor(color);
  };

  const updateStrokeWidth = (width: number) => {
    if (selectedElements.length === 0) return;
    saveToHistory();
    selectedElements.forEach(el => {
      el.setAttribute("stroke-width", width.toString());
    });
    setStrokeWidth(width);
  };

  const updateOpacity = (value: number) => {
    if (selectedElements.length === 0) return;
    saveToHistory();
    selectedElements.forEach(el => {
      el.setAttribute("opacity", value.toString());
    });
    setOpacity(value * 100);
  };

  const toggleFill = (enabled: boolean) => {
    if (selectedElements.length === 0) return;
    saveToHistory();
    setHasFill(enabled);
    selectedElements.forEach(el => {
      el.setAttribute("fill", enabled ? fillColor : "none");
    });
  };

  const toggleStroke = (enabled: boolean) => {
    if (selectedElements.length === 0) return;
    saveToHistory();
    setHasStroke(enabled);
    selectedElements.forEach(el => {
      el.setAttribute("stroke", enabled ? strokeColor : "none");
      if (enabled && strokeWidth === 0) {
        el.setAttribute("stroke-width", "1");
      }
    });
    if (enabled && strokeWidth === 0) {
      setStrokeWidth(1);
    }
  };

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  // Close context menu on global click
  useEffect(() => {
    const handleClick = () => setContextMenu(null);
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  const handleContextMenu = useCallback((e: Event) => {
    const mouseEvent = e as MouseEvent;
    mouseEvent.preventDefault();
    mouseEvent.stopPropagation();
    
    const element = mouseEvent.currentTarget as SVGElement;
    
    // Select the element if not already selected
    if (!selectedElementsRef.current.includes(element)) {
       updateSelectedElements([element]);
       updateSelectedElement(element);
       
       // Clear others' outline
       if (svgRef.current) {
          const all = svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
          all.forEach(el => (el as SVGElement).style.outline = "");
       }
       element.style.outline = "2px dashed #3b82f6";
       element.style.outlineOffset = "2px";
    }

    setContextMenu({ x: mouseEvent.clientX, y: mouseEvent.clientY });
  }, []);

  // Layering functions
  const bringToFront = () => {
    if (selectedElements.length === 0) return;
    saveToHistory();
    
    // Sort by DOM order to maintain relative order
    const sorted = [...selectedElements].sort((a, b) => {
      const parent = a.parentNode;
      if (!parent) return 0;
      const children = Array.from(parent.children);
      return children.indexOf(a) - children.indexOf(b);
    });

    sorted.forEach(el => {
      const parent = el.parentNode;
      if (parent) {
        parent.appendChild(el);
      }
    });
    setContextMenu(null);
  };

  const sendToBack = () => {
    if (selectedElements.length === 0) return;
    saveToHistory();

    // Sort by DOM order (reverse) to maintain relative order when inserting at start
    const sorted = [...selectedElements].sort((a, b) => {
      const parent = a.parentNode;
      if (!parent) return 0;
      const children = Array.from(parent.children);
      return children.indexOf(b) - children.indexOf(a);
    });

    sorted.forEach(el => {
      const parent = el.parentNode;
      if (parent) {
        parent.insertBefore(el, parent.firstChild);
      }
    });
    setContextMenu(null);
  };

  const bringForward = () => {
    if (selectedElements.length === 0) return;
    saveToHistory();

    // Process from last to first to avoid skipping
    const sorted = [...selectedElements].sort((a, b) => {
      const parent = a.parentNode;
      if (!parent) return 0;
      const children = Array.from(parent.children);
      return children.indexOf(b) - children.indexOf(a);
    });

    sorted.forEach(el => {
      const next = el.nextElementSibling;
      if (next && el.parentNode) {
        el.parentNode.insertBefore(next, el);
      }
    });
    setContextMenu(null);
  };

  const sendBackward = () => {
    if (selectedElements.length === 0) return;
    saveToHistory();

    // Process from first to last
    const sorted = [...selectedElements].sort((a, b) => {
      const parent = a.parentNode;
      if (!parent) return 0;
      const children = Array.from(parent.children);
      return children.indexOf(a) - children.indexOf(b);
    });

    sorted.forEach(el => {
      const prev = el.previousElementSibling;
      if (prev && el.parentNode) {
        el.parentNode.insertBefore(el, prev);
      }
    });
    setContextMenu(null);
  };

  const handlePathfinder = (operation: 'unite' | 'subtract' | 'intersect' | 'exclude') => {
    if (selectedElements.length < 2 || !svgRef.current) return;
    saveToHistory();

    // Setup paper (headless)
    // Create a temporary canvas if needed, or just setup with size
    const canvas = document.createElement('canvas');
    canvas.width = viewBox.width;
    canvas.height = viewBox.height;
    paper.setup(canvas);

    // Sort elements by DOM order (z-index)
    const sortedElements = [...selectedElements].sort((a, b) => {
      const parent = a.parentNode;
      if (!parent) return 0;
      const children = Array.from(parent.children);
      return children.indexOf(a) - children.indexOf(b);
    });

    try {
      // Import elements into paper
      const items = sortedElements.map(el => {
        // Clone element to avoid modifying original yet
        // We need to ensure attributes are properly read
        // paper.project.importSVG works with SVGElement
        return paper.project.importSVG(el, { expandShapes: true });
      });

      // Helper to ensure we have a PathItem (handling Groups recursively)
      const getPathItem = (item: paper.Item): paper.PathItem | null => {
        if (item instanceof paper.PathItem) return item;
        if (item instanceof paper.Group) {
          if (!item.children || item.children.length === 0) return null;
          // Unite all children to form a single path representation
          let combined: paper.PathItem | null = null;
          item.children.forEach(child => {
            const childPath = getPathItem(child);
            if (childPath) {
              combined = combined ? combined.unite(childPath) : childPath;
            }
          });
          return combined;
        }
        return null;
      };

      // Perform operations
      let resultItem = getPathItem(items[0]);
      
      // For boolean operations, we generally iterate
      for (let i = 1; i < items.length; i++) {
        if (!resultItem) break;
        const nextItem = getPathItem(items[i]);
        if (!nextItem) continue;
        
        let newResult;
        if (operation === 'unite') {
            newResult = resultItem.unite(nextItem);
        } else if (operation === 'subtract') {
            // "Minus Front": result (bottom) - next (top)
            newResult = resultItem.subtract(nextItem);
        } else if (operation === 'intersect') {
            newResult = resultItem.intersect(nextItem);
        } else if (operation === 'exclude') {
            newResult = resultItem.exclude(nextItem);
        }
        
        // Update result
        resultItem = newResult as paper.PathItem;
      }
      
      if (resultItem) {
          // Export result to SVG
          // exportSVG() returns an SVGElement (Path or Group)
          const resultSvg = resultItem.exportSVG() as SVGElement;
          
          // Clean up the output SVG if needed
          resultSvg.removeAttribute("id");
          
          // Replace original elements
          const parent = sortedElements[0].parentNode;
          if (parent && resultSvg) {
            // Insert new element
            parent.insertBefore(resultSvg, sortedElements[0]);
            
            // Remove old elements
            sortedElements.forEach(el => el.remove());
            
            // Setup new element
            const attachListeners = (el: SVGElement) => {
                el.setAttribute("tabindex", "0");
                el.setAttribute("role", "button");
                el.setAttribute("aria-label", `Merged ${el.tagName} element`);
                
                el.style.cursor = 'default';
                el.addEventListener("mousedown", handleElementMouseDown);
                el.addEventListener("click", handleElementClick);
                el.addEventListener("contextmenu", handleContextMenu);
                el.addEventListener("keydown", handleElementKeyDown);
            };
            
            attachListeners(resultSvg);
            // If group, listeners might need to be on children or handle propagation?
            // Usually group captures events if content is hit.
    
            // Select the new element
            updateSelectedElements([resultSvg]);
            updateSelectedElement(resultSvg);
          }
      }
    } catch (e) {
      console.error("Pathfinder error:", e);
    } finally {
      // Cleanup paper project
      paper.project.clear();
      // canvas.remove(); // not attached
    }
  };

  const handleCopySelectedCode = async () => {
    if (selectedElements.length === 0) return;

    const serializer = new XMLSerializer();
    const codes = selectedElements.map(el => {
      const clone = el.cloneNode(true) as SVGElement;
      clone.style.outline = "";
      clone.style.outlineOffset = "";
      clone.style.cursor = "";
      return serializer.serializeToString(clone);
    });
    
    const codeToCopy = codes.join('\n');

    try {
      await navigator.clipboard.writeText(codeToCopy);
      toast({
        title: "Copied Code",
        description: `Copied SVG code for ${selectedElements.length} element(s).`,
      });
    } catch (err) {
      toast({
        title: "Copy Failed",
        description: "Could not copy code to clipboard.",
        variant: "destructive",
      });
    }
  };

  const handleDelete = () => {
    // Use ref to get latest selection state regardless of closure
    const currentSelected = selectedElementsRef.current;
    if (currentSelected.length === 0) return;
    
    saveToHistory();
    currentSelected.forEach(el => el.remove());
    updateSelectedElement(null);
    updateSelectedElements([]);
  };

  // Save current state to history
  const saveToHistory = () => {
    if (!svgRef.current) return;
    const svgString = new XMLSerializer().serializeToString(svgRef.current);
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(svgString);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  // Undo
  const handleUndo = () => {
    if (historyIndex <= 0 || !svgContainerRef.current) return;
    const newIndex = historyIndex - 1;
    setHistoryIndex(newIndex);
    restoreSvgFromHistory(history[newIndex]);
  };

  // Redo
  const handleRedo = () => {
    if (historyIndex >= history.length - 1 || !svgContainerRef.current) return;
    const newIndex = historyIndex + 1;
    setHistoryIndex(newIndex);
    restoreSvgFromHistory(history[newIndex]);
  };

  // Restore SVG from history
  const restoreSvgFromHistory = (svgString: string) => {
    if (!svgContainerRef.current) return;

    // Capture current selection ID to restore it
    const currentSelectionId = selectedElement?.id;

    // Preserve current viewBox (zoom/pan state)
    const currentViewBox = viewBox;

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, "image/svg+xml");
    const svg = doc.documentElement as unknown as SVGSVGElement;

    svgContainerRef.current.innerHTML = "";
    svgContainerRef.current.appendChild(svg);
    svgRef.current = svg;

    // Restore the current viewBox instead of using the one from history
    svg.setAttribute("viewBox", `${currentViewBox.x} ${currentViewBox.y} ${currentViewBox.width} ${currentViewBox.height}`);
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    svg.style.display = "block";
    svg.style.cursor = tool === 'pan' ? 'grab' : 'default';

    // Accessibility for the canvas root
    svg.setAttribute("role", "application");
    svg.setAttribute("aria-label", "SVG Drawing Canvas");

    // Reattach event listeners
    const elements = svg.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
    let foundSelection: SVGElement | null = null;

    elements.forEach((el, idx) => {
      const element = el as SVGElement;
      
      // Ensure IDs exist
      if (!element.id) {
         element.id = `svg-el-${Date.now()}-${idx}`;
      }

      // Check if this was the selected element
      if (currentSelectionId && element.id === currentSelectionId) {
        foundSelection = element;
      }

      // Accessibility attributes
      element.setAttribute("tabindex", "0");
      element.setAttribute("role", "button");
      element.setAttribute("aria-label", `${element.tagName} element ${idx + 1}`);

      element.style.cursor = tool === 'select' ? 'default' : 'grab';
      element.addEventListener("mousedown", handleElementMouseDown);
      element.addEventListener("click", handleElementClick);
      element.addEventListener("contextmenu", handleContextMenu);
      element.addEventListener("keydown", handleElementKeyDown);
    });

    // Restore selection state
    if (foundSelection) {
      const el = foundSelection as SVGElement;
      el.style.outline = "2px dashed #3b82f6";
      el.style.outlineOffset = "2px";
      updateSelectedElement(el);
      updateSelectedElements([el]);
      // Note: setAnchorPoints is not called here directly. 
      // The useEffect [selectedElement, editAnchors] will trigger since selectedElement reference changed (new DOM node),
      // which will re-calculate and show the anchors (either bbox or path points based on editAnchors state).
    } else {
      updateSelectedElement(null);
      updateSelectedElements([]);
      setAnchorPoints([]);
    }

    svg.addEventListener("mousedown", handleSvgMouseDown);
    svg.addEventListener("wheel", handleWheel);
  };

  // Select all elements with same color
  const handleSelectSameColor = () => {
    if (!selectedElement || !svgRef.current) return;
    const targetColor = selectedElement.getAttribute("fill");
    if (!targetColor) return;

    const elements = svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
    const matching: SVGElement[] = [];

    elements.forEach((el) => {
      const element = el as SVGElement;
      if (element.getAttribute("fill") === targetColor) {
        element.style.outline = "2px dashed #3b82f6";
        element.style.outlineOffset = "2px";
        matching.push(element);
      }
    });

    updateSelectedElements(matching);
  };

  // Select all elements with similar color (within tolerance)
  const handleSelectSimilarColor = () => {
    if (!selectedElement || !svgRef.current) return;
    const targetColor = selectedElement.getAttribute("fill");
    if (!targetColor || !targetColor.startsWith('#')) return;

    const hexToRgb = (hex: string): [number, number, number] => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return [r, g, b];
    };

    const colorDistance = (c1: string, c2: string): number => {
      const [r1, g1, b1] = hexToRgb(c1);
      const [r2, g2, b2] = hexToRgb(c2);
      return Math.sqrt((r1-r2)**2 + (g1-g2)**2 + (b1-b2)**2);
    };

    const elements = svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g");
    const matching: SVGElement[] = [];
    const tolerance = 30; // Similar to our color merging threshold

    elements.forEach((el) => {
      const element = el as SVGElement;
      const elColor = element.getAttribute("fill");
      if (elColor && elColor.startsWith('#') && colorDistance(targetColor, elColor) < tolerance) {
        element.style.outline = "2px dashed #3b82f6";
        element.style.outlineOffset = "2px";
        matching.push(element);
      }
    });

    updateSelectedElements(matching);
  };

  // Merge selected elements
  const handleMerge = () => {
    if (selectedElements.length < 2) return;

    // Collect unique colors from selected elements
    const colors = new Set<string>();
    selectedElements.forEach(el => {
      const fill = el.getAttribute("fill");
      if (fill && fill !== "none") colors.add(fill);
    });

    setMergeColors(Array.from(colors));
    setSelectedMergeColor(Array.from(colors)[0]);
    setShowMergeDialog(true);
  };

  // Apply merge with selected color
  const applyMerge = useCallback(() => {
    if (!selectedMergeColor || selectedElements.length < 2 || !svgRef.current) {
      console.log('Early return:', { selectedMergeColor, elemCount: selectedElements.length, hasSvg: !!svgRef.current });
      return;
    }

    console.log('Starting merge process...');
    saveToHistory();

    // Helper function to check if two elements' bounding boxes overlap or touch
    const elementsOverlap = (el1: SVGElement, el2: SVGElement): boolean => {
      try {
        const bbox1 = (el1 as any).getBBox();
        const bbox2 = (el2 as any).getBBox();

        // Check if bounding boxes overlap or are adjacent (within 1 pixel)
        const tolerance = 1;
        return !(
          bbox1.x + bbox1.width < bbox2.x - tolerance ||
          bbox2.x + bbox2.width < bbox1.x - tolerance ||
          bbox1.y + bbox1.height < bbox2.y - tolerance ||
          bbox2.y + bbox2.height < bbox1.y - tolerance
        );
      } catch (e) {
        console.error('Error checking overlap:', e);
        return false;
      }
    };

    // Helper function to find groups of connected elements
    const findConnectedGroups = (elements: SVGElement[]): { connected: SVGElement[][], isolated: SVGElement[] } => {
      const groups: SVGElement[][] = [];
      const isolated: SVGElement[] = [];
      const visited = new Set<SVGElement>();

      const findConnected = (element: SVGElement, group: SVGElement[]) => {
        if (visited.has(element)) return;
        visited.add(element);
        group.push(element);

        // Find all elements that overlap with this one
        elements.forEach(other => {
          if (!visited.has(other) && elementsOverlap(element, other)) {
            findConnected(other, group);
          }
        });
      };

      elements.forEach(element => {
        if (!visited.has(element)) {
          const group: SVGElement[] = [];
          findConnected(element, group);
          if (group.length > 1) {
            groups.push(group);
          } else {
            isolated.push(element);
          }
        }
      });

      return { connected: groups, isolated };
    };

    // Find groups of connected/overlapping elements and isolated elements
    const { connected: connectedGroups, isolated: isolatedElements } = findConnectedGroups(selectedElements);
    console.log('Connected groups found:', connectedGroups.length, 'Isolated elements:', isolatedElements.length);

    // Merge each group of connected elements into a single group
    connectedGroups.forEach(group => {
      console.log('Merging group of', group.length, 'elements');
      
      const parent = group[0].parentNode;
      if (!parent) return;

      // Find the topmost element (last in DOM order) to use its z-index position
      const parentChildren = Array.from(parent.children);
      let topmostElement = group[0];
      let topmostIndex = parentChildren.indexOf(topmostElement);

      group.forEach(el => {
        const index = parentChildren.indexOf(el);
        if (index > topmostIndex) {
          topmostIndex = index;
          topmostElement = el;
        }
      });

      // Create a new group element to hold merged elements
      const mergedGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
      mergedGroup.setAttribute("fill", selectedMergeColor);

      // Add all elements to the group
      group.forEach(el => {
        el.style.outline = "";
        const clone = el.cloneNode(true) as SVGElement;
        clone.removeAttribute("fill");
        mergedGroup.appendChild(clone);
      });

      // Insert merged group at the topmost element's position
      const nextSibling = topmostElement.nextSibling;
      if (nextSibling) {
        parent.insertBefore(mergedGroup, nextSibling);
      } else {
        parent.appendChild(mergedGroup);
      }

      // Remove original elements
      group.forEach(el => el.remove());

      // Make the group selectable
      mergedGroup.setAttribute("tabindex", "0");
      mergedGroup.setAttribute("role", "button");
      mergedGroup.setAttribute("aria-label", "Merged Group");
      mergedGroup.style.cursor = 'pointer';
      mergedGroup.addEventListener("mousedown", handleElementMouseDown);
      mergedGroup.addEventListener("click", handleElementClick);
      mergedGroup.addEventListener("keydown", handleElementKeyDown);
    });

    // Do nothing with isolated elements (as requested)
    // "If merge all had unconnected elements too, don't do anything with them."

    console.log('Merge completed');
    updateSelectedElements([]);
    setShowMergeDialog(false);
    updateSelectedElement(null);
  }, [selectedMergeColor, selectedElements, handleElementMouseDown, handleElementClick]);

  // Auto-merge same-color overlapping elements before save
  const autoMergeSameColorElements = () => {
    if (!svgRef.current) return;

    // Helper function to check if two elements' bounding boxes overlap
    const elementsOverlap = (el1: SVGElement, el2: SVGElement): boolean => {
      try {
        const bbox1 = (el1 as any).getBBox();
        const bbox2 = (el2 as any).getBBox();
        const tolerance = 1;
        return !(
          bbox1.x + bbox1.width < bbox2.x - tolerance ||
          bbox2.x + bbox2.width < bbox1.x - tolerance ||
          bbox1.y + bbox1.height < bbox2.y - tolerance ||
          bbox2.y + bbox2.height < bbox1.y - tolerance
        );
      } catch (e) {
        return false;
      }
    };

    // Get all elements
    const allElements = Array.from(svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g")) as SVGElement[];

    // Group elements by color
    const colorGroups = new Map<string, SVGElement[]>();
    allElements.forEach(el => {
      const fill = el.getAttribute("fill");
      if (fill && fill !== "none") {
        if (!colorGroups.has(fill)) {
          colorGroups.set(fill, []);
        }
        colorGroups.get(fill)!.push(el);
      }
    });

    // For each color group, find and merge overlapping elements
    colorGroups.forEach((elements, color) => {
      if (elements.length < 2) return;

      // Find connected groups using graph traversal
      const visited = new Set<SVGElement>();
      const groups: SVGElement[][] = [];

      const findConnected = (element: SVGElement, group: SVGElement[]) => {
        if (visited.has(element)) return;
        visited.add(element);
        group.push(element);

        elements.forEach(other => {
          if (!visited.has(other) && elementsOverlap(element, other)) {
            findConnected(other, group);
          }
        });
      };

      elements.forEach(element => {
        if (!visited.has(element)) {
          const group: SVGElement[] = [];
          findConnected(element, group);
          // Only process groups with 2+ overlapping elements
          if (group.length > 1) {
            groups.push(group);
          }
        }
      });

      // Merge each group of overlapping elements
      groups.forEach(group => {
        const parent = group[0].parentNode;
        if (!parent) return;

        // Find the topmost element (last in DOM order) to use its z-index position
        const parentChildren = Array.from(parent.children);
        let topmostElement = group[0];
        let topmostIndex = parentChildren.indexOf(topmostElement);

        group.forEach(el => {
          const index = parentChildren.indexOf(el);
          if (index > topmostIndex) {
            topmostIndex = index;
            topmostElement = el;
          }
        });

        // Create a new group element to hold merged paths
        const mergedGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        mergedGroup.setAttribute("fill", color);

        // Add all elements to the group
        group.forEach(el => {
          const clone = el.cloneNode(true) as SVGElement;
          clone.removeAttribute("fill");
          mergedGroup.appendChild(clone);
        });

        // Insert merged group at the topmost element's position
        const nextSibling = topmostElement.nextSibling;
        if (nextSibling) {
          parent.insertBefore(mergedGroup, nextSibling);
        } else {
          parent.appendChild(mergedGroup);
        }

        // Remove original elements
        group.forEach(el => el.remove());
      });
    });
  };

  const handleReset = () => {
    if (history.length > 0) {
      if (confirm("Are you sure you want to reset all changes?")) {
        setHistoryIndex(0);
        restoreSvgFromHistory(history[0]);
      }
    }
  };

  const handleCopy = () => {
    if (svgRef.current) {
      const svgString = new XMLSerializer().serializeToString(svgRef.current);
      navigator.clipboard.writeText(svgString);
      toast({ description: "SVG code copied to clipboard" });
    }
  };

  const getOptimizedSvgString = () => {
    if (!svgRef.current) return null;
    
    // Cache current styles to restore
    const elements = Array.from(svgRef.current.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, line, g")) as SVGElement[];
    const originalOutlines = elements.map(el => ({ el, outline: el.style.outline, outlineOffset: el.style.outlineOffset }));
    
    // Remove outlines
    elements.forEach(el => {
      el.style.outline = "";
      el.style.outlineOffset = "";
    });

    const originalViewBox = svgRef.current.getAttribute("viewBox");
    const originalWidth = svgRef.current.getAttribute("width");
    const originalHeight = svgRef.current.getAttribute("height");

    // Use getBBox on root to get the union of all renderable content
    try {
        const bbox = svgRef.current.getBBox();
        if (bbox.width > 0 && bbox.height > 0) {
            // Add padding (10% or at least 10px) to account for stroke width and other effects
            const paddingX = Math.max(bbox.width * 0.1, 10);
            const paddingY = Math.max(bbox.height * 0.1, 10);
            const padding = Math.max(paddingX, paddingY);
            
            const newX = bbox.x - padding;
            const newY = bbox.y - padding;
            const newW = bbox.width + padding * 2;
            const newH = bbox.height + padding * 2;

            svgRef.current.setAttribute("viewBox", `${newX} ${newY} ${newW} ${newH}`);
            svgRef.current.setAttribute("width", `${newW}`);
            svgRef.current.setAttribute("height", `${newH}`);
        }
    } catch (e) {
        console.error("BBox calculation failed:", e);
    }

    const svgString = new XMLSerializer().serializeToString(svgRef.current);

    // Restore
    if (originalViewBox) svgRef.current.setAttribute("viewBox", originalViewBox);
    if (originalWidth) svgRef.current.setAttribute("width", originalWidth);
    if (originalHeight) svgRef.current.setAttribute("height", originalHeight);
    originalOutlines.forEach(({ el, outline, outlineOffset }) => {
        el.style.outline = outline;
        el.style.outlineOffset = outlineOffset;
    });

    return svgString;
  };

  const handleSaveAndDownload = async () => {
    const svgString = getOptimizedSvgString();
    if (!svgString) return;
    
    const blob = new Blob([svgString], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vector-vision-${Date.now()}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    handleSave();
  };

  const handleSave = async () => {
    const svgString = getOptimizedSvgString();
    if (!svgString) return;

    // Generate PNG at 2048x2048

    // Generate PNG at 2048x2048
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 2048;
      canvas.height = 2048;
      const ctx = canvas.getContext("2d");

      if (ctx) {
        const img = new Image();
        const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(svgBlob);

        img.onload = () => {
          let imgW = img.width;
          let imgH = img.height;

          // Fallback if image dimensions are missing (common with SVG blobs)
          if (!imgW || !imgH) {
             const parser = new DOMParser();
             const doc = parser.parseFromString(svgString, "image/svg+xml");
             const svgEl = doc.documentElement;
             const wAttr = svgEl.getAttribute("width");
             const hAttr = svgEl.getAttribute("height");
             const vb = svgEl.getAttribute("viewBox");
             
             if (wAttr) imgW = parseFloat(wAttr);
             if (hAttr) imgH = parseFloat(hAttr);
             
             if ((!imgW || !imgH) && vb) {
                 const parts = vb.split(/[\s,]+/).map(parseFloat);
                 if (parts.length === 4) {
                     imgW = parts[2];
                     imgH = parts[3];
                 }
             }
          }
          
          // Default fallback
          if (!imgW || !imgH) {
              imgW = 2048;
              imgH = 2048;
          }

          // Calculate scale to fit in 2048x2048 while preserving aspect ratio
          const scale = Math.min(2048 / imgW, 2048 / imgH);
          const w = imgW * scale;
          const h = imgH * scale;
          const x = (2048 - w) / 2;
          const y = (2048 - h) / 2;

          ctx.clearRect(0, 0, 2048, 2048);
          ctx.drawImage(img, x, y, w, h);
          const pngDataUrl = canvas.toDataURL("image/png");
          URL.revokeObjectURL(url);
          onSave(svgString, pngDataUrl);
          onOpenChange(false);
        };

        img.onerror = () => {
          URL.revokeObjectURL(url);
          onSave(svgString, "");
          onOpenChange(false);
        };

        img.src = url;
      }
    } catch (err) {
      onSave(svgString, "");
      onOpenChange(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="rounded-[4px] border border-[color:var(--hair)] shadow-[0_30px_80px_-30px_rgba(17,17,19,0.55)] [&>button:last-child]:right-2 [&>button:last-child]:top-2 [&>button:last-child]:flex [&>button:last-child]:h-10 [&>button:last-child]:w-10 [&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:rounded-[4px] [&>button:last-child]:opacity-100 [&>button:last-child:hover]:bg-[rgba(17,17,19,0.06)] [&>button:last-child>svg]:h-5 [&>button:last-child>svg]:w-5 max-w-[95vw] w-full max-h-[95vh] flex flex-col p-0 gap-0 bg-board">
        <DialogHeader className="flex-row items-baseline gap-3 space-y-0 border-b border-[color:var(--hair)] py-4 pl-5 pr-14 text-left">
          <DialogTitle className="text-[1.125rem] font-bold tracking-[-0.015em]">Edit your SVG</DialogTitle>
          <span className="t-meta hidden sm:inline">Select a shape to change its color, stroke or order.</span>
        </DialogHeader>

        <div className="flex flex-1 overflow-hidden" style={{ height: "calc(95vh - 120px)" }}>
          {/* Left Sidebar */}
          <div className="w-72 border-r bg-muted/20 p-4 flex flex-col gap-4 overflow-y-auto">
            {/* History */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">History</h3>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  className="flex-1"
                >
                  <Undo className="w-4 h-4 mr-2" />
                  Undo
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1}
                  className="flex-1"
                >
                  <Redo className="w-4 h-4 mr-2" />
                  Redo
                </Button>
              </div>
            </div>

            {/* Tools */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Tools</h3>
              <div className="flex gap-2">
                <Button
                  variant={tool === 'select' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updateTool('select')}
                  className="flex-1"
                >
                  <Move className="w-4 h-4 mr-2" />
                  Select
                </Button>
                <Button
                  variant={tool === 'pan' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updateTool('pan')}
                  className="flex-1"
                >
                  <Hand className="w-4 h-4 mr-2" />
                  Pan
                </Button>
              </div>
              <div className="flex items-center space-x-2 pt-2">
                <Switch
                  id="edit-anchors"
                  checked={editAnchors}
                  onCheckedChange={setEditAnchors}
                  disabled={!selectedElement}
                />
                <Label htmlFor="edit-anchors">Edit Path Anchors</Label>
              </div>
              <p className="text-xs text-muted-foreground">
                {tool === 'select' ? 'Click elements to select. Drag to move.' : 'Drag to pan. Scroll to zoom.'}
              </p>
            </div>

            {/* Selection Tools */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Selection</h3>
              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSelectSameColor}
                  disabled={!selectedElement}
                  className="w-full justify-start"
                >
                  Select Same Color
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSelectSimilarColor}
                  disabled={!selectedElement}
                  className="w-full justify-start"
                >
                  Select Similar Color
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleMerge}
                  disabled={selectedElements.length < 2}
                  className="w-full justify-start"
                >
                  <Layers className="w-4 h-4 mr-2" />
                  Merge ({selectedElements.length})
                </Button>
              </div>
            </div>

            {/* Arrangement */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Arrangement</h3>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={bringToFront}
                  disabled={!selectedElement}
                  title="Bring to Front"
                >
                  <ChevronsUp className="w-4 h-4 mr-2" />
                  Front
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={sendToBack}
                  disabled={!selectedElement}
                  title="Send to Back"
                >
                  <ChevronsDown className="w-4 h-4 mr-2" />
                  Back
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={bringForward}
                  disabled={!selectedElement}
                  title="Bring Forward"
                >
                  <ChevronUp className="w-4 h-4 mr-2" />
                  Forward
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={sendBackward}
                  disabled={!selectedElement}
                  title="Send Backward"
                >
                  <ChevronDown className="w-4 h-4 mr-2" />
                  Backward
                </Button>
              </div>
            </div>

            {/* Pathfinder */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Pathfinder</h3>
              <div className="grid grid-cols-4 gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => handlePathfinder('unite')}
                  disabled={selectedElements.length < 2}
                  title="Unite"
                  aria-label="Unite selected elements"
                >
                  <Combine className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => handlePathfinder('subtract')}
                  disabled={selectedElements.length < 2}
                  title="Subtract"
                  aria-label="Subtract front element from back"
                >
                  <Minus className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => handlePathfinder('intersect')}
                  disabled={selectedElements.length < 2}
                  title="Intersect"
                  aria-label="Intersect selected elements"
                >
                  <Copy className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => handlePathfinder('exclude')}
                  disabled={selectedElements.length < 2}
                  title="Exclude"
                  aria-label="Exclude overlapping areas"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-sm font-semibold">Properties</h3>

              {!selectedElement && (
                <p className="text-sm text-muted-foreground">Select an element to edit</p>
              )}

              {/* Fill */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="fill-toggle">Fill</Label>
                  <Switch id="fill-toggle" checked={hasFill} onCheckedChange={toggleFill} disabled={!selectedElement} aria-label="Toggle Fill" />
                </div>
                {hasFill && (
                  <div className="flex gap-2">
                    <input
                      type="color"
                      value={fillColor}
                      onChange={(e) => updateFill(e.target.value)}
                      className="w-10 h-10 rounded-[4px] border border-[color:var(--hair-strong)] cursor-pointer"
                      disabled={!selectedElement}
                      aria-label="Fill Color Picker"
                    />
                    <input
                      type="text"
                      value={fillColor}
                      onChange={(e) => updateFill(e.target.value)}
                      className="flex-1 px-2 py-1 text-sm border border-[color:var(--hair-strong)] rounded-[4px] font-mono"
                      disabled={!selectedElement}
                      aria-label="Fill Color Hex Code"
                    />
                  </div>
                )}
              </div>

              {/* Stroke */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="stroke-toggle">Stroke</Label>
                  <Switch id="stroke-toggle" checked={hasStroke} onCheckedChange={toggleStroke} disabled={!selectedElement} aria-label="Toggle Stroke" />
                </div>
                {hasStroke && (
                  <>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={strokeColor}
                        onChange={(e) => updateStroke(e.target.value)}
                        className="w-10 h-10 rounded-[4px] border border-[color:var(--hair-strong)] cursor-pointer"
                        disabled={!selectedElement}
                        aria-label="Stroke Color Picker"
                      />
                      <input
                        type="text"
                        value={strokeColor}
                        onChange={(e) => updateStroke(e.target.value)}
                        className="flex-1 px-2 py-1 text-sm border border-[color:var(--hair-strong)] rounded-[4px] font-mono"
                        disabled={!selectedElement}
                        aria-label="Stroke Color Hex Code"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs" id="stroke-width-label">Width: {strokeWidth.toFixed(1)}</Label>
                      <Slider
                        value={[strokeWidth]}
                        max={50}
                        step={0.5}
                        onValueChange={(vals) => updateStrokeWidth(vals[0])}
                        disabled={!selectedElement}
                        aria-labelledby="stroke-width-label"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Opacity */}
              <div className="space-y-2">
                <Label id="opacity-label">Opacity: {Math.round(opacity)}%</Label>
                <Slider
                  value={[opacity]}
                  max={100}
                  step={1}
                  onValueChange={(vals) => updateOpacity(vals[0] / 100)}
                  disabled={!selectedElement}
                  aria-labelledby="opacity-label"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="mt-auto pt-4 border-t space-y-2">
              <h3 className="text-sm font-semibold">Actions</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopySelectedCode}
                disabled={selectedElements.length === 0}
                className="w-full"
              >
                <FileCode className="w-4 h-4 mr-2" />
                Copy Code
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleDelete}
                disabled={!selectedElement}
                className="w-full"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Delete
              </Button>
            </div>
          </div>

          {/* SVG Canvas */}
          <div className="flex-1 bg-[color:var(--paste)] flex items-center justify-center p-8 overflow-hidden">
            <div 
              className="rounded-[4px] border border-[color:var(--hair)] shadow-[0_1px_0_rgba(17,17,19,0.04),0_18px_40px_-28px_rgba(17,17,19,0.28)] overflow-hidden w-full h-full max-w-4xl relative"
              style={{
                backgroundColor: '#fff',
                backgroundImage: `
                  linear-gradient(45deg, #eee 25%, transparent 25%),
                  linear-gradient(-45deg, #eee 25%, transparent 25%),
                  linear-gradient(45deg, transparent 75%, #eee 75%),
                  linear-gradient(-45deg, transparent 75%, #eee 75%)
                `,
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px'
              }}
            >
              <div ref={svgContainerRef} className="w-full h-full" />
              {/* Anchor Points Overlay */}
              {selectedElement && anchorPoints.length > 0 && svgRef.current && (
                <svg
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    width: '100%',
                    height: '100%',
                  }}
                  viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
                >
                  {anchorPoints.map((point, index) => (
                    <circle
                      key={index}
                      cx={point.x}
                      cy={point.y}
                      r={(point.type === 'segment' ? 4 : 3) * (viewBox.width / svgRef.current!.clientWidth)}
                      fill="white"
                      stroke={point.type === 'segment' ? "#ef4444" : "#3b82f6"}
                      strokeWidth={1.5 * (viewBox.width / svgRef.current!.clientWidth)}
                      style={{ pointerEvents: 'auto', cursor: 'grab' }}
                      role="button"
                      aria-label={`Anchor point ${index + 1}`}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        setDraggedAnchor({ index, point, startX: e.clientX, startY: e.clientY });
                      }}
                    />
                  ))}
                </svg>
              )}

              {/* Selection Box Render */}
              {isSelecting && selectionBox && (
                <div
                  style={{
                    position: 'fixed', // Use fixed positioning relative to viewport
                    left: Math.min(selectionBox.startX, selectionBox.currentX),
                    top: Math.min(selectionBox.startY, selectionBox.currentY),
                    width: Math.abs(selectionBox.currentX - selectionBox.startX),
                    height: Math.abs(selectionBox.currentY - selectionBox.startY),
                    border: '1px solid #3b82f6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    pointerEvents: 'none',
                    zIndex: 9999
                  }}
                />
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="flex-row flex-wrap justify-between sm:justify-between items-center gap-2 sm:space-x-0 px-5 py-3 border-t border-[color:var(--hair)] bg-board">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleReset} title="Reset to original">
              <RotateCcw className="w-4 h-4 mr-2" />
              Reset
            </Button>
            <Button variant="outline" onClick={handleCopy} title="Copy SVG code">
               <Copy className="w-4 h-4 mr-2" />
               Copy
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
             <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button variant="outline" onClick={handleSaveAndDownload}>
                <Download className="w-4 h-4 mr-2" />
                Save and download
              </Button>
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                {isSaving ? "Saving…" : "Save changes"}
              </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Merge Color Dialog */}
    <Dialog open={showMergeDialog} onOpenChange={setShowMergeDialog}>
      <DialogContent className="rounded-[4px] border border-[color:var(--hair)] shadow-[0_30px_80px_-30px_rgba(17,17,19,0.55)] [&>button:last-child]:right-2 [&>button:last-child]:top-2 [&>button:last-child]:flex [&>button:last-child]:h-10 [&>button:last-child]:w-10 [&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:rounded-[4px] [&>button:last-child]:opacity-100 [&>button:last-child:hover]:bg-[rgba(17,17,19,0.06)] [&>button:last-child>svg]:h-5 [&>button:last-child>svg]:w-5 w-[calc(100vw-24px)] max-w-md max-h-[90vh] flex flex-col p-0 gap-0 bg-board">
        <DialogHeader className="p-6 pb-4 pr-14 text-left">
          <DialogTitle className="text-[1.125rem] font-bold tracking-[-0.015em]">Merge shapes</DialogTitle>
        </DialogHeader>
        <div className="px-6 flex-1 flex flex-col overflow-hidden">
          <p className="text-sm text-muted-foreground mb-4">
            Select a color to apply to all {selectedElements.length} selected elements:
          </p>
          <div className="flex-1 overflow-y-auto pr-2 space-y-3 pb-4" style={{ maxHeight: 'calc(90vh - 200px)' }}>
            {mergeColors.map((color) => (
              <div
                key={color}
                className={`flex items-center gap-3 p-3 rounded border-2 cursor-pointer transition-all ${
                  selectedMergeColor === color ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
                onClick={() => setSelectedMergeColor(color)}
              >
                <div
                  className="w-12 h-12 rounded border border-gray-300 dark:border-gray-600 flex-shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="font-mono text-sm">{color}</span>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter className="p-6 pt-4 border-t border-[color:var(--hair)] bg-board gap-2 sm:space-x-0">
          <Button
            variant="outline"
            onClick={() => setShowMergeDialog(false)}
          >
            Cancel
          </Button>
          <Button
            onClick={() => {
              console.log('Apply Merge button clicked!');
              applyMerge();
            }}
            disabled={!selectedMergeColor}
          >
            Merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Context Menu */}
    {contextMenu && createPortal(
      <div
        className="fixed z-[9999] bg-white dark:bg-slate-800 border border-[color:var(--hair)] rounded-[4px] shadow-[0_12px_32px_-16px_rgba(17,17,19,0.35)] p-1 min-w-[150px]"
        style={{ left: contextMenu.x, top: contextMenu.y }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        role="menu"
      >
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={bringToFront}
          role="menuitem"
        >
          <ChevronsUp className="w-4 h-4 mr-2" />
          Bring to Front
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={bringForward}
          role="menuitem"
        >
          <ChevronUp className="w-4 h-4 mr-2" />
          Bring Forward
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={sendBackward}
          role="menuitem"
        >
          <ChevronDown className="w-4 h-4 mr-2" />
          Send Backward
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={sendToBack}
          role="menuitem"
        >
          <ChevronsDown className="w-4 h-4 mr-2" />
          Send to Back
        </Button>
        {selectedElements.length > 1 && (
          <>
            <div className="h-px bg-border my-1" role="separator" />
            <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => handlePathfinder('unite')}
                role="menuitem"
            >
                <Combine className="w-4 h-4 mr-2" />
                Unite
            </Button>
            <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => handlePathfinder('subtract')}
                role="menuitem"
            >
                <Minus className="w-4 h-4 mr-2" />
                Subtract
            </Button>
             <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => handlePathfinder('intersect')}
                role="menuitem"
            >
                <Copy className="w-4 h-4 mr-2" />
                Intersect
            </Button>
             <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => handlePathfinder('exclude')}
                role="menuitem"
            >
                <X className="w-4 h-4 mr-2" />
                Exclude
            </Button>
          </>
        )}
        <div className="h-px bg-border my-1" role="separator" />
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={handleCopySelectedCode}
          role="menuitem"
        >
          <FileCode className="w-4 h-4 mr-2" />
          Copy Code
        </Button>
        <div className="h-px bg-border my-1" role="separator" />
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
          onClick={handleDelete}
          role="menuitem"
        >
          <Trash2 className="w-4 h-4 mr-2" />
          Delete
        </Button>
      </div>,
      document.body
    )}
    </>
  );
}
