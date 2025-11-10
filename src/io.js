// Import GeoJSON from file
export async function importGeoJSON(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = (e) => {
            try {
                const content = e.target.result;
                const geojson = JSON.parse(content);
                resolve(geojson);
            } catch (error) {
                reject(new Error('Invalid JSON file'));
            }
        };

        reader.onerror = () => {
            reject(new Error('Failed to read file'));
        };

        reader.readAsText(file);
    });
}

// Export GeoJSON to file
export function exportGeoJSON(geojson, originalFilename) {
    if (!geojson) {
        throw new Error('No GeoJSON data to export');
    }

    // Generate filename with timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
    const baseName = originalFilename ? originalFilename.replace(/\.(geo)?json$/i, '') : 'map';
    const filename = `${baseName}_edited_${timestamp}.geojson`;

    // Convert to JSON string
    const content = JSON.stringify(geojson, null, 2);

    // Create blob and download
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Clean up
    URL.revokeObjectURL(url);

    console.log('Exported:', filename);
}
