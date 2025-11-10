import { state } from './main.js';
import { getFeatureId } from './render.js';

const EPSILON = 0.0001; // For coordinate comparison

// Build adjacency graph for all polygons
export async function buildAdjacencyGraph() {
    console.log('Building adjacency graph...');

    state.adjacency = new Map();

    const features = state.geojson.features;

    // Initialize adjacency sets for all features
    features.forEach(feature => {
        const id = getFeatureId(feature);
        state.adjacency.set(id, new Set());
    });

    // Check each pair of features for adjacency
    for (let i = 0; i < features.length; i++) {
        for (let j = i + 1; j < features.length; j++) {
            const feature1 = features[i];
            const feature2 = features[j];

            if (areAdjacent(feature1, feature2)) {
                const id1 = getFeatureId(feature1);
                const id2 = getFeatureId(feature2);

                state.adjacency.get(id1).add(id2);
                state.adjacency.get(id2).add(id1);
            }
        }
    }

    console.log('Adjacency graph built:', state.adjacency);
}

// Check if two features are adjacent (share an edge)
function areAdjacent(feature1, feature2) {
    // Use Turf.js to check if polygons share a border
    try {
        // Get the line intersection
        const intersection = turf.lineIntersect(feature1, feature2);

        // If they share at least one edge segment, they're adjacent
        // We need at least 2 points to form a line segment
        return intersection.features.length >= 2;
    } catch (error) {
        // If Turf fails, fall back to checking shared vertices
        return haveSharedEdge(feature1, feature2);
    }
}

// Check if two features have a shared edge
function haveSharedEdge(feature1, feature2) {
    const coords1 = getPolygonCoordinates(feature1);
    const coords2 = getPolygonCoordinates(feature2);

    // Check if any edge from feature1 matches any edge from feature2
    for (let i = 0; i < coords1.length; i++) {
        const edges1 = getEdges(coords1[i]);

        for (let j = 0; j < coords2.length; j++) {
            const edges2 = getEdges(coords2[j]);

            for (const edge1 of edges1) {
                for (const edge2 of edges2) {
                    if (edgesMatch(edge1, edge2)) {
                        return true;
                    }
                }
            }
        }
    }

    return false;
}

// Get all coordinate rings from a polygon/multipolygon
function getPolygonCoordinates(feature) {
    if (feature.geometry.type === 'Polygon') {
        return feature.geometry.coordinates;
    } else if (feature.geometry.type === 'MultiPolygon') {
        return feature.geometry.coordinates.flat();
    }
    return [];
}

// Get all edges from a coordinate ring
function getEdges(ring) {
    const edges = [];
    for (let i = 0; i < ring.length - 1; i++) {
        edges.push([ring[i], ring[i + 1]]);
    }
    return edges;
}

// Check if two edges match (same points, possibly reversed)
function edgesMatch(edge1, edge2) {
    const [a1, b1] = edge1;
    const [a2, b2] = edge2;

    // Check forward direction
    if (coordsEqual(a1, a2) && coordsEqual(b1, b2)) {
        return true;
    }

    // Check reverse direction
    if (coordsEqual(a1, b2) && coordsEqual(b1, a2)) {
        return true;
    }

    return false;
}

// Check if two coordinates are equal within epsilon
function coordsEqual(coord1, coord2) {
    return Math.abs(coord1[0] - coord2[0]) < EPSILON &&
           Math.abs(coord1[1] - coord2[1]) < EPSILON;
}

// Update adjacency for a specific set of features
export function updateAdjacencyForFeatures(featureIds) {
    console.log('Updating adjacency for features:', featureIds);

    const features = state.geojson.features;
    const affectedFeatures = features.filter(f => featureIds.includes(getFeatureId(f)));

    // Remove old adjacencies
    featureIds.forEach(id => {
        if (state.adjacency.has(id)) {
            const neighbors = state.adjacency.get(id);
            neighbors.forEach(neighborId => {
                if (state.adjacency.has(neighborId)) {
                    state.adjacency.get(neighborId).delete(id);
                }
            });
        }
        state.adjacency.set(id, new Set());
    });

    // Rebuild adjacencies
    affectedFeatures.forEach(feature1 => {
        const id1 = getFeatureId(feature1);

        features.forEach(feature2 => {
            const id2 = getFeatureId(feature2);

            if (id1 !== id2 && areAdjacent(feature1, feature2)) {
                state.adjacency.get(id1).add(id2);
                state.adjacency.get(id2).add(id1);
            }
        });
    });
}

// Count polygons meeting at a point
export function countPolygonsAtPoint(point, excludeFeatures = []) {
    const features = state.geojson.features;
    const polygonsAtPoint = new Set();

    features.forEach(feature => {
        const id = getFeatureId(feature);
        if (excludeFeatures.includes(id)) return;

        // Check if any vertex is within epsilon of the point
        const coords = getPolygonCoordinates(feature);

        for (const ring of coords) {
            for (const vertex of ring) {
                if (coordsEqual(vertex, point)) {
                    polygonsAtPoint.add(id);
                    break;
                }
            }
        }
    });

    return polygonsAtPoint.size;
}

// Find nearest edge to a point (within screen distance threshold)
export function findNearestEdge(point, maxScreenDistance, projection) {
    const features = state.geojson.features;
    let nearestEdge = null;
    let minDistance = Infinity;

    const screenPoint = projection(point);

    features.forEach(feature => {
        const coords = getPolygonCoordinates(feature);

        for (const ring of coords) {
            for (let i = 0; i < ring.length - 1; i++) {
                const edge = [ring[i], ring[i + 1]];
                const p1 = projection(edge[0]);
                const p2 = projection(edge[1]);

                // Calculate distance from point to line segment
                const distance = distanceToSegment(screenPoint, p1, p2);

                if (distance < minDistance && distance <= maxScreenDistance) {
                    minDistance = distance;
                    nearestEdge = {
                        feature: feature,
                        edge: edge,
                        edgeIndex: i,
                        distance: distance
                    };
                }
            }
        }
    });

    return nearestEdge;
}

// Calculate distance from point to line segment
function distanceToSegment(p, p1, p2) {
    const x = p[0];
    const y = p[1];
    const x1 = p1[0];
    const y1 = p1[1];
    const x2 = p2[0];
    const y2 = p2[1];

    const A = x - x1;
    const B = y - y1;
    const C = x2 - x1;
    const D = y2 - y1;

    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;

    if (lenSq !== 0) {
        param = dot / lenSq;
    }

    let xx, yy;

    if (param < 0) {
        xx = x1;
        yy = y1;
    } else if (param > 1) {
        xx = x2;
        yy = y2;
    } else {
        xx = x1 + param * C;
        yy = y1 + param * D;
    }

    const dx = x - xx;
    const dy = y - yy;

    return Math.sqrt(dx * dx + dy * dy);
}

// Check if operation would create 4-corner violation
export function wouldCreate4Corner(newPoint, excludeFeatures = []) {
    const count = countPolygonsAtPoint(newPoint, excludeFeatures);
    return count >= 3;
}
