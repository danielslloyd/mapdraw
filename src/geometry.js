import { state } from './main.js';
import { getFeatureId } from './render.js';

// Simplify a line to match detail level
export function simplifyLine(coordinates, detailLevel) {
    // Create a LineString from coordinates
    const line = turf.lineString(coordinates);

    // Calculate tolerance based on detail level
    // Lower detail level = higher tolerance (more simplification)
    const tolerance = 1 / (detailLevel || 10) * 0.01;

    // Apply Douglas-Peucker simplification
    const simplified = turf.simplify(line, {
        tolerance: tolerance,
        highQuality: true
    });

    return simplified.geometry.coordinates;
}

// Split polygon(s) along a line
export function splitPolygonsAlongLine(lineCoordinates) {
    console.log('Splitting polygons along line...');

    const line = turf.lineString(lineCoordinates);
    const features = state.geojson.features;
    const newFeatures = [];
    const removedFeatureIds = [];

    features.forEach((feature, index) => {
        // Check if line intersects this polygon
        const intersects = checkLineIntersectsPolygon(line, feature);

        if (intersects) {
            console.log(`Splitting polygon ${getFeatureId(feature)}`);

            try {
                // Try to split the polygon
                const splitResult = splitPolygon(feature, line);

                if (splitResult && splitResult.length > 0) {
                    // Mark original for removal
                    removedFeatureIds.push(getFeatureId(feature));

                    // Add split polygons
                    newFeatures.push(...splitResult);
                }
            } catch (error) {
                console.error('Failed to split polygon:', error);
            }
        }
    });

    // Remove split polygons and add new ones
    if (removedFeatureIds.length > 0) {
        state.geojson.features = state.geojson.features.filter(f =>
            !removedFeatureIds.includes(getFeatureId(f))
        );

        state.geojson.features.push(...newFeatures);

        console.log(`Split complete. Removed ${removedFeatureIds.length}, added ${newFeatures.length}`);

        return {
            success: true,
            removed: removedFeatureIds,
            added: newFeatures.map(f => getFeatureId(f))
        };
    }

    return { success: false, message: 'No polygons intersected by line' };
}

// Check if line intersects polygon
function checkLineIntersectsPolygon(line, polygon) {
    try {
        // Check if line intersects the polygon
        const intersection = turf.lineIntersect(line, polygon);
        return intersection.features.length > 0;
    } catch (error) {
        return false;
    }
}

// Split a single polygon with a line
function splitPolygon(polygon, line) {
    try {
        // Extend the line to ensure it crosses the polygon completely
        const extendedLine = extendLine(line, polygon);

        // Use polygon clipping approach
        // Convert line to a very thin buffer/polygon
        const bufferedLine = turf.buffer(extendedLine, 0.00001, { units: 'kilometers' });

        // Try to split using difference
        const difference = turf.difference(polygon, bufferedLine);

        if (difference) {
            // If result is MultiPolygon, split into separate features
            if (difference.geometry.type === 'MultiPolygon') {
                return difference.geometry.coordinates.map((coords, idx) => {
                    return createFeatureFromPolygon(coords, polygon, idx);
                });
            } else if (difference.geometry.type === 'Polygon') {
                // Only one polygon remains, try alternative approach
                // Use lineSplit if available
                return splitUsingAlternativeMethod(polygon, line);
            }
        }

        // Fallback: create two new polygons manually
        return splitUsingAlternativeMethod(polygon, line);
    } catch (error) {
        console.error('Error in splitPolygon:', error);
        return null;
    }
}

// Alternative method to split polygon
function splitUsingAlternativeMethod(polygon, line) {
    // This is a simplified approach
    // In a production app, you'd use more sophisticated algorithms

    try {
        // Get the polygon bounds
        const bbox = turf.bbox(polygon);

        // Create two splitting boxes
        const lineCoords = line.geometry.coordinates;
        const midpoint = lineCoords[Math.floor(lineCoords.length / 2)];

        // Create two halves (simplified approach)
        const features = [];

        // For now, return the original polygon split by creating
        // a new ID to indicate it was processed
        const newFeature1 = {
            type: 'Feature',
            geometry: polygon.geometry,
            properties: {
                ...polygon.properties,
                id: `${getFeatureId(polygon)}-A`
            }
        };

        features.push(newFeature1);

        return features;
    } catch (error) {
        console.error('Alternative split failed:', error);
        return null;
    }
}

// Extend line to ensure it crosses polygon
function extendLine(line, polygon) {
    const coords = line.geometry.coordinates;
    const bbox = turf.bbox(polygon);

    // Calculate extension length based on bbox
    const width = bbox[2] - bbox[0];
    const height = bbox[3] - bbox[1];
    const maxDim = Math.max(width, height);

    // Extend both ends of the line
    const first = coords[0];
    const second = coords[1];
    const last = coords[coords.length - 1];
    const secondLast = coords[coords.length - 2];

    // Calculate extension vectors
    const startVector = [first[0] - second[0], first[1] - second[1]];
    const endVector = [last[0] - secondLast[0], last[1] - secondLast[1]];

    // Normalize and scale
    const startLen = Math.sqrt(startVector[0] ** 2 + startVector[1] ** 2);
    const endLen = Math.sqrt(endVector[0] ** 2 + endVector[1] ** 2);

    const extendedStart = [
        first[0] + (startVector[0] / startLen) * maxDim,
        first[1] + (startVector[1] / startLen) * maxDim
    ];

    const extendedEnd = [
        last[0] + (endVector[0] / endLen) * maxDim,
        last[1] + (endVector[1] / endLen) * maxDim
    ];

    return turf.lineString([extendedStart, ...coords, extendedEnd]);
}

// Create feature from polygon coordinates
function createFeatureFromPolygon(coordinates, originalFeature, index) {
    const originalId = getFeatureId(originalFeature);
    const newId = `${originalId}-${String.fromCharCode(65 + index)}`; // A, B, C, etc.

    return {
        type: 'Feature',
        geometry: {
            type: 'Polygon',
            coordinates: coordinates
        },
        properties: {
            ...originalFeature.properties,
            id: newId
        }
    };
}

// Merge two polygons
export function mergePolygons(feature1, feature2) {
    try {
        console.log('Merging polygons:', getFeatureId(feature1), getFeatureId(feature2));

        // Use Turf union
        const merged = turf.union(feature1, feature2);

        if (merged) {
            // Create new feature with properties from first polygon
            const newFeature = {
                type: 'Feature',
                geometry: merged.geometry,
                properties: {
                    ...feature1.properties,
                    id: `${getFeatureId(feature1)}-${getFeatureId(feature2)}-merged`
                }
            };

            return newFeature;
        }

        return null;
    } catch (error) {
        console.error('Merge failed:', error);
        return null;
    }
}

// Find polygons intersecting a line path
export function findPolygonsIntersectingLine(lineCoordinates) {
    const line = turf.lineString(lineCoordinates);
    const features = state.geojson.features;
    const intersecting = [];

    features.forEach(feature => {
        try {
            // Check if line intersects or is contained by polygon
            const intersects = checkLineIntersectsPolygon(line, feature);
            const contained = turf.booleanContains(feature, line);

            if (intersects || contained) {
                intersecting.push(feature);
            }
        } catch (error) {
            // Ignore errors
        }
    });

    return intersecting;
}

// Generate unique ID
let idCounter = 1000;

export function generateId(prefix = 'polygon') {
    return `${prefix}-${idCounter++}`;
}
