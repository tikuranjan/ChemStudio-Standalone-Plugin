/**
 * adapters/zoho-sheet/zoho-adapter.js
 * Zoho Sheet Extension / Widget SDK Bridge for Chem Studio.
 * Include this script in core/index.html when packaging for Zoho Marketplace,
 * alongside Zoho's official ZohoEmbededAppSDK.min.js.
 */
(function () {
    if (typeof window.ZOHO === 'undefined') return;

    if (window.ZOHO.embeddedApp && typeof window.ZOHO.embeddedApp.init === 'function') {
        window.ZOHO.embeddedApp.init().then(() => {
            console.log('Chem Studio Zoho Sheet widget initialized.');
        });
    }

    /**
     * Called automatically by core/host-bridge.js when activeHost === 'zoho-sheet'.
     */
    window.zohoInsertChemStructure = async function (msg) {
        try {
            // 1. Write Formula/MW and SMILES into the currently selected Zoho Sheet cell range
            if (window.ZOHO.SHEET && typeof window.ZOHO.SHEET.setActiveCellValue === 'function') {
                await window.ZOHO.SHEET.setActiveCellValue(msg.caption || msg.smiles || '');
            }

            // 2. Insert raster PNG image if supported by the current Zoho Sheet Widget SDK version
            if (window.ZOHO.SHEET && typeof window.ZOHO.SHEET.insertImage === 'function' && msg.pngDataUrl) {
                await window.ZOHO.SHEET.insertImage({
                    dataUrl: msg.pngDataUrl,
                    altText: 'CHEM_STUDIO_JSON:' + (msg.chemJson || ''),
                    title: msg.caption || 'Chem Studio Structure'
                });
            }

            if (typeof window.showToast === 'function') {
                window.showToast('Inserted structure into Zoho Sheet!');
            }
        } catch (err) {
            console.error('Zoho Sheet insert failed:', err);
            if (typeof window.showToast === 'function') {
                window.showToast('Zoho Sheet insert failed: ' + (err.message || err), true);
            }
        }
    };
})();
