import { renderMap, updatePolygons, clearCanvas } from './render.js';
import { initTools, setActiveTool } from './tools.js';
import { importGeoJSON, exportGeoJSON } from './io.js';
import { initHistory, saveState, undo, redo, canUndo, canRedo } from './history.js';
import { buildAdjacencyGraph } from './topology.js';

// Color palette for groups
const GROUP_COLORS = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8',
    '#F7DC6F', '#BB8FCE', '#85C1E2', '#F8B739', '#52B788',
    '#E76F51', '#2A9D8F', '#E9C46A', '#F4A261', '#264653',
    '#8338EC', '#FB5607', '#3A86FF', '#FFBE0B', '#06FFC5'
];

// Global state
export const state = {
    geojson: null,
    originalFilename: null,
    groups: new Map(),
    adjacency: new Map(),
    detailLevel: 0,
    activeTool: 'pan',
    activeGroup: null,
    stealUngroupedOnly: false,
    projection: null,
    bounds: null,
    spatialIndex: null,
    zoom: null
};

// Initialize application
function init() {
    console.log('Initializing GeoJSON Map Editor...');

    // Initialize group palette
    initGroupPalette();

    // Initialize history
    initHistory();

    // Setup event listeners
    setupEventListeners();

    // Initialize tools
    initTools();

    console.log('Application ready');
}

// Initialize group palette
function initGroupPalette() {
    const palette = document.getElementById('groupPalette');

    GROUP_COLORS.forEach((color, index) => {
        const groupId = index + 1;
        const colorDiv = document.createElement('div');
        colorDiv.className = 'group-color';
        colorDiv.style.backgroundColor = color;
        colorDiv.dataset.groupId = groupId;
        colorDiv.title = `Group ${groupId}`;

        colorDiv.addEventListener('click', () => {
            // Deactivate all group colors
            document.querySelectorAll('.group-color').forEach(el => {
                el.classList.remove('active');
            });

            // Activate this group
            colorDiv.classList.add('active');
            state.activeGroup = groupId;

            // Update label
            document.getElementById('activeGroupLabel').textContent = `Active: ${groupId}`;

            // Initialize group in state if not exists
            if (!state.groups.has(groupId)) {
                state.groups.set(groupId, {
                    color: color,
                    name: `Group ${groupId}`
                });
            }
        });

        palette.appendChild(colorDiv);
    });
}

// Setup event listeners
function setupEventListeners() {
    // Import button
    document.getElementById('importBtn').addEventListener('click', () => {
        document.getElementById('fileInput').click();
    });

    document.getElementById('fileInput').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Check file size (10MB limit)
        const maxSize = 10 * 1024 * 1024; // 10MB
        if (file.size > maxSize) {
            showToast('File size exceeds 10MB limit', 'error');
            return;
        }

        showLoading(true);

        try {
            const geojson = await importGeoJSON(file);
            await loadGeoJSON(geojson, file.name);
            showToast('File loaded successfully', 'success');
        } catch (error) {
            console.error('Import error:', error);
            showToast(`Failed to import file: ${error.message}`, 'error');
        } finally {
            showLoading(false);
            e.target.value = ''; // Reset file input
        }
    });

    // Export button
    document.getElementById('exportBtn').addEventListener('click', () => {
        try {
            exportGeoJSON(state.geojson, state.originalFilename);
            showToast('File exported successfully', 'success');
        } catch (error) {
            console.error('Export error:', error);
            showToast(`Failed to export file: ${error.message}`, 'error');
        }
    });

    // Undo/Redo buttons
    document.getElementById('undoBtn').addEventListener('click', () => {
        if (canUndo()) {
            const prevState = undo();
            if (prevState) {
                restoreState(prevState);
                updateUndoRedoButtons();
            }
        }
    });

    document.getElementById('redoBtn').addEventListener('click', () => {
        if (canRedo()) {
            const nextState = redo();
            if (nextState) {
                restoreState(nextState);
                updateUndoRedoButtons();
            }
        }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        // Undo: Ctrl+Z
        if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
            e.preventDefault();
            if (canUndo()) {
                const prevState = undo();
                if (prevState) {
                    restoreState(prevState);
                    updateUndoRedoButtons();
                }
            }
        }

        // Redo: Ctrl+Shift+Z
        if (e.ctrlKey && e.shiftKey && e.key === 'Z') {
            e.preventDefault();
            if (canRedo()) {
                const nextState = redo();
                if (nextState) {
                    restoreState(nextState);
                    updateUndoRedoButtons();
                }
            }
        }
    });

    // Tool buttons
    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tool = btn.dataset.tool;
            setActiveTool(tool);
            updateToolButtons(tool);
        });
    });

    // Steal ungrouped only checkbox
    document.getElementById('stealUngroupedOnly').addEventListener('change', (e) => {
        state.stealUngroupedOnly = e.target.checked;
    });
}

