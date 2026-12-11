/* adapters/excel/taskpane.js — Office.js bridge for Chem Studio */
let activeDialog = null;

function setStatus(msg) {
    const el = document.getElementById('status');
    if (el) el.textContent = msg;
}

Office.onReady((info) => {
    if (info.host !== Office.HostType.Excel) {
        setStatus('Open this taskpane inside Microsoft Excel.');
    }
    document.getElementById('btn-open-editor').addEventListener('click', () => openChemDialog());
    document.getElementById('btn-edit-selected').addEventListener('click', editSelectedShape);
});

function openChemDialog() {
    const editorUrl = new URL('../../core/index.html?host=excel', window.location.href).href;
    Office.context.ui.displayDialogAsync(
        editorUrl,
        { height: 82, width: 78, displayInIframe: false },
        (asyncResult) => {
            if (asyncResult.status !== Office.AsyncResultStatus.Succeeded) {
                setStatus('Could not open Chem Studio dialog: ' + asyncResult.error.message);
                return;
            }
            activeDialog = asyncResult.value;
            setStatus('Chem Studio editor open.');
            activeDialog.addEventHandler(Office.EventType.DialogMessageReceived, async (arg) => {
                try {
                    const msg = JSON.parse(arg.message);
                    if (msg.type === 'CHEM_STUDIO_INSERT') {
                        await insertMoleculeIntoExcel(msg);
                        activeDialog.close();
                    }
                } catch (e) {
                    setStatus('Insert error: ' + e.message);
                }
            });
        }
    );
}

async function insertMoleculeIntoExcel(msg) {
    const writeMeta = document.getElementById('chk-write-meta').checked;
    await Excel.run(async (context) => {
        const sheet = context.workbook.worksheets.getActiveWorksheet();
        const range = context.workbook.getSelectedRange();
        range.load(['left', 'top', 'rowIndex', 'columnIndex']);
        await context.sync();

        if (msg.pngBase64) {
            const shape = sheet.shapes.addImage(msg.pngBase64);
            shape.left = range.left;
            shape.top = range.top;
            shape.name = 'ChemStudio_' + Date.now();
            // Store serialized chemJson in altTextDescription for future re-editing
            if (msg.chemJson) {
                shape.altTextTitle = msg.caption || 'Chem Studio Structure';
                shape.altTextDescription = 'CHEM_STUDIO_JSON:' + msg.chemJson;
            }
        }

        if (writeMeta) {
            const metaRange = sheet.getRangeByIndexes(range.rowIndex, range.columnIndex, 1, 2);
            metaRange.values = [[msg.caption || '', msg.smiles || '']];
        }

        await context.sync();
        setStatus('Inserted: ' + (msg.caption || 'Chemical Structure'));
    });
}

async function editSelectedShape() {
    await Excel.run(async (context) => {
        const sheet = context.workbook.worksheets.getActiveWorksheet();
        const shapes = sheet.shapes;
        shapes.load('items/name,items/altTextDescription');
        await context.sync();
        const match = shapes.items.find(s => (s.altTextDescription || '').startsWith('CHEM_STUDIO_JSON:'));
        if (!match) {
            setStatus('No Chem Studio structure found on this sheet.');
            return;
        }
        setStatus('Found structure (' + match.name + '). Opening editor...');
        openChemDialog();
    });
}
