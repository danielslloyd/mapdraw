# Project: GeoJSON Map Editor

## Overview
Browser-based tool for editing GeoJSON maps - subdivide polygons, group regions, and manipulate boundaries while maintaining topological validity.

**Constraints:**
- Max file size: 10MB
- Projection: Use whatever's defined in input GeoJSON
- Client-side only (no backend)

## Core Features

### 1. Initial Load
- Import GeoJSON file (drag-drop or file picker, validate ≤10MB)
- Parse and render polygons with D3.js as SVG paths
- Use projection from GeoJSON properties, fallback to Web Mercator
- Auto-calculate "detail level" from input geometry (median vertex density per polygon)
- Build adjacency graph (polygon ID → Set of neighboring polygon IDs)
- Display polygon IDs/labels on map (centroid placement)

### 2. Draw Boundary Tool (Subdivision)
- User clicks to start line inside a polygon
- Draw path across polygon(s) with live preview
- Apply Douglas-Peucker simplification to match detail level on mouse-up
- Split polygon(s) along simplified path using Turf.js
- New polygons inherit all properties from original, generate new IDs
- Update adjacency graph for affected polygons
- Validate no 4-corner violations before committing

### 3. Grouping
- Define groups with colors (palette of 12-20 preset colors)
- Click polygon to assign to active group
- Visual: semi-transparent fill color + stroke highlight
- Display group ID in polygon label (e.g., "ID-123 [Group 3]")
- Data: add `groupId` property to GeoJSON features

### 4. Steal Tool
- Select source group N (from group palette)
- Toggle option: "Steal ungrouped only" (checkbox in toolbar)
- Draw line from polygon in group N to target polygon(s)
- All polygons whose boundaries intersect the line path → assigned to group N
  - If "ungrouped only": skip polygons with existing `groupId`
- Live preview: highlight affected polygons during draw
- Apply on mouse-up

### 5. Merge Tool
- Draw line between two polygons
- Check adjacency (must share edge)
- Merge geometries using Turf.js union
- Merged polygon inherits properties from first polygon clicked (including groupId)
- Merged polygon gets new ID
- Update adjacency graph
- Block if not adjacent (toast: "Polygons must be adjacent")

### 6. 4-Corner Rule Enforcement
- Before committing any new vertex:
  - Count polygons meeting at that coordinate (epsilon = 0.0001° for lat/lng)
  - If count ≥ 3: attempt snap to nearest edge within 20px screen distance
  - If snap successful: insert vertex on edge, split edge
  - If no valid snap: reject operation (toast: "Would create invalid 4-way intersection")
- Visual: show snap target with pulsing circle during draw

### 7. Undo/Redo
- State history: array of complete GeoJSON snapshots (limit to 50 states for memory)
- Keyboard: Ctrl+Z (undo), Ctrl+Shift+Z (redo)
- Toolbar buttons (gray out when unavailable)
- Save state after: subdivision, group change, merge, steal

### 8. Export
- Button: "Export GeoJSON"
- Generate file with:
  - All modified features
  - Properties: original + `groupId` (if assigned)
  - Optional: `_adjacency` array per feature (for debugging)
- Filename: `{original_name}_edited_{timestamp}.geojson`
- Browser download (no server upload)

## Technical Architecture

### Data Structures
```javascript
state = {
  geojson: {type: "FeatureCollection", features: [...]},
  groups: Map<groupId, {color: string, name: string}>,
  adjacency: Map<featureId, Set<featureId>>,
  detailLevel: number,  // avg vertices per polygon
  
  history: [state1, state2, ...],  // max 50
  historyIndex: number,
  
  projection: d3.geoProjection,
  bounds: [[minX, minY], [maxX, maxY]]
}
```

### Key Libraries
- **D3.js v7** - rendering, projections, zoom/pan
- **Turf.js v6** - geometric operations (union, lineIntersect, pointOnLine, simplify, booleanContains)
- **Lodash** - cloneDeep for history snapshots

### Performance Considerations (10MB files)
- Spatial index (RBush) for polygon lookups
- Throttle mousemove events (16ms for 60fps)
- Lazy render: only draw visible polygons in viewport
- Web Workers for heavy operations (simplification, adjacency calculation)

### Topological Operations

**Build Adjacency:**
```javascript
// For each polygon pair:
//   Extract edges, check if any edge pairs overlap
//   Use spatial index to avoid O(n²)
```

**Subdivision:**
```javascript
// 1. Simplify drawn line to detail level
// 2. For each intersected polygon:
//    - Split using Turf.lineSplit()
//    - Generate new IDs for resulting polygons
// 3. Rebuild adjacency for affected region
```

**4-Corner Detection:**
```javascript
// 1. Get all polygon vertices within epsilon of new point
// 2. Count unique polygon IDs at that location
// 3. If ≥ 3: findNearestEdge(point, 20px)
```

## UI/UX

### Layout
```
+------------------------------------------+
| [Import] [Export] | [Undo] [Redo]       |
|------------------------------------------+
| Tools: [Pan] [Draw] [Steal] [Merge]     |
| Groups: [■][■][■][■][■]... [Active: 2]  |
| [ ] Steal ungrouped only                |
+------------------------------------------+
|                                          |
|            SVG Canvas (zoomable)         |
|                                          |
+------------------------------------------+
| Status: Loaded 47 polygons | Detail: 12 |
+------------------------------------------+
```

### Toolbar
- Tool buttons with icons (radio button behavior)
- Group palette: clickable color squares (outline on active)
- "Steal ungrouped only" checkbox
- Import/Export as file buttons

### Canvas
- SVG with D3 zoom/pan behavior
- Polygon labels: ID + group at centroid, auto-hide on zoom out
- Hover: highlight polygon + show tooltip with properties
- Active tool changes cursor (crosshair for draw, pointer for pan)
- Draw preview: dashed line with circles at vertices

### Visual Feedback
- Invalid operation: red border flash + toast (3s, top-center)
- Snap occurred: animate point to snapped position (200ms ease)
- Tool active: toolbar button background highlight
- Group assignment: fade color transition (300ms)
- Busy operations: translucent overlay + spinner

## File Structure

```
map-editor/
├── index.html
├── styles.css
├── src/
│   ├── main.js           // Init, state management
│   ├── render.js         // D3 rendering
│   ├── tools.js          // Tool implementations
│   ├── geometry.js       // Turf operations
│   ├── topology.js       // Adjacency, 4-corner detection
│   ├── history.js        // Undo/redo
│   ├── io.js             // Import/export
│   └── spatial-index.js  // RBush wrapper
├── workers/
│   └── geometry.worker.js // Heavy computations
└── README.md
```

## Implementation Priorities

### Phase 1 (Core)
1. File import/parsing
2. D3 render with zoom/pan
3. Polygon labels at centroids
4. Grouping UI (click to assign)
5. Export modified GeoJSON

### Phase 2 (Editing)
6. Adjacency graph builder
7. Draw boundary tool with simplification
8. Merge tool
9. Undo/redo

### Phase 3 (Advanced)
10. Steal tool with path intersection
11. 4-corner detection and snapping
12. Performance optimization (spatial index, workers)
13. Polish: tooltips, animations, error handling

## Testing Considerations
- Test with various projections (WGS84, Web Mercator, Albers)
- Edge cases: very small polygons, complex shapes, holes in polygons
- Boundary conditions: 10MB file, 1000+ polygons
- Invalid input: malformed GeoJSON, unsupported geometry types

## Notes for Implementation
- All operations must maintain valid GeoJSON topology
- Preserve feature properties through all transformations
- Consider mobile/touch support for future iteration
- Error messages should be user-friendly and actionable
