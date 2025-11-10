import { state } from './main.js';

let svg, mapGroup, zoom;

// Initialize map rendering
export function renderMap() {
    console.log('Rendering map...');

    // Clear any existing content
    clearCanvas();

    // Get SVG element
    svg = d3.select('#mapCanvas');
    const container = document.getElementById('mapContainer');
    const width = container.clientWidth;
    const height = container.clientHeight;

    svg
        .attr('width', width)
        .attr('height', height);

    // Create map group for zoom/pan
    mapGroup = svg.append('g')
        .attr('class', 'map-group');

    // Setup projection
    setupProjection(width, height);

    // Setup zoom behavior
    setupZoom();

    // Render polygons
    renderPolygons();

    console.log('Map rendered successfully');
}

// Setup projection
function setupProjection(width, height) {
    // Calculate bounds from GeoJSON
    const bounds = d3.geoBounds(state.geojson);
    state.bounds = bounds;

    console.log('GeoJSON bounds:', bounds);

    // Check if GeoJSON has a CRS/projection defined
    // Default to Mercator projection
    const projection = d3.geoMercator()
        .fitSize([width, height], state.geojson);

    state.projection = projection;
}

// Setup zoom and pan behavior
function setupZoom() {
    zoom = d3.zoom()
        .scaleExtent([0.5, 20])
        .on('zoom', (event) => {
            mapGroup.attr('transform', event.transform);
            state.zoom = event.transform;

            // Update label visibility based on zoom level
            updateLabelVisibility(event.transform.k);
        });

    svg.call(zoom);
}

// Enable or disable zoom behavior
export function setZoomEnabled(enabled) {
    if (!svg || !zoom) return;

    if (enabled) {
        svg.call(zoom);
    } else {
        svg.on('.zoom', null); // Disable zoom behavior
    }
}

// Render all polygons
function renderPolygons() {
    const features = state.geojson.features;

    // Create path generator
    const pathGenerator = d3.geoPath().projection(state.projection);

    // Bind data and create polygon paths
    const polygons = mapGroup.selectAll('.polygon')
        .data(features)
        .enter()
        .append('path')
        .attr('class', 'polygon')
        .attr('d', pathGenerator)
        .attr('data-id', d => getFeatureId(d))
        .on('click', handlePolygonClick)
        .on('mouseenter', handlePolygonMouseEnter)
        .on('mouseleave', handlePolygonMouseLeave);

    // Apply group colors
    updatePolygonColors();

    // Add labels
    addPolygonLabels(pathGenerator);
}

// Update polygons after modifications
export function updatePolygons() {
    if (!mapGroup) return;

    const pathGenerator = d3.geoPath().projection(state.projection);

    // Update existing polygons
    const polygons = mapGroup.selectAll('.polygon')
        .data(state.geojson.features);

    // Remove old polygons
    polygons.exit().remove();

    // Add new polygons
    const newPolygons = polygons.enter()
        .append('path')
        .attr('class', 'polygon')
        .on('click', handlePolygonClick)
        .on('mouseenter', handlePolygonMouseEnter)
        .on('mouseleave', handlePolygonMouseLeave);

    // Update all polygons
    polygons.merge(newPolygons)
        .attr('d', pathGenerator)
        .attr('data-id', d => getFeatureId(d));

    // Update colors
    updatePolygonColors();

    // Update labels
    mapGroup.selectAll('.polygon-label').remove();
    addPolygonLabels(pathGenerator);
}

// Update polygon colors based on groups
function updatePolygonColors() {
    mapGroup.selectAll('.polygon')
        .each(function(d) {
            const element = d3.select(this);
            const groupId = d.properties.groupId;

            if (groupId && state.groups.has(groupId)) {
                const group = state.groups.get(groupId);
                element
                    .classed('grouped', true)
                    .attr('fill', group.color)
                    .attr('fill-opacity', 0.7);
            } else {
                element
                    .classed('grouped', false)
                    .attr('fill', '#ffffff')
                    .attr('fill-opacity', 1);
            }
        });
}

