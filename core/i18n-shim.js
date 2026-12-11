/**
 * core/i18n-shim.js
 * Lightweight English i18n + Toast shim for standalone Chem Studio.
 * Extracted from TableLifter translations.js (221 keys).
 */
(function () {
    const EN = {
  "csLoadedKey": "Loaded {key}",
  "csLoadedRowIntoEditor": "Loaded {name} into 2D/3D Editor",
  "csSaveFailBannerText": "⚠️ Could not save to browser storage (structure exceeds quota). Export a JSON backup so your work is not lost.",
  "csSaveFailToast": "Could not save Chem Studio to browser storage — use Export JSON to back up.",
  "csSelectAtomsFirst": "Select atoms first: drag a box with the Group tool (M), or click atoms, then press Group.",
  "csSelectGroupToUngroup": "Select a group to ungroup it.",
  "csLookingUp": "Looking up \"{raw}\" on PubChem...",
  "csLoadedOffline": "Loaded {raw} (offline library)",
  "csCouldNotResolve": "Could not resolve \"{raw}\" offline or via PubChem",
  "csPubchemConfirm": "\"{raw}\" was not found in the offline library.\n\nSend \"{raw}\" to PubChem (external service) to look up its structure?",
  "csPubchemDeclined": "PubChem lookup cancelled.",
  "csImageNotImage": "Please select an image file (PNG, JPG, WebP, SVG).",
  "csTraceTooLarge": "Trace image is too large (10 MB limit).",
  "csTraceLoaded": "Trace overlay loaded — adjust opacity/scale and draw over it.",
  "csTraceReadError": "Could not read the trace image file.",
  "csTraceCleared": "Trace overlay cleared.",
  "csNotLinked": "Not linked to a cell",
  "csAddRowsQuestion": "Add {n} row(s) down to {cell} to place these structures?",
  "csNeedsColumn": "Target column for {cell} is past the table's last column.",
  "csOverwriteMore": "...and {n} more cell(s).",
  "csOverwriteQuestion": "{n} target cell(s) already have content. Overwrite them?",
  "csPastEnd": "Cell {cell} is past the end of the table.",
  "csRowLimit": "Cannot add more than {max} rows at once.",
  "csStructureLabel": "Structure",
  "csLeftGridCellUnchanged": "Left edited grid cell unchanged: {cells}",
  "csExportedFile": "Exported {name}",
  "csColorApplied": "Applied color to structure",
  "csColorResetAuto": "Reset colors to Auto (CPK)",
  "csImportedFile": "Imported {name}",
  "csImportedMolfile": "Imported Molfile: {name}",
  "csSyncOnToast": "Sync on: edits go to the Main Grid cell as you draw.",
  "csSyncOffToast": "Sync off: edits stay in Chem Studio until you press Update Cell.",
  "csSmilesCopied": "SMILES copied: {smi}",
  "csCanvasEmpty": "Canvas is empty",
  "csSelectedAtomsHint": "Selected {n} atom(s) — drag to move or use Rotate / Flip / Color / Remove",
  "csSelectedAtomIndex": "Selected atom {idx} of {total}: {el}",
  "csLoadedReaction": "Loaded reaction: {title}",
  "csAddedToPropTable": "Added {name} to table",
  "csLoadedPubchem": "Loaded \"{raw}\" from PubChem",
  "csPredictedName": "Structure → Name: {name}",
  "clearBtn": "Clear",
  "ui_7f1e6624d7": "Draw a molecule in the 2D Editor to predict NMR peaks.",
  "ui_83154976ac": "Add compounds or import .SDF to plot SAR data.",
  "ui_7272d07b09": "No entries yet. Click <strong>+ Add Current</strong>, <strong>📥 Import .SDF</strong>, or <strong>🧪 Sample SAR</strong>.",
  "ui_f4a3041bb1": "No compounds match current SAR filters.",
  "ui_9c2c5ec068": "Cancel (Esc)",
  "ui_5dacc5535a": "🧪 Scroll to the cell you want and click it to place the structure. Or type a cell such as B2 in the Cell box and press Enter. Esc cancels.",
  "ui_7a6075458c": "Click any atom, bond, ring fill, or annotation to remove it immediately",
  "ui_a5742851f0": "Eraser",
  "ui_64e0f1a62b": "Drag a box around a repeating unit to add [ ... ]n brackets",
  "ui_dcbb853a20": "Polymer / Repeat Bracket",
  "ui_6a12c26bd0": "Drag from electron source (bond/lone pair) to target atom",
  "ui_f649012e1f": "Curved Electron Arrow (↷)",
  "ui_75c2d04501": "Click any atom in a ring to shade it with the active color",
  "ui_304c4fcb9c": "Ring Fill Shading",
  "ui_a31a7406b5": "Click any atom to toggle an unpaired radical electron",
  "ui_579f5d6922": "Radical (•)",
  "ui_8b5fb2a194": "Click any atom to add -1 formal charge (adjusts implicit H)",
  "ui_ba3608fb5d": "Formal - Charge",
  "ui_9748c9cf64": "Click any atom to add +1 formal charge (adjusts implicit H)",
  "ui_ad512ed0c5": "Formal + Charge",
  "ui_4e1669b94d": "Click canvas to place a 3D chair conformer",
  "ui_c0ddd20835": "Cyclohexane Chair",
  "ui_b2ece11f9a": "Drag a selection box around atoms to move, rotate, flip, recolor, or delete the whole group",
  "ui_015e612971": "Group Select",
  "ui_0cb2d33782": "Click canvas to add reagent, solvent, or catalyst text",
  "ui_2d9ff451df": "Text / Reagent Label",
  "ui_0727834b62": "Click canvas between reactants or products to place +",
  "ui_81cc7fbef8": "Plus Sign (+)",
  "ui_b880a1cfe2": "Click and drag to place reversible arrow",
  "ui_ad19934833": "Click and drag from reactant to product",
  "ui_c97884bd7c": "Reaction Arrow (→)",
  "ui_9c3fb3218e": "Click canvas to place 3-membered ring",
  "ui_484bea45ff": "Cyclopropane",
  "ui_49a4354022": "Click canvas to place 4-membered ring",
  "ui_732cd93097": "Cyclobutane",
  "ui_f266119c51": "Click canvas to place 5-membered ring or click an atom to attach/fuse",
  "ui_bec45fa834": "Cyclopentane",
  "ui_25f17875fa": "Click canvas to place 6-membered ring or click an atom to attach/fuse",
  "ui_2b8ece810b": "Cyclohexane",
  "ui_cb39d0e5cd": "Click canvas to place Benzene or click an existing atom to attach/fuse ring",
  "ui_3f0f29bd74": "Benzene Ring",
  "ui_ec264ebace": "Click and drag across the canvas to draw a multi-carbon zig-zag chain",
  "ui_128164854f": "Carbon Chain",
  "ui_3d3037f984": "Click or drag from donor atom to acceptor atom",
  "ui_5f28f0b5c9": "Coordinate / Dative Bond",
  "ui_59c899da97": "Click an atom or bond to add unspecified stereochemistry",
  "ui_be4f130829": "Wavy Bond",
  "ui_2566de0822": "Click an atom or bond to draw a thick foreground/perspective bond",
  "ui_1070e3934c": "Bold Bond",
  "ui_037e48b442": "Click an atom or bond to add stereochemical down-hash",
  "ui_15c2409814": "Hashed Bond (┄)",
  "ui_ecab45c2eb": "Click an atom or bond to add stereochemical up-wedge",
  "ui_05b84c444e": "Wedged Bond (▲)",
  "ui_52cbc54bba": "Click an atom to sprout triple bond or click any bond to set triple",
  "ui_d2fa30b86b": "Triple Bond",
  "ui_add1ed2b35": "Click an atom to sprout double bond or click any bond to set double",
  "ui_e2f54be24e": "Double Bond",
  "ui_c6e650f25b": "Click canvas to place atom, click atom to sprout 120° bond, click bond to cycle order",
  "ui_0575a09886": "Click or drag any atom, bond, or label to move; use ↺/↻ to rotate; press Delete/Backspace or ✕ Remove to delete",
  "ui_e8f8ce8263": "Select / Move",
  "msg_5bbe376e4e": "0 Monomers · MW: 0.00 Da",
  "msg_eea3f90057": "Place this chemical structure inside the active Main Grid cell (double-click cell to edit)",
  "msg_29d83459bf": "📌 Place in Cell",
  "msg_c0958ec6d5": "Save changes back to the selected chemical structure on Main Grid",
  "msg_f4f2bfe86e": "💾 Update on Grid",
  "msg_23f127fe9d": "Save changes back into the Main Grid cell",
  "msg_209ecfbd2e": "💾 Update Cell",
  "msg_25656aee8a": "Copied HELM notation",
  "msg_9ff03868a7": "Draw or load a structure first",
  "msg_faf651f118": "Enter a chemical name first (e.g. Aspirin, Phenol, Ibuprofen)",
  "msg_73d440cc6f": "Loaded 7 sample compounds into SAR table & scatter plot",
  "msg_bde5559508": "No molecule records found in SDfile",
  "msg_57c5024397": "Draw or load a molecule first",
  "msg_52269fdebf": "Could not parse SMILES string",
  "msg_6f9736e69d": "Generated structure from SMILES",
  "msg_ac24914fa1": "Enter a SMILES string first (e.g. c1ccccc1O or CC(=O)O)",
  "msg_ebc856edd6": "3D view reset",
  "msg_8e9b3c7114": "2D structure synced to 3D molecular model",
  "msg_d97151a750": "2D structure normalized and centered",
  "msg_cc8ec02c09": "Select an atom, bond, or label first (or use Erase tool)",
  "msg_06fdbeee46": "Editing grid chemical structure — click \"Update on Grid\" when done",
  "msg_c3f78943f2": "Editing cell structure — click \"Update Cell\" when done",
  "msg_27cc051419": "Draw or load a chemical structure first",
  "msg_68aa311273": "Cancelled cell placement",
  "msg_f26a6ccc1f": "Could not parse file. Please select a V2000 .mol or Chem JSON file.",
  "msg_e9dea1fa56": "Click an atom belonging to a closed ring to shade it",
  "msg_1046f1d77c": "Could not access clipboard",
  "msg_ea85873224": "Copied 2D SVG markup to clipboard",
  "ui_33060dd667": "Structure Property Data Table and SAR Explorer",
  "ui_94e2b711c5": "Scatter plot Y axis",
  "ui_a208d22d94": "Scatter plot X axis",
  "ui_1f0a3b8dfb": "SAR Property Filters",
  "ui_352c862a48": "Reset all SAR filters",
  "ui_f02f7eee2e": "Reactions Gallery",
  "ui_05585a327a": "Predicted NMR Spectrum",
  "ui_eea3f90057": "Place this chemical structure inside the active Main Grid cell (double-click cell to edit)",
  "ui_2a8ab5c6a8": "Monomer Quick-Add Palette",
  "ui_3a68218f36": "Molecules Gallery",
  "ui_a833b237f5": "Load sample SAR dataset into table",
  "ui_3bce3cf37d": "Interactive SAR Scatter Plot. Click any point to highlight or load compound into editor.",
  "ui_2ed4b0baae": "Interactive SAR Scatter Plot",
  "ui_a9ac671e75": "Import multi-compound SDfile (.sdf / .mol) into table",
  "ui_5a8c3ac16b": "HELM Notation Input",
  "ui_3bc627130b": "HELM Biopolymer Sequence Diagram",
  "ui_e747cf1d77": "Formula / SMILES...",
  "ui_fb4e882f37": "Equilibrium Arrow (⇌)",
  "ui_94a5c41578": "Chem Studio Workspace Mode",
  "ui_56903ecfc2": "Biopolymer Type",
  "ui_1ed3de102c": "Biopolymer Presets",
  "ui_041cbc4689": "🧬 Biopolymers (HELM)",
  "ui_a2d09e0325": "🔄 Predict from 2D",
  "ui_ea1d6e4377": "📐 Export SVG",
  "ui_52be33f6a5": "📋 Copy HELM",
  "ui_eb17c6a9ba": "📊 ¹H / ¹³C NMR",
  "ui_7dbff49414": "⚡ Render HELM",
  "ui_733082adcb": "Structure & Property Table (SAR Explorer)",
  "ui_ceb75da765": "Single Bond",
  "ui_03a1a1ac57": "Shift δ (ppm)",
  "ui_6b7e645ef3": "Search:",
  "ui_8c91cf3de7": "SAR Scatter Plot",
  "ui_16d1d6a2b0": "Reactions",
  "ui_820887754e": "RGD Peptide Motif",
  "ui_2abf9592ab": "Peak #",
  "ui_05862e2b5f": "Nucleus",
  "ui_3a9a991a3b": "Multiplicity",
  "ui_55efb379a4": "Molecules, Reactions & Data Table",
  "ui_e62053fd29": "Molecules",
  "ui_b9c208e5b1": "Integration / Count",
  "ui_85acd7d637": "HELM Biopolymer & Sequence Builder",
  "ui_5755f9ac0a": "Export CSV",
  "ui_74865f5b77": "Exact Mass",
  "ui_52895bd0e1": "Estimated ¹H & ¹³C NMR Spectrum Predictor",
  "ui_dc0e7fff48": "Environment / Assignment",
  "ui_97c89a4d66": "Action",
  "ui_530d14a69b": "2D / 3D Editor",
  "ui_1da14a428a": "+ Add Current",
  "cs_loadBtn": "⬇ Load",
  "cs_clearBtn": "🗑 Clear",
  "catStructure": "Structure",
  "csStructures": "Structures",
  "csStructuresTip": "Select individual structures on the canvas to place in the Main Grid (if none selected, all structures are placed)",
  "csSelectStructuresTitle": "Select Structures to Place",
  "csSelectAll": "Select All",
  "csClearSel": "Clear",
  "csStructuresEmpty": "Draw or load structures on the canvas to select and place them.",
  "csPlaceSelected": "Place Selected ({n})",
  "csPlaceSelectedTip": "Place {n} selected structure(s) into the Main Grid and remove them from Chem Studio",
  "csMultiPlaceBanner": "🧪 Click a starting cell on the grid to place {n} structures (down the column). Esc cancels.",
  "csPlacedSummary": "Placed {n} structure(s) in {cells}",
  "csUnplacedKept": " ({n} unplaced kept in Chem Studio)",
  "csUpdatedCell": "Updated chemical structure in cell",
  "csPlacedCell": "Placed structure in cell {cell} (double-click cell to edit)",
  "allBtn": "Apply All",
  "auto": "Auto",
  "ballStick": "Ball & Stick",
  "copySmiles": "Copy",
  "copySvg": "📋 Copy SVG",
  "fromSmiles": "From SMILES",
  "importBtn": "📥 Import",
  "loadBtn": "Load",
  "model3dHeader": "3D Molecular Model (Drag to rotate · Scroll to zoom · Auto-syncs with 2D edits)",
  "palBenzene": "Benzene",
  "palBracket": "Bracket",
  "palChain": "Chain",
  "palChair": "Chair",
  "palDouble": "Double",
  "palEquil": "Equil",
  "palErase": "Erase",
  "palFill": "Fill",
  "palGroup": "Group",
  "palHash": "Hash",
  "palLabel": "Label",
  "palPlus": "Plus",
  "palRadical": "Radical",
  "palSelect": "Select",
  "palSingle": "Single",
  "palTriple": "Triple",
  "palWedge": "Wedge",
  "spaceFill": "Space-Filling",
  "wireframe": "Wireframe"
};

    window.TRANSLATIONS = { en: EN };

    window.escapeHtml = function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    };

    window.colIdxToLetters = function colIdxToLetters(idx) {
        let n = Number(idx);
        if (!Number.isFinite(n) || n < 0) return 'A';
        let out = '';
        n = Math.floor(n);
        while (n >= 0) {
            out = String.fromCharCode(65 + (n % 26)) + out;
            n = Math.floor(n / 26) - 1;
        }
        return out;
    };


    window.t = function t(key, params) {
        let s = (EN[key] !== undefined) ? EN[key] : key;
        if (params) {
            s = s.replace(/\{(\w+)\}/g, (m, k) =>
                (params[k] !== undefined && params[k] !== null) ? String(params[k]) : m
            );
        }
        return s;
    };

    window.tLabel = function tLabel(key) {
        return window.t(key).replace(/^[^\p{L}\p{N}]+/u, '').replace(/[:：]\s*$/, '').trim();
    };

    window.currentUiLang = function () { return 'en'; };

    window.applyI18n = function applyI18n(root) {
        const scope = root || document;
        scope.querySelectorAll('[data-i18n]').forEach(el => {
            const k = el.getAttribute('data-i18n');
            if (EN[k]) el.textContent = EN[k];
        });
        scope.querySelectorAll('[data-i18n-title]').forEach(el => {
            const k = el.getAttribute('data-i18n-title');
            if (EN[k]) el.setAttribute('title', EN[k]);
        });
        scope.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
            const k = el.getAttribute('data-i18n-placeholder');
            if (EN[k]) el.setAttribute('placeholder', EN[k]);
        });
        scope.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
            const k = el.getAttribute('data-i18n-aria-label');
            if (EN[k]) el.setAttribute('aria-label', EN[k]);
        });
    };

    let toastTimer = null;
    window.showToast = function showToast(msg, isError) {
        let el = document.getElementById('cs-standalone-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'cs-standalone-toast';
            el.className = 'cs-standalone-toast';
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
            document.body.appendChild(el);
        }
        el.textContent = String(msg || '');
        el.classList.toggle('is-error', !!isError);
        el.classList.add('is-visible');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('is-visible'), 3200);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => window.applyI18n(document));
    } else {
        window.applyI18n(document);
    }
})();