// Load GeoJSON data
async function loadGeoJSON(geojson, filename) {
    console.log('Loading GeoJSON...', geojson);

    // Validate GeoJSON
    if (!geojson || geojson.type !== 'FeatureCollection') {
        throw new Error('Invalid GeoJSON: must be a FeatureCollection');
    }

    // Filter only Polygon and MultiPolygon features
    geojson.features = geojson.features.filter(f => {
        return f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon');
    });

    if (geojson.features.length === 0) {
        throw new Error('No polygon features found in GeoJSON');
    }

    // Assign IDs to features if they don't have them
    // Also assign random groups for testing
    geojson.features.forEach((feature, index) => {
        if (!feature.properties) {
            feature.properties = {};
        }
        if (!feature.properties.id && !feature.id) {
            feature.properties.id = `polygon-${index + 1}`;
        }

        // DEBUG: Assign random group for testing (1-5)
        if (!feature.properties.groupId) {
            feature.properties.groupId = Math.floor(Math.random() * 5) + 1;

            // Initialize group in state if not exists
            const groupId = feature.properties.groupId;
            if (!state.groups.has(groupId)) {
                state.groups.set(groupId, {
                    color: GROUP_COLORS[groupId - 1],
                    name: `Group ${groupId}`
                });
            }
        }
    });

    // Update state
    state.geojson = geojson;
    state.originalFilename = filename;

    // Calculate detail level (median vertices per polygon)
    calculateDetailLevel();

    // Build adjacency graph
    showLoading(true, 'Building adjacency graph...');
    await buildAdjacencyGraph();
    showLoading(false);

    // Render map
    renderMap();

    // Enable export button
    document.getElementById('exportBtn').disabled = false;

    // Update status
    updateStatus();

    // Save initial state
    saveState();
    updateUndoRedoButtons();
}

// Calculate detail level from geometry
function calculateDetailLevel() {
    const vertexCounts = [];

    state.geojson.features.forEach(feature => {
        if (feature.geometry.type === 'Polygon') {
            const coords = feature.geometry.coordinates[0]; // Outer ring
            vertexCounts.push(coords.length);
        } else if (feature.geometry.type === 'MultiPolygon') {
            feature.geometry.coordinates.forEach(polygon => {
                const coords = polygon[0]; // Outer ring
                vertexCounts.push(coords.length);
            });
        }
    });

    // Calculate median
    vertexCounts.sort((a, b) => a - b);
    const mid = Math.floor(vertexCounts.length / 2);
    state.detailLevel = vertexCounts.length % 2 === 0
        ? (vertexCounts[mid - 1] + vertexCounts[mid]) / 2
        : vertexCounts[mid];

    console.log('Detail level:', state.detailLevel);
}

// Restore state from history
function restoreState(historyState) {
    state.geojson = _.cloneDeep(historyState.geojson);
    state.groups = new Map(historyState.groups);
    state.adjacency = new Map(historyState.adjacency);

    // Re-render
    updatePolygons();
    updateStatus();
}

// Update undo/redo button states
function updateUndoRedoButtons() {
    document.getElementById('undoBtn').disabled = !canUndo();
    document.getElementById('redoBtn').disabled = !canRedo();
}

// Update tool button states
function updateToolButtons(activeTool) {
    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tool === activeTool);
    });

    // Update canvas cursor class
    const canvas = document.getElementById('mapCanvas');
    canvas.classList.remove('drawing', 'stealing', 'merging');

    if (activeTool === 'draw') {
        canvas.classList.add('drawing');
    } else if (activeTool === 'steal') {
        canvas.classList.add('stealing');
    } else if (activeTool === 'merge') {
        canvas.classList.add('merging');
    }
}

// Update status bar
function updateStatus() {
    if (!state.geojson) {
        document.getElementById('statusText').textContent = 'Ready - Import a GeoJSON file to begin';
        return;
    }

    const polyCount = state.geojson.features.length;
    const detailLevel = Math.round(state.detailLevel);
    document.getElementById('statusText').textContent =
        `Loaded ${polyCount} polygons | Detail level: ${detailLevel} vertices/polygon`;
}

// Show/hide loading overlay
export function showLoading(show, text = 'Processing...') {
    const overlay = document.getElementById('loadingOverlay');
    const loadingText = overlay.querySelector('.loading-text');

    if (show) {
        loadingText.textContent = text;
        overlay.style.display = 'flex';
    } else {
        overlay.style.display = 'none';
    }
}

// Show toast notification
export function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    container.appendChild(toast);

    // Auto-remove after 3 seconds
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease-out reverse';
        setTimeout(() => {
            container.removeChild(toast);
        }, 300);
    }, 3000);
}

// Export state for other modules
export { updateUndoRedoButtons, updateStatus };

// Initialize on load
init();
