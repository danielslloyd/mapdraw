// Web Worker for heavy geometric computations
// This offloads expensive operations from the main thread

self.addEventListener('message', function(e) {
    const { type, data } = e.data;

    try {
        let result;

        switch (type) {
            case 'simplify':
                result = simplifyLine(data.coordinates, data.tolerance);
                break;

            case 'buildAdjacency':
                result = buildAdjacencyGraph(data.features);
                break;

            case 'splitPolygon':
                result = splitPolygon(data.polygon, data.line);
                break;

            default:
                throw new Error(`Unknown operation: ${type}`);
        }

        self.postMessage({ success: true, result });
    } catch (error) {
        self.postMessage({ success: false, error: error.message });
    }
});

// Simplify line coordinates
function simplifyLine(coordinates, tolerance) {
    // Douglas-Peucker algorithm implementation
    // This is a simplified version - in production use Turf.js
    if (coordinates.length <= 2) return coordinates;

    // Find point with maximum distance
    let maxDistance = 0;
    let maxIndex = 0;

    for (let i = 1; i < coordinates.length - 1; i++) {
        const distance = perpendicularDistance(
            coordinates[i],
            coordinates[0],
            coordinates[coordinates.length - 1]
        );

        if (distance > maxDistance) {
            maxDistance = distance;
            maxIndex = i;
        }
    }

    // If max distance is greater than tolerance, recursively simplify
    if (maxDistance > tolerance) {
        const left = simplifyLine(coordinates.slice(0, maxIndex + 1), tolerance);
        const right = simplifyLine(coordinates.slice(maxIndex), tolerance);

        return [...left.slice(0, -1), ...right];
    } else {
        return [coordinates[0], coordinates[coordinates.length - 1]];
    }
}

// Calculate perpendicular distance from point to line
function perpendicularDistance(point, lineStart, lineEnd) {
    const [x, y] = point;
    const [x1, y1] = lineStart;
    const [x2, y2] = lineEnd;

    const A = x - x1;
    const B = y - y1;
    const C = x2 - x1;
    const D = y2 - y1;

    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    const param = lenSq !== 0 ? dot / lenSq : -1;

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

// Build adjacency graph (placeholder)
function buildAdjacencyGraph(features) {
    // This would contain the adjacency checking logic
    // Moved to worker to avoid blocking main thread
    return new Map();
}

// Split polygon (placeholder)
function splitPolygon(polygon, line) {
    // This would contain polygon splitting logic
    return null;
}
