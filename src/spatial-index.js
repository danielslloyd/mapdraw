// RBush spatial index wrapper for fast polygon lookups

let spatialIndex = null;

// Initialize spatial index with features
export function initSpatialIndex(features) {
    if (typeof RBush === 'undefined') {
        console.warn('RBush not available, spatial indexing disabled');
        return null;
    }

    spatialIndex = new RBush();

    // Insert features into index
    const items = features.map((feature, index) => {
        const bbox = getBBox(feature);
        return {
            minX: bbox[0],
            minY: bbox[1],
            maxX: bbox[2],
            maxY: bbox[3],
            feature: feature,
            index: index
        };
    });

    spatialIndex.load(items);

    console.log(`Spatial index created with ${items.length} items`);

    return spatialIndex;
}

// Get bounding box for a feature
function getBBox(feature) {
    // Use Turf.js to calculate bbox
    return turf.bbox(feature);
}

// Search for features in a bounding box
export function searchByBBox(bbox) {
    if (!spatialIndex) return [];

    const results = spatialIndex.search({
        minX: bbox[0],
        minY: bbox[1],
        maxX: bbox[2],
        maxY: bbox[3]
    });

    return results.map(item => item.feature);
}

// Search for features near a point
export function searchNearPoint(point, distance) {
    if (!spatialIndex) return [];

    const bbox = [
        point[0] - distance,
        point[1] - distance,
        point[0] + distance,
        point[1] + distance
    ];

    return searchByBBox(bbox);
}

// Clear spatial index
export function clearSpatialIndex() {
    if (spatialIndex) {
        spatialIndex.clear();
    }
    spatialIndex = null;
}

// Get spatial index
export function getSpatialIndex() {
    return spatialIndex;
}
