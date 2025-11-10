import { state, showToast, showLoading, updateUndoRedoButtons, updateStatus } from './main.js';
import { getMapGroup, getProjection, getFeatureId, updatePolygons, assignPolygonToGroup, setZoomEnabled } from './render.js';
import { simplifyLine, splitPolygonsAlongLine, mergePolygons, findPolygonsIntersectingLine } from './geometry.js';
import { updateAdjacencyForFeatures } from './topology.js';
import { saveState } from './history.js';

let currentTool = 'pan';
let isDrawing = false;
let drawPath = [];
let previewElements = null;
let firstPolygon = null; // For merge/steal tools

// Initialize tools
export function initTools() {
    const svg = d3.select('#mapCanvas');

    // Add mouse event listeners for draw tool only
    svg.on('mousedown', handleMouseDown);
    svg.on('mousemove', handleMouseMove);
    svg.on('mouseup', handleMouseUp);

    // Listen for polygon clicks from render.js
    document.addEventListener('polygonClick', handlePolygonClick);

    console.log('Tools initialized');
}

// Set active tool
export function setActiveTool(tool) {
    currentTool = tool;
    state.activeTool = tool;

    console.log('Active tool:', tool);

    // Clear any drawing in progress
    clearDrawing();
    firstPolygon = null;

    // Clear merge selection highlight when switching tools
    const mapGroup = getMapGroup();
    if (mapGroup) {
        mapGroup.selectAll('.polygon').classed('merge-selected', false);
    }

    // Disable zoom only for draw tool (which uses drag)
    // Steal and merge use clicks, so they can keep zoom enabled
    setZoomEnabled(tool !== 'draw');
}

// Handle mouse down
function handleMouseDown(event) {
    // Only handle for draw tool (steal and merge use polygon clicks)
    if (currentTool !== 'draw') return;

    event.preventDefault();
    event.stopPropagation();

    isDrawing = true;
    const coords = getMouseCoords(event);

    if (coords) {
        drawPath = [coords];
        createPreviewElements();
    }
}

// Handle mouse move
let lastMoveTime = 0;
const THROTTLE_MS = 16; // ~60fps

function handleMouseMove(event) {
    if (!isDrawing) return;

    event.preventDefault();
    event.stopPropagation();

    // Throttle mousemove events
    const now = Date.now();
    if (now - lastMoveTime < THROTTLE_MS) return;
    lastMoveTime = now;

    const coords = getMouseCoords(event);
    if (coords) {
        drawPath.push(coords);
        updatePreview();
    }
}

// Handle mouse up
function handleMouseUp(event) {
    if (!isDrawing) return;

    event.preventDefault();
    event.stopPropagation();

    isDrawing = false;

    // Process the drawn path
    if (drawPath.length >= 2) {
        processDrawnPath();
    }

    clearDrawing();
}

// Handle polygon click for steal and merge tools
function handlePolygonClick(event) {
    const { feature } = event.detail;

    if (currentTool === 'steal') {
        handleStealPolygonClick(feature);
    } else if (currentTool === 'merge') {
        handleMergePolygonClick(feature);
    }
}

// Get mouse coordinates in geo space
function getMouseCoords(event) {
    const svg = document.getElementById('mapCanvas');
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;

    const svgPoint = point.matrixTransform(svg.getScreenCTM().inverse());

    // Apply current zoom transform
    if (state.zoom) {
        const transformed = state.zoom.invert([svgPoint.x, svgPoint.y]);
        svgPoint.x = transformed[0];
        svgPoint.y = transformed[1];
    }

    // Convert screen coords to geo coords
    const projection = getProjection();
    if (projection) {
        const geoCoords = projection.invert([svgPoint.x, svgPoint.y]);
        return geoCoords;
    }

    return null;
}

// Create preview elements
function createPreviewElements() {
    const mapGroup = getMapGroup();

    previewElements = {
        line: mapGroup.append('path')
            .attr('class', 'draw-preview-line'),
        points: mapGroup.append('g')
            .attr('class', 'draw-preview-points')
    };
}

// Update preview during drawing
function updatePreview() {
    if (!previewElements) return;

    const projection = getProjection();
    const pathData = drawPath.map(coord => projection(coord));

    // Update line
    const lineGenerator = d3.line();
    previewElements.line.attr('d', lineGenerator(pathData));

    // Update points
    const points = previewElements.points
        .selectAll('circle')
        .data(pathData);

    points.exit().remove();

    points.enter()
        .append('circle')
        .attr('class', 'draw-preview-point')
        .attr('r', 4)
        .merge(points)
        .attr('cx', d => d[0])
        .attr('cy', d => d[1]);

    // Highlight affected polygons for steal tool
    if (currentTool === 'steal') {
        highlightAffectedPolygons();
    }
}

// Highlight affected polygons during steal operation
function highlightAffectedPolygons() {
    const mapGroup = getMapGroup();

    // Remove previous highlights
    mapGroup.selectAll('.polygon').classed('highlighted', false);

    // Find intersecting polygons
    const intersecting = findPolygonsIntersectingLine(drawPath);

    // Highlight them
    intersecting.forEach(feature => {
        const id = getFeatureId(feature);

        // Check if should skip (ungrouped only mode)
        if (state.stealUngroupedOnly && feature.properties.groupId) {
            return;
        }

        mapGroup.select(`[data-id="${id}"]`)
            .classed('highlighted', true);
    });
}

