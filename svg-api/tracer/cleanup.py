import re
import math
import xml.etree.ElementTree as ET
import numpy as np
from collections import namedtuple

# Data structure for Path Analysis
PathInfo = namedtuple('PathInfo', ['id', 'element', 'points', 'bbox', 'area', 'perimeter', 'aspect_ratio', 'thinness', 'color'])

class SpatialGrid:
    def __init__(self, cell_size=50):
        self.cell_size = cell_size
        self.grid = {}

    def get_cell_coords(self, x, y):
        return int(x // self.cell_size), int(y // self.cell_size)

    def add(self, item, bbox):
        min_x, min_y, max_x, max_y = bbox
        start_x, start_y = self.get_cell_coords(min_x, min_y)
        end_x, end_y = self.get_cell_coords(max_x, max_y)

        for x in range(start_x, end_x + 1):
            for y in range(start_y, end_y + 1):
                if (x, y) not in self.grid:
                    self.grid[(x, y)] = []
                self.grid[(x, y)].append(item)

    def query(self, bbox):
        min_x, min_y, max_x, max_y = bbox
        start_x, start_y = self.get_cell_coords(min_x, min_y)
        end_x, end_y = self.get_cell_coords(max_x, max_y)

        # Deduped by path id rather than a set: PathInfo carries a list of
        # points, which makes the namedtuple unhashable. Using a set here
        # raises "unhashable type: 'list'" as soon as a path is small enough
        # to trigger a neighbor lookup, which silently disables cleanup.
        candidates = {}
        for x in range(start_x, end_x + 1):
            for y in range(start_y, end_y + 1):
                for item in self.grid.get((x, y), ()):
                    candidates[item.id] = item
        return list(candidates.values())

class SmartSliverRemover:
    def __init__(self, svg_content, options=None):
        self.svg_content = svg_content
        self.root = None
        self.paths = []
        self.spatial_grid = None
        self.ns = {'svg': 'http://www.w3.org/2000/svg'}
        # Register namespace to avoid ns0 prefixes in output
        ET.register_namespace('', "http://www.w3.org/2000/svg")
        
        # Default options based on user's Medium settings
        self.options = options or {
            'filter_speckle': 8,
            'max_aspect_ratio': 12.0,
            'isolation_distance': 8,
            'preserve_enclosed': True,
            'sliver_management': 'remove' # remove, color, merge
        }

    def parse_color(self, color_str):
        if not color_str or color_str == 'none':
            return None
        # Handle hex
        if color_str.startswith('#'):
            return color_str.lower()
        # Handle rgb()
        match = re.match(r'rgb\((\d+),\s*(\d+),\s*(\d+)\)', color_str)
        if match:
            r, g, b = map(int, match.groups())
            return f"#{r:02x}{g:02x}{b:02x}"
        return color_str

    def get_points_from_d(self, d):
        """
        Extracts points from SVG path data 'd' attribute.
        Optimized to handle vtracer output efficiently.
        """
        # Fast path for very short strings (unlikely to be valid paths)
        if not d or len(d) < 5:
            return []

        # Simplified parsing using a faster regex that doesn't capture groups
        # vtracer mostly uses M, L, C, Z
        # We just want coordinates to estimate bbox/area
        
        # This regex matches commands or numbers
        tokens = re.findall(r'[a-zA-Z]|[-+]?\d*\.?\d+', d)
        
        points = []
        current_pos = [0, 0]
        
        i = 0
        limit = len(tokens)
        
        # Optimization: Pre-convert numbers to float where possible? 
        # No, mixed types in list is messy. Keep as strings and float() on demand.
        
        current_cmd = 'M'
        
        while i < limit:
            token = tokens[i]
            
            # Check if token is a command (single letter)
            if token[0].isalpha():
                current_cmd = token
                i += 1
                if current_cmd.lower() == 'z':
                    continue
            
            # Process based on command
            # We only implement common commands for speed and approximation
            
            cmd_lower = current_cmd.lower()
            is_relative = current_cmd == cmd_lower
            
            try:
                if cmd_lower == 'm': # Move
                    x = float(tokens[i])
                    y = float(tokens[i+1])
                    i += 2
                    if is_relative:
                        current_pos = [current_pos[0] + x, current_pos[1] + y]
                    else:
                        current_pos = [x, y]
                    points.append(tuple(current_pos))
                    
                    # Subsequent pairs are treated as implicit L/l
                    current_cmd = 'l' if is_relative else 'L'
                    
                elif cmd_lower == 'l': # Line
                    x = float(tokens[i])
                    y = float(tokens[i+1])
                    i += 2
                    if is_relative:
                        current_pos = [current_pos[0] + x, current_pos[1] + y]
                    else:
                        current_pos = [x, y]
                    points.append(tuple(current_pos))
                    
                elif cmd_lower == 'h': # Horizontal
                    x = float(tokens[i])
                    i += 1
                    if is_relative:
                        current_pos[0] += x
                    else:
                        current_pos[0] = x
                    points.append(tuple(current_pos))
                    
                elif cmd_lower == 'v': # Vertical
                    y = float(tokens[i])
                    i += 1
                    if is_relative:
                        current_pos[1] += y
                    else:
                        current_pos[1] = y
                    points.append(tuple(current_pos))
                    
                elif cmd_lower == 'c': # Cubic Bezier
                    # x1 y1 x2 y2 x y
                    # We only care about the end point for area/perimeter/bbox approximation
                    
                    # Consume control points but don't add to points list
                    # x1 = float(tokens[i])
                    # y1 = float(tokens[i+1])
                    # x2 = float(tokens[i+2])
                    # y2 = float(tokens[i+3])
                    x = float(tokens[i+4])
                    y = float(tokens[i+5])
                    i += 6
                    
                    if is_relative:
                        current_pos = [current_pos[0] + x, current_pos[1] + y]
                    else:
                        current_pos = [x, y]
                    points.append(tuple(current_pos))
                
                elif cmd_lower == 's': # Smooth Cubic
                    # x2 y2 x y
                    # Consume control point
                    # x2 = float(tokens[i])
                    # y2 = float(tokens[i+1])
                    x = float(tokens[i+2])
                    y = float(tokens[i+3])
                    i += 4
                    
                    if is_relative:
                        current_pos = [current_pos[0] + x, current_pos[1] + y]
                    else:
                        current_pos = [x, y]
                    points.append(tuple(current_pos))
                    
                elif cmd_lower == 'q': # Quad Bezier
                    # x1 y1 x y
                    # Consume control point
                    # x1 = float(tokens[i])
                    # y1 = float(tokens[i+1])
                    x = float(tokens[i+2])
                    y = float(tokens[i+3])
                    i += 4
                    
                    if is_relative:
                        current_pos = [current_pos[0] + x, current_pos[1] + y]
                    else:
                        current_pos = [x, y]
                    points.append(tuple(current_pos))

                elif cmd_lower == 'a': # Arc
                    # rx ry x-axis-rotation large-arc-flag sweep-flag x y
                    # Skip flags and radii, just grab end point
                    x = float(tokens[i+5])
                    y = float(tokens[i+6])
                    i += 7
                    
                    if is_relative:
                        current_pos = [current_pos[0] + x, current_pos[1] + y]
                    else:
                        current_pos = [x, y]
                    points.append(tuple(current_pos))
                    
                else:
                    # Unknown command or parsing error, skip token
                    i += 1
                    
            except (ValueError, IndexError):
                # If parsing fails, just stop processing this path
                break
                
        return points

    def calculate_metrics(self, points):
        if not points:
            return (0, 0, 0, 0), 0, 0, 0, 0
        
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        
        width = max_x - min_x
        height = max_y - min_y
        bbox = (min_x, min_y, max_x, max_y)
        
        # Area (Shoelace formula)
        area = 0.0
        for i in range(len(points)):
            j = (i + 1) % len(points)
            area += points[i][0] * points[j][1]
            area -= points[j][0] * points[i][1]
        area = abs(area) * 0.5
        
        # Perimeter
        perimeter = 0.0
        for i in range(len(points)):
            j = (i + 1) % len(points)
            dx = points[j][0] - points[i][0]
            dy = points[j][1] - points[i][1]
            perimeter += math.sqrt(dx*dx + dy*dy)
            
        # Aspect Ratio (Longest side / Shortest side)
        if width == 0 or height == 0:
            aspect = 0
            if width == 0 and height == 0: aspect = 1
            elif width == 0: aspect = height / 0.01
            else: aspect = width / 0.01
        else:
            aspect = max(width/height, height/width)
            
        # Thinness Metric (Polsby-Popper variation for slivers)
        # Ratio of Perimeter^2 to Area.
        # Circle = 4*pi (~12.57)
        # Square = 16
        # Equilateral Triangle ~ 20.8
        # Long thin rectangle (10x1) -> P=22, A=10 -> P^2/A = 484/10 = 48.4
        # Very thin sliver -> High value
        if area > 0:
            thinness = (perimeter * perimeter) / area
        else:
            thinness = 1000.0 # Treat zero area as very thin
            
        return bbox, area, perimeter, aspect, thinness

    def get_distance(self, bbox1, bbox2):
        # Euclidean distance between closest edges of two bboxes
        left1, top1, right1, bottom1 = bbox1
        left2, top2, right2, bottom2 = bbox2
        
        x_dist = 0
        if right1 < left2: x_dist = left2 - right1
        elif right2 < left1: x_dist = left1 - right2
        
        y_dist = 0
        if bottom1 < top2: y_dist = top2 - bottom1
        elif bottom2 < top1: y_dist = top1 - bottom2
        
        return math.sqrt(x_dist**2 + y_dist**2)

    def is_enclosed(self, path_idx, bbox):
        # Check if this path is enclosed by ANY other path
        # Optimized using Spatial Grid
        
        candidates = self.spatial_grid.query(bbox)
        
        for other in candidates:
            if other.id == path_idx: continue
            
            # If other is smaller, it can't enclose
            other_w = other.bbox[2] - other.bbox[0]
            other_h = other.bbox[3] - other.bbox[1]
            my_w = bbox[2] - bbox[0]
            my_h = bbox[3] - bbox[1]
            
            if other_w <= my_w or other_h <= my_h:
                continue
                
            if (other.bbox[0] <= bbox[0] and other.bbox[2] >= bbox[2] and
                other.bbox[1] <= bbox[1] and other.bbox[3] >= bbox[3]):
                return True
        return False

    def get_nearest_neighbor(self, path_idx, bbox):
        # Optimized using Spatial Grid
        candidates = self.spatial_grid.query(bbox)
        
        # If no candidates in immediate grid, expand search?
        # For now, just check grid. If grid cell size is appropriate (e.g. 50px),
        # neighbors should be there.
        
        min_dist = float('inf')
        nearest = None
        
        # If grid query returns few results, we might miss a neighbor just across the boundary
        # if the bbox is small. But we query all cells overlapping the bbox.
        # Ideally we should query cells within 'isolation_distance' of the bbox.
        # But for simplicity and speed, we assume grid cells cover it.
        # To be safe, we can expand the query bbox by isolation_distance
        
        # But wait, self.spatial_grid.query(bbox) only checks cells overlapping the bbox.
        # We need to find neighbors within isolation_distance.
        
        search_bbox = (
            bbox[0] - self.options['isolation_distance'],
            bbox[1] - self.options['isolation_distance'],
            bbox[2] + self.options['isolation_distance'],
            bbox[3] + self.options['isolation_distance']
        )
        candidates = self.spatial_grid.query(search_bbox)

        for other in candidates:
            if other.id == path_idx: continue
            dist = self.get_distance(bbox, other.bbox)
            if dist < min_dist:
                min_dist = dist
                nearest = other
        return nearest, min_dist

    def process(self):
        try:
            self.root = ET.fromstring(self.svg_content)
        except ET.ParseError:
            return self.svg_content

        # 1. Detect Image Scale for Threshold Adjustment
        root_width = self.root.get('width')
        root_height = self.root.get('height')
        viewbox = self.root.get('viewBox')
        
        scale_factor = 1.0
        img_dim = 1000.0 # Reference dimension
        
        if viewbox:
            try:
                vb_parts = [float(x) for x in viewbox.replace(',', ' ').split()]
                if len(vb_parts) == 4:
                    img_dim = max(vb_parts[2], vb_parts[3])
            except:
                pass
        elif root_width and root_height:
            try:
                w = float(re.sub(r'[^\d.]', '', root_width))
                h = float(re.sub(r'[^\d.]', '', root_height))
                img_dim = max(w, h)
            except:
                pass
        
        # Base resolution assumption: 1024px
        # If image is 4096px, scale_factor is 4.0
        if img_dim > 1024:
            scale_factor = img_dim / 1024.0
            print(f"Image dimension ~{int(img_dim)}px. Scaling thresholds by {scale_factor:.2f}x (Area by {scale_factor**2:.2f}x)")

        # 2. Parse all paths
        path_elements = list(self.root.findall('.//{http://www.w3.org/2000/svg}path'))
        if not path_elements:
            path_elements = list(self.root.findall('.//path'))

        print(f"Analyzing {len(path_elements)} paths for smart sliver removal...")
        
        # Initialize Spatial Grid
        # Cell size should also scale
        cell_size = int(50 * scale_factor)
        self.spatial_grid = SpatialGrid(cell_size=cell_size)

        self.paths = []
        for i, el in enumerate(path_elements):
            d = el.get('d', '')
            
            # Optimization: Skip parsing if d is too long (unlikely to be a sliver)
            if len(d) > 5000: # Increased threshold
                 pass
            
            points = self.get_points_from_d(d)
            bbox, area, perimeter, aspect, thinness = self.calculate_metrics(points)
            color = self.parse_color(el.get('fill'))
            
            p_info = PathInfo(i, el, points, bbox, area, perimeter, aspect, thinness, color)
            self.paths.append(p_info)
            
            # Add to spatial grid
            if bbox != (0,0,0,0):
                self.spatial_grid.add(p_info, bbox)

        # 3. Logic Check
        paths_to_remove = set()
        
        # Apply scaling to thresholds
        base_speckle = self.options.get('filter_speckle', 8)
        base_isolation = self.options.get('isolation_distance', 8)
        
        # Area scales with square of linear scale
        filter_speckle = base_speckle * (scale_factor * scale_factor)
        
        # Distance scales linearly
        isolation_dist = base_isolation * scale_factor
        
        max_aspect = self.options.get('max_aspect_ratio', 12.0)
        preserve_enclosed = self.options.get('preserve_enclosed', True)
        sliver_management = self.options.get('sliver_management', 'remove')
        
        print(f"Effective Thresholds -> Area: <{filter_speckle:.1f}, Isolation: {isolation_dist:.1f}px")
        
        for path in self.paths:
            if path.element in paths_to_remove:
                continue

            area = path.area
            aspect = path.aspect_ratio
            
            # Logic 1: Enclosed protection (Letter counters)
            # Scale the '100' constant too? Yes.
            if preserve_enclosed and area < (100 * scale_factor * scale_factor):
                if self.is_enclosed(path.id, path.bbox):
                    # KEEP
                    continue
            
            is_sliver = False
            # Logic 2: Remove obvious slivers
            # Use thinness metric (Perimeter^2 / Area). 
            # High thinness means it's a sliver (long and thin).
            # Threshold > 40 implies fairly thin.
            # AND area should be relatively small (otherwise it's a long line/stroke that might be important)
            if area < (filter_speckle * 5) and (aspect > max_aspect or path.thinness > 40):
                is_sliver = True
            
            # Logic 3: Remove isolated tiny paths
            if area < (filter_speckle * 2):
                neighbor, nn_dist = self.get_nearest_neighbor(path.id, path.bbox)
                if nn_dist > isolation_dist:
                    # Isolated: Always remove (cannot merge/color with far away things)
                    paths_to_remove.add(path.element)
                    continue
                else:
                    # Not isolated, but small. If Logic 2 matched, it's a sliver.
                    pass
            
            if is_sliver:
                # Determine action
                if sliver_management == 'remove':
                    paths_to_remove.add(path.element)
                
                elif sliver_management == 'color':
                    neighbor, nn_dist = self.get_nearest_neighbor(path.id, path.bbox)
                    if neighbor and nn_dist <= isolation_dist:
                        # Color match
                        if neighbor.color:
                             path.element.set('fill', neighbor.color)
                    else:
                        # Fallback to remove if no close neighbor
                        paths_to_remove.add(path.element)

                elif sliver_management == 'merge':
                    neighbor, nn_dist = self.get_nearest_neighbor(path.id, path.bbox)
                    if neighbor and nn_dist <= isolation_dist:
                        # Geometric Merge (Append Path)
                        # We merge 'path' INTO 'neighbor'
                        
                        # 1. Get path d
                        sliver_d = path.element.get('d', '').strip()
                        neighbor_d = neighbor.element.get('d', '').strip()
                        
                        # 2. Ensure sliver_d starts with M (Absolute Move)
                        # vtracer usually ensures this. If it's relative 'm', we can't safely append 
                        # without converting coords. But assuming standard vtracer output:
                        if sliver_d:
                            # If it starts with 'm', simplistic conversion or fallback
                            # For now, we assume it's safe or we force M if possible?
                            # Changing m to M is only valid if first coord is absolute 0,0... no.
                            # But if we append, we effectively want a new subpath.
                            # "M x y" starts a new subpath at x,y.
                            # "m dx dy" starts a new subpath at (prev_x+dx, prev_y+dy).
                            # If we append 'm' to a closed path, it moves relative to closing point.
                            # This MIGHT be okay if the sliver was originally relative to 0,0?
                            # No, in SVG 'd', first command 'm' is treated as absolute 'M'.
                            # So 'm 10 10' at start means 'M 10 10'.
                            # But if we move it to the middle of a string, it becomes relative!
                            # SO WE MUST FORCE 'M' if it was 'm' at the start.
                            
                            if sliver_d.startswith('m'):
                                sliver_d = 'M' + sliver_d[1:]
                            
                            new_d = f"{neighbor_d} {sliver_d}"
                            neighbor.element.set('d', new_d)
                            
                            # Remove the original sliver element
                            paths_to_remove.add(path.element)
                    else:
                        # Fallback
                        paths_to_remove.add(path.element)
        
        # Remove identified paths
        print(f"Removing {len(paths_to_remove)} paths based on smart logic.")
        parent_map = {c: p for p in self.root.iter() for c in p}
        for el in paths_to_remove:
            parent = parent_map.get(el)
            if parent:
                try:
                    parent.remove(el)
                except ValueError:
                    pass # Already removed?
                
        return ET.tostring(self.root, encoding='unicode')

def apply_smart_cleanup(svg_content, options=None):
    remover = SmartSliverRemover(svg_content, options)
    return remover.process()