// Add labels to polygons
function addPolygonLabels(pathGenerator) {
    const features = state.geojson.features;

    mapGroup.selectAll('.polygon-label')
        .data(features)
        .enter()
        .append('text')
        .attr('class', 'polygon-label')
        .attr('transform', d => {
            const centroid = pathGenerator.centroid(d);
            return `translate(${centroid[0]}, ${centroid[1]})`;
        })
        .text(d => {
            const id = getFeatureId(d);
            const groupId = d.properties.groupId;
            return groupId ? `${id} [${groupId}]` : id;
        });
}

// Update label visibility based on zoom level
function updateLabelVisibility(scale) {
    const minZoom = 1.5;
    mapGroup.selectAll('.polygon-label')
        .style('display', scale >= minZoom ? 'block' : 'none');
}

// Handle polygon click
function handlePolygonClick(event, d) {
    event.stopPropagation();

    // Get active tool
    const tool = state.activeTool;

    if (tool === 'pan') {
        // In pan mode, clicking assigns to active group
        if (state.activeGroup) {
            assignPolygonToGroup(d, state.activeGroup);
        }
    }
    // Other tools handled in tools.js - dispatch custom event
    else {
        const customEvent = new CustomEvent('polygonClick', { detail: { feature: d, event: event } });
        document.dispatchEvent(customEvent);
    }
}

// Assign polygon to group
export function assignPolygonToGroup(feature, groupId) {
    const featureId = getFeatureId(feature);
    console.log(`Assigning polygon ${featureId} to group ${groupId}`);

    // Update feature properties
    feature.properties.groupId = groupId;

    // Update visuals
    const polygon = mapGroup.select(`[data-id="${featureId}"]`);
    const group = state.groups.get(groupId);

    if (group) {
        polygon
            .classed('grouped', true)
            .attr('fill', group.color);
    }

    // Update label
    const label = mapGroup.selectAll('.polygon-label')
        .filter(d => getFeatureId(d) === featureId);

    label.text(() => {
        const id = getFeatureId(feature);
        return `${id} [${groupId}]`;
    });

    // Save state
    import('./history.js').then(module => {
        module.saveState();
        import('./main.js').then(m => m.updateUndoRedoButtons());
    });
}

// Handle polygon mouse enter
function handlePolygonMouseEnter(event, d) {
    const element = d3.select(this);
    element.classed('highlighted', true);

    // Show tooltip with properties
    showTooltip(event, d);
}

// Handle polygon mouse leave
function handlePolygonMouseLeave(event, d) {
    const element = d3.select(this);
    element.classed('highlighted', false);

    hideTooltip();
}

// Show tooltip
let tooltip = null;

function showTooltip(event, feature) {
    if (!tooltip) {
        tooltip = d3.select('body')
            .append('div')
            .attr('class', 'tooltip')
            .style('position', 'absolute')
            .style('opacity', 0);
    }

    const id = getFeatureId(feature);
    const props = feature.properties;
    const groupId = props.groupId || 'None';

    const content = `
        <strong>ID:</strong> ${id}<br>
        <strong>Group:</strong> ${groupId}
    `;

    tooltip
        .html(content)
        .style('left', (event.pageX + 10) + 'px')
        .style('top', (event.pageY - 10) + 'px')
        .style('opacity', 1);
}

function hideTooltip() {
    if (tooltip) {
        tooltip.style('opacity', 0);
    }
}

// Get feature ID
export function getFeatureId(feature) {
    return feature.properties.id || feature.id || 'unknown';
}

// Clear canvas
export function clearCanvas() {
    const svg = d3.select('#mapCanvas');
    svg.selectAll('*').remove();
}

// Export map group for tools
export function getMapGroup() {
    return mapGroup;
}

// Export projection
export function getProjection() {
    return state.projection;
}

// Get polygon by ID
export function getPolygonElement(featureId) {
    return mapGroup.select(`[data-id="${featureId}"]`);
}