// Process the drawn path based on active tool
function processDrawnPath() {
    console.log(`Processing ${currentTool} with ${drawPath.length} points`);

    if (currentTool === 'draw') {
        handleDrawBoundary();
    } else if (currentTool === 'steal') {
        handleSteal();
    } else if (currentTool === 'merge') {
        handleMerge();
    }
}

// Handle draw boundary tool
async function handleDrawBoundary() {
    showLoading(true, 'Splitting polygons...');

    try {
        // Simplify line to match detail level
        const simplified = simplifyLine(drawPath, state.detailLevel);

        console.log(`Simplified from ${drawPath.length} to ${simplified.length} points`);

        // Split polygons
        const result = splitPolygonsAlongLine(simplified);

        if (result.success) {
            // Update adjacency for affected polygons
            const allAffected = [...result.removed, ...result.added];
            updateAdjacencyForFeatures(allAffected);

            // Re-render
            updatePolygons();

            // Save state
            saveState();
            updateUndoRedoButtons();
            updateStatus();

            showToast(`Split ${result.removed.length} polygon(s) into ${result.added.length}`, 'success');
        } else {
            showToast(result.message || 'No polygons to split', 'warning');
        }
    } catch (error) {
        console.error('Draw boundary error:', error);
        showToast('Failed to split polygons', 'error');
    } finally {
        showLoading(false);
    }
}

// Handle steal tool - click on polygon to assign to active group
function handleStealPolygonClick(feature) {
    if (!state.activeGroup) {
        showToast('Please select a group first', 'warning');
        return;
    }

    // Skip if ungrouped-only mode and feature has a group
    if (state.stealUngroupedOnly && feature.properties.groupId) {
        showToast('Polygon already has a group (ungrouped-only mode is on)', 'warning');
        return;
    }

    // Assign to active group
    assignPolygonToGroup(feature, state.activeGroup);
    showToast(`Assigned ${getFeatureId(feature)} to group ${state.activeGroup}`, 'success');
}

// Handle merge tool - click first polygon, then click second polygon to merge
function handleMergePolygonClick(feature) {
    const featureId = getFeatureId(feature);

    if (!firstPolygon) {
        // First click - select first polygon
        firstPolygon = feature;

        // Highlight the selected polygon
        const mapGroup = getMapGroup();
        mapGroup.selectAll('.polygon').classed('merge-selected', false);
        mapGroup.select(`[data-id="${featureId}"]`).classed('merge-selected', true);

        showToast(`Selected ${featureId}. Click another polygon to merge with.`, 'info');
        return;
    }

    // Second click - merge with first polygon
    const feature1 = firstPolygon;
    const feature2 = feature;
    const id1 = getFeatureId(feature1);
    const id2 = getFeatureId(feature2);

    // Can't merge with self
    if (id1 === id2) {
        showToast('Cannot merge polygon with itself', 'warning');
        return;
    }

    console.log(`Attempting to merge: ${id1} and ${id2}`);

    // Check if adjacent
    if (!state.adjacency.has(id1) || !state.adjacency.get(id1).has(id2)) {
        console.log('Polygons are not adjacent');
        showToast('Polygons must be adjacent to merge', 'error');

        // Flash red border
        const mapGroup = getMapGroup();
        mapGroup.select(`[data-id="${id1}"]`).classed('invalid-flash', true);
        mapGroup.select(`[data-id="${id2}"]`).classed('invalid-flash', true);

        setTimeout(() => {
            mapGroup.select(`[data-id="${id1}"]`).classed('invalid-flash', false);
            mapGroup.select(`[data-id="${id2}"]`).classed('invalid-flash', false);
            mapGroup.selectAll('.polygon').classed('merge-selected', false);
        }, 500);

        firstPolygon = null;
        return;
    }

    // Merge polygons
    showLoading(true, 'Merging polygons...');

    try {
        const merged = mergePolygons(feature1, feature2);

        if (merged) {
            // Preserve the group from the first polygon
            if (feature1.properties.groupId) {
                merged.properties.groupId = feature1.properties.groupId;
            }

            // Remove original features
            state.geojson.features = state.geojson.features.filter(f =>
                getFeatureId(f) !== id1 && getFeatureId(f) !== id2
            );

            // Add merged feature
            state.geojson.features.push(merged);

            // Update adjacency
            updateAdjacencyForFeatures([id1, id2, getFeatureId(merged)]);

            // Re-render
            updatePolygons();

            // Save state
            saveState();
            updateUndoRedoButtons();
            updateStatus();

            showToast('Polygons merged successfully', 'success');
        } else {
            showToast('Failed to merge polygons', 'error');
        }
    } catch (error) {
        console.error('Merge error:', error);
        showToast('Failed to merge polygons', 'error');
    } finally {
        showLoading(false);
        firstPolygon = null;

        // Clear selection highlight
        const mapGroup = getMapGroup();
        mapGroup.selectAll('.polygon').classed('merge-selected', false);
    }
}

// Clear drawing
function clearDrawing() {
    drawPath = [];

    if (previewElements) {
        previewElements.line.remove();
        previewElements.points.remove();
        previewElements = null;
    }

    // Clear highlights
    const mapGroup = getMapGroup();
    if (mapGroup) {
        mapGroup.selectAll('.polygon').classed('highlighted', false);
    }
}
