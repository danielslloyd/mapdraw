# GeoJSON Map Editor

A browser-based tool for editing GeoJSON maps with features for subdividing polygons, grouping regions, and manipulating boundaries while maintaining topological validity.

## Features

### Phase 1 (Core) - ✅ Implemented
- **File Import/Parsing**: Load GeoJSON files up to 10MB via drag-drop or file picker
- **D3.js Rendering**: Interactive map with zoom/pan support
- **Polygon Labels**: Display IDs and groups at polygon centroids
- **Grouping System**: Assign polygons to color-coded groups
- **Export**: Download modified GeoJSON with timestamp

### Phase 2 (Editing) - ✅ Implemented
- **Adjacency Graph**: Automatically builds polygon neighbor relationships
- **Draw Boundary Tool**: Split polygons by drawing a line across them
- **Merge Tool**: Combine adjacent polygons
- **Undo/Redo**: Full history support (Ctrl+Z / Ctrl+Shift+Z)

### Phase 3 (Advanced) - ⚠️ Partially Implemented
- **Steal Tool**: Assign multiple polygons to a group by drawing a path
- **4-Corner Detection**: Prevent invalid topological intersections
- **Performance Optimization**: Spatial indexing and web workers

## Usage

### Getting Started

1. Open `index.html` in a modern web browser
2. Click "Import" and select a GeoJSON file (must be a FeatureCollection with Polygon/MultiPolygon features)
3. The map will render with all polygons visible

### Tools

**Pan Tool** (✋)
- Default tool for navigating the map
- Click polygons to assign them to the active group
- Drag to pan, scroll to zoom

**Draw Boundary Tool** (✏️)
- Click and drag to draw a line across polygon(s)
- The line will be simplified to match the map's detail level
- Polygons intersected by the line will be split into new polygons
- New polygons inherit properties from the original

**Steal Tool** (🎯)
- Select a group from the palette first
- Draw a line across multiple polygons
- All polygons intersecting the line will be assigned to the selected group
- Check "Steal ungrouped only" to only affect polygons without a group

**Merge Tool** (🔗)
- Draw a line between exactly two adjacent polygons
- The polygons will be merged into a single polygon
- Merged polygon inherits properties from the first polygon

### Groups

- Click any color square in the group palette to activate that group
- Click polygons in Pan mode to assign them to the active group
- Polygons in groups are shown with semi-transparent color fills
- Labels show group ID in brackets: `polygon-1 [3]`

### Keyboard Shortcuts

- **Ctrl+Z**: Undo
- **Ctrl+Shift+Z**: Redo

### Export

- Click "Export" to download the modified GeoJSON
- Filename format: `{original}_edited_{timestamp}.geojson`
- All group assignments and modifications are preserved

## Technical Details

### Libraries Used

- **D3.js v7**: Map rendering, projections, zoom/pan behavior
- **Turf.js v6**: Geometric operations (union, intersection, simplification)
- **Lodash**: Deep cloning for history snapshots
- **RBush**: Spatial indexing (for performance optimization)

### Data Structure

```javascript
{
  geojson: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [...] },
        properties: {
          id: "polygon-1",
          groupId: 3  // Optional
        }
      }
    ]
  }
}
```

### File Structure

```
mapdraw/
├── index.html              # Main HTML file
├── styles.css              # Styles and animations
├── src/
│   ├── main.js            # Application initialization and state
│   ├── render.js          # D3 rendering and visualization
│   ├── tools.js           # Interactive tool implementations
│   ├── geometry.js        # Turf.js geometric operations
│   ├── topology.js        # Adjacency graph and validation
│   ├── history.js         # Undo/redo state management
│   ├── io.js              # Import/export functionality
│   └── spatial-index.js   # RBush wrapper for performance
├── workers/
│   └── geometry.worker.js # Web worker for heavy computations
└── README.md
```

## Browser Compatibility

- Chrome/Edge 90+
- Firefox 88+
- Safari 14+

Requires ES6 module support and SVG rendering.

## Limitations

- Maximum file size: 10MB
- Maximum history states: 50
- Performance may degrade with 1000+ polygons on older hardware
- Polygon splitting uses simplified algorithm (production apps should use more sophisticated methods)

## Development Notes

### Known Issues

- Complex polygon splitting may not work perfectly in all cases
- 4-corner detection is implemented but not fully integrated with snapping
- Web workers are stubbed but not fully utilized

### Future Enhancements

- Touch/mobile support
- Multi-polygon selection
- Custom group names and metadata
- Import/export of group definitions
- More sophisticated splitting algorithms
- Progressive rendering for large datasets

## License

This is an educational project built according to specifications in `geojson-map-editor-requirements.md`.

## Credits

Built using:
- D3.js by Mike Bostock
- Turf.js by the Turf team
- RBush by Vladimir Agafonkin
