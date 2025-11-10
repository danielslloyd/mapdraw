import { state } from './main.js';

const MAX_HISTORY = 50;

let history = [];
let historyIndex = -1;

// Initialize history
export function initHistory() {
    history = [];
    historyIndex = -1;
    console.log('History initialized');
}

// Save current state to history
export function saveState() {
    if (!state.geojson) return;

    // Create snapshot of current state
    const snapshot = {
        geojson: _.cloneDeep(state.geojson),
        groups: new Map(state.groups),
        adjacency: new Map(state.adjacency)
    };

    // Remove any redo history if we're not at the end
    if (historyIndex < history.length - 1) {
        history = history.slice(0, historyIndex + 1);
    }

    // Add new state
    history.push(snapshot);

    // Limit history size
    if (history.length > MAX_HISTORY) {
        history.shift();
    } else {
        historyIndex++;
    }

    console.log(`State saved. History: ${historyIndex + 1}/${history.length}`);
}

// Undo to previous state
export function undo() {
    if (!canUndo()) return null;

    historyIndex--;
    console.log(`Undo to index ${historyIndex}`);

    return _.cloneDeep(history[historyIndex]);
}

// Redo to next state
export function redo() {
    if (!canRedo()) return null;

    historyIndex++;
    console.log(`Redo to index ${historyIndex}`);

    return _.cloneDeep(history[historyIndex]);
}

// Check if undo is available
export function canUndo() {
    return historyIndex > 0;
}

// Check if redo is available
export function canRedo() {
    return historyIndex < history.length - 1;
}

// Get current history info
export function getHistoryInfo() {
    return {
        index: historyIndex,
        length: history.length
    };
}
