/**
 * analytics/chem-studio.js
 * ChemDraw-style 2D Chemical Structure Editor & 3D VSEPR Molecular Modeler.
 */
(function () {
    if (typeof document === 'undefined') return;

    const ATOM_MASS = {
        H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999,
        F: 18.998, Ne: 20.180, Na: 22.990, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06,
        Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078, Ti: 47.867, Cr: 51.996, Mn: 54.938, Fe: 55.845,
        Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, As: 74.922, Se: 78.971, Br: 79.904, Ag: 107.868,
        Sn: 118.710, I: 126.904, Ba: 137.327, Pt: 195.084, Au: 196.967, Hg: 200.592, Pb: 207.2
    };
    const EXACT_MASS = {
        H: 1.007825032, He: 4.002603254, Li: 7.016003437, Be: 9.012183065, B: 11.00930536, C: 12.00000000,
        N: 14.003074004, O: 15.994914619, F: 18.998403163, Ne: 19.992440176, Na: 22.989769282, Mg: 23.985041697,
        Al: 26.98153853, Si: 27.976926535, P: 30.973761998, S: 31.972071174, Cl: 34.968852682, Ar: 39.962383124,
        K: 38.963706486, Ca: 39.962590863, Ti: 47.94794198, Cr: 51.94050623, Mn: 54.93804391, Fe: 55.93493633,
        Co: 58.93319429, Ni: 57.93534241, Cu: 62.92959772, Zn: 63.92914201, As: 74.92159457, Se: 79.9165218,
        Br: 78.9183376, Ag: 106.9050916, Sn: 119.9022016, I: 126.9044719, Ba: 137.9052470, Pt: 194.9647917,
        Au: 196.9665687, Hg: 201.9706434, Pb: 207.9766525
    };
    const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
    const SAFE_CSS_COLOR_RE = /^[a-z]{3,24}$/i;
    // Half-up rounding for display: 55.845 must read 55.85 (plain toFixed reads 55.84 because of binary float error).
    function roundHalfUp(x, digits) {
        const f = Math.pow(10, digits);
        return (Math.round((x + 1e-9) * f) / f).toFixed(digits);
    }
    function safeSvgColor(val, fallback) {
        if (typeof val !== 'string') return fallback;
        const s = val.trim();
        if (SAFE_HEX_COLOR_RE.test(s) || SAFE_CSS_COLOR_RE.test(s)) return s;
        return fallback;
    }
    function minVal(arr, getter) {
        let m = Infinity;
        for (let i = 0; i < arr.length; i++) {
            const v = getter ? getter(arr[i]) : arr[i];
            if (v < m) m = v;
        }
        return m;
    }
    function maxVal(arr, getter) {
        let m = -Infinity;
        for (let i = 0; i < arr.length; i++) {
            const v = getter ? getter(arr[i]) : arr[i];
            if (v > m) m = v;
        }
        return m;
    }
    const VALENCE = { C: 4, H: 1, N: 3, O: 2, S: 2, P: 3, F: 1, Cl: 1, Br: 1, I: 1 };
    // symbols the SMILES reader accepts (the ones with valence rules, plus common ones without them)
    const KNOWN_SMILES_ELEMENTS = new Set([...Object.keys(VALENCE), 'B', 'Si', 'Se', 'Na', 'Li', 'Mg', 'Al', 'Fe', 'Cu', 'Zn', 'K', 'Ca', 'Ba']);
    const ATOM_COLOR = {
        C: '#1e293b', H: '#64748b', N: '#2563eb', O: '#dc2626',
        S: '#ca8a04', P: '#ea580c', F: '#16a34a', Cl: '#15803d', Br: '#991b1b', I: '#6b21a8'
    };
    const ATOM_COLOR_DARK = {
        C: '#e2e8f0', H: '#cbd5e1', N: '#60a5fa', O: '#f87171',
        S: '#facc15', P: '#fb923c', F: '#4ade80', Cl: '#4ade80', Br: '#fb7185', I: '#c084fc'
    };
    const ATOM_RADIUS_3D = { C: 15, H: 10, N: 14, O: 13, S: 18, P: 18, F: 12, Cl: 16, Br: 19, I: 21 };

    const BOND_LEN = 48;
    let activeTool = 'bond';
    let activeElement = 'C';
    let activeGroup = null;
    let activeColor = null; // null = Auto CPK / default ink
    let editingGridShapeId = null;
    let editingCellCoord = null;

    let atoms = [];
    let bonds = [];
    let annotations = [];
    let ringFills = [];
    let selectedAtomIds = new Set();
    let groups = [];                 // { id, name }; atoms carry groupId
    let suppressGroupOverlay = false;
    let traceImageUrl = null;
    let traceOpacity = 0.4;
    let traceScale = 1.0;
    let suppressTraceOverlay = false;

    // ===== Chem Studio <-> Main Grid cell sync =====
    const CELL_SYNC_KEY = 'chem_cell_sync';
    let chemCellSyncEnabled = (() => { try { return localStorage.getItem(CELL_SYNC_KEY) !== 'off'; } catch (e) { return true; } })();
    let lastSyncedCellKey = null;      // state last written to the open cell
    let pendingPlacementItems = null;  // array of { structure, payload } waiting for grid cell pick
    const selectedPlacementStructureKeys = new Set(); // checked structures for selective placement
    // Tabs: the free canvas plus one tab per grid cell opened for editing. Each tab keeps its own structures and history.
    let chemTabs = [{ id: 'canvas', kind: 'canvas', title: 'Canvas', state: null }];
    let activeChemTabId = 'canvas';

    let undoHistory = [];
    let redoHistory = [];

    let dragState = null;
    let hoverAtomId = null;
    let hoverBondId = null;
    let hoverAnnId = null;
    let selectedAtomId = null;
    let selectedBondId = null;
    let selectedAnnId = null;

    let rotX = 0.12;
    let rotY = 0.18;
    let zoom3D = 1.0;
    let drag3D = null;
    let model3DStyle = 'ballstick';

    const TOOL_HINTS = {
        get select() { return 'Mode: <strong>' + t('ui_e8f8ce8263') + '</strong> — ' + t('ui_0575a09886'); },
        get bond() { return 'Mode: <strong>' + t('ui_ceb75da765') + '</strong> — ' + t('ui_c6e650f25b'); },
        get double() { return 'Mode: <strong>' + t('ui_e2f54be24e') + '</strong> — ' + t('ui_add1ed2b35'); },
        get triple() { return 'Mode: <strong>' + t('ui_d2fa30b86b') + '</strong> — ' + t('ui_52cbc54bba'); },
        get wedge() { return 'Mode: <strong>' + t('ui_05b84c444e') + '</strong> — ' + t('ui_ecab45c2eb'); },
        get hash() { return 'Mode: <strong>' + t('ui_15c2409814') + '</strong> — ' + t('ui_037e48b442'); },
        get bold() { return 'Mode: <strong>' + t('ui_1070e3934c') + '</strong> — ' + t('ui_2566de0822'); },
        get wavy() { return 'Mode: <strong>' + t('ui_be4f130829') + '</strong> — ' + t('ui_59c899da97'); },
        get dative() { return 'Mode: <strong>' + t('ui_5f28f0b5c9') + '</strong> — ' + t('ui_3d3037f984'); },
        get chain() { return 'Mode: <strong>' + t('ui_128164854f') + '</strong> — ' + t('ui_ec264ebace'); },
        get benzene() { return 'Mode: <strong>' + t('ui_3f0f29bd74') + '</strong> — ' + t('ui_cb39d0e5cd'); },
        get ring6() { return 'Mode: <strong>' + t('ui_2b8ece810b') + '</strong> — ' + t('ui_25f17875fa'); },
        get ring5() { return 'Mode: <strong>' + t('ui_bec45fa834') + '</strong> — ' + t('ui_f266119c51'); },
        get ring4() { return 'Mode: <strong>' + t('ui_732cd93097') + '</strong> — ' + t('ui_49a4354022'); },
        get ring3() { return 'Mode: <strong>' + t('ui_484bea45ff') + '</strong> — ' + t('ui_9c3fb3218e'); },
        get rxn_arrow() { return 'Mode: <strong>' + t('ui_c97884bd7c') + '</strong> — ' + t('ui_ad19934833'); },
        get eq_arrow() { return 'Mode: <strong>' + t('ui_fb4e882f37') + '</strong> — ' + t('ui_b880a1cfe2'); },
        get plus() { return 'Mode: <strong>' + t('ui_81cc7fbef8') + '</strong> — ' + t('ui_0727834b62'); },
        get text() { return 'Mode: <strong>' + t('ui_2d9ff451df') + '</strong> — ' + t('ui_0cb2d33782'); },
        get lasso() { return 'Mode: <strong>' + t('ui_015e612971') + '</strong> — ' + t('ui_b2ece11f9a'); },
        get chair() { return 'Mode: <strong>' + t('ui_c0ddd20835') + '</strong> — ' + t('ui_4e1669b94d'); },
        get charge_plus() { return 'Mode: <strong>' + t('ui_ad512ed0c5') + '</strong> — ' + t('ui_9748c9cf64'); },
        get charge_minus() { return 'Mode: <strong>' + t('ui_ba3608fb5d') + '</strong> — ' + t('ui_8b5fb2a194'); },
        get radical() { return 'Mode: <strong>' + t('ui_579f5d6922') + '</strong> — ' + t('ui_a31a7406b5'); },
        get ring_fill() { return 'Mode: <strong>' + t('ui_304c4fcb9c') + '</strong> — ' + t('ui_75c2d04501'); },
        get curve_arrow() { return 'Mode: <strong>' + t('ui_f649012e1f') + '</strong> — ' + t('ui_6a12c26bd0'); },
        get bracket() { return 'Mode: <strong>' + t('ui_dcbb853a20') + '</strong> — ' + t('ui_64e0f1a62b'); },
        get erase() { return 'Mode: <strong>' + t('ui_a5742851f0') + '</strong> — ' + t('ui_7a6075458c'); }
    };

    function uid(prefix) {
        return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    }

    function esc(v) {
        return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function clearSelection() {
        selectedAtomId = null;
        selectedBondId = null;
        selectedAnnId = null;
        selectedAtomIds.clear();
    }

    function reset3DView() {
        rotX = 0.12;
        rotY = 0.18;
        zoom3D = 1.0;
    }

    function computeClean3DZ() {
        // Keep sp2 / sp (double/triple-bonded) atoms planar (z = 0)
        // and apply a gentle alternating pucker (±8) to saturated sp3 atoms
        const planarIds = new Set();
        bonds.forEach(b => {
            if ((Number(b.order) || 1) >= 2) {
                planarIds.add(b.a1);
                planarIds.add(b.a2);
            }
        });
        atoms.forEach((a, idx) => {
            if (planarIds.has(a.id)) {
                a.z = 0;
            } else {
                a.z = (idx % 2 === 0 ? 8 : -8);
            }
        });
    }

    function cloneCellStyle(st) {
        if (!st || typeof st !== 'object') return null;
        try { return JSON.parse(JSON.stringify(st)); } catch (e) { return { ...st }; }
    }

    function pushUndo(cellEdits = null) {
        const entry = { atoms, bonds, annotations, ringFills, groups };
        if (Array.isArray(cellEdits) && cellEdits.length) entry.cellEdits = cellEdits;
        undoHistory.push(JSON.stringify(entry));
        if (undoHistory.length > 50) undoHistory.shift();
        redoHistory = [];
    }

    function applyCellEdits(cellEdits, direction) {
        if (!Array.isArray(cellEdits) || !cellEdits.length) return;
        if (typeof rawRowsData === 'undefined' || !Array.isArray(rawRowsData)) return;
        const skipped = [];
        let changed = false;
        cellEdits.forEach(ed => {
            const { r, c } = ed;
            if (!rawRowsData[r]) return;
            if (direction === 'undo') {
                const curVal = rawRowsData[r][c];
                const curImg = (typeof rawStylesData !== 'undefined' && rawStylesData[r] && rawStylesData[r][c]) ? rawStylesData[r][c].chemImage : undefined;
                const expImg = ed.afterStyle ? ed.afterStyle.chemImage : undefined;
                if (curVal !== ed.afterVal || curImg !== expImg) {
                    skipped.push(`${colIdxToLetters(c)}${r + 1}`);
                    return;
                }
                rawRowsData[r][c] = ed.beforeVal;
                if (typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData) && rawStylesData[r]) {
                    rawStylesData[r][c] = ed.beforeStyle ? cloneCellStyle(ed.beforeStyle) : undefined;
                }
                changed = true;
            } else {
                rawRowsData[r][c] = ed.afterVal;
                if (typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData)) {
                    while (rawStylesData.length <= r) rawStylesData.push([]);
                    if (!Array.isArray(rawStylesData[r])) rawStylesData[r] = [];
                    rawStylesData[r][c] = ed.afterStyle ? cloneCellStyle(ed.afterStyle) : undefined;
                }
                changed = true;
            }
        });
        if (changed) {
            if (typeof parsedSheets !== 'undefined' && typeof activeSheetIndex !== 'undefined' && parsedSheets[activeSheetIndex]) {
                parsedSheets[activeSheetIndex].rawRowsData = rawRowsData;
                if (typeof rawStylesData !== 'undefined') parsedSheets[activeSheetIndex].rawStylesData = rawStylesData;
            }
            if (typeof renderTable === 'function') renderTable();
            if (typeof saveWorkspaceToDisk === 'function') saveWorkspaceToDisk();
        }
        if (skipped.length && typeof showToast === 'function') {
            showToast(t('csLeftGridCellUnchanged', { cells: skipped.join(', ') }));
        }
    }

    function undoChem() {
        if (!undoHistory.length) return;
        const snap = JSON.parse(undoHistory.pop());
        const redoEntry = { atoms, bonds, annotations, ringFills, groups };
        if (Array.isArray(snap.cellEdits) && snap.cellEdits.length) redoEntry.cellEdits = snap.cellEdits;
        redoHistory.push(JSON.stringify(redoEntry));
        atoms = snap.atoms || [];
        bonds = snap.bonds || [];
        annotations = snap.annotations || [];
        ringFills = snap.ringFills || [];
        groups = snap.groups || [];
        if (Array.isArray(snap.cellEdits) && snap.cellEdits.length) {
            applyCellEdits(snap.cellEdits, 'undo');
        }
        clearSelection();
        refreshAll();
    }

    function redoChem() {
        if (!redoHistory.length) return;
        const snap = JSON.parse(redoHistory.pop());
        const undoEntry = { atoms, bonds, annotations, ringFills, groups };
        if (Array.isArray(snap.cellEdits) && snap.cellEdits.length) undoEntry.cellEdits = snap.cellEdits;
        undoHistory.push(JSON.stringify(undoEntry));
        atoms = snap.atoms || [];
        bonds = snap.bonds || [];
        annotations = snap.annotations || [];
        ringFills = snap.ringFills || [];
        groups = snap.groups || [];
        if (Array.isArray(snap.cellEdits) && snap.cellEdits.length) {
            applyCellEdits(snap.cellEdits, 'redo');
        }
        clearSelection();
        refreshAll();
    }

    let liveCellSyncTimer = null;
    let suppressLiveCellSync = false;

    function cellStateKey() {
        return JSON.stringify({ atoms, bonds, annotations, ringFills, groups });
    }

    function cellRefLabel(coord) {
        return coord ? `${colIdxToLetters(coord.c)}${coord.r + 1}` : '';
    }

    // The whole canvas as cell data: image, caption, and the chemData that reopens it.
    function buildWholeCanvasPayload() {
        const chemImage = buildCroppedSvgDataUrl();
        const chemPngDataUrl = buildChemRasterDataUrl();
        const { formula, mw } = computeFormulaAndMass();
        const caption = formula && formula !== 'Empty' ? `${formula} (MW ${mw})` : 'Chemical Structure';
        const chemData = {
            atoms: atoms.map(a => ({ ...a })),
            bonds: bonds.map(b => ({ ...b })),
            annotations: annotations.map(n => ({ ...n })),
            ringFills: ringFills.map(rf => ({ atomIds: [...(rf.atomIds || [])], color: rf.color })),
            groups: groups.map(g => ({ ...g })),
            activeColor,
            chemPngDataUrl
        };
        return { chemImage, caption, chemData };
    }

    // Writes the canvas into the cell's data and image. Returns false if there is nothing to draw.
    function writeCellFromCanvas(r, c) {
        const payload = buildWholeCanvasPayload();
        if (!payload.chemImage) return false;
        if (typeof rawRowsData !== 'undefined' && Array.isArray(rawRowsData) && rawRowsData[r]) {
            rawRowsData[r][c] = payload.caption;
        }
        if (typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData)) {
            while (rawStylesData.length <= r) rawStylesData.push([]);
            if (!Array.isArray(rawStylesData[r])) rawStylesData[r] = [];
            const prevStyle = (rawStylesData[r][c] && typeof rawStylesData[r][c] === 'object') ? rawStylesData[r][c] : {};
            rawStylesData[r][c] = { ...prevStyle, chemImage: payload.chemImage, chemData: payload.chemData };
        }
        if (typeof parsedSheets !== 'undefined' && typeof activeSheetIndex !== 'undefined' && parsedSheets[activeSheetIndex]) {
            parsedSheets[activeSheetIndex].rawRowsData = rawRowsData;
            if (typeof rawStylesData !== 'undefined') parsedSheets[activeSheetIndex].rawStylesData = rawStylesData;
        }
        return true;
    }

    // Pushes the open cell to the grid. Called after every edit; skipped while sync is off
    // unless forced (Update Cell or a confirmed update when leaving).
    function syncEditingCellLive(immediate = false, force = false) {
        if (!editingCellCoord || suppressLiveCellSync) return;
        const doSync = () => {
            liveCellSyncTimer = null;
            if (!editingCellCoord || suppressLiveCellSync) return;
            if (!force && !chemCellSyncEnabled) { updateCellSyncUI(); return; }
            const key = cellStateKey();
            if (!force && key === lastSyncedCellKey) return;
            const { r, c } = editingCellCoord;
            if (!writeCellFromCanvas(r, c)) return;
            lastSyncedCellKey = key;
            if (typeof renderTable === 'function') renderTable();   // the grid shows the change now
            updateCellSyncUI();
        };
        if (immediate) {
            if (liveCellSyncTimer) { clearTimeout(liveCellSyncTimer); liveCellSyncTimer = null; }
            doSync();
            if (typeof saveWorkspaceToDisk === 'function') saveWorkspaceToDisk();
        } else {
            if (liveCellSyncTimer) clearTimeout(liveCellSyncTimer);
            liveCellSyncTimer = setTimeout(doSync, 300);
        }
    }

    // The Sync toggle and the status line in the Main Grid group.
    function updateCellSyncUI() {
        const btn = document.getElementById('btn-chem-sync');
        if (btn) {
            btn.setAttribute('aria-pressed', String(chemCellSyncEnabled));
            btn.textContent = chemCellSyncEnabled ? 'Sync: On' : 'Sync: Off';
            btn.title = chemCellSyncEnabled
                ? 'Edits go to the Main Grid cell as you draw. Click to turn sync off.'
                : 'Edits stay in Chem Studio until you press Update Cell. Click to turn sync on.';
        }
        const status = document.getElementById('cs-cell-status');
        if (!status) return;
        if (!editingCellCoord) {
            status.textContent = t('csNotLinked');
            status.className = 'cs-cell-status';
            return;
        }
        const pending = cellStateKey() !== lastSyncedCellKey;
        if (chemCellSyncEnabled) {
            status.textContent = `Editing ${cellRefLabel(editingCellCoord)} · synced`;
            status.className = 'cs-cell-status is-synced';
        } else if (pending) {
            status.textContent = `Editing ${cellRefLabel(editingCellCoord)} · changes not synced`;
            status.className = 'cs-cell-status is-pending';
        } else {
            status.textContent = `Editing ${cellRefLabel(editingCellCoord)} · in sync`;
            status.className = 'cs-cell-status is-synced';
        }
    }

    // ===== Tabs =====
    function emptyChemState() {
        return { atoms: [], bonds: [], annotations: [], ringFills: [], groups: [], activeColor: null, undo: [], redo: [] };
    }
    function cloneJson(x) { return JSON.parse(JSON.stringify(x)); }
    function captureChemState() {
        return {
            atoms: cloneJson(atoms), bonds: cloneJson(bonds), annotations: cloneJson(annotations),
            ringFills: cloneJson(ringFills), groups: cloneJson(groups), activeColor,
            undo: undoHistory.slice(), redo: redoHistory.slice()
        };
    }
    function stripHistory(s) { return { ...s, undo: [], redo: [] }; }
    function keyOfState(s) {
        return JSON.stringify({ atoms: s.atoms, bonds: s.bonds, annotations: s.annotations, ringFills: s.ringFills, groups: s.groups });
    }
    function stateFromCellData(d) {
        return {
            atoms: cloneJson(d.atoms || []), bonds: cloneJson(d.bonds || []), annotations: cloneJson(d.annotations || []),
            ringFills: cloneJson(d.ringFills || []), groups: cloneJson(d.groups || []), activeColor: d.activeColor || null,
            undo: [], redo: []
        };
    }
    function applyChemState(s) {
        suppressLiveCellSync = true;
        atoms = s.atoms || [];
        bonds = s.bonds || [];
        annotations = s.annotations || [];
        ringFills = s.ringFills || [];
        groups = s.groups || [];
        undoHistory = s.undo || [];
        redoHistory = s.redo || [];
        setActiveColor(s.activeColor || 'auto', false);
        clearSelection();
        suppressLiveCellSync = false;
    }
    function tabIsDirty(tab) {
        if (tab.kind !== 'cell') return false;
        return tab.id === activeChemTabId
            ? cellStateKey() !== lastSyncedCellKey
            : keyOfState(tab.state || emptyChemState()) !== tab.lastSyncedKey;
    }

    // Moves the workspace to another tab. The tab being left keeps its structures and history.
    function switchChemTab(id) {
        const to = chemTabs.find(t => t.id === id);
        if (!to) return;
        const from = chemTabs.find(t => t.id === activeChemTabId);
        if (from && from.id === to.id) return;
        if (liveCellSyncTimer) { clearTimeout(liveCellSyncTimer); liveCellSyncTimer = null; }
        if (from && from.kind === 'cell' && chemCellSyncEnabled) syncEditingCellLive(true);   // pending edits reach the grid first
        if (from) {
            from.state = captureChemState();
            from.lastSyncedKey = from.kind === 'cell' ? lastSyncedCellKey : null;
        }
        activeChemTabId = to.id;
        editingCellCoord = to.kind === 'cell' ? { ...to.cellCoord } : null;
        lastSyncedCellKey = to.kind === 'cell' ? to.lastSyncedKey : null;
        applyChemState(to.state || emptyChemState());
        syncTargetCellInput(editingCellCoord);
        refreshAll();
        updateInsertGridButton();
    }

    // Double-click on a structure cell: its structure opens in its own tab. The current canvas is not touched.
    function openCellTab(r, c) {
        const cellData = (rawStylesData[r] && rawStylesData[r][c] && rawStylesData[r][c].chemData) || null;
        if (!cellData) return;
        const id = `cell-${r}-${c}`;
        let tab = chemTabs.find(t => t.id === id);
        if (!tab) {
            const st = stateFromCellData(cellData);
            tab = { id, kind: 'cell', cellCoord: { r, c }, title: cellRefLabel({ r, c }), state: st, lastSyncedKey: keyOfState(st) };
            chemTabs.push(tab);
        } else if (tab.id !== activeChemTabId && !tabIsDirty(tab)) {
            // nothing pending in this tab: show what the grid holds now (it may have changed elsewhere)
            const st = stateFromCellData(cellData);
            tab.state = st;
            tab.lastSyncedKey = keyOfState(st);
        }
        switchChemTab(id);
        renderChemTabs();
    }

    // Closes a cell tab. Unsynced changes are never dropped without asking: OK updates the cell, Cancel keeps the tab.
    function closeChemTab(id) {
        const tab = chemTabs.find(t => t.id === id);
        if (!tab || tab.kind !== 'cell') return;
        if (tab.id !== activeChemTabId) switchChemTab(tab.id);
        if (!chemCellSyncEnabled && tabIsDirty(tab)) {
            const ok = window.confirm(
                `Chem Studio has changes that are not synced to cell ${tab.title}.\n\n` +
                'OK = update the cell and close this tab.\nCancel = keep the tab open.');
            if (!ok) { renderChemTabs(); return; }
            syncEditingCellLive(true, true);
        }
        chemTabs = chemTabs.filter(t => t.id !== id);
        activeChemTabId = null;
        switchChemTab('canvas');
        renderChemTabs();
    }

    // Update Cell: the cell has been written, so its tab closes.
    function endCellEdit() {
        const tab = chemTabs.find(t => t.id === activeChemTabId);
        if (!tab || tab.kind !== 'cell') return;
        if (liveCellSyncTimer) { clearTimeout(liveCellSyncTimer); liveCellSyncTimer = null; }
        chemTabs = chemTabs.filter(t => t.id !== tab.id);
        activeChemTabId = null;
        switchChemTab('canvas');
        renderChemTabs();
    }

    function renderChemTabs() {
        const bar = document.getElementById('cs-doc-tabs');
        if (!bar) return;
        bar.innerHTML = chemTabs.map(t => {
            const active = t.id === activeChemTabId;
            const pending = !chemCellSyncEnabled && tabIsDirty(t);
            const label = t.kind === 'cell' ? `Cell ${t.title}` : t.title;
            return `<div class="cs-doc-tab${active ? ' is-active' : ''}" role="tab" aria-selected="${active}" tabindex="0" data-tab="${escapeHtml(t.id)}">` +
                `<span class="cs-doc-title">${escapeHtml(label)}</span>` +
                (pending ? `<span class="cs-doc-pending" title="Changes not synced to the grid">●</span>` : '') +
                (t.kind === 'cell' ? `<button type="button" class="cs-doc-close" data-close="${escapeHtml(t.id)}" aria-label="Close ${escapeHtml(label)}">×</button>` : '') +
                `</div>`;
        }).join('');
    }

    // Removes a group once its structure is in the grid. Other groups are not touched.
    // Removes ONLY the structures that were successfully placed in the Main Grid.
    // All remaining unplaced structures, groups, and annotations stay intact.
    function removePlacedStructures(placedStructures, cellEdits = null) {
        if (!Array.isArray(placedStructures) || !placedStructures.length) return;
        if (activeChemTabId !== 'canvas') return;

        const allCanvasCount = getCanvasStructures().length;
        const removeAtomIds = new Set();
        const removeGroupIds = new Set();
        const removeAnnIds = new Set();
        let removeAllAnns = placedStructures.length >= allCanvasCount;

        placedStructures.forEach(s => {
            if (!s) return;
            if (s.atomIds) s.atomIds.forEach(id => removeAtomIds.add(id));
            if (s.groupId) removeGroupIds.add(s.groupId);
            if (s.annotationIds) s.annotationIds.forEach(id => removeAnnIds.add(id));
            if (s.includeAnnotations) removeAllAnns = true;
            if (s.key) selectedPlacementStructureKeys.delete(s.key);
        });

        if (!removeAtomIds.size && !removeGroupIds.size && !removeAnnIds.size && !removeAllAnns) return;

        pushUndo(cellEdits);
        if (removeAtomIds.size) {
            atoms = atoms.filter(a => !removeAtomIds.has(a.id));
            bonds = bonds.filter(b => !removeAtomIds.has(b.a1) && !removeAtomIds.has(b.a2));
            ringFills = ringFills.filter(rf => !(rf.atomIds || []).some(id => removeAtomIds.has(id)));
        }
        if (removeGroupIds.size) {
            groups = groups.filter(g => !removeGroupIds.has(g.id));
        }
        if (removeAllAnns) {
            annotations = [];
        } else if (removeAnnIds.size) {
            annotations = annotations.filter(n => !removeAnnIds.has(n.id));
        }
        clearSelection();
        refreshAll();
    }

    // Leaving Chem Studio: pending edits reach the grid. Tabs stay open; unsynced edits are asked about once.
    window.tlFlushChemCellEdit = function () {
        if (liveCellSyncTimer) { clearTimeout(liveCellSyncTimer); liveCellSyncTimer = null; }
        if (editingCellCoord && chemCellSyncEnabled) syncEditingCellLive(true);
        const pending = chemTabs.filter(t => tabIsDirty(t));
        if (!chemCellSyncEnabled && pending.length) {
            const refs = pending.map(t => t.title).join(', ');
            const update = window.confirm(
                `Unsynced changes in: ${refs}.\n\n` +
                'OK = update these cells now.\nCancel = keep them open in Chem Studio (the grid is not changed yet).');
            if (update) pending.forEach(t => { switchChemTab(t.id); syncEditingCellLive(true, true); });
            renderChemTabs();
        }
    };

    // Closes all cell-edit tabs (e.g., on new file upload, new table, sheet switch, or document close)
    // and returns Chem Studio cleanly to the free 'Canvas' tab.
    window.tlCloseChemCellTabs = function (opts) {
        const hadCellTabs = chemTabs.some(t => t.kind === 'cell');
        if (liveCellSyncTimer) { clearTimeout(liveCellSyncTimer); liveCellSyncTimer = null; }
        if (opts && opts.syncFirst && editingCellCoord && chemCellSyncEnabled) {
            try { syncEditingCellLive(true); } catch (e) {}
        }
        if (!hadCellTabs && !editingCellCoord && activeChemTabId === 'canvas') return;
        const canvasTab = chemTabs.find(t => t.id === 'canvas') || { id: 'canvas', kind: 'canvas', title: 'Canvas', state: emptyChemState() };
        const wasOnCell = activeChemTabId !== 'canvas';
        chemTabs = [canvasTab];
        activeChemTabId = 'canvas';
        editingCellCoord = null;
        lastSyncedCellKey = null;
        if (wasOnCell) {
            applyChemState(canvasTab.state || emptyChemState());
            syncTargetCellInput(null);
            refreshAll();
            updateInsertGridButton();
        }
        renderChemTabs();
        saveCanvasToLocal();
    };

    window.addEventListener('pagehide', () => {
        if (typeof window.tlCloseChemCellTabs === 'function') {
            window.tlCloseChemCellTabs({ syncFirst: true });
        }
    });

    // ===== Standalone Extension Persistence & Export Helpers =====
    const STORAGE_KEY = 'chem_studio_standalone_v1';

    function saveCanvasToLocal() {
        try {
            // Persist only the free Canvas tab across reloads/document closes; cell-edit tabs belong to the active document session.
            const canvasTab = chemTabs.find(t => t.id === 'canvas') || { id: 'canvas', kind: 'canvas', title: 'Canvas', state: emptyChemState() };
            const canvasState = stripHistory(activeChemTabId === 'canvas' ? captureChemState() : (canvasTab.state || emptyChemState()));
            const payload = {
                atoms: canvasState.atoms || [],
                bonds: canvasState.bonds || [],
                annotations: canvasState.annotations || [],
                ringFills: canvasState.ringFills || [],
                groups: canvasState.groups || [],
                activeColor,
                model3DStyle,
                tabs: [{
                    id: 'canvas', kind: 'canvas', title: canvasTab.title || 'Canvas', cellCoord: null,
                    lastSyncedKey: null,
                    state: canvasState
                }],
                activeTabId: 'canvas',
                savedAt: Date.now()
            };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
            showSaveFailBanner(false);
        } catch (err) {
            showSaveFailBanner(true);
            if (typeof showToast === 'function') {
                showToast(t('csSaveFailToast'), true);
            }
        }
    }

    function showSaveFailBanner(show) {
        let banner = document.getElementById('cs-save-fail-banner');
        if (!show) {
            if (banner) banner.remove();
            return;
        }
        if (banner) return;
        const host = document.getElementById('chem-view-container') || document.getElementById('cs-doc-tabs')?.parentElement;
        if (!host) return;
        banner = document.createElement('div');
        banner.id = 'cs-save-fail-banner';
        banner.className = 'cs-save-fail-banner';
        banner.setAttribute('role', 'alert');
        banner.innerHTML = '<span>' + esc(t('csSaveFailBannerText')) + '</span>' +
            '<button type="button" id="btn-cs-save-fail-export" class="chem-tool-btn primary">Export JSON</button>';
        host.insertBefore(banner, host.firstChild);
        const btn = document.getElementById('btn-cs-save-fail-export');
        if (btn) btn.addEventListener('click', () => exportChemJsonFile());
    }

    function restoreCanvasFromLocal() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return false;
            const data = JSON.parse(raw);
            if (data && Array.isArray(data.tabs) && data.tabs.length) {
                const canvasSaved = data.tabs.find(t => t && t.id === 'canvas');
                const canvasTab = {
                    id: 'canvas', kind: 'canvas', title: (canvasSaved && canvasSaved.title) || 'Canvas',
                    cellCoord: null, lastSyncedKey: null,
                    state: (canvasSaved && canvasSaved.state) || emptyChemState()
                };
                chemTabs = [canvasTab];
                activeChemTabId = 'canvas';
                editingCellCoord = null;
                lastSyncedCellKey = null;
                applyChemState(canvasTab.state);
                return true;
            }
            if (!data || !Array.isArray(data.atoms) || !data.atoms.length) return false;
            atoms = data.atoms;
            bonds = Array.isArray(data.bonds) ? data.bonds : [];
            annotations = Array.isArray(data.annotations) ? data.annotations : [];
            ringFills = Array.isArray(data.ringFills) ? data.ringFills : [];
            groups = Array.isArray(data.groups) ? data.groups : [];
            if (data.activeColor) setActiveColor(data.activeColor, false);
            if (data.model3DStyle) {
                model3DStyle = data.model3DStyle;
                const sel = document.getElementById('chem-3d-style');
                if (sel) sel.value = model3DStyle;
            }
            return true;
        } catch (err) {
            return false;
        }
    }

    function exportChemJsonFile() {
        const { formula } = computeFormulaAndMass();
        const fname = `${(formula && formula !== 'Empty' ? formula : 'structure').replace(/[^A-Za-z0-9_-]/g, '_')}.json`;
        const payload = {
            format: 'ChemStudioJSON',
            version: 1,
            formula,
            smiles: generateSmiles(),
            atoms,
            bonds,
            annotations,
            ringFills,
            groups,
            activeColor
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (typeof showToast === 'function') showToast(t('csExportedFile', { name: fname }));
    }

    function copyCroppedSvgMarkup() {
        const dataUrl = buildCroppedSvgDataUrl();
        if (!dataUrl) return;
        const commaIdx = dataUrl.indexOf(',');
        const svgMarkup = commaIdx >= 0 ? decodeURIComponent(dataUrl.slice(commaIdx + 1)) : '';
        if (svgMarkup && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(svgMarkup).then(() => {
                if (typeof showToast === 'function') showToast(t('msg_ea85873224'));
            }).catch(() => {
                if (typeof showToast === 'function') showToast(t('msg_1046f1d77c'), true);
            });
        }
    }


    // ===== Groups: named sets of atoms that select, move, place and delete as one unit =====
    function groupToast(msg, isError = false) {
        if (typeof showToast === 'function') showToast(msg, isError);
    }

    function pruneGroups() {
        const live = new Set(atoms.map(a => a.groupId).filter(Boolean));
        groups = groups.filter(g => live.has(g.id));
        const keep = new Set(groups.map(g => g.id));
        atoms.forEach(a => { if (a.groupId && !keep.has(a.groupId)) delete a.groupId; });
    }

    function groupAtomIds(gid) {
        return new Set(atoms.filter(a => a.groupId === gid).map(a => a.id));
    }

    function nextGroupName() {
        let max = 0;
        groups.forEach(g => {
            const m = /(\d+)$/.exec(g.name || '');
            if (m) max = Math.max(max, Number(m[1]));
        });
        return `Group ${max + 1}`;
    }

    // The group whose atoms are exactly the current selection, or null.
    function selectedGroupId() {
        if (!selectedAtomIds.size) return null;
        const hit = atoms.find(a => selectedAtomIds.has(a.id) && a.groupId);
        if (!hit) return null;
        const ids = groupAtomIds(hit.groupId);
        if (ids.size !== selectedAtomIds.size) return null;
        for (const id of selectedAtomIds) if (!ids.has(id)) return null;
        return hit.groupId;
    }

    // Any group touched by the selection pulls in all of its atoms.
    function expandSelectionToGroups() {
        const gids = new Set(atoms.filter(a => selectedAtomIds.has(a.id) && a.groupId).map(a => a.groupId));
        if (!gids.size) return;
        atoms.forEach(a => { if (a.groupId && gids.has(a.groupId)) selectedAtomIds.add(a.id); });
    }

    function createGroupFromSelection() {
        if (!selectedAtomIds.size) {
            groupToast(t('csSelectAtomsFirst'), true);
            return;
        }
        const existing = selectedGroupId();
        if (existing) {
            const g = groups.find(x => x.id === existing);
            groupToast(`Already grouped as ${g ? g.name : 'a group'}.`);
            return;
        }
        pushUndo();
        const gid = uid('grp');
        const name = nextGroupName();
        atoms.forEach(a => { if (selectedAtomIds.has(a.id)) a.groupId = gid; });
        groups.push({ id: gid, name });
        refreshAll();
        groupToast(`${name} created (${groupAtomIds(gid).size} atoms). Place it in a cell from Groups ▾.`);
    }

    function ungroupSelection() {
        const gids = new Set(atoms.filter(a => selectedAtomIds.has(a.id) && a.groupId).map(a => a.groupId));
        if (!gids.size) {
            groupToast(t('csSelectGroupToUngroup'), true);
            return;
        }
        pushUndo();
        atoms.forEach(a => { if (a.groupId && gids.has(a.groupId)) delete a.groupId; });
        groups = groups.filter(g => !gids.has(g.id));
        refreshAll();
        groupToast(`Ungrouped ${gids.size} group(s).`);
    }

    function selectGroupById(gid) {
        const ids = groupAtomIds(gid);
        if (!ids.size) return;
        clearSelection();
        ids.forEach(id => selectedAtomIds.add(id));
        selectedAtomId = ids.size === 1 ? [...ids][0] : null;
        refreshAll();
    }

    function deleteGroupById(gid) {
        const g = groups.find(x => x.id === gid);
        if (!g) return;
        const ids = groupAtomIds(gid);
        pushUndo();
        atoms = atoms.filter(a => !ids.has(a.id));
        bonds = bonds.filter(b => !ids.has(b.a1) && !ids.has(b.a2));
        ringFills = ringFills.filter(rf => !(rf.atomIds || []).some(id => ids.has(id)));
        groups = groups.filter(x => x.id !== gid);
        clearSelection();
        refreshAll();
        groupToast(`Deleted ${g.name} (${ids.size} atoms). Undo with Ctrl+Z.`);
    }

    // Copies of one group's atoms, bonds and ring fills, used for cell placement.
    // Temporarily draws only the given scope, so the existing image builders produce one group.
    // Lightweight Hill formula for a subset of atom IDs (no DOM render side effects).
    function computeFormulaForAtomIds(atomIdSet) {
        if (!atomIdSet || !atomIdSet.size) return '';
        const counts = {};
        atoms.forEach(a => {
            if (!atomIdSet.has(a.id)) return;
            const el = a.el || 'C';
            counts[el] = (counts[el] || 0) + 1;
            const impH = implicitHCount(a);
            if (impH > 0) counts.H = (counts.H || 0) + impH;
        });
        const parts = [];
        if (counts.C) {
            parts.push('C' + (counts.C > 1 ? counts.C : ''));
            if (counts.H) parts.push('H' + (counts.H > 1 ? counts.H : ''));
            Object.keys(counts).filter(k => k !== 'C' && k !== 'H').sort().forEach(k => {
                parts.push(k + (counts[k] > 1 ? counts[k] : ''));
            });
        } else {
            Object.keys(counts).sort().forEach(k => {
                parts.push(k + (counts[k] > 1 ? counts[k] : ''));
            });
        }
        return parts.join('');
    }

    // Partitions the current canvas into selectable individual structures:
    //   1) Named groups (each group as one structure)
    //   2) Ungrouped connected components (via BFS over ungrouped atoms/bonds)
    //   3) Annotations-only fallback if no atoms exist
    function getCanvasStructures() {
        const result = [];
        const claimedAtomIds = new Set();

        groups.forEach(g => {
            const ids = groupAtomIds(g.id);
            if (!ids.size) return;
            ids.forEach(id => claimedAtomIds.add(id));
            const subAtoms = atoms.filter(a => ids.has(a.id));
            const minX = minVal(subAtoms, a => a.x);
            const minY = minVal(subAtoms, a => a.y);
            const maxX = maxVal(subAtoms, a => a.x);
            const maxY = maxVal(subAtoms, a => a.y);
            const formula = computeFormulaForAtomIds(ids);
            result.push({
                key: `grp:${g.id}`,
                kind: 'group',
                groupId: g.id,
                name: g.name,
                formula,
                atomIds: ids,
                bbox: { minX, minY, maxX, maxY },
                annotationIds: new Set(),
                includeAnnotations: false
            });
        });

        const ungrouped = atoms.filter(a => !claimedAtomIds.has(a.id));
        const ungroupedSet = new Set(ungrouped.map(a => a.id));
        const visited = new Set();
        const adj = new Map();
        ungrouped.forEach(a => adj.set(a.id, []));
        bonds.forEach(b => {
            if (ungroupedSet.has(b.a1) && ungroupedSet.has(b.a2)) {
                adj.get(b.a1).push(b.a2);
                adj.get(b.a2).push(b.a1);
            }
        });

        let compIdx = 1;
        ungrouped.forEach(startAtom => {
            if (visited.has(startAtom.id)) return;
            const compIds = new Set();
            const queue = [startAtom.id];
            visited.add(startAtom.id);
            while (queue.length) {
                const cur = queue.shift();
                compIds.add(cur);
                (adj.get(cur) || []).forEach(nxt => {
                    if (!visited.has(nxt)) {
                        visited.add(nxt);
                        queue.push(nxt);
                    }
                });
            }
            const sortedIds = [...compIds].sort();
            const subAtoms = atoms.filter(a => compIds.has(a.id));
            const minX = minVal(subAtoms, a => a.x);
            const minY = minVal(subAtoms, a => a.y);
            const maxX = maxVal(subAtoms, a => a.x);
            const maxY = maxVal(subAtoms, a => a.y);
            const formula = computeFormulaForAtomIds(compIds);
            result.push({
                key: `cmp:${sortedIds[0]}`,
                kind: 'component',
                groupId: null,
                name: formula ? `Structure ${compIdx} (${formula})` : `Structure ${compIdx}`,
                formula,
                atomIds: compIds,
                bbox: { minX, minY, maxX, maxY },
                annotationIds: new Set(),
                includeAnnotations: false
            });
            compIdx++;
        });

        result.sort((a, b) => {
            const rowDiff = Math.round(a.bbox.minY / 60) - Math.round(b.bbox.minY / 60);
            if (rowDiff !== 0) return rowDiff;
            return a.bbox.minX - b.bbox.minX;
        });

        if (result.length === 1 && annotations.length) {
            result[0].includeAnnotations = true;
            annotations.forEach(n => result[0].annotationIds.add(n.id));
        } else if (result.length > 1 && annotations.length) {
            annotations.forEach(n => {
                const ax = Number(n.x) || 0;
                const ay = Number(n.y) || 0;
                let best = null;
                let bestDist = 48;
                result.forEach(s => {
                    const dx = ax < s.bbox.minX ? s.bbox.minX - ax : (ax > s.bbox.maxX ? ax - s.bbox.maxX : 0);
                    const dy = ay < s.bbox.minY ? s.bbox.minY - ay : (ay > s.bbox.maxY ? ay - s.bbox.maxY : 0);
                    const d = Math.hypot(dx, dy);
                    if (d <= bestDist) { bestDist = d; best = s; }
                });
                if (best) best.annotationIds.add(n.id);
            });
        }

        if (!result.length && annotations.length) {
            result.push({
                key: 'ann:all',
                kind: 'annotations',
                groupId: null,
                name: 'Annotations',
                formula: '',
                atomIds: new Set(),
                bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
                annotationIds: new Set(annotations.map(n => n.id)),
                includeAnnotations: true
            });
        }

        return result;
    }

    function buildScopeForStructure(struct) {
        const ids = struct.atomIds || new Set();
        const annIds = struct.annotationIds || new Set();
        return {
            atoms: atoms.filter(a => ids.has(a.id)).map(a => { const c = { ...a }; delete c.groupId; return c; }),
            bonds: bonds.filter(b => ids.has(b.a1) && ids.has(b.a2)).map(b => ({ ...b })),
            annotations: struct.includeAnnotations
                ? annotations.map(n => ({ ...n }))
                : annotations.filter(n => annIds.has(n.id)).map(n => ({ ...n })),
            ringFills: ringFills
                .filter(rf => (rf.atomIds || []).length && rf.atomIds.every(id => ids.has(id)))
                .map(rf => ({ atomIds: [...rf.atomIds], color: rf.color }))
        };
    }

    function buildPayloadForStructure(struct) {
        const scope = buildScopeForStructure(struct);
        const saved = { atoms, bonds, annotations, ringFills };
        atoms = scope.atoms;
        bonds = scope.bonds;
        annotations = scope.annotations;
        ringFills = scope.ringFills;
        suppressGroupOverlay = true;
        let shot;
        try {
            shot = {
                img: buildCroppedSvgDataUrl(),
                png: buildChemRasterDataUrl(),
                fm: computeFormulaAndMass()
            };
        } finally {
            atoms = saved.atoms;
            bonds = saved.bonds;
            annotations = saved.annotations;
            ringFills = saved.ringFills;
            suppressGroupOverlay = false;
            render2DCanvas();
        }
        const { formula, mw } = shot.fm;
        const caption = formula && formula !== 'Empty' ? `${formula} (MW ${mw})` : (struct.name || 'Chemical Structure');
        const chemData = {
            atoms: scope.atoms,
            bonds: scope.bonds,
            annotations: scope.annotations,
            ringFills: scope.ringFills,
            activeColor,
            chemPngDataUrl: shot.png
        };
        return { chemImage: shot.img, chemData, caption };
    }

    // Returns structure keys touched by the current canvas selection (Group/Marquee or Select tool).
    // Effective selection for placement:
    //   1) Explicit checkboxes in Structures/Groups popover if any are checked
    //   2) Otherwise, structures currently selected on the canvas (Marquee/Group or Select tool)
    //   3) Empty set means "place all structures by default"
    function getEffectiveSelectedStructureKeys(allStructs) {
        const list = allStructs || getCanvasStructures();
        const validKeys = new Set(list.map(s => s.key));
        for (const k of [...selectedPlacementStructureKeys]) {
            if (!validKeys.has(k)) selectedPlacementStructureKeys.delete(k);
        }
        return new Set(selectedPlacementStructureKeys);
    }

    // Resolves which structures to place:
    //   - explicitGid (from single-group Place in Cell button): only that group
    //   - checked structures OR canvas-selected structures: only those structures
    //   - nothing selected anywhere: ALL available structures on the canvas by default
    function resolveStructuresToPlace(explicitGid = null) {
        const allStructs = getCanvasStructures();
        if (!allStructs.length) return [];
        if (explicitGid) {
            const match = allStructs.find(s => s.groupId === explicitGid);
            return match ? [match] : [];
        }
        const effectiveKeys = getEffectiveSelectedStructureKeys(allStructs);
        if (effectiveKeys.size > 0) {
            return allStructs.filter(s => effectiveKeys.has(s.key));
        }
        return allStructs;
    }

    function renderStructuresUI() {
        const allStructs = getCanvasStructures();
        const effectiveKeys = getEffectiveSelectedStructureKeys(allStructs);
        const selCount = effectiveKeys.size;
        const countEl = document.getElementById('cs-struct-count');
        if (countEl) {
            countEl.textContent = selCount > 0 ? `${selCount}/${allStructs.length}` : String(allStructs.length);
        }
        const list = document.getElementById('cs-struct-list');
        if (list) {
            if (!allStructs.length) {
                list.innerHTML = `<div class="cs-grp-empty">${esc(t('csStructuresEmpty'))}</div>`;
            } else {
                list.innerHTML = allStructs.map(s => {
                    const checked = effectiveKeys.has(s.key) ? ' checked' : '';
                    const n = s.atomIds.size;
                    const meta = n > 0 ? `${n} atom${n === 1 ? '' : 's'}` : 'Annotations';
                    return `<div class="cs-grp-row">` +
                        `<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;flex:1;min-width:0;">` +
                        `<input type="checkbox" class="cs-struct-chk" data-skey="${esc(s.key)}"${checked} style="margin:0;cursor:pointer;">` +
                        `<span class="cs-grp-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.name)}</span>` +
                        `</label>` +
                        `<span class="cs-grp-meta">${meta}</span>` +
                        `<span class="cs-grp-actions">` +
                        `<button type="button" class="chem-tool-btn" data-struct-act="highlight" data-skey="${esc(s.key)}">Select</button>` +
                        `</span></div>`;
                }).join('');
            }
        }
        updateInsertGridButton();
    }

    function renderGroupUI() {
        const count = document.getElementById('cs-group-count');
        if (count) count.textContent = String(groups.length);
        const list = document.getElementById('cs-group-list');
        if (list) {
            if (!groups.length) {
                list.innerHTML = '<div class="cs-grp-empty">No groups yet. Select atoms (drag a box with the Group tool, M), then press Group.</div>';
            } else {
                list.innerHTML = groups.map(g => {
                    const n = groupAtomIds(g.id).size;
                    const gid = esc(g.id);
                    const skey = `grp:${g.id}`;
                    const checked = selectedPlacementStructureKeys.has(skey) ? ' checked' : '';
                    return `<div class="cs-grp-row">` +
                        `<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">` +
                        `<input type="checkbox" class="cs-struct-chk" data-skey="${esc(skey)}"${checked} title="Select for placement" style="margin:0;cursor:pointer;">` +
                        `<span class="cs-grp-name">${esc(g.name)}</span>` +
                        `</label>` +
                        `<span class="cs-grp-meta">${n} atom${n === 1 ? '' : 's'}</span>` +
                        `<span class="cs-grp-actions">` +
                        `<button type="button" class="chem-tool-btn" data-grp-act="select" data-gid="${gid}">Select</button>` +
                        `<button type="button" class="chem-tool-btn primary" data-grp-act="place" data-gid="${gid}">Place in Cell</button>` +
                        `<button type="button" class="chem-tool-btn danger" data-grp-act="delete" data-gid="${gid}">Delete</button>` +
                        `</span></div>`;
                }).join('');
            }
        }
        renderStructuresUI();
        updateGroupButtons();
    }

    function updateGroupButtons() {
        const gBtn = document.getElementById('btn-chem-group');
        if (gBtn) gBtn.disabled = !selectedAtomIds.size;
        const uBtn = document.getElementById('btn-chem-ungroup');
        if (uBtn) uBtn.disabled = !atoms.some(a => selectedAtomIds.has(a.id) && a.groupId);
        updateColorApplyButton();
    }

    // Says what Apply will change: the selected atoms, the molecule under the cursor, or everything.
    function updateColorApplyButton() {
        const btn = document.getElementById('btn-chem-color-all');
        if (!btn) return;
        const reset = !activeColor;
        const n = selectedAtomIds.size;
        let label;
        if (n > 0) label = reset ? `Reset ${n} selected` : `Apply to ${n} selected`;
        else if (selectedAtomId) label = reset ? 'Reset this molecule' : 'Apply to this molecule';
        else label = reset ? 'Reset all to Auto' : t('allBtn');
        btn.textContent = label;
        btn.title = n > 0
            ? `${reset ? 'Reset' : 'Apply'} the color to the ${n} selected atom(s) and their bonds`
            : (selectedAtomId
                ? `${reset ? 'Reset' : 'Apply'} the color to the molecule containing the selected atom`
                : `${reset ? 'Reset' : 'Apply'} the color to the whole canvas`);
    }

    function refreshAll() {
        pruneGroups();
        updateFormulaBadge();
        render2DCanvas();
        render3DModel();
        renderGroupUI();
        saveCanvasToLocal();
        if (editingCellCoord) syncEditingCellLive(false);   // live sync to the Main Grid cell
        updateCellSyncUI();
        renderChemTabs();
    }

    function removeAtomById(atomId) {
        if (!atomId) return false;
        const exists = atoms.some(a => a.id === atomId);
        if (!exists) return false;
        pushUndo();
        atoms = atoms.filter(a => a.id !== atomId);
        bonds = bonds.filter(b => b.a1 !== atomId && b.a2 !== atomId);
        ringFills = ringFills.filter(rf => !(rf.atomIds || []).includes(atomId));
        selectedAtomIds.delete(atomId);
        if (selectedAtomId === atomId) selectedAtomId = null;
        if (hoverAtomId === atomId) hoverAtomId = null;
        refreshAll();
        return true;
    }

    function removeBondById(bondId) {
        if (!bondId) return false;
        const exists = bonds.some(b => b.id === bondId);
        if (!exists) return false;
        pushUndo();
        bonds = bonds.filter(b => b.id !== bondId);
        if (selectedBondId === bondId) selectedBondId = null;
        if (hoverBondId === bondId) hoverBondId = null;
        refreshAll();
        return true;
    }

    function removeAnnotationById(annId) {
        if (!annId) return false;
        const exists = annotations.some(x => x.id === annId);
        if (!exists) return false;
        pushUndo();
        annotations = annotations.filter(x => x.id !== annId);
        if (selectedAnnId === annId) selectedAnnId = null;
        if (hoverAnnId === annId) hoverAnnId = null;
        refreshAll();
        return true;
    }

    function removeSelectedObject() {
        if (selectedAtomIds.size > 0) {
            pushUndo();
            const delSet = new Set(selectedAtomIds);
            atoms = atoms.filter(a => !delSet.has(a.id));
            bonds = bonds.filter(b => !delSet.has(b.a1) && !delSet.has(b.a2));
            ringFills = ringFills.filter(rf => !(rf.atomIds || []).some(id => delSet.has(id)));
            clearSelection();
            refreshAll();
            return true;
        }
        if (selectedAtomId) return removeAtomById(selectedAtomId);
        if (selectedBondId) return removeBondById(selectedBondId);
        if (selectedAnnId) return removeAnnotationById(selectedAnnId);
        return false;
    }

    function distToSegment(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1, dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return Math.hypot(px - x1, py - y1);
        let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    function findNearestHit(pt) {
        // 1. Atom hit within 14px
        let bestAtom = null, bestAtomD = 18;
        atoms.forEach(a => {
            const d = Math.hypot(pt.x - a.x, pt.y - a.y);
            if (d < bestAtomD) { bestAtomD = d; bestAtom = a.id; }
        });
        if (bestAtom) return { atomId: bestAtom, bondId: null, annId: null };

        // 2. Annotation hit within 16px
        let bestAnn = null, bestAnnD = 16;
        annotations.forEach(ann => {
            let d = Infinity;
            if (ann.type === 'rxn_arrow' || ann.type === 'eq_arrow') {
                d = distToSegment(pt.x, pt.y, ann.x1, ann.y1, ann.x2, ann.y2);
            } else {
                d = Math.hypot(pt.x - ann.x, pt.y - ann.y);
            }
            if (d < bestAnnD) { bestAnnD = d; bestAnn = ann.id; }
        });
        if (bestAnn) return { atomId: null, bondId: null, annId: bestAnn };

        // 3. Bond segment hit within 10px
        const byId = new Map(atoms.map(a => [a.id, a]));
        let bestBond = null, bestBondD = 10;
        bonds.forEach(b => {
            const a = byId.get(b.a1), c = byId.get(b.a2);
            if (!a || !c) return;
            const d = distToSegment(pt.x, pt.y, a.x, a.y, c.x, c.y);
            if (d < bestBondD) { bestBondD = d; bestBond = b.id; }
        });
        if (bestBond) return { atomId: null, bondId: bestBond, annId: null };

        return { atomId: null, bondId: null, annId: null };
    }

    function getConnectedAtomIds(startAtomId) {
        if (!startAtomId) return new Set(atoms.map(a => a.id));
        const visited = new Set([startAtomId]);
        const queue = [startAtomId];
        while (queue.length) {
            const cur = queue.shift();
            bonds.forEach(b => {
                if (b.a1 === cur && !visited.has(b.a2)) { visited.add(b.a2); queue.push(b.a2); }
                else if (b.a2 === cur && !visited.has(b.a1)) { visited.add(b.a1); queue.push(b.a1); }
            });
        }
        return visited;
    }

    function rotateSelection(deltaDeg) {
        const rad = (deltaDeg * Math.PI) / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);

        if (selectedBondId) {
            const b = bonds.find(x => x.id === selectedBondId);
            const a1 = b && atoms.find(a => a.id === b.a1);
            const a2 = b && atoms.find(a => a.id === b.a2);
            if (a1 && a2) {
                pushUndo();
                const cx = (a1.x + a2.x) / 2, cy = (a1.y + a2.y) / 2;
                [a1, a2].forEach(a => {
                    const dx = a.x - cx, dy = a.y - cy;
                    a.x = Math.max(16, Math.min(664, cx + dx * cos - dy * sin));
                    a.y = Math.max(16, Math.min(444, cy + dx * sin + dy * cos));
                });
                refreshAll();
                return;
            }
        }

        if (selectedAnnId) {
            const ann = annotations.find(x => x.id === selectedAnnId);
            if (ann && (ann.type === 'rxn_arrow' || ann.type === 'eq_arrow')) {
                pushUndo();
                const cx = (ann.x1 + ann.x2) / 2, cy = (ann.y1 + ann.y2) / 2;
                const rotPt = (x, y) => {
                    const dx = x - cx, dy = y - cy;
                    return {
                        x: Math.max(16, Math.min(664, cx + dx * cos - dy * sin)),
                        y: Math.max(16, Math.min(444, cy + dx * sin + dy * cos))
                    };
                };
                const p1 = rotPt(ann.x1, ann.y1), p2 = rotPt(ann.x2, ann.y2);
                ann.x1 = p1.x; ann.y1 = p1.y; ann.x2 = p2.x; ann.y2 = p2.y;
                refreshAll();
                return;
            }
        }

        const targetIds = selectedAtomIds.size > 0 ? new Set(selectedAtomIds) : (selectedAtomId ? getConnectedAtomIds(selectedAtomId) : new Set(atoms.map(a => a.id)));
        const groupAtoms = atoms.filter(a => targetIds.has(a.id));
        if (!groupAtoms.length) return;

        pushUndo();
        const cx = groupAtoms.reduce((s, a) => s + a.x, 0) / groupAtoms.length;
        const cy = groupAtoms.reduce((s, a) => s + a.y, 0) / groupAtoms.length;
        groupAtoms.forEach(a => {
            const dx = a.x - cx, dy = a.y - cy;
            a.x = Math.max(16, Math.min(664, cx + dx * cos - dy * sin));
            a.y = Math.max(16, Math.min(444, cy + dx * sin + dy * cos));
        });
        refreshAll();
    }

    function flipSelectionHorizontal() {
        if (selectedBondId) {
            const b = bonds.find(x => x.id === selectedBondId);
            if (b) {
                pushUndo();
                const tmp = b.a1; b.a1 = b.a2; b.a2 = tmp;
                b.stereo = b.stereo === 'wedge' ? 'hash' : (b.stereo === 'hash' ? 'wedge' : b.stereo);
                refreshAll();
                return;
            }
        }
        if (selectedAnnId) {
            const ann = annotations.find(x => x.id === selectedAnnId);
            if (ann && (ann.type === 'rxn_arrow' || ann.type === 'eq_arrow')) {
                pushUndo();
                const tx = ann.x1, ty = ann.y1;
                ann.x1 = ann.x2; ann.y1 = ann.y2; ann.x2 = tx; ann.y2 = ty;
                refreshAll();
                return;
            }
        }
        const targetIds = selectedAtomIds.size > 0 ? new Set(selectedAtomIds) : (selectedAtomId ? getConnectedAtomIds(selectedAtomId) : new Set(atoms.map(a => a.id)));
        const groupAtoms = atoms.filter(a => targetIds.has(a.id));
        if (!groupAtoms.length) return;
        pushUndo();
        const cx = groupAtoms.reduce((s, a) => s + a.x, 0) / groupAtoms.length;
        groupAtoms.forEach(a => {
            a.x = Math.max(16, Math.min(664, Math.round(2 * cx - a.x)));
        });
        refreshAll();
    }

    function setActiveColor(colorVal, applyToSelection = true) {
        activeColor = (!colorVal || colorVal === 'auto') ? null : colorVal;
        const container = document.getElementById('chem-view-container');
        if (container) {
            container.querySelectorAll('[data-chem-color]').forEach(btn => {
                const v = btn.getAttribute('data-chem-color');
                const match = activeColor ? (v && v.toLowerCase() === activeColor.toLowerCase()) : (v === 'auto');
                btn.classList.toggle('is-on', !!match);
                btn.setAttribute('aria-pressed', String(!!match));
            });
        }
        const picker = document.getElementById('chem-color-picker');
        if (picker && activeColor && /^#[0-9a-f]{6}$/i.test(activeColor)) {
            picker.value = activeColor;
        }
        updateColorApplyButton();
        if (!applyToSelection) return;

        if (selectedAtomId) {
            const a = atoms.find(x => x.id === selectedAtomId);
            if (a) {
                pushUndo();
                if (activeColor) a.color = activeColor; else delete a.color;
                refreshAll();
            }
        } else if (selectedBondId) {
            const b = bonds.find(x => x.id === selectedBondId);
            if (b) {
                pushUndo();
                if (activeColor) b.color = activeColor; else delete b.color;
                refreshAll();
            }
        } else if (selectedAnnId) {
            const ann = annotations.find(x => x.id === selectedAnnId);
            if (ann) {
                pushUndo();
                if (activeColor) ann.color = activeColor; else delete ann.color;
                refreshAll();
            }
        }
    }

    function applyColorToAll() {
        if (!atoms.length && !bonds.length && !annotations.length) return;
        pushUndo();
        if (selectedAtomIds.size > 0 || selectedAtomId) {
            const ids = selectedAtomIds.size > 0 ? new Set(selectedAtomIds) : getConnectedAtomIds(selectedAtomId);
            atoms.forEach(a => {
                if (!ids.has(a.id)) return;
                if (activeColor) a.color = activeColor; else delete a.color;
            });
            bonds.forEach(b => {
                if (!ids.has(b.a1) || !ids.has(b.a2)) return;
                if (activeColor) b.color = activeColor; else delete b.color;
            });
        } else {
            atoms.forEach(a => { if (activeColor) a.color = activeColor; else delete a.color; });
            bonds.forEach(b => { if (activeColor) b.color = activeColor; else delete b.color; });
            annotations.forEach(ann => { if (activeColor) ann.color = activeColor; else delete ann.color; });
        }
        refreshAll();
        if (typeof showToast === 'function') {
            showToast(activeColor ? t('csColorApplied') : t('csColorResetAuto'));
        }
    }

    function setTool(tool) {
        activeTool = tool;
        activeGroup = null;
        const container = document.getElementById('chem-view-container');
        if (container) {
            container.querySelectorAll('[data-chem-tool]').forEach(b => {
                const on = b.getAttribute('data-chem-tool') === tool;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-pressed', String(on));
            });
            container.querySelectorAll('[data-chem-group]').forEach(b => {
                b.classList.remove('is-on');
                b.setAttribute('aria-pressed', 'false');
            });
        }
        const hint = document.getElementById('chem-tool-hint');
        if (hint) hint.innerHTML = TOOL_HINTS[tool] || `Mode: <strong>${esc(tool)}</strong>`;
    }

    function setElement(el) {
        activeElement = el;
        activeGroup = null;
        const container = document.getElementById('chem-view-container');
        if (container) {
            container.querySelectorAll('[data-chem-elem]').forEach(b => {
                const on = b.getAttribute('data-chem-elem') === el;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-pressed', String(on));
            });
            container.querySelectorAll('[data-chem-group]').forEach(b => {
                b.classList.remove('is-on');
                b.setAttribute('aria-pressed', 'false');
            });
        }
    }

    function setFunctionalGroup(grp) {
        activeGroup = grp;
        const container = document.getElementById('chem-view-container');
        if (container) {
            container.querySelectorAll('[data-chem-group]').forEach(b => {
                const on = b.getAttribute('data-chem-group') === grp;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-pressed', String(on));
            });
        }
        const hint = document.getElementById('chem-tool-hint');
        if (hint) hint.innerHTML = `Group: <strong>-${esc(grp)}</strong> — Click any atom to attach functional group`;
    }

    function nextSproutAngle(atom) {
        const incident = bonds.filter(b => b.a1 === atom.id || b.a2 === atom.id);
        if (!incident.length) return -Math.PI / 6;
        const angles = incident.map(b => {
            const otherId = b.a1 === atom.id ? b.a2 : b.a1;
            const other = atoms.find(a => a.id === otherId);
            return other ? Math.atan2(other.y - atom.y, other.x - atom.x) : 0;
        }).sort((a, b) => a - b);

        if (angles.length === 1) {
            const a0 = angles[0];
            const cand1 = a0 + (2 * Math.PI / 3);
            const cand2 = a0 - (2 * Math.PI / 3);
            return Math.abs(Math.sin(cand1)) < 0.95 ? cand1 : cand2;
        }
        let bestGap = -1;
        let bestAng = 0;
        for (let i = 0; i < angles.length; i++) {
            const a1 = angles[i];
            const a2 = (i + 1 < angles.length) ? angles[i + 1] : angles[0] + 2 * Math.PI;
            const gap = a2 - a1;
            if (gap > bestGap) {
                bestGap = gap;
                bestAng = a1 + gap / 2;
            }
        }
        return bestAng;
    }

    function attachFunctionalGroup(atom, grp) {
        pushUndo();
        const ang = nextSproutAngle(atom);
        const mk = (el, dist, a, zOff = 0) => {
            const id = uid('a');
            atoms.push({
                id,
                el,
                x: Math.round(atom.x + dist * Math.cos(a)),
                y: Math.round(atom.y + dist * Math.sin(a)),
                z: (atom.z || 0) + zOff,
                color: activeColor || undefined
            });
            return id;
        };
        const bd = (a1, a2, order = 1, stereo = 'none') => {
            bonds.push({ id: uid('b'), a1, a2, order, stereo, color: activeColor || undefined });
        };

        if (grp === 'OH') {
            const o = mk('O', BOND_LEN, ang, 8);
            const h = mk('H', 34, ang - 0.5, -8);
            bd(atom.id, o, 1); bd(o, h, 1);
        } else if (grp === 'CH3') {
            const c = mk('C', BOND_LEN, ang, 6);
            bd(atom.id, c, 1);
        } else if (grp === 'NH2') {
            const n = mk('N', BOND_LEN, ang, 8);
            const h1 = mk('H', 32, ang + 0.55, 14);
            const h2 = mk('H', 32, ang - 0.55, -14);
            bd(atom.id, n, 1); bd(n, h1, 1); bd(n, h2, 1);
        } else if (grp === 'CHO') {
            const c = mk('C', BOND_LEN, ang, 4);
            const o = mk('O', 42, ang + 0.65, 12);
            const h = mk('H', 34, ang - 0.65, -10);
            bd(atom.id, c, 1); bd(c, o, 2); bd(c, h, 1);
        } else if (grp === 'COOH') {
            const c = mk('C', BOND_LEN, ang, 4);
            const o1 = mk('O', 42, ang + 0.7, 12);
            const o2 = mk('O', 42, ang - 0.7, -10);
            const h = mk('H', 32, ang - 1.2, -16);
            bd(atom.id, c, 1); bd(c, o1, 2); bd(c, o2, 1); bd(o2, h, 1);
        } else if (grp === 'NO2') {
            const n = mk('N', BOND_LEN, ang, 4);
            const o1 = mk('O', 42, ang + 0.7, 12);
            const o2 = mk('O', 42, ang - 0.7, -12);
            bd(atom.id, n, 1); bd(n, o1, 2); bd(n, o2, 1);
        } else if (grp === 'Ph') {
            const ph = mk('Ph', BOND_LEN, ang, 6);
            bd(atom.id, ph, 1);
        }
        refreshAll();
    }

    function insertChairCyclohexane(cx, cy) {
        pushUndo();
        const pts = [
            [-46, 12, 10],
            [-14, -14, -10],
            [28, -4, 10],
            [46, -24, -10],
            [14, 2, 10],
            [-28, -8, -10]
        ];
        const ids = pts.map(([dx, dy, z]) => {
            const id = uid('a');
            atoms.push({ id, el: 'C', x: Math.round(cx + dx), y: Math.round(cy + dy), z, color: activeColor || undefined });
            return id;
        });
        for (let i = 0; i < 6; i++) {
            bonds.push({ id: uid('b'), a1: ids[i], a2: ids[(i + 1) % 6], order: 1, stereo: 'none', color: activeColor || undefined });
        }
        refreshAll();
    }

    function insertPolygonRing(cx, cy, sides, aromatic, anchorAtom = null, fuseBond = null) {
        pushUndo();
        const r = sides === 3 ? 36 : (sides === 4 ? 40 : (sides === 5 ? 44 : 48));

        if (fuseBond) {
            const a1 = atoms.find(a => a.id === fuseBond.a1);
            const a2 = atoms.find(a => a.id === fuseBond.a2);
            if (a1 && a2) {
                const mx = (a1.x + a2.x) / 2, my = (a1.y + a2.y) / 2;
                const bLen = Math.hypot(a2.x - a1.x, a2.y - a1.y) || BOND_LEN;
                const ringR = bLen / (2 * Math.sin(Math.PI / sides));
                const apothem = ringR * Math.cos(Math.PI / sides);
                const ux = (a2.x - a1.x) / bLen, uy = (a2.y - a1.y) / bLen;
                let nx = -uy, ny = ux;
                const avgX = atoms.reduce((s, a) => s + a.x, 0) / atoms.length;
                const avgY = atoms.reduce((s, a) => s + a.y, 0) / atoms.length;
                if ((mx + nx * apothem - avgX) ** 2 + (my + ny * apothem - avgY) ** 2 < (mx - nx * apothem - avgX) ** 2 + (my - ny * apothem - avgY) ** 2) {
                    nx = -nx; ny = -ny;
                }
                const center = { x: mx + nx * apothem, y: my + ny * apothem };
                const ang1 = Math.atan2(a1.y - center.y, a1.x - center.x);
                const ang2 = Math.atan2(a2.y - center.y, a2.x - center.x);
                let step = (2 * Math.PI) / sides;
                const diff = Math.atan2(Math.sin(ang2 - ang1), Math.cos(ang2 - ang1));
                if (diff < 0) step = -step;

                const ringIds = [a1.id, a2.id];
                for (let i = 2; i < sides; i++) {
                    const ang = ang1 + step * i;
                    const px = Math.round(center.x + ringR * Math.cos(ang));
                    const py = Math.round(center.y + ringR * Math.sin(ang));
                    const near = atoms.find(a => Math.hypot(a.x - px, a.y - py) < 14);
                    if (near) {
                        ringIds.push(near.id);
                    } else {
                        const id = uid('a');
                        atoms.push({ id, el: 'C', x: px, y: py, z: aromatic ? 0 : (i % 2 ? 7 : -7), color: activeColor || undefined });
                        ringIds.push(id);
                    }
                }
                for (let i = 0; i < sides; i++) {
                    const u = ringIds[i], v = ringIds[(i + 1) % sides];
                    if (u === v) continue;
                    const exists = bonds.find(b => (b.a1 === u && b.a2 === v) || (b.a1 === v && b.a2 === u));
                    const ord = aromatic ? (i % 2 === 1 ? 2 : 1) : 1;
                    if (!exists) {
                        bonds.push({ id: uid('b'), a1: u, a2: v, order: ord, stereo: 'none', color: activeColor || undefined });
                    }
                }
                refreshAll();
                return;
            }
        }

        const baseAng = anchorAtom ? nextSproutAngle(anchorAtom) : -Math.PI / 2;
        const center = anchorAtom
            ? { x: anchorAtom.x + r * Math.cos(baseAng), y: anchorAtom.y + r * Math.sin(baseAng) }
            : { x: cx, y: cy };

        const ringIds = [];
        for (let i = 0; i < sides; i++) {
            const ang = baseAng + Math.PI + (2 * Math.PI / sides) * i;
            const px = Math.round(center.x + r * Math.cos(ang));
            const py = Math.round(center.y + r * Math.sin(ang));
            if (i === 0 && anchorAtom) {
                ringIds.push(anchorAtom.id);
            } else {
                const near = atoms.find(a => Math.hypot(a.x - px, a.y - py) < 14);
                if (near) {
                    ringIds.push(near.id);
                } else {
                    const id = uid('a');
                    atoms.push({ id, el: 'C', x: px, y: py, z: aromatic ? 0 : (i % 2 ? 7 : -7), color: activeColor || undefined });
                    ringIds.push(id);
                }
            }
        }
        for (let i = 0; i < sides; i++) {
            const a1 = ringIds[i];
            const a2 = ringIds[(i + 1) % sides];
            if (a1 === a2) continue;
            const exists = bonds.find(b => (b.a1 === a1 && b.a2 === a2) || (b.a1 === a2 && b.a2 === a1));
            const ord = aromatic ? (i % 2 === 0 ? 2 : 1) : 1;
            if (!exists) {
                bonds.push({ id: uid('b'), a1, a2, order: ord, stereo: 'none', color: activeColor || undefined });
            }
        }
        refreshAll();
    }

    function findRingContainingAtom(startId) {
        const adj = new Map(atoms.map(a => [a.id, []]));
        bonds.forEach(b => {
            if (adj.has(b.a1) && adj.has(b.a2)) {
                adj.get(b.a1).push(b.a2);
                adj.get(b.a2).push(b.a1);
            }
        });
        // BFS shortest cycle up to 20 atoms (supports standard rings & macrocycles)
        const nbrs = adj.get(startId) || [];
        let bestCycle = null;
        for (const first of nbrs) {
            const queue = [[startId, first]];
            const visited = new Set([startId, first]);
            while (queue.length) {
                const path = queue.shift();
                if (path.length > 20) continue;
                if (bestCycle && path.length >= bestCycle.length) continue;
                const cur = path[path.length - 1];
                for (const nxt of (adj.get(cur) || [])) {
                    if (nxt === startId && path.length >= 3) {
                        if (!bestCycle || path.length < bestCycle.length) bestCycle = [...path];
                    } else if (!visited.has(nxt)) {
                        visited.add(nxt);
                        queue.push([...path, nxt]);
                    }
                }
            }
        }
        return bestCycle;
    }

    function toggleRingFillAtAtom(atomId) {
        const cycle = findRingContainingAtom(atomId);
        if (!cycle) {
            if (typeof showToast === 'function') showToast(t('msg_e9dea1fa56'), true);
            return;
        }
        pushUndo();
        const key = [...cycle].sort().join(',');
        const idx = ringFills.findIndex(rf => [...(rf.atomIds || [])].sort().join(',') === key);
        const fillClr = activeColor || '#dbeafe';
        if (idx >= 0) {
            if (ringFills[idx].color === fillClr) ringFills.splice(idx, 1);
            else ringFills[idx].color = fillClr;
        } else {
            ringFills.push({ atomIds: cycle, color: fillClr });
        }
        refreshAll();
    }

    function loadPreset(name) {
        pushUndo();
        atoms = [];
        bonds = [];
        annotations = [];
        clearSelection();
        reset3DView();

        const addA = (el, x, y, z = 0) => {
            const id = uid('a');
            atoms.push({ id, el, x: Math.round(x), y: Math.round(y), z });
            return id;
        };
        const addB = (a1, a2, order = 1, stereo = 'none') => {
            if (!a1 || !a2 || a1 === a2) return;
            bonds.push({ id: uid('b'), a1, a2, order, stereo });
        };

        ringFills = [];
        if (name === 'naphthalene') {
            const c1 = addA('C', 298, 206, 0), c2 = addA('C', 298, 254, 0);
            const l1 = addA('C', 256, 182, 0), l2 = addA('C', 214, 206, 0), l3 = addA('C', 214, 254, 0), l4 = addA('C', 256, 278, 0);
            const r1 = addA('C', 340, 182, 0), r2 = addA('C', 382, 206, 0), r3 = addA('C', 382, 254, 0), r4 = addA('C', 340, 278, 0);
            addB(c1, c2, 2); addB(c1, l1, 1); addB(l1, l2, 2); addB(l2, l3, 1); addB(l3, l4, 2); addB(l4, c2, 1);
            addB(c1, r1, 1); addB(r1, r2, 2); addB(r2, r3, 1); addB(r3, r4, 2); addB(r4, c2, 1);
        } else if (name === 'cyclohexane_chair') {
            const pts = [[-46, 12, 10], [-14, -14, -10], [28, -4, 10], [46, -24, -10], [14, 2, 10], [-28, -8, -10]];
            const ids = pts.map(([dx, dy, z]) => addA('C', 340 + dx, 230 + dy, z));
            for (let i = 0; i < 6; i++) addB(ids[i], ids[(i + 1) % 6], 1);
        } else if (name === 'water') {
            const o = addA('O', 340, 200, 0);
            const h1 = addA('H', 292, 242, 16);
            const h2 = addA('H', 388, 242, -16);
            addB(o, h1, 1); addB(o, h2, 1);
        } else if (name === 'methane') {
            const c = addA('C', 340, 220, 0);
            addB(c, addA('H', 340, 165, 22), 1);
            addB(c, addA('H', 392, 246, 18), 1, 'wedge');
            addB(c, addA('H', 288, 246, -24), 1, 'hash');
            addB(c, addA('H', 340, 272, -14), 1);
        } else if (name === 'ethanol') {
            const c1 = addA('C', 270, 230, -8);
            const c2 = addA('C', 320, 200, 8);
            const o = addA('O', 370, 230, -6);
            const h = addA('H', 412, 205, 10);
            addB(c1, c2, 1); addB(c2, o, 1); addB(o, h, 1);
        } else if (name === 'paracetamol') {
            const ring = [];
            for (let i = 0; i < 6; i++) {
                const ang = (Math.PI / 3) * i;
                ring.push(addA('C', 310 + 48 * Math.cos(ang), 230 + 48 * Math.sin(ang), i % 2 ? 6 : -6));
            }
            for (let i = 0; i < 6; i++) addB(ring[i], ring[(i + 1) % 6], i % 2 === 0 ? 2 : 1);
            const oh = addA('O', 214, 230, 8);
            const h = addA('H', 186, 202, -8);
            addB(ring[3], oh, 1); addB(oh, h, 1);
            const nh = addA('N', 406, 230, -6);
            const nhH = addA('H', 430, 268, 12);
            const cCarb = addA('C', 452, 204, 6);
            const oCarb = addA('O', 452, 156, 14);
            const ch3 = addA('C', 498, 230, -10);
            addB(ring[0], nh, 1); addB(nh, nhH, 1); addB(nh, cCarb, 1); addB(cCarb, oCarb, 2); addB(cCarb, ch3, 1);
        } else if (name === 'aspirin') {
            const ring = [];
            for (let i = 0; i < 6; i++) {
                const ang = (Math.PI / 3) * i - Math.PI / 6;
                ring.push(addA('C', 300 + 48 * Math.cos(ang), 235 + 48 * Math.sin(ang), i % 2 ? 7 : -7));
            }
            for (let i = 0; i < 6; i++) addB(ring[i], ring[(i + 1) % 6], i % 2 === 0 ? 2 : 1);
            const cAcid = addA('C', 350, 165, 10);
            const o1 = addA('O', 402, 152, 18);
            const o2 = addA('O', 345, 114, -4);
            const hAcid = addA('H', 382, 92, -12);
            addB(ring[4], cAcid, 1); addB(cAcid, o1, 2); addB(cAcid, o2, 1); addB(o2, hAcid, 1);
            const oEst = addA('O', 392, 260, -10);
            const cEst = addA('C', 440, 232, -14);
            const oKet = addA('O', 440, 182, -6);
            const cMe = addA('C', 488, 260, 12);
            addB(ring[3], oEst, 1); addB(oEst, cEst, 1); addB(cEst, oKet, 2); addB(cEst, cMe, 1);
        } else if (name === 'caffeine') {
            const n1 = addA('N', 280, 185, 6);
            const c2 = addA('C', 325, 160, -5);
            const n3 = addA('N', 370, 185, 5);
            const c4 = addA('C', 370, 238, -6);
            const c5 = addA('C', 325, 262, 8);
            const c6 = addA('C', 280, 238, -4);
            addB(n1, c2, 1); addB(c2, n3, 1); addB(n3, c4, 1);
            addB(c4, c5, 2); addB(c5, c6, 1); addB(c6, n1, 1);
            addB(c2, addA('O', 325, 112, -14), 2);
            addB(c6, addA('O', 235, 262, -12), 2);
            addB(n1, addA('C', 235, 160, 14), 1);
            addB(n3, addA('C', 415, 160, 12), 1);
            const n7 = addA('N', 336, 312, 12);
            const c8 = addA('C', 387, 318, 18);
            const n9 = addA('N', 408, 272, 12);
            // imidazole ring: C5-N7, N7-C8, C8=N9, N9-C4 (caffeine connectivity)
            addB(c5, n7, 1); addB(n7, c8, 1); addB(c8, n9, 2); addB(n9, c4, 1);
            addB(n7, addA('C', 316, 334, -12), 1);
        } else if (name === 'glucose') {
            const pts = [
                ['C', 275, 230, 12],
                ['C', 315, 265, -12],
                ['C', 370, 265, 12],
                ['C', 405, 230, -12],
                ['C', 365, 195, 12],
                ['O', 310, 195, -10]
            ].map(([el, x, y, z]) => addA(el, x, y, z));
            for (let i = 0; i < 6; i++) addB(pts[i], pts[(i + 1) % 6], 1);
            addB(pts[0], addA('O', 230, 245, -14), 1, 'hash');
            addB(pts[1], addA('O', 295, 312, 16), 1, 'wedge');
            addB(pts[2], addA('O', 392, 312, -16), 1, 'hash');
            addB(pts[3], addA('O', 452, 230, 16), 1, 'wedge');
            const c6 = addA('C', 385, 148, -14);
            addB(pts[4], c6, 1, 'wedge');
            addB(c6, addA('O', 432, 136, 12), 1);
        } else {
            const ring = [];
            for (let i = 0; i < 6; i++) {
                const ang = (Math.PI / 3) * i - Math.PI / 6;
                ring.push(addA('C', 340 + 52 * Math.cos(ang), 230 + 52 * Math.sin(ang), 0));
            }
            for (let i = 0; i < 6; i++) addB(ring[i], ring[(i + 1) % 6], i % 2 === 0 ? 2 : 1);
        }

        refreshAll();
    }

    function implicitHCount(atom) {
        if (typeof atom.hExplicit === 'number') return atom.hExplicit;   // written in brackets, e.g. [NH4+]
        const el = atom.el || 'C';
        const stdVal = VALENCE[el];
        if (!stdVal || el === 'H') return 0;
        let used = 0;
        bonds.forEach(b => {
            if (b.a1 === atom.id || b.a2 === atom.id) used += Number(b.order) || 1;
        });
        const chg = Number(atom.charge) || 0;
        const rad = atom.radical ? 1 : 0;
        const adjVal = (el === 'C') ? Math.max(0, stdVal - Math.abs(chg) - rad) : Math.max(0, stdVal + chg - rad);
        return Math.max(0, adjVal - used);
    }

    function computeFormulaAndMass() {
        if (!atoms.length) return { formula: 'Empty', exactMass: '0.0000', mw: '0.00', logP: '0.00', tpsa: '0.0', hbd: 0, hba: 0 };
        const counts = {};
        let mw = 0;
        let exact = 0;
        let hasUnknownMass = false;
        let netCharge = 0;
        let logP = 0;
        let tpsa = 0;
        let hbd = 0;
        let hba = 0;

        atoms.forEach(a => {
            const el = a.el || 'C';
            counts[el] = (counts[el] || 0) + 1;
            if (ATOM_MASS[el] === undefined || EXACT_MASS[el] === undefined) {
                hasUnknownMass = true;
            } else {
                mw += ATOM_MASS[el];
                exact += EXACT_MASS[el];
            }
            netCharge += Number(a.charge) || 0;

            const impH = implicitHCount(a);
            if (impH > 0) {
                counts.H = (counts.H || 0) + impH;
                mw += impH * ATOM_MASS.H;
                exact += impH * EXACT_MASS.H;
            }

            if (el === 'C') logP += 0.144 + impH * 0.123;
            else if (el === 'O') {
                logP += -0.289;
                hba += 1;
                if (impH > 0) { hbd += 1; tpsa += 20.23; }
                else tpsa += 17.07;
            } else if (el === 'N') {
                logP += -0.480;
                hba += 1;
                if (impH > 0) { hbd += 1; tpsa += impH === 1 ? 12.03 : 26.02; }
                else tpsa += 3.24;
            } else if (el === 'S') {
                logP += 0.648;
                tpsa += 25.30;
            } else if (el === 'P') {
                logP += 0.861;
                tpsa += 13.59;
            } else if (el === 'F') logP += 0.412;
            else if (el === 'Cl') logP += 0.689;
            else if (el === 'Br') logP += 0.845;
            else if (el === 'I') logP += 1.150;
        });

        const order = ['C', 'H', 'Br', 'Cl', 'F', 'I', 'N', 'O', 'P', 'S'];
        const keys = [...order.filter(k => counts[k]), ...Object.keys(counts).filter(k => !order.includes(k)).sort()];
        let formula = keys.map(k => `${k}${counts[k] > 1 ? counts[k] : ''}`).join('');
        if (netCharge !== 0) {
            const absC = Math.abs(netCharge);
            formula += netCharge > 0 ? (absC > 1 ? `+${absC}` : '+') : (absC > 1 ? `-${absC}` : '-');
        }
        return {
            formula,
            exactMass: hasUnknownMass ? 'n/a' : Number(exact.toPrecision(12)).toFixed(4),
            mw: hasUnknownMass ? 'n/a' : roundHalfUp(mw, 2),
            logP: logP.toFixed(2),
            tpsa: tpsa.toFixed(1),
            hbd,
            hba
        };
    }

    function updateFormulaBadge() {
        const badge = document.getElementById('chem-formula-badge');
        const propsBadge = document.getElementById('chem-props-badge');
        const info = computeFormulaAndMass();
        if (badge) badge.textContent = `Formula: ${info.formula} · Exact Mass: ${info.exactMass} · MW: ${info.mw}`;
        if (propsBadge) propsBadge.textContent = `cLogP: ${info.logP} · TPSA: ${info.tpsa} Å² · HBD: ${info.hbd} · HBA: ${info.hba}`;

        const svg = document.getElementById('chem-2d-svg');
        if (svg) {
            svg.setAttribute(
                'aria-label',
                `2D Chemical Structure Editor: ${info.formula}, ${atoms.length} atoms, ${bonds.length} bonds. Use bracket keys to cycle atoms, arrow keys to move, Enter to rename.`
            );
        }
        const c3 = document.getElementById('chem-3d-canvas');
        if (c3) {
            c3.setAttribute(
                'aria-label',
                `3D Molecular Model of ${info.formula} in ${model3DStyle} style. Use arrow keys to rotate and plus or minus keys to zoom.`
            );
        }
    }

    function generateSmiles() {
        if (!atoms.length) return '';
        const adj = new Map(atoms.map(a => [a.id, []]));
        bonds.forEach(b => {
            if (adj.has(b.a1) && adj.has(b.a2)) {
                adj.get(b.a1).push({ to: b.a2, order: b.order || 1, id: b.id });
                adj.get(b.a2).push({ to: b.a1, order: b.order || 1, id: b.id });
            }
        });
        const byId = new Map(atoms.map(a => [a.id, a]));
        const visitedAtoms = new Set();
        const usedBonds = new Set();
        const ringClosures = new Map();
        let nextRingNum = 1;

        // Iterative DFS to mark spanning-tree bonds and ring closures
        const dfsMarkIter = (startId) => {
            visitedAtoms.add(startId);
            const stack = [{ u: startId, parent: null, idx: 0 }];
            while (stack.length) {
                const frame = stack[stack.length - 1];
                const edges = adj.get(frame.u) || [];
                if (frame.idx >= edges.length) {
                    stack.pop();
                    continue;
                }
                const edge = edges[frame.idx++];
                if (edge.to === frame.parent) continue;
                if (visitedAtoms.has(edge.to)) {
                    if (!ringClosures.has(edge.id)) {
                        ringClosures.set(edge.id, nextRingNum++);
                    }
                } else {
                    usedBonds.add(edge.id);
                    visitedAtoms.add(edge.to);
                    stack.push({ u: edge.to, parent: frame.u, idx: 0 });
                }
            }
        };
        atoms.forEach(a => { if (!visitedAtoms.has(a.id)) dfsMarkIter(a.id); });

        visitedAtoms.clear();
        const bondSym = (ord) => ord === 2 ? '=' : (ord === 3 ? '#' : '');
        const atomSym = (a) => {
            const chg = Number(a.charge) || 0;
            if (chg !== 0 || a.radical) {
                const cStr = chg > 0 ? `+${chg > 1 ? chg : ''}` : (chg < 0 ? `-${Math.abs(chg) > 1 ? Math.abs(chg) : ''}` : '');
                return `[${a.el}${cStr}]`;
            }
            return ['C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'B'].includes(a.el) ? a.el : `[${a.el}]`;
        };

        // Iterative SMILES builder matching recursive DFS traversal order
        const dfsBuildIter = (startId) => {
            const out = [];
            const stack = [{ type: 'node', u: startId, parent: null }];
            while (stack.length) {
                const item = stack.pop();
                if (item.type === 'str') {
                    out.push(item.text);
                    continue;
                }
                const { u, parent } = item;
                if (visitedAtoms.has(u)) continue;
                visitedAtoms.add(u);
                const a = byId.get(u);
                out.push(atomSym(a));
                const treeKids = [];
                for (const edge of (adj.get(u) || [])) {
                    if (edge.to === parent) continue;
                    if (ringClosures.has(edge.id)) {
                        out.push(`${bondSym(edge.order)}${ringClosures.get(edge.id)}`);
                    } else if (!visitedAtoms.has(edge.to) && usedBonds.has(edge.id)) {
                        treeKids.push(edge);
                    }
                }
                for (let idx = treeKids.length - 1; idx >= 0; idx--) {
                    const edge = treeKids[idx];
                    const isBranch = idx < treeKids.length - 1;
                    if (isBranch) stack.push({ type: 'str', text: ')' });
                    stack.push({ type: 'node', u: edge.to, parent: u });
                    const bSym = bondSym(edge.order);
                    if (bSym) stack.push({ type: 'str', text: bSym });
                    if (isBranch) stack.push({ type: 'str', text: '(' });
                }
            }
            return out.join('');
        };

        const parts = [];
        atoms.forEach(a => {
            if (!visitedAtoms.has(a.id)) parts.push(dfsBuildIter(a.id));
        });
        return parts.join('.');
    }

    function buildFromSmiles(smilesStr) {
        const s = String(smilesStr || '').trim();
        if (!s) return false;
        const newAtoms = [];
        const newBonds = [];
        const ringMap = new Map();
        const stack = [];
        let prevIdx = null;
        let pendingOrder = 1;
        let i = 0;

        while (i < s.length) {
            const ch = s[i];
            if (ch === ' ') { i++; continue; }
            if (ch === '.') { prevIdx = null; pendingOrder = 1; i++; continue; }
            if (ch === '-') { pendingOrder = 1; i++; continue; }
            if (ch === '=') { pendingOrder = 2; i++; continue; }
            if (ch === '#') { pendingOrder = 3; i++; continue; }
            if (ch === ':') { pendingOrder = 1; i++; continue; }
            if (ch === '/' || ch === '\\') { i++; continue; }
            if (ch === '(') {
                stack.push(prevIdx);
                i++;
                continue;
            }
            if (ch === ')') {
                if (!stack.length) return false;          // a closing bracket with nothing open
                prevIdx = stack.pop();
                pendingOrder = 1;
                i++;
                continue;
            }
            if (/[0-9]/.test(ch)) {
                const rNum = ch;
                if (ringMap.has(rNum)) {
                    const targetIdx = ringMap.get(rNum);
                    ringMap.delete(rNum);
                    if (prevIdx !== null && targetIdx !== prevIdx) {
                        newBonds.push({ a1: targetIdx, a2: prevIdx, order: pendingOrder, isAromatic: false });
                    }
                } else if (prevIdx !== null) {
                    ringMap.set(rNum, prevIdx);
                }
                pendingOrder = 1;
                i++;
                continue;
            }

            let el = null;
            let aromatic = false;
            let charge = 0;
            let bracketH = null;
            if (ch === '[') {
                const closeIdx = s.indexOf(']', i);
                if (closeIdx === -1) return false;
                const inside = s.slice(i + 1, closeIdx);
                const m = inside.match(/^\d*([A-Z][a-z]?|[cnospb])/);
                if (!m) return false;
                el = m[1][0].toUpperCase() + (m[1].length > 1 && /^[a-z]$/.test(m[1][1]) ? m[1][1] : '');
                // a bracket atom carries exactly the hydrogens written in it ([NH4+] has 4, [N+] has none)
                const hm = inside.match(/H(\d*)/);
                bracketH = el === 'H' ? 0 : (hm ? (hm[1] ? parseInt(hm[1], 10) : 1) : 0);
                if (inside.includes('+')) {
                    const cm = inside.match(/\+(\d*)/);
                    charge = cm && cm[1] ? parseInt(cm[1], 10) : 1;
                } else if (inside.includes('-')) {
                    const cm = inside.match(/-(\d*)/);
                    charge = cm && cm[1] ? -parseInt(cm[1], 10) : -1;
                }
                i = closeIdx + 1;
            } else if (/[cnospb]/.test(ch)) {
                el = ch.toUpperCase();
                aromatic = true;
                i++;
            } else if (/[A-Z]/.test(ch)) {
                const two = s.slice(i, i + 2);
                if (['Cl', 'Br', 'Si', 'Se', 'Na', 'Li', 'Mg', 'Al', 'Fe', 'Cu', 'Zn'].includes(two)) {
                    el = two;
                    i += 2;
                } else {
                    el = ch;
                    i++;
                }
            } else {
                return false;                       // unknown character: refuse rather than guess
            }

            const idx = newAtoms.length;
            if (!KNOWN_SMILES_ELEMENTS.has(el)) return false;      // an unknown symbol is refused, not drawn
            newAtoms.push({ id: uid('a'), el, x: 340, y: 230, z: 0, charge, aromatic, color: activeColor || undefined, hExplicit: bracketH });
            if (prevIdx !== null) {
                const aromBond = aromatic && newAtoms[prevIdx].aromatic && pendingOrder === 1;
                newBonds.push({ a1: prevIdx, a2: idx, order: pendingOrder, isAromatic: aromBond });
            }
            prevIdx = idx;
            pendingOrder = 1;
        }

        // unbalanced parentheses or an unclosed ring number: the structure would be wrong, so refuse it
        if (stack.length || ringMap.size) return false;
        if (!newAtoms.length) return false;

        let aromToggle = true;
        newBonds.forEach(b => {
            if (b.isAromatic) {
                b.order = aromToggle ? 2 : 1;
                aromToggle = !aromToggle;
            }
        });

        const adj = Array.from({ length: newAtoms.length }, () => []);
        newBonds.forEach(b => {
            adj[b.a1].push(b.a2);
            adj[b.a2].push(b.a1);
        });

        const placed = new Set();
        const findCycle = (start) => {
            let best = null;
            const dfs = (cur, path, vis) => {
                if (path.length > 8) return;
                for (const nxt of adj[cur]) {
                    if (nxt === start && path.length >= 3) {
                        if (!best || path.length < best.length) best = [...path];
                    } else if (!vis.has(nxt)) {
                        vis.add(nxt); path.push(nxt);
                        dfs(nxt, path, vis);
                        path.pop(); vis.delete(nxt);
                    }
                }
            };
            dfs(start, [start], new Set([start]));
            return best;
        };

        for (let idx = 0; idx < newAtoms.length; idx++) {
            if (placed.has(idx)) continue;
            const cyc = findCycle(idx);
            if (cyc && cyc.every(v => !placed.has(v))) {
                const r = cyc.length === 5 ? 44 : 48;
                cyc.forEach((v, k) => {
                    const ang = -Math.PI / 2 + (2 * Math.PI / cyc.length) * k;
                    newAtoms[v].x = Math.round(340 + r * Math.cos(ang));
                    newAtoms[v].y = Math.round(230 + r * Math.sin(ang));
                    placed.add(v);
                });
            }
        }

        if (!placed.has(0)) {
            newAtoms[0].x = 260;
            newAtoms[0].y = 230;
            placed.add(0);
        }

        const queue = [...placed];
        while (queue.length) {
            const u = queue.shift();
            const nbrs = adj[u].filter(v => !placed.has(v));
            const existingAngles = adj[u].filter(v => placed.has(v)).map(v => Math.atan2(newAtoms[v].y - newAtoms[u].y, newAtoms[v].x - newAtoms[u].x));
            nbrs.forEach((v, k) => {
                let ang = -Math.PI / 6 + k * (2 * Math.PI / 3);
                if (existingAngles.length === 1) {
                    ang = existingAngles[0] + (k === 0 ? (2 * Math.PI / 3) : -(2 * Math.PI / 3));
                } else if (existingAngles.length >= 2) {
                    ang = existingAngles[0] + Math.PI + k * 0.9;
                }
                newAtoms[v].x = Math.max(24, Math.min(656, Math.round(newAtoms[u].x + BOND_LEN * Math.cos(ang))));
                newAtoms[v].y = Math.max(24, Math.min(436, Math.round(newAtoms[u].y + BOND_LEN * Math.sin(ang))));
                newAtoms[v].z = (v % 2 ? 8 : -8);
                placed.add(v);
                queue.push(v);
            });
        }

        const cx = newAtoms.reduce((acc, a) => acc + a.x, 0) / newAtoms.length;
        const cy = newAtoms.reduce((acc, a) => acc + a.y, 0) / newAtoms.length;
        newAtoms.forEach(a => {
            a.x = Math.max(24, Math.min(656, Math.round(a.x + (340 - cx))));
            a.y = Math.max(24, Math.min(436, Math.round(a.y + (230 - cy))));
            delete a.aromatic;
        });

        pushUndo();
        atoms = newAtoms;
        bonds = newBonds.map(b => ({
            id: uid('b'),
            a1: newAtoms[b.a1].id,
            a2: newAtoms[b.a2].id,
            order: b.order,
            stereo: 'none',
            color: activeColor || undefined
        }));
        annotations = [];
        ringFills = [];
        clearSelection();
        refreshAll();
        return true;
    }

    // ===== ChemDraw ACS Rendering & Geometry Helpers =====
    function findRingCenterForBond(bond, byId) {
        const adj = new Map(atoms.map(a => [a.id, []]));
        bonds.forEach(b => {
            if (b.id === bond.id) return;
            if (adj.has(b.a1) && adj.has(b.a2)) {
                adj.get(b.a1).push(b.a2);
                adj.get(b.a2).push(b.a1);
            }
        });
        // BFS from bond.a1 to bond.a2 without using bond itself (max ring size 8)
        const queue = [[bond.a1]];
        const visited = new Set([bond.a1]);
        while (queue.length) {
            const path = queue.shift();
            if (path.length >= 8) continue;
            const cur = path[path.length - 1];
            for (const nxt of (adj.get(cur) || [])) {
                if (nxt === bond.a2 && path.length >= 2) {
                    const ringIds = [...path, bond.a2];
                    const pts = ringIds.map(id => byId.get(id)).filter(Boolean);
                    if (pts.length >= 3) {
                        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
                        const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
                        return { x: cx, y: cy };
                    }
                } else if (!visited.has(nxt)) {
                    visited.add(nxt);
                    queue.push([...path, nxt]);
                }
            }
        }
        return null;
    }

    function isValenceExceeded(atom) {
        const el = atom.el || 'C';
        const stdVal = VALENCE[el];
        if (!stdVal) return false;
        let used = 0;
        bonds.forEach(b => {
            if (b.a1 === atom.id || b.a2 === atom.id) used += Number(b.order) || 1;
        });
        const chg = Number(atom.charge) || 0;
        const rad = atom.radical ? 1 : 0;
        // Allow hypervalent S (up to 6) and P (up to 5)
        const maxVal = el === 'S' ? 6 : (el === 'P' ? 5 : ((el === 'C') ? Math.max(0, stdVal - Math.abs(chg) - rad) : Math.max(0, stdVal + chg - rad)));
        return used > maxVal;
    }

    function snapBondEndpoint(srcAtom, rawPt, freeAngle = false) {
        // Snap to existing nearby atom first
        const near = atoms.find(a => a.id !== srcAtom.id && Math.hypot(a.x - rawPt.x, a.y - rawPt.y) < 18);
        if (near) return { x: near.x, y: near.y, snappedAtom: near };
        if (freeAngle) return { x: rawPt.x, y: rawPt.y, snappedAtom: null };
        const dx = rawPt.x - srcAtom.x;
        const dy = rawPt.y - srcAtom.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 10) return { x: rawPt.x, y: rawPt.y, snappedAtom: null };
        const ang = Math.atan2(dy, dx);
        const snappedAng = Math.round(ang / (Math.PI / 6)) * (Math.PI / 6); // 30-degree increments
        return {
            x: Math.max(16, Math.min(664, Math.round(srcAtom.x + BOND_LEN * Math.cos(snappedAng)))),
            y: Math.max(16, Math.min(444, Math.round(srcAtom.y + BOND_LEN * Math.sin(snappedAng)))),
            snappedAtom: null
        };
    }

    function clean2DStructure() {
        if (!atoms.length) return;
        pushUndo();
        const byId = new Map(atoms.map(a => [a.id, a]));
        for (let iter = 0; iter < 14; iter++) {
            const forces = new Map(atoms.map(a => [a.id, { fx: 0, fy: 0 }]));
            // Pull bonded atoms toward BOND_LEN
            bonds.forEach(b => {
                const a = byId.get(b.a1), c = byId.get(b.a2);
                if (!a || !c) return;
                const dx = c.x - a.x, dy = c.y - a.y;
                const d = Math.hypot(dx, dy) || 1;
                const diff = (d - BOND_LEN) * 0.28;
                const ux = dx / d, uy = dy / d;
                forces.get(a.id).fx += ux * diff;
                forces.get(a.id).fy += uy * diff;
                forces.get(c.id).fx -= ux * diff;
                forces.get(c.id).fy -= uy * diff;
            });
            // Gently repel overlapping non-bonded atoms
            for (let i = 0; i < atoms.length; i++) {
                for (let j = i + 1; j < atoms.length; j++) {
                    const a = atoms[i], c = atoms[j];
                    const dx = c.x - a.x, dy = c.y - a.y;
                    const d = Math.hypot(dx, dy) || 1;
                    if (d < 32) {
                        const push = (32 - d) * 0.22;
                        const ux = dx / d, uy = dy / d;
                        forces.get(a.id).fx -= ux * push;
                        forces.get(a.id).fy -= uy * push;
                        forces.get(c.id).fx += ux * push;
                        forces.get(c.id).fy += uy * push;
                    }
                }
            }
            atoms.forEach(a => {
                const f = forces.get(a.id);
                a.x += f.fx;
                a.y += f.fy;
            });
        }
        // Re-center on 680x460 canvas
        const cx = atoms.reduce((s, a) => s + a.x, 0) / atoms.length;
        const cy = atoms.reduce((s, a) => s + a.y, 0) / atoms.length;
        atoms.forEach((a) => {
            a.x = Math.max(24, Math.min(656, Math.round(a.x + (340 - cx))));
            a.y = Math.max(24, Math.min(436, Math.round(a.y + (230 - cy))));
        });
        computeClean3DZ();
        refreshAll();
    }

    function render2DCanvas() {
        const svg = document.getElementById('chem-2d-svg');
        if (!svg) return;
        const byId = new Map(atoms.map(a => [a.id, a]));
        const degreeMap = new Map(atoms.map(a => [a.id, 0]));
        bonds.forEach(b => {
            degreeMap.set(b.a1, (degreeMap.get(b.a1) || 0) + 1);
            degreeMap.set(b.a2, (degreeMap.get(b.a2) || 0) + 1);
        });

        let out = '';

        if (traceImageUrl && !suppressTraceOverlay) {
            const tw = 680 * traceScale;
            const th = 460 * traceScale;
            const tx = (680 - tw) / 2;
            const ty = (460 - th) / 2;
            out += `<image href="${esc(traceImageUrl)}" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${tw.toFixed(1)}" height="${th.toFixed(1)}" preserveAspectRatio="xMidYMid meet" opacity="${traceOpacity}" pointer-events="none"/>`;
        }

        ringFills.forEach(rf => {
            const pts = (rf.atomIds || []).map(id => byId.get(id)).filter(Boolean);
            if (pts.length >= 3) {
                const polyStr = pts.map(p => `${p.x},${p.y}`).join(' ');
                out += `<polygon points="${polyStr}" fill="${esc(safeSvgColor(rf.color, '#dbeafe'))}" fill-opacity="0.46" stroke="none"/>`;
            }
        });

        if (!suppressGroupOverlay) {
            groups.forEach(g => {
                const pts = atoms.filter(a => a.groupId === g.id);
                if (!pts.length) return;
                const pad = 20;
                const x0 = minVal(pts, p => p.x) - pad;
                const y0 = minVal(pts, p => p.y) - pad;
                const x1 = maxVal(pts, p => p.x) + pad;
                const y1 = maxVal(pts, p => p.y) + pad;
                const picked = pts.every(p => selectedAtomIds.has(p.id));
                out += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="12" fill="rgba(37,99,235,${picked ? 0.08 : 0.03})" stroke="#2563eb" stroke-width="${picked ? 1.6 : 1}" stroke-dasharray="5 4" pointer-events="none"/>`;
                out += `<text x="${x0 + 8}" y="${y0 + 12}" font-size="10" font-weight="700" fill="#2563eb" font-family="system-ui, sans-serif" pointer-events="none">${esc(g.name)}</text>`;
            });
        }

        annotations.forEach(ann => {
            const isSel = selectedAnnId === ann.id;
            const isHov = hoverAnnId === ann.id;
            const clr = (isSel || isHov) ? '#2563eb' : safeSvgColor(ann.color, '#0f172a');
            if (ann.type === 'rxn_arrow' || ann.type === 'eq_arrow') {
                const dx = ann.x2 - ann.x1, dy = ann.y2 - ann.y1;
                const len = Math.hypot(dx, dy) || 1;
                const ux = dx / len, uy = dy / len;
                const nx = -uy, ny = ux;
                const halo = isSel ? `<line x1="${ann.x1}" y1="${ann.y1}" x2="${ann.x2}" y2="${ann.y2}" stroke="rgba(37,99,235,0.22)" stroke-width="10" stroke-linecap="round"/>` : '';
                const mx = (ann.x1 + ann.x2) / 2;
                const my = (ann.y1 + ann.y2) / 2;
                const topCond = ann.topText ? `<text x="${(mx + nx * 13).toFixed(1)}" y="${(my + ny * 13).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="600" fill="${esc(safeSvgColor(ann.color, '#0f5e5e'))}" font-family="system-ui, sans-serif">${esc(ann.topText)}</text>` : '';
                const botCond = ann.botText ? `<text x="${(mx - nx * 14).toFixed(1)}" y="${(my - ny * 14).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="10.5" font-weight="600" fill="${esc(safeSvgColor(ann.color, '#475569'))}" font-family="system-ui, sans-serif">${esc(ann.botText)}</text>` : '';

                if (ann.type === 'rxn_arrow') {
                    const hx = ann.x2 - ux * 11, hy = ann.y2 - uy * 11;
                    out += `<g data-ann-id="${esc(ann.id)}" style="cursor:pointer;">
                        ${halo}
                        <line x1="${ann.x1}" y1="${ann.y1}" x2="${ann.x2}" y2="${ann.y2}" stroke="transparent" stroke-width="14"/>
                        <line x1="${ann.x1}" y1="${ann.y1}" x2="${ann.x2}" y2="${ann.y2}" stroke="${clr}" stroke-width="2.2"/>
                        <polygon points="${ann.x2},${ann.y2} ${hx + nx * 5},${hy + ny * 5} ${hx - nx * 5},${hy - ny * 5}" fill="${clr}"/>
                        ${topCond}${botCond}
                    </g>`;
                } else {
                    const off = 3.5;
                    out += `<g data-ann-id="${esc(ann.id)}" style="cursor:pointer;">
                        ${halo}
                        <line x1="${ann.x1}" y1="${ann.y1}" x2="${ann.x2}" y2="${ann.y2}" stroke="transparent" stroke-width="14"/>
                        <line x1="${ann.x1 + nx * off}" y1="${ann.y1 + ny * off}" x2="${ann.x2 + nx * off}" y2="${ann.y2 + ny * off}" stroke="${clr}" stroke-width="1.8"/>
                        <polyline points="${ann.x2 - ux * 9 + nx * (off + 4)},${ann.y2 - uy * 9 + ny * (off + 4)} ${ann.x2 + nx * off},${ann.y2 + ny * off}" fill="none" stroke="${clr}" stroke-width="1.8"/>
                        <line x1="${ann.x1 - nx * off}" y1="${ann.y1 - ny * off}" x2="${ann.x2 - nx * off}" y2="${ann.y2 - ny * off}" stroke="${clr}" stroke-width="1.8"/>
                        <polyline points="${ann.x1 + ux * 9 - nx * (off + 4)},${ann.y1 + uy * 9 - ny * (off + 4)} ${ann.x1 - nx * off},${ann.y1 - ny * off}" fill="none" stroke="${clr}" stroke-width="1.8"/>
                        ${topCond}${botCond}
                    </g>`;
                }
            } else if (ann.type === 'plus') {
                const ring = isSel ? `<circle cx="${ann.x}" cy="${ann.y}" r="13" fill="rgba(37,99,235,0.14)" stroke="#2563eb" stroke-width="1.4"/>` : '';
                out += `<g data-ann-id="${esc(ann.id)}" style="cursor:pointer;">${ring}<text x="${ann.x}" y="${ann.y}" text-anchor="middle" dominant-baseline="central" font-size="22" font-weight="700" fill="${clr}">+</text></g>`;
            } else if (ann.type === 'curve_arrow') {
                const dx = ann.x2 - ann.x1, dy = ann.y2 - ann.y1;
                const len = Math.hypot(dx, dy) || 1;
                const nx = -dy / len, ny = dx / len;
                const bend = Math.min(34, Math.max(18, len * 0.32));
                const cx = (ann.x1 + ann.x2) / 2 + nx * bend;
                const cy = (ann.y1 + ann.y2) / 2 + ny * bend;
                const tx = ann.x2 - cx, ty = ann.y2 - cy;
                const tLen = Math.hypot(tx, ty) || 1;
                const ux = tx / tLen, uy = ty / tLen;
                const pnx = -uy, pny = ux;
                const hx = ann.x2 - ux * 10, hy = ann.y2 - uy * 10;
                out += `<g data-ann-id="${esc(ann.id)}" style="cursor:pointer;">
                    <path d="M ${ann.x1} ${ann.y1} Q ${Math.round(cx)} ${Math.round(cy)} ${ann.x2} ${ann.y2}" fill="none" stroke="transparent" stroke-width="14"/>
                    <path d="M ${ann.x1} ${ann.y1} Q ${Math.round(cx)} ${Math.round(cy)} ${ann.x2} ${ann.y2}" fill="none" stroke="${clr}" stroke-width="1.9"/>
                    <polygon points="${ann.x2},${ann.y2} ${Math.round(hx + pnx * 4.5)},${Math.round(hy + pny * 4.5)} ${Math.round(hx - pnx * 4.5)},${Math.round(hy - pny * 4.5)}" fill="${clr}"/>
                </g>`;
            } else if (ann.type === 'bracket') {
                const xMin = Math.min(ann.x1, ann.x2), xMax = Math.max(ann.x1, ann.x2);
                const yMin = Math.min(ann.y1, ann.y2), yMax = Math.max(ann.y1, ann.y2);
                const lip = 10;
                out += `<g data-ann-id="${esc(ann.id)}" style="cursor:pointer;">
                    <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" fill="transparent"/>
                    <polyline points="${xMin + lip},${yMin} ${xMin},${yMin} ${xMin},${yMax} ${xMin + lip},${yMax}" fill="none" stroke="${clr}" stroke-width="2.2"/>
                    <polyline points="${xMax - lip},${yMin} ${xMax},${yMin} ${xMax},${yMax} ${xMax - lip},${yMax}" fill="none" stroke="${clr}" stroke-width="2.2"/>
                    <text x="${xMax + 5}" y="${yMax + 2}" font-size="12" font-style="italic" font-weight="700" fill="${clr}" font-family="system-ui, sans-serif">${esc(ann.sub || 'n')}</text>
                </g>`;
            } else if (ann.type === 'text') {
                const tClr = (isSel || isHov) ? '#2563eb' : safeSvgColor(ann.color, '#1e3a8a');
                const ring = isSel ? `<rect x="${ann.x - 36}" y="${ann.y - 12}" width="72" height="24" rx="5" fill="rgba(37,99,235,0.12)" stroke="#2563eb" stroke-width="1.3"/>` : '';
                out += `<g data-ann-id="${esc(ann.id)}" style="cursor:pointer;">${ring}<text x="${ann.x}" y="${ann.y}" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="600" fill="${tClr}" font-family="system-ui, sans-serif">${esc(ann.text || 'Reagent')}</text></g>`;
            }
        });

        const isDark = document.body.classList.contains('tl-dark');
        const defaultInk = isDark ? '#e2e8f0' : '#0f172a';
        const labelBg = isDark ? '#0b161a' : '#ffffff';

        bonds.forEach(b => {
            const a = byId.get(b.a1);
            const c = byId.get(b.a2);
            if (!a || !c) return;
            const dx = c.x - a.x, dy = c.y - a.y;
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len, ny = dx / len;
            const isSel = selectedBondId === b.id;
            const isHover = hoverBondId === b.id;
            const strokeClr = (isSel || isHover) ? '#2563eb' : safeSvgColor(b.color, defaultInk);

            out += `<g class="chem-bond-group" data-bond-id="${esc(b.id)}" style="cursor:pointer;">`;
            if (isSel) {
                out += `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="rgba(37, 99, 235, 0.22)" stroke-width="10" stroke-linecap="round"/>`;
            }
            out += `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="transparent" stroke-width="14"/>`;

            if (b.stereo === 'wedge') {
                const wHalf = 5.5;
                out += `<polygon points="${a.x},${a.y} ${c.x + nx * wHalf},${c.y + ny * wHalf} ${c.x - nx * wHalf},${c.y - ny * wHalf}" fill="${strokeClr}"/>`;
            } else if (b.stereo === 'hash') {
                const steps = 6;
                for (let s = 1; s <= steps; s++) {
                    const t = s / (steps + 1);
                    const px = a.x + dx * t, py = a.y + dy * t;
                    const hw = 1.5 + t * 4.2;
                    out += `<line x1="${px + nx * hw}" y1="${py + ny * hw}" x2="${px - nx * hw}" y2="${py - ny * hw}" stroke="${strokeClr}" stroke-width="1.6"/>`;
                }
            } else if (b.stereo === 'bold') {
                out += `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="${strokeClr}" stroke-width="5.2" stroke-linecap="round"/>`;
            } else if (b.stereo === 'wavy') {
                const waves = Math.max(4, Math.round(len / 9));
                let dPath = `M ${a.x} ${a.y}`;
                for (let s = 0; s < waves; s++) {
                    const t1 = (s + 0.5) / waves;
                    const t2 = (s + 1) / waves;
                    const amp = (s % 2 === 0 ? 1 : -1) * 4.2;
                    const cx = a.x + dx * t1 + nx * amp;
                    const cy = a.y + dy * t1 + ny * amp;
                    const ex = a.x + dx * t2;
                    const ey = a.y + dy * t2;
                    dPath += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
                }
                out += `<path d="${dPath}" fill="none" stroke="${strokeClr}" stroke-width="2" stroke-linecap="round"/>`;
            } else if (b.stereo === 'dative') {
                const ux = dx / len, uy = dy / len;
                const hx = c.x - ux * 9.5, hy = c.y - uy * 9.5;
                out += `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="${strokeClr}" stroke-width="2" stroke-dasharray="4 2.5" stroke-linecap="round"/>`;
                out += `<polygon points="${c.x},${c.y} ${(hx + nx * 4.5).toFixed(1)},${(hy + ny * 4.5).toFixed(1)} ${(hx - nx * 4.5).toFixed(1)},${(hy - ny * 4.5).toFixed(1)}" fill="${strokeClr}"/>`;
            } else {
                const ord = Number(b.order) || 1;
                if (ord === 2) {
                    const ringCenter = findRingCenterForBond(b, byId);
                    if (ringCenter) {
                        // ChemDraw ACS style: primary bond on edge, shortened inset line toward ring center
                        const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2;
                        const dot = (ringCenter.x - mx) * nx + (ringCenter.y - my) * ny;
                        const side = dot >= 0 ? 1 : -1;
                        const inset = 5.2 * side;
                        const trim = 0.16;
                        const x1i = a.x + dx * trim + nx * inset;
                        const y1i = a.y + dy * trim + ny * inset;
                        const x2i = c.x - dx * trim + nx * inset;
                        const y2i = c.y - dy * trim + ny * inset;
                        out += `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="${strokeClr}" stroke-width="2.1" stroke-linecap="round"/>`;
                        out += `<line x1="${x1i.toFixed(1)}" y1="${y1i.toFixed(1)}" x2="${x2i.toFixed(1)}" y2="${y2i.toFixed(1)}" stroke="${strokeClr}" stroke-width="1.9" stroke-linecap="round"/>`;
                    } else {
                        [-3.2, 3.2].forEach(off => {
                            out += `<line x1="${a.x + nx * off}" y1="${a.y + ny * off}" x2="${c.x + nx * off}" y2="${c.y + ny * off}" stroke="${strokeClr}" stroke-width="2.1" stroke-linecap="round"/>`;
                        });
                    }
                } else {
                    const offsets = ord === 1 ? [0] : [-5.2, 0, 5.2];
                    offsets.forEach(off => {
                        out += `<line x1="${a.x + nx * off}" y1="${a.y + ny * off}" x2="${c.x + nx * off}" y2="${c.y + ny * off}" stroke="${strokeClr}" stroke-width="2.1" stroke-linecap="round"/>`;
                    });
                }
            }
            out += `</g>`;
        });

        if (dragState && dragState.curPt) {
            if (dragState.mode === 'bond' && dragState.fromAtomId) {
                const src = byId.get(dragState.fromAtomId);
                if (src) {
                    out += `<line x1="${src.x}" y1="${src.y}" x2="${dragState.curPt.x}" y2="${dragState.curPt.y}" stroke="#2563eb" stroke-width="2" stroke-dasharray="4 3"/>`;
                }
            } else if (dragState.mode === 'chain' && dragState.chainPts) {
                const pts = dragState.chainPts;
                for (let i = 0; i < pts.length - 1; i++) {
                    out += `<line x1="${pts[i].x}" y1="${pts[i].y}" x2="${pts[i+1].x}" y2="${pts[i+1].y}" stroke="#2563eb" stroke-width="2" stroke-dasharray="4 3"/>`;
                }
            } else if ((dragState.mode === 'rxn_arrow' || dragState.mode === 'eq_arrow' || dragState.mode === 'curve_arrow') && dragState.startPt) {
                out += `<line x1="${dragState.startPt.x}" y1="${dragState.startPt.y}" x2="${dragState.curPt.x}" y2="${dragState.curPt.y}" stroke="#2563eb" stroke-width="2" stroke-dasharray="4 3"/>`;
            } else if ((dragState.mode === 'lasso' || dragState.mode === 'bracket') && dragState.startPt) {
                const bx = Math.min(dragState.startPt.x, dragState.curPt.x);
                const by = Math.min(dragState.startPt.y, dragState.curPt.y);
                const bw = Math.abs(dragState.curPt.x - dragState.startPt.x);
                const bh = Math.abs(dragState.curPt.y - dragState.startPt.y);
                out += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="rgba(37,99,235,0.08)" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="4 3"/>`;
            }
        }

        atoms.forEach(a => {
            const deg = degreeMap.get(a.id) || 0;
            const isHet = a.el !== 'C';
            const isTerminal = deg === 0;
            const showLabel = isHet || isTerminal;
            const baseClr = isDark ? (ATOM_COLOR_DARK[a.el] || defaultInk) : (ATOM_COLOR[a.el] || defaultInk);
            const clr = safeSvgColor(a.color, baseClr);
            const isHot = hoverAtomId === a.id || selectedAtomId === a.id || selectedAtomIds.has(a.id);
            const chg = Number(a.charge) || 0;
            const valErr = isValenceExceeded(a);

            out += `<g class="chem-atom-node" data-atom-id="${esc(a.id)}" style="cursor:pointer;">`;
            if (valErr) {
                out += `<rect x="${a.x - 14}" y="${a.y - 12}" width="28" height="24" rx="4" fill="rgba(239, 68, 68, 0.12)" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="3 2"/>`;
            }
            if (isHot) {
                out += `<circle cx="${a.x}" cy="${a.y}" r="14" fill="rgba(37, 99, 235, 0.16)" stroke="#2563eb" stroke-width="1.4"/>`;
            }
            if (showLabel) {
                const impH = implicitHCount(a);
                const hStr = impH > 0 ? `H${impH > 1 ? impH : ''}` : '';
                const textLabel = `${a.el}${hStr}`;
                const boxW = Math.max(18, textLabel.length * 8.2 + 5);
                const svgLabel = impH > 1
                    ? `${esc(a.el)}H<tspan dy="3.2" font-size="9.5">${impH}</tspan>`
                    : esc(textLabel);
                out += `<rect x="${a.x - boxW / 2}" y="${a.y - 9}" width="${boxW}" height="18" rx="4" fill="${labelBg}" opacity="0.94"/>`;
                out += `<text x="${a.x}" y="${a.y}" text-anchor="middle" dominant-baseline="central" fill="${esc(clr)}" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">${svgLabel}</text>`;
            } else {
                out += `<circle cx="${a.x}" cy="${a.y}" r="10" fill="${isHot ? 'rgba(37,99,235,0.22)' : 'transparent'}"/>`;
                if (a.color) out += `<circle cx="${a.x}" cy="${a.y}" r="4" fill="${esc(safeSvgColor(a.color, baseClr))}"/>`;
            }
            if (chg !== 0) {
                const cTxt = chg > 0 ? (chg > 1 ? `${chg}+` : '+') : (Math.abs(chg) > 1 ? `${Math.abs(chg)}-` : '−');
                out += `<circle cx="${a.x + 11}" cy="${a.y - 10}" r="6.5" fill="${chg > 0 ? '#dbeafe' : '#fee2e2'}" stroke="${chg > 0 ? '#1d4ed8' : '#b91c1c'}" stroke-width="1"/>`;
                out += `<text x="${a.x + 11}" y="${a.y - 10}" text-anchor="middle" dominant-baseline="central" font-size="9" font-weight="800" fill="${chg > 0 ? '#1d4ed8' : '#b91c1c'}">${cTxt}</text>`;
            }
            if (a.radical) {
                out += `<circle cx="${a.x - 11}" cy="${a.y - 10}" r="3" fill="#dc2626"/>`;
            }
            out += `</g>`;
        });

        svg.innerHTML = out;
        updateGroupButtons();
    }

    function project3D(a, cx, cy, scale) {
        const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
        const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
        const x1 = a.x * cosY - a.z * sinY;
        const z1 = a.x * sinY + a.z * cosY;
        const y2 = a.y * cosX - z1 * sinX;
        const z2 = a.y * sinX + z1 * cosX;
        const perspective = 440 / Math.max(180, 440 + z2);
        return {
            sx: cx + x1 * scale * perspective,
            sy: cy + y2 * scale * perspective,
            z: z2,
            scale: perspective
        };
    }

    function render3DModel() {
        const canvas = document.getElementById('chem-3d-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx || typeof ctx.save !== 'function') return;   // no drawing surface (for example a test stand-in)
        if (!ctx) return;

        // Sync canvas internal resolution to its displayed CSS size so 3D geometry is never stretched
        const cssW = Math.max(240, Math.round(canvas.clientWidth || 680));
        const cssH = Math.max(240, Math.round(canvas.clientHeight || 430));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
            canvas.width = Math.round(cssW * dpr);
            canvas.height = Math.round(cssH * dpr);
        }
        ctx.save();
        ctx.scale(dpr, dpr);
        const w = cssW, h = cssH;
        ctx.clearRect(0, 0, w, h);

        if (!atoms.length) {
            ctx.fillStyle = '#64748b';
            ctx.font = '13px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Draw on the 2D canvas or load a template to view the 3D model.', w / 2, h / 2);
            ctx.restore();
            const stats = document.getElementById('chem-3d-stats');
            if (stats) stats.textContent = `0 Atoms · 0 Bonds · ${model3DStyle.toUpperCase()}`;
            return;
        }

        const meanX = atoms.reduce((s, a) => s + a.x, 0) / atoms.length;
        const meanY = atoms.reduce((s, a) => s + a.y, 0) / atoms.length;
        const meanZ = atoms.reduce((s, a) => s + (a.z || 0), 0) / atoms.length;
        const centered = atoms.map(a => ({ ...a, x: a.x - meanX, y: a.y - meanY, z: (a.z || 0) - meanZ }));
        const maxR = centered.reduce((m, a) => Math.max(m, Math.hypot(a.x, a.y, a.z)), 45);
        const autoFit = Math.min(1.45, (Math.min(w, h) * 0.36) / maxR);
        const projMap = new Map();
        const scale = autoFit * zoom3D;
        centered.forEach(a => projMap.set(a.id, project3D(a, w / 2, h / 2, scale)));

        // Render translucent 3D ring-fill planes (ChemDraw 3D style)
        if (ringFills.length) {
            const rfSorted = ringFills
                .map(rf => {
                    const pts = (rf.atomIds || []).map(id => projMap.get(id)).filter(Boolean);
                    const avgZ = pts.length ? pts.reduce((s, p) => s + p.z, 0) / pts.length : 0;
                    return { pts, color: rf.color || '#5eead4', avgZ };
                })
                .filter(item => item.pts.length >= 3)
                .sort((a, b) => b.avgZ - a.avgZ);

            rfSorted.forEach(item => {
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(item.pts[0].sx, item.pts[0].sy);
                for (let i = 1; i < item.pts.length; i++) {
                    ctx.lineTo(item.pts[i].sx, item.pts[i].sy);
                }
                ctx.closePath();
                ctx.fillStyle = item.color;
                ctx.globalAlpha = 0.36;
                ctx.fill();
                ctx.globalAlpha = 0.55;
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 1.4;
                ctx.stroke();
                ctx.restore();
            });
        }

        // Render translucent 3D highlight hull for group-selected atoms (3+ atoms)
        if (selectedAtomIds.size >= 3) {
            const selPts = [...selectedAtomIds].map(id => projMap.get(id)).filter(Boolean);
            if (selPts.length >= 3) {
                const hcx = selPts.reduce((s, p) => s + p.sx, 0) / selPts.length;
                const hcy = selPts.reduce((s, p) => s + p.sy, 0) / selPts.length;
                const hull = [...selPts].sort((a, b) => Math.atan2(a.sy - hcy, a.sx - hcx) - Math.atan2(b.sy - hcy, b.sx - hcx));
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(hull[0].sx, hull[0].sy);
                for (let i = 1; i < hull.length; i++) ctx.lineTo(hull[i].sx, hull[i].sy);
                ctx.closePath();
                ctx.fillStyle = activeColor || '#2dd4bf';
                ctx.globalAlpha = 0.22;
                ctx.fill();
                ctx.globalAlpha = 0.65;
                ctx.strokeStyle = activeColor || '#0d9488';
                ctx.lineWidth = 1.6;
                ctx.setLineDash([4, 3]);
                ctx.stroke();
                ctx.restore();
            }
        }

        const isDark3D = document.body.classList.contains('tl-dark');
        bonds.forEach(b => {
            const p1 = projMap.get(b.a1);
            const p2 = projMap.get(b.a2);
            if (!p1 || !p2) return;
            const dx = p2.sx - p1.sx, dy = p2.sy - p1.sy;
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len, ny = dx / len;
            const ord = Number(b.order) || 1;
            const offsets = ord === 1 ? [0] : (ord === 2 ? [-3.5, 3.5] : [-5.5, 0, 5.5]);
            ctx.strokeStyle = b.color || (model3DStyle === 'wireframe' ? (isDark3D ? '#38bdf8' : '#2563eb') : (isDark3D ? '#94a3b8' : '#64748b'));
            ctx.lineWidth = model3DStyle === 'ballstick' ? 2.8 : 1.6;
            ctx.lineCap = 'round';
            offsets.forEach(off => {
                ctx.beginPath();
                ctx.moveTo(p1.sx + nx * off, p1.sy + ny * off);
                ctx.lineTo(p2.sx + nx * off, p2.sy + ny * off);
                ctx.stroke();
            });
        });

        const ordered = [...centered].sort((a, b) => (projMap.get(b.id)?.z || 0) - (projMap.get(a.id)?.z || 0));
        ordered.forEach(a => {
            const p = projMap.get(a.id);
            if (!p) return;
            const baseR = ATOM_RADIUS_3D[a.el] || 14;
            const r = Math.max(6, baseR * (model3DStyle === 'spacefill' ? 1.55 : 0.95) * p.scale * zoom3D);
            const clr = a.color || (isDark3D
                ? (a.el === 'C' ? '#64748b' : (ATOM_COLOR_DARK[a.el] || '#94a3b8'))
                : (ATOM_COLOR[a.el] || '#334155'));

            if (model3DStyle !== 'wireframe') {
                const grad = ctx.createRadialGradient(p.sx - r * 0.32, p.sy - r * 0.32, r * 0.1, p.sx, p.sy, r);
                grad.addColorStop(0, '#ffffff');
                grad.addColorStop(0.35, clr);
                grad.addColorStop(1, isDark3D ? '#1e293b' : '#0f172a');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
                ctx.fill();
                if (isDark3D) {
                    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
            }

            ctx.fillStyle = model3DStyle === 'wireframe' ? clr : '#ffffff';
            ctx.font = `bold ${Math.max(9, Math.round(10 * p.scale))}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(a.el, p.sx, p.sy);
        });

        ctx.restore();
        const stats = document.getElementById('chem-3d-stats');
        if (stats) stats.textContent = `${atoms.length} Heavy/Explicit Atoms · ${bonds.length} Bonds · ${model3DStyle.toUpperCase()}`;
    }

    function colIdxToLetters(c) {
        let n = Math.max(0, Number(c) || 0) + 1;
        let s = '';
        while (n > 0) {
            const rem = (n - 1) % 26;
            s = String.fromCharCode(65 + rem) + s;
            n = Math.floor((n - 1) / 26);
        }
        return s;
    }

    function syncTargetCellInput(forceCoord = null) {
        const inp = document.getElementById('chem-target-cell');
        if (!inp) return;
        let coord = forceCoord || editingCellCoord;
        if (!coord && typeof selectionStart !== 'undefined' && selectionStart && typeof selectionStart.r === 'number' && typeof selectionStart.c === 'number') {
            coord = { r: selectionStart.r, c: selectionStart.c };
        }
        if (coord) {
            inp.value = `${colIdxToLetters(coord.c)}${coord.r + 1}`;
        }
    }

    function importMolV2000(molText) {
        const lines = String(molText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
        if (lines.length < 4) return false;
        const countsLine = lines[3];
        const atomCount = parseInt(countsLine.slice(0, 3).trim(), 10);
        const bondCount = parseInt(countsLine.slice(3, 6).trim(), 10);
        if (isNaN(atomCount) || atomCount <= 0) return false;
        const parsedAtoms = [];
        for (let i = 0; i < atomCount; i++) {
            const l = lines[4 + i] || '';
            const x = parseFloat(l.slice(0, 10).trim());
            const y = parseFloat(l.slice(10, 20).trim());
            const z = parseFloat(l.slice(20, 30).trim()) || 0;
            const el = (l.slice(31, 34).trim() || 'C');
            if (isNaN(x) || isNaN(y)) continue;
            parsedAtoms.push({
                id: uid('a'),
                el,
                x: Math.max(24, Math.min(656, Math.round(340 + x * 30))),
                y: Math.max(24, Math.min(436, Math.round(230 - y * 30))),
                z: Math.round(z * 30)
            });
        }
        if (!parsedAtoms.length) return false;
        const parsedBonds = [];
        for (let i = 0; i < (isNaN(bondCount) ? 0 : bondCount); i++) {
            const l = lines[4 + atomCount + i] || '';
            const i1 = parseInt(l.slice(0, 3).trim(), 10) - 1;
            const i2 = parseInt(l.slice(3, 6).trim(), 10) - 1;
            const ord = parseInt(l.slice(6, 9).trim(), 10) || 1;
            const st = parseInt(l.slice(9, 12).trim(), 10) || 0;
            if (parsedAtoms[i1] && parsedAtoms[i2]) {
                parsedBonds.push({
                    id: uid('b'),
                    a1: parsedAtoms[i1].id,
                    a2: parsedAtoms[i2].id,
                    order: Math.max(1, Math.min(3, ord)),
                    stereo: st === 1 ? 'wedge' : (st === 6 ? 'hash' : 'none')
                });
            }
        }
        pushUndo();
        atoms = parsedAtoms;
        bonds = parsedBonds;
        annotations = [];
        clearSelection();
        refreshAll();
        return true;
    }

    function handleChemImportFile(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const txt = String(reader.result || '');
            if (txt.trim().startsWith('{')) {
                try {
                    const obj = JSON.parse(txt);
                    if (Array.isArray(obj.atoms)) {
                        pushUndo();
                        atoms = obj.atoms.map(a => ({ ...a }));
                        bonds = Array.isArray(obj.bonds) ? obj.bonds.map(b => ({ ...b })) : [];
                        annotations = Array.isArray(obj.annotations) ? obj.annotations.map(n => ({ ...n })) : [];
                        groups = Array.isArray(obj.groups) ? obj.groups.map(g => ({ ...g })) : [];
                        setActiveColor(obj.activeColor || 'auto', false);
                        clearSelection();
                        refreshAll();
                        if (typeof showToast === 'function') showToast(t('csImportedFile', { name: file.name }));
                        return;
                    }
                } catch (err) {}
            }
            if (importMolV2000(txt)) {
                if (typeof showToast === 'function') showToast(t('csImportedMolfile', { name: file.name }));
            } else if (typeof showToast === 'function') {
                showToast(t('msg_f26a6ccc1f'), true);
            }
        };
        reader.readAsText(file);
    }

    function stripLeadingSymbols(str) {
        return String(str || '').replace(/^[\s\p{Extended_Pictographic}\uFE0F\u200D]+/u, '');
    }

    function updateInsertGridButton() {
        const btn = document.getElementById('btn-chem-insert-grid');
        if (!btn) return;
        if (editingCellCoord) {
            btn.textContent = stripLeadingSymbols(t('msg_209ecfbd2e'));
            btn.title = t('msg_23f127fe9d');
        } else if (editingGridShapeId) {
            btn.textContent = stripLeadingSymbols(t('msg_f4f2bfe86e'));
            btn.title = t('msg_c0958ec6d5');
        } else {
            const allStructs = getCanvasStructures();
            const selN = getEffectiveSelectedStructureKeys(allStructs).size;
            btn.textContent = (selN > 0 && selN < allStructs.length)
                ? t('csPlaceSelected', { n: selN })
                : (selN > 0 && selectedPlacementStructureKeys.size > 0 ? t('csPlaceSelected', { n: selN }) : stripLeadingSymbols(t('msg_29d83459bf')));
            btn.title = selN > 0
                ? t('csPlaceSelectedTip', { n: selN })
                : t('msg_eea3f90057');
        }
        updateCellSyncUI();
    }

    function buildCroppedSvgDataUrl() {
        const svg = document.getElementById('chem-2d-svg');
        if (!svg) return null;
        const prevHovA = hoverAtomId, prevHovB = hoverBondId, prevHovN = hoverAnnId;
        const prevSelA = selectedAtomId, prevSelB = selectedBondId, prevSelN = selectedAnnId;
        const prevSelSet = new Set(selectedAtomIds);
        const prevSuppressTrace = suppressTraceOverlay;
        suppressTraceOverlay = true;
        hoverAtomId = hoverBondId = hoverAnnId = null;
        selectedAtomId = selectedBondId = selectedAnnId = null;
        selectedAtomIds.clear();
        render2DCanvas();

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        atoms.forEach(a => {
            minX = Math.min(minX, a.x - 24);
            minY = Math.min(minY, a.y - 24);
            maxX = Math.max(maxX, a.x + 24);
            maxY = Math.max(maxY, a.y + 24);
        });
        annotations.forEach(ann => {
            if (ann.x !== undefined) {
                minX = Math.min(minX, ann.x - 40);
                minY = Math.min(minY, ann.y - 20);
                maxX = Math.max(maxX, ann.x + 40);
                maxY = Math.max(maxY, ann.y + 20);
            } else {
                minX = Math.min(minX, ann.x1 - 16, ann.x2 - 16);
                minY = Math.min(minY, ann.y1 - 16, ann.y2 - 16);
                maxX = Math.max(maxX, ann.x1 + 16, ann.x2 + 16);
                maxY = Math.max(maxY, ann.y1 + 16, ann.y2 + 16);
            }
        });
        if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 680; maxY = 460; }
        const vbW = Math.max(80, Math.round(maxX - minX));
        const vbH = Math.max(60, Math.round(maxY - minY));
        const inner = svg.innerHTML;

        hoverAtomId = prevHovA; hoverBondId = prevHovB; hoverAnnId = prevHovN;
        selectedAtomId = prevSelA; selectedBondId = prevSelB; selectedAnnId = prevSelN;
        selectedAtomIds.clear();
        prevSelSet.forEach(id => selectedAtomIds.add(id));
        suppressTraceOverlay = prevSuppressTrace;
        render2DCanvas();

        const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${Math.round(minX)} ${Math.round(minY)} ${vbW} ${vbH}" width="${vbW}" height="${vbH}">${inner}</svg>`;
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc);
    }

    function buildChemRasterDataUrl() {
        const byId = new Map(atoms.map(a => [a.id, a]));
        if (!atoms.length && !annotations.length) return null;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        atoms.forEach(a => {
            minX = Math.min(minX, a.x - 26); minY = Math.min(minY, a.y - 26);
            maxX = Math.max(maxX, a.x + 26); maxY = Math.max(maxY, a.y + 26);
        });
        annotations.forEach(ann => {
            if (ann.x !== undefined) {
                minX = Math.min(minX, ann.x - 42); minY = Math.min(minY, ann.y - 22);
                maxX = Math.max(maxX, ann.x + 42); maxY = Math.max(maxY, ann.y + 22);
            } else {
                minX = Math.min(minX, ann.x1 - 16, ann.x2 - 16); minY = Math.min(minY, ann.y1 - 16, ann.y2 - 16);
                maxX = Math.max(maxX, ann.x1 + 16, ann.x2 + 16); maxY = Math.max(maxY, ann.y1 + 16, ann.y2 + 16);
            }
        });
        if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 240; maxY = 160; }
        const w = Math.max(120, Math.round(maxX - minX));
        const h = Math.max(90, Math.round(maxY - minY));
        const scale = 2;
        const cnv = document.createElement('canvas');
        cnv.width = w * scale;
        cnv.height = h * scale;
        const ctx = cnv.getContext('2d');
        if (!ctx || typeof ctx.save !== 'function') return null;   // no drawing surface (for example a test stand-in)
        if (!ctx) return null;
        ctx.scale(scale, scale);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.translate(-minX, -minY);

        ringFills.forEach(rf => {
            const pts = (rf.atomIds || []).map(id => byId.get(id)).filter(Boolean);
            if (pts.length >= 3) {
                ctx.save();
                ctx.globalAlpha = 0.34;
                ctx.fillStyle = rf.color || '#dbeafe';
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        });

        annotations.forEach(ann => {
            const clr = ann.color || '#0f172a';
            ctx.strokeStyle = clr; ctx.fillStyle = clr; ctx.lineWidth = 2;
            if (ann.type === 'rxn_arrow' || ann.type === 'eq_arrow') {
                const dx = ann.x2 - ann.x1, dy = ann.y2 - ann.y1;
                const len = Math.hypot(dx, dy) || 1;
                const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
                ctx.beginPath(); ctx.moveTo(ann.x1, ann.y1); ctx.lineTo(ann.x2, ann.y2); ctx.stroke();
                const hx = ann.x2 - ux * 10, hy = ann.y2 - uy * 10;
                ctx.beginPath();
                ctx.moveTo(ann.x2, ann.y2);
                ctx.lineTo(hx + nx * 4.5, hy + ny * 4.5);
                ctx.lineTo(hx - nx * 4.5, hy - ny * 4.5);
                ctx.closePath(); ctx.fill();
            } else if (ann.type === 'plus') {
                ctx.font = 'bold 20px system-ui, sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('+', ann.x, ann.y);
            } else if (ann.type === 'text') {
                ctx.font = '600 12px system-ui, sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillStyle = ann.color || '#1e3a8a';
                ctx.fillText(ann.text || 'Reagent', ann.x, ann.y);
            }
        });

        bonds.forEach(b => {
            const a = byId.get(b.a1), c = byId.get(b.a2);
            if (!a || !c) return;
            const dx = c.x - a.x, dy = c.y - a.y;
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len, ny = dx / len;
            const clr = b.color || '#0f172a';
            ctx.strokeStyle = clr; ctx.fillStyle = clr; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
            if (b.stereo === 'wedge') {
                const wHalf = 5.2;
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(c.x + nx * wHalf, c.y + ny * wHalf);
                ctx.lineTo(c.x - nx * wHalf, c.y - ny * wHalf);
                ctx.closePath(); ctx.fill();
            } else if (b.stereo === 'hash') {
                for (let s = 1; s <= 6; s++) {
                    const t = s / 7;
                    const px = a.x + dx * t, py = a.y + dy * t;
                    const hw = 1.5 + t * 4;
                    ctx.beginPath(); ctx.moveTo(px + nx * hw, py + ny * hw); ctx.lineTo(px - nx * hw, py - ny * hw); ctx.stroke();
                }
            } else {
                const ord = Number(b.order) || 1;
                const offsets = ord === 1 ? [0] : (ord === 2 ? [-3.4, 3.4] : [-5.5, 0, 5.5]);
                offsets.forEach(off => {
                    ctx.beginPath();
                    ctx.moveTo(a.x + nx * off, a.y + ny * off);
                    ctx.lineTo(c.x + nx * off, c.y + ny * off);
                    ctx.stroke();
                });
            }
        });

        const degMap = new Map(atoms.map(a => [a.id, 0]));
        bonds.forEach(b => {
            degMap.set(b.a1, (degMap.get(b.a1) || 0) + 1);
            degMap.set(b.a2, (degMap.get(b.a2) || 0) + 1);
        });
        atoms.forEach(a => {
            const deg = degMap.get(a.id) || 0;
            const showLabel = a.el !== 'C' || deg === 0;
            if (!showLabel) return;
            const impH = implicitHCount(a);
            const hStr = impH > 0 ? `H${impH > 1 ? impH : ''}` : '';
            const lbl = `${a.el}${hStr}`;
            const clr = a.color || ATOM_COLOR[a.el] || '#0f172a';
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(a.x - 12, a.y - 8, 24, 16);
            ctx.fillStyle = clr;
            ctx.font = 'bold 12px system-ui, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(lbl, a.x, a.y);
        });

        return cnv.toDataURL('image/png');
    }

    let pendingChemCellPayload = null;

    function cancelChemCellPlacementMode() {
        pendingChemCellPayload = null;
        pendingPlacementItems = null;
        window.__tlChemPlacementActive = false;
        document.body.classList.remove('tl-chem-place-mode');
        const banner = document.getElementById('tl-chem-place-banner');
        if (banner) banner.remove();
    }

    function writeChemPayloadToCell(r, c, payload, wasEditing = false, quiet = false) {
        if (typeof rawRowsData === 'undefined' || !Array.isArray(rawRowsData) || !payload || !payload.chemImage) return false;
        r = Number(r);
        c = Number(c);
        if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0) return false;
        if (r >= rawRowsData.length || !Array.isArray(rawRowsData[r]) || c >= rawRowsData[r].length) {
            if (!quiet && typeof showToast === 'function') {
                showToast(t('csPastEnd', { cell: `${colIdxToLetters(c)}${r + 1}` }), true);
            }
            return false;
        }

        if (typeof saveStateForUndo === 'function') saveStateForUndo();
        rawRowsData[r][c] = payload.caption;

        if (typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData)) {
            while (rawStylesData.length <= r) rawStylesData.push([]);
            if (!Array.isArray(rawStylesData[r])) rawStylesData[r] = [];
            const prevStyle = (rawStylesData[r][c] && typeof rawStylesData[r][c] === 'object') ? rawStylesData[r][c] : {};
            rawStylesData[r][c] = { ...prevStyle, chemImage: payload.chemImage, chemData: payload.chemData };
        }

        if (typeof gridSizes !== 'undefined' && gridSizes && gridSizes.rows && gridSizes.cols) {
            if (!gridSizes.rows[r] || gridSizes.rows[r] < 116) gridSizes.rows[r] = 116;
            if (!gridSizes.cols[c] || gridSizes.cols[c] < 170) gridSizes.cols[c] = 170;
        }

        if (typeof parsedSheets !== 'undefined' && typeof activeSheetIndex !== 'undefined' && parsedSheets[activeSheetIndex]) {
            parsedSheets[activeSheetIndex].rawRowsData = rawRowsData;
            if (typeof rawStylesData !== 'undefined') parsedSheets[activeSheetIndex].rawStylesData = rawStylesData;
        }

        if (!quiet) {
            if (typeof renderTable === 'function') renderTable();
            if (typeof saveWorkspaceToDisk === 'function') saveWorkspaceToDisk();
            if (typeof showToast === 'function') {
                showToast(wasEditing ? t('csUpdatedCell') : t('csPlacedCell', { cell: `${colIdxToLetters(c)}${r + 1}` }));
            }
        }
        return true;
    }

    // Places one or more { structure, payload } items into their target cells and removes ONLY
    // the structures that were written successfully. Unplaced structures remain untouched.
    function executeBatchCellPlacement(items, targetCoords) {
        if (!Array.isArray(items) || !items.length || !Array.isArray(targetCoords) || !targetCoords.length) return 0;
        if (typeof rawRowsData === 'undefined' || !Array.isArray(rawRowsData) || !rawRowsData.length) return 0;

        // Resolve all target coordinates up front
        const resolvedCoords = [];
        let lastCoord = targetCoords[0];
        for (let i = 0; i < items.length; i++) {
            const coord = targetCoords[i] || { r: lastCoord.r + 1, c: lastCoord.c };
            lastCoord = coord;
            resolvedCoords.push(coord);
        }

        // Where the targets are, relative to the table.
        const CHEM_MAX_ADD_ROWS = 1000;
        const cellLabel = (rc) => `${colIdxToLetters(Math.max(0, rc.c))}${Math.max(0, rc.r) + 1}`;
        if (resolvedCoords.some(({ r, c }) => r < 0 || c < 0)) return 0;
        let tableCols = 0;
        for (const row of rawRowsData) if (Array.isArray(row) && row.length > tableCols) tableCols = row.length;

        // A target past the last COLUMN is refused: adding a column would change the table's headers.
        const badCol = resolvedCoords.find(({ c }) => c >= tableCols);
        if (badCol) {
            if (typeof showToast === 'function') showToast(t('csNeedsColumn', { cell: cellLabel(badCol) }), true);
            return 0;
        }

        // A target past the last ROW: the rows are added after one confirmation (see below).
        let lastNewRowCoord = null;
        let maxR = -1;
        for (const rc of resolvedCoords) if (rc.r > maxR) maxR = rc.r;
        const addRows = Math.max(0, maxR + 1 - rawRowsData.length);
        if (addRows > CHEM_MAX_ADD_ROWS) {
            if (typeof showToast === 'function') showToast(t('csRowLimit', { max: CHEM_MAX_ADD_ROWS }), true);
            return 0;
        }
        if (addRows > 0) lastNewRowCoord = resolvedCoords.find(rc => rc.r === maxR);

        // D3: the target cells that already hold content. Those are listed, and the user must confirm the overwrite.
        // Cancel keeps everything as it is.
        const occupied = [];
        for (const rc of resolvedCoords) {
            if (rc.r >= rawRowsData.length) continue;            // new rows are empty
            const { r, c } = rc;
            const val = rawRowsData[r] ? rawRowsData[r][c] : '';
            const hasImg = typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData) && rawStylesData[r] && rawStylesData[r][c] && rawStylesData[r][c].chemImage;
            const txt = val !== undefined && val !== null ? String(val).trim() : '';
            if (txt !== '' || hasImg) {
                const previewRaw = txt || t('csStructureLabel');
                const preview = previewRaw.length > 40 ? previewRaw.slice(0, 40) + '…' : previewRaw;
                occupied.push(`${cellLabel({ r, c })}: "${preview}"`);
            }
        }
        if (occupied.length) {
            const shown = occupied.slice(0, 5);
            const extra = occupied.length > 5 ? '\n' + t('csOverwriteMore', { n: occupied.length - 5 }) : '';
            if (!window.confirm(t('csOverwriteQuestion', { n: occupied.length }) + '\n\n' + shown.join('\n') + extra)) return 0;
        }

        // Confirmed: add the empty rows the placement needs (same shape as the rows the grid already has).
        if (addRows > 0) {
            if (!window.confirm(t('csAddRowsQuestion', { cell: cellLabel(lastNewRowCoord), n: addRows }))) return 0;
            if (typeof saveStateForUndo === 'function') saveStateForUndo();
            while (rawRowsData.length <= maxR) rawRowsData.push(new Array(tableCols).fill(''));
            if (typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData)) {
                while (rawStylesData.length < rawRowsData.length) rawStylesData.push(Array.from({ length: tableCols }, () => ({})));
            }
            if (typeof parsedSheets !== 'undefined' && typeof activeSheetIndex !== 'undefined' && parsedSheets[activeSheetIndex]) {
                parsedSheets[activeSheetIndex].rawRowsData = rawRowsData;
                if (typeof rawStylesData !== 'undefined') parsedSheets[activeSheetIndex].rawStylesData = rawStylesData;
            }
        }

        const placedStructures = [];
        const placedLabels = [];
        const cellEdits = [];

        for (let i = 0; i < items.length; i++) {
            const coord = resolvedCoords[i];
            const beforeVal = rawRowsData[coord.r][coord.c];
            const beforeStyle = (typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData) && rawStylesData[coord.r] && rawStylesData[coord.r][coord.c])
                ? cloneCellStyle(rawStylesData[coord.r][coord.c])
                : null;
            let ok = false;
            try {
                ok = writeChemPayloadToCell(coord.r, coord.c, items[i].payload, false, true);
            } catch (e) {
                ok = false;
            }
            if (ok) {
                const afterVal = rawRowsData[coord.r][coord.c];
                const afterStyle = (typeof rawStylesData !== 'undefined' && Array.isArray(rawStylesData) && rawStylesData[coord.r] && rawStylesData[coord.r][coord.c])
                    ? cloneCellStyle(rawStylesData[coord.r][coord.c])
                    : null;
                cellEdits.push({ r: coord.r, c: coord.c, beforeVal, beforeStyle, afterVal, afterStyle });
                placedStructures.push(items[i].structure);
                placedLabels.push(`${colIdxToLetters(coord.c)}${coord.r + 1}`);
            }
        }

        if (!placedStructures.length) return 0;

        if (typeof renderTable === 'function') renderTable();
        if (typeof saveWorkspaceToDisk === 'function') saveWorkspaceToDisk();

        // Remove ONLY the successfully placed structures from Chem Studio (recorded as one undo step with cellEdits)
        removePlacedStructures(placedStructures, cellEdits);

        if (typeof showToast === 'function') {
            const remaining = getCanvasStructures().length;
            const cellSummary = placedLabels.length === 1
                ? placedLabels[0]
                : `${placedLabels[0]}–${placedLabels[placedLabels.length - 1]}`;
            const remNote = remaining > 0 ? t('csUnplacedKept', { n: remaining }) : '';
            showToast(t('csPlacedSummary', { n: placedStructures.length, cells: cellSummary }) + remNote);
        }
        return placedStructures.length;
    }

    function startChemCellPlacementMode(items) {
        cancelChemCellPlacementMode();
        const list = Array.isArray(items) ? items : [items];
        pendingPlacementItems = list;
        pendingChemCellPayload = list[0] ? list[0].payload : null;
        window.__tlChemPlacementActive = true;
        document.body.classList.add('tl-chem-place-mode');

        const banner = document.createElement('div');
        banner.id = 'tl-chem-place-banner';
        const promptText = list.length > 1
            ? t('csMultiPlaceBanner', { n: list.length })
            : t('ui_5dacc5535a');
        banner.innerHTML = '<span>' + promptText + '</span><button type="button" id="btn-tl-chem-place-cancel">' + t('ui_9c2c5ec068') + '</button>';
        document.body.appendChild(banner);
        const cancelBtn = document.getElementById('btn-tl-chem-place-cancel');
        if (cancelBtn) cancelBtn.addEventListener('click', cancelChemCellPlacementMode);

        if (typeof switchMainView === 'function') switchMainView('sheet');
    }

    window.tlHandleChemCellPick = function (r, c) {
        if (!window.__tlChemPlacementActive || (!pendingPlacementItems && !pendingChemCellPayload)) return false;
        const items = pendingPlacementItems || [{ structure: null, payload: pendingChemCellPayload }];
        cancelChemCellPlacementMode();
        const coords = items.map((_, idx) => ({ r: r + idx, c }));
        const placedCount = executeBatchCellPlacement(items, coords);
        return placedCount > 0;
    };

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && window.__tlChemPlacementActive) {
            cancelChemCellPlacementMode();
            if (typeof showToast === 'function') showToast(t('msg_68aa311273'));
        }
    });

    function insertCurrentStructureToGrid(explicitGid = null) {
        if (explicitGid && typeof explicitGid !== 'string') explicitGid = null;
        if (!atoms.length && !annotations.length) {
            if (typeof showToast === 'function') showToast(t('msg_27cc051419'), true);
            return;
        }

        // Editing an existing grid shape or linked cell: preserve single-target update behavior
        if (editingGridShapeId || editingCellCoord) {
            const chemImage = buildCroppedSvgDataUrl();
            const chemPngDataUrl = buildChemRasterDataUrl();
            const { formula, mw } = computeFormulaAndMass();
            const caption = formula && formula !== 'Empty' ? `${formula} (MW ${mw})` : 'Chemical Structure';
            const chemData = {
                atoms: atoms.map(a => ({ ...a })),
                bonds: bonds.map(b => ({ ...b })),
                annotations: annotations.map(n => ({ ...n })),
                ringFills: ringFills.map(rf => ({ atomIds: [...(rf.atomIds || [])], color: rf.color })),
                groups: groups.map(g => ({ ...g })),
                activeColor,
                chemPngDataUrl
            };
            if (editingGridShapeId && typeof window.tlInsertOrUpdateChemShape === 'function') {
                window.tlInsertOrUpdateChemShape({ id: editingGridShapeId, chemImage, chemData, text: caption });
                editingGridShapeId = null;
                updateInsertGridButton();
                return;
            }
            if (editingCellCoord) {
                const { r, c } = editingCellCoord;
                writeChemPayloadToCell(r, c, { chemImage, chemData, caption }, true);
                endCellEdit();
                if (typeof switchMainView === 'function') switchMainView('sheet');
                return;
            }
        }

        // Resolve structures to place: selected structures if any are checked, otherwise all structures on canvas
        const structsToPlace = resolveStructuresToPlace(explicitGid);
        if (!structsToPlace.length) {
            if (typeof showToast === 'function') showToast(t('msg_27cc051419'), true);
            return;
        }
        const items = structsToPlace.map(s => ({ structure: s, payload: buildPayloadForStructure(s) }));

        if (typeof rawRowsData !== 'undefined' && Array.isArray(rawRowsData) && rawRowsData.length > 0) {
            startChemCellPlacementMode(items);
            return;
        }

        // Fallback when no Main Grid table is loaded: insert as floating grid shapes
        if (typeof window.tlInsertOrUpdateChemShape === 'function') {
            const placed = [];
            items.forEach(it => {
                window.tlInsertOrUpdateChemShape({ id: null, chemImage: it.payload.chemImage, chemData: it.payload.chemData, text: it.payload.caption });
                placed.push(it.structure);
            });
            if (placed.length) removePlacedStructures(placed);
        }
    }

    window.tlEditChemCell = function (r, c) {
        if (typeof rawStylesData === 'undefined' || !rawStylesData[r] || !rawStylesData[r][c] || !rawStylesData[r][c].chemData) return;
        editingGridShapeId = null;
        if (typeof switchMainView === 'function') switchMainView('chem');
        requestAnimationFrame(() => {
            bindChemStudio();
            openCellTab(r, c);
            if (typeof showToast === 'function') showToast(t('msg_c3f78943f2'));
        });
    };

    window.tlEditChemShape = function (shape) {
        if (!shape || !shape.chemData) return;
        editingGridShapeId = shape.id;
        if (typeof switchMainView === 'function') switchMainView('chem');
        requestAnimationFrame(() => {
            bindChemStudio();
            pushUndo();
            atoms = (shape.chemData.atoms || []).map(a => ({ ...a }));
            bonds = (shape.chemData.bonds || []).map(b => ({ ...b }));
            annotations = (shape.chemData.annotations || []).map(n => ({ ...n }));
            setActiveColor(shape.chemData.activeColor || 'auto', false);
            clearSelection();
            updateInsertGridButton();
            refreshAll();
            if (typeof showToast === 'function') showToast(t('msg_06fdbeee46'));
        });
    };

    function exportMolFile() {
        const lines = [
            'TableLifter Chem Studio',
            '  ChemDraw-Compatible V2000 Molfile',
            '',
            `${String(atoms.length).padStart(3, ' ')}${String(bonds.length).padStart(3, ' ')}  0  0  0  0  0  0  0  0999 V2000`
        ];
        const idxMap = new Map();
        atoms.forEach((a, i) => {
            idxMap.set(a.id, i + 1);
            const x = ((a.x - 340) / 30).toFixed(4).padStart(10, ' ');
            const y = ((230 - a.y) / 30).toFixed(4).padStart(10, ' ');
            const z = ((a.z || 0) / 30).toFixed(4).padStart(10, ' ');
            lines.push(`${x}${y}${z} ${a.el.padEnd(3, ' ')} 0  0  0  0  0  0  0  0  0  0  0  0`);
        });
        bonds.forEach(b => {
            const i1 = String(idxMap.get(b.a1) || 1).padStart(3, ' ');
            const i2 = String(idxMap.get(b.a2) || 1).padStart(3, ' ');
            const ord = String(b.order || 1).padStart(3, ' ');
            const st = b.stereo === 'wedge' ? '  1' : (b.stereo === 'hash' ? '  6' : '  0');
            lines.push(`${i1}${i2}${ord}${st}  0  0  0`);
        });
        lines.push('M  END');
        const blob = new Blob([lines.join('\n')], { type: 'chemical/x-mdl-molfile' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'structure.mol';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function bindChemStudio() {
        const container = document.getElementById('chem-view-container');
        if (!container || container.__chemBound) return;
        container.__chemBound = true;

        container.addEventListener('click', (e) => {
            const toolBtn = e.target.closest && e.target.closest('[data-chem-tool]');
            if (toolBtn) {
                setTool(toolBtn.getAttribute('data-chem-tool') || 'bond');
                return;
            }
            const elemBtn = e.target.closest && e.target.closest('[data-chem-elem]');
            if (elemBtn) {
                setElement(elemBtn.getAttribute('data-chem-elem') || 'C');
                return;
            }
            const grpBtn = e.target.closest && e.target.closest('[data-chem-group]');
            if (grpBtn) {
                setFunctionalGroup(grpBtn.getAttribute('data-chem-group'));
            }
            const clrBtn = e.target.closest && e.target.closest('[data-chem-color]');
            if (clrBtn) {
                setActiveColor(clrBtn.getAttribute('data-chem-color'), true);
            }
        });

        const wireClick = (id, fn) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('click', fn);
        };

        wireClick('btn-chem-load-preset', () => {
            const sel = document.getElementById('chem-preset-select');
            loadPreset(sel ? sel.value : 'benzene');
        });
        wireClick('btn-chem-undo', undoChem);
        wireClick('btn-chem-redo', redoChem);
        wireClick('btn-chem-rot-left', () => rotateSelection(-15));
        wireClick('btn-chem-rot-right', () => rotateSelection(15));
        wireClick('btn-chem-flip', flipSelectionHorizontal);
        wireClick('btn-chem-color-all', applyColorToAll);
        const colorPicker = document.getElementById('chem-color-picker');
        if (colorPicker) {
            colorPicker.addEventListener('input', () => setActiveColor(colorPicker.value, true));
            colorPicker.addEventListener('change', () => setActiveColor(colorPicker.value, true));
        }
        wireClick('btn-chem-delete-sel', () => {
            if (!removeSelectedObject() && typeof showToast === 'function') {
                showToast(t('msg_cc8ec02c09'), true);
            }
        });
        wireClick('btn-chem-clean', () => {
            clean2DStructure();
            if (typeof showToast === 'function') showToast(t('msg_d97151a750'));
        });
        wireClick('btn-chem-insert-grid', insertCurrentStructureToGrid);
        wireClick('btn-chem-sync', () => {
            chemCellSyncEnabled = !chemCellSyncEnabled;
            try { localStorage.setItem(CELL_SYNC_KEY, chemCellSyncEnabled ? 'on' : 'off'); } catch (e) {}
            if (chemCellSyncEnabled && editingCellCoord) syncEditingCellLive(true);
            updateCellSyncUI();
            if (typeof showToast === 'function') {
                showToast(chemCellSyncEnabled
                    ? t('csSyncOnToast')
                    : t('csSyncOffToast'));
            }
        });
        const tabBar = document.getElementById('cs-doc-tabs');
        if (tabBar) {
            tabBar.addEventListener('click', (e) => {
                const close = e.target.closest && e.target.closest('[data-close]');
                if (close) { e.stopPropagation(); closeChemTab(close.getAttribute('data-close')); return; }
                const tab = e.target.closest && e.target.closest('[data-tab]');
                if (tab) switchChemTab(tab.getAttribute('data-tab'));
            });
            tabBar.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                const tab = e.target.closest && e.target.closest('[data-tab]');
                if (tab) { e.preventDefault(); switchChemTab(tab.getAttribute('data-tab')); }
            });
        }
        wireClick('btn-chem-group', () => createGroupFromSelection());
        wireClick('btn-chem-ungroup', () => ungroupSelection());
        const groupList = document.getElementById('cs-group-list');
        if (groupList) {
            groupList.addEventListener('change', (e) => {
                const chk = e.target.closest && e.target.closest('input.cs-struct-chk');
                if (!chk) return;
                const skey = chk.getAttribute('data-skey');
                if (!skey) return;
                if (chk.checked) selectedPlacementStructureKeys.add(skey);
                else selectedPlacementStructureKeys.delete(skey);
                renderStructuresUI();
            });
            groupList.addEventListener('click', (e) => {
                const b = e.target.closest && e.target.closest('button[data-grp-act]');
                if (!b) return;
                const gid = b.getAttribute('data-gid');
                const act = b.getAttribute('data-grp-act');
                if (act === 'select') selectGroupById(gid);
                else if (act === 'delete') deleteGroupById(gid);
                else if (act === 'place') {
                    const pop = document.getElementById('pop-groups');
                    if (pop) pop.hidden = true;
                    insertCurrentStructureToGrid(gid);
                }
            });
        }
        const structList = document.getElementById('cs-struct-list');
        if (structList) {
            structList.addEventListener('change', (e) => {
                const chk = e.target.closest && e.target.closest('input.cs-struct-chk');
                if (!chk) return;
                const skey = chk.getAttribute('data-skey');
                if (!skey) return;
                if (chk.checked) {
                    selectedPlacementStructureKeys.add(skey);
                } else {
                    selectedPlacementStructureKeys.delete(skey);
                }
                render2DCanvas();
                renderGroupUI();
            });
            structList.addEventListener('click', (e) => {
                const b = e.target.closest && e.target.closest('button[data-struct-act="highlight"]');
                if (!b) return;
                const skey = b.getAttribute('data-skey');
                const st = getCanvasStructures().find(x => x.key === skey);
                if (!st || !st.atomIds.size) return;
                clearSelection();
                st.atomIds.forEach(id => selectedAtomIds.add(id));
                selectedAtomId = st.atomIds.size === 1 ? [...st.atomIds][0] : null;
                refreshAll();
            });
        }
        wireClick('btn-chem-struct-all', () => {
            getCanvasStructures().forEach(s => selectedPlacementStructureKeys.add(s.key));
            renderGroupUI();
        });
        wireClick('btn-chem-struct-none', () => {
            selectedPlacementStructureKeys.clear();
            clearSelection();
            render2DCanvas();
            renderGroupUI();
        });
        wireClick('btn-chem-to-3d', () => {
            computeClean3DZ();
            reset3DView();
            refreshAll();
            if (typeof showToast === 'function') showToast(t('msg_8e9b3c7114'));
        });
        wireClick('btn-chem-reset-3d', () => {
            reset3DView();
            render3DModel();
            if (typeof showToast === 'function') showToast(t('msg_ebc856edd6'));
        });
        wireClick('btn-chem-export-svg', () => {
            const svg = document.getElementById('chem-2d-svg');
            if (!svg) return;
            const prevSuppressTrace = suppressTraceOverlay;
            suppressTraceOverlay = true;
            render2DCanvas();
            const xml = new XMLSerializer().serializeToString(svg);
            suppressTraceOverlay = prevSuppressTrace;
            render2DCanvas();
            const blob = new Blob([xml], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'chemdraw-structure.svg';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        wireClick('btn-chem-export-png', () => {
            const c3 = document.getElementById('chem-3d-canvas');
            if (!c3) return;
            const a = document.createElement('a');
            a.href = c3.toDataURL('image/png');
            a.download = 'chemdraw-3d-model.png';
            a.click();
        });
        wireClick('btn-chem-export-mol', exportMolFile);
        wireClick('btn-chem-export-json', exportChemJsonFile);
        wireClick('btn-chem-copy-svg', copyCroppedSvgMarkup);
        wireClick('btn-chem-from-smiles', () => {
            const inp = document.getElementById('chem-smiles-input');
            const val = inp ? inp.value.trim() : '';
            if (!val) {
                if (typeof showToast === 'function') showToast(t('msg_ac24914fa1'), true);
                return;
            }
            if (buildFromSmiles(val)) {
                if (typeof showToast === 'function') showToast(t('msg_6f9736e69d'));
            } else if (typeof showToast === 'function') {
                showToast(t('msg_52269fdebf'), true);
            }
        });
        wireClick('btn-chem-copy-smiles', () => {
            const smi = generateSmiles();
            const inp = document.getElementById('chem-smiles-input');
            if (inp) inp.value = smi;
            if (smi && navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(smi).catch(() => {});
            }
            if (typeof showToast === 'function') showToast(smi ? t('csSmilesCopied', { smi }) : t('csCanvasEmpty'));
        });
        const smilesInp = document.getElementById('chem-smiles-input');
        if (smilesInp) {
            smilesInp.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter') {
                    ev.preventDefault();
                    const btn = document.getElementById('btn-chem-from-smiles');
                    if (btn) btn.click();
                }
            });
        }
        wireClick('btn-chem-import', () => {
            const inp = document.getElementById('chem-import-file');
            if (inp) { inp.value = ''; inp.click(); }
        });
        const impFile = document.getElementById('chem-import-file');
        if (impFile) {
            impFile.addEventListener('change', () => {
                if (impFile.files && impFile.files[0]) handleChemImportFile(impFile.files[0]);
            });
        }
        wireClick('btn-chem-clear', () => {
            pushUndo();
            atoms = [];
            bonds = [];
            annotations = [];
            ringFills = [];
            editingGridShapeId = null;
            updateInsertGridButton();
            clearSelection();
            reset3DView();
            refreshAll();
        });

        const styleSel = document.getElementById('chem-3d-style');
        if (styleSel) {
            styleSel.addEventListener('change', () => {
                model3DStyle = styleSel.value || 'ballstick';
                render3DModel();
            });
        }

        document.addEventListener('keydown', (e) => {
            const viewEl = document.getElementById('chem-view-container');
            if (!viewEl || viewEl.style.display === 'none') return;
            const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            if (e.key === 'Delete' || e.key === 'Backspace') {
                if (removeSelectedObject()) e.preventDefault();
            } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
                const k = e.key.toLowerCase();
                const elemHotkeys = { c: 'C', h: 'H', n: 'N', o: 'O', s: 'S', p: 'P', f: 'F', i: 'I' };
                if (hoverAtomId && elemHotkeys[k]) {
                    const target = atoms.find(a => a.id === hoverAtomId);
                    if (target && target.el !== elemHotkeys[k]) {
                        pushUndo();
                        target.el = elemHotkeys[k];
                        refreshAll();
                        e.preventDefault();
                        return;
                    }
                }
                if (k === 'v') setTool('select');
                else if (k === 'm') setTool('lasso');
                else if (k === 'b') setTool('bond');
                else if (k === 'd') setTool('double');
                else if (k === 't') setTool('triple');
                else if (k === 'e') setTool('erase');
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) redoChem(); else undoChem();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                redoChem();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
                e.preventDefault();
                if (e.shiftKey) ungroupSelection(); else createGroupFromSelection();
            }
        });

        const svg = document.getElementById('chem-2d-svg');
        if (svg) {
            const getPt = (ev) => {
                try {
                    const ctm = svg.getScreenCTM();
                    if (ctm) {
                        const pt = svg.createSVGPoint();
                        pt.x = ev.clientX;
                        pt.y = ev.clientY;
                        const loc = pt.matrixTransform(ctm.inverse());
                        return {
                            x: Math.max(16, Math.min(664, Math.round(loc.x))),
                            y: Math.max(16, Math.min(444, Math.round(loc.y)))
                        };
                    }
                } catch (err) {}
                const rect = svg.getBoundingClientRect();
                const x = Math.round(((ev.clientX - rect.left) / Math.max(1, rect.width)) * 680);
                const y = Math.round(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 460);
                return { x: Math.max(16, Math.min(664, x)), y: Math.max(16, Math.min(444, y)) };
            };

            const resolveHit = (ev, pt) => {
                const atomEl = ev.target && ev.target.closest && ev.target.closest('[data-atom-id]');
                if (atomEl) return { atomId: atomEl.getAttribute('data-atom-id'), bondId: null, annId: null };
                const annEl = ev.target && ev.target.closest && ev.target.closest('[data-ann-id]');
                if (annEl) return { atomId: null, bondId: null, annId: annEl.getAttribute('data-ann-id') };
                const bondEl = ev.target && ev.target.closest && ev.target.closest('[data-bond-id]');
                if (bondEl) return { atomId: null, bondId: bondEl.getAttribute('data-bond-id'), annId: null };
                return findNearestHit(pt);
            };

            svg.addEventListener('pointermove', (e) => {
                const pt = getPt(e);
                const hit = resolveHit(e, pt);

                if (!dragState) {
                    if (hit.atomId !== hoverAtomId || hit.bondId !== hoverBondId || hit.annId !== hoverAnnId) {
                        hoverAtomId = hit.atomId;
                        hoverBondId = hit.bondId;
                        hoverAnnId = hit.annId;
                        render2DCanvas();
                    }
                    return;
                }

                const dx = pt.x - dragState.lastPt.x;
                const dy = pt.y - dragState.lastPt.y;
                dragState.lastPt = pt;
                if (dragState.mode === 'bond' && dragState.fromAtomId) {
                    const srcA = atoms.find(a => a.id === dragState.fromAtomId);
                    dragState.curPt = srcA ? snapBondEndpoint(srcA, pt, e.shiftKey) : pt;
                } else {
                    dragState.curPt = pt;
                }

                if (dragState.mode === 'move_atom' && dragState.fromAtomId) {
                    if (selectedAtomIds.size > 1 && selectedAtomIds.has(dragState.fromAtomId)) {
                        const moving = atoms.filter(a => selectedAtomIds.has(a.id));
                        if (moving.length) {
                            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                            moving.forEach(a => {
                                if (a.x < minX) minX = a.x;
                                if (a.x > maxX) maxX = a.x;
                                if (a.y < minY) minY = a.y;
                                if (a.y > maxY) maxY = a.y;
                            });
                            const clampedDx = Math.max(16 - minX, Math.min(664 - maxX, dx));
                            const clampedDy = Math.max(16 - minY, Math.min(444 - maxY, dy));
                            moving.forEach(a => {
                                a.x += clampedDx;
                                a.y += clampedDy;
                            });
                            render2DCanvas();
                            render3DModel();
                        }
                    } else {
                        const target = atoms.find(a => a.id === dragState.fromAtomId);
                        if (target) {
                            target.x = Math.max(16, Math.min(664, target.x + dx));
                            target.y = Math.max(16, Math.min(444, target.y + dy));
                            render2DCanvas();
                            render3DModel();
                        }
                    }
                } else if (dragState.mode === 'move_bond' && dragState.fromBondId) {
                    const b = bonds.find(x => x.id === dragState.fromBondId);
                    if (b) {
                        const moving = [b.a1, b.a2].map(aid => atoms.find(x => x.id === aid)).filter(Boolean);
                        if (moving.length) {
                            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                            moving.forEach(a => {
                                if (a.x < minX) minX = a.x;
                                if (a.x > maxX) maxX = a.x;
                                if (a.y < minY) minY = a.y;
                                if (a.y > maxY) maxY = a.y;
                            });
                            const clampedDx = Math.max(16 - minX, Math.min(664 - maxX, dx));
                            const clampedDy = Math.max(16 - minY, Math.min(444 - maxY, dy));
                            moving.forEach(a => {
                                a.x += clampedDx;
                                a.y += clampedDy;
                            });
                            render2DCanvas();
                            render3DModel();
                        }
                    }
                } else if (dragState.mode === 'move_ann' && dragState.fromAnnId) {
                    const ann = annotations.find(x => x.id === dragState.fromAnnId);
                    if (ann) {
                        if (ann.x !== undefined) {
                            ann.x = Math.max(16, Math.min(664, ann.x + dx));
                            ann.y = Math.max(16, Math.min(444, ann.y + dy));
                        } else {
                            ann.x1 = Math.max(16, Math.min(664, ann.x1 + dx));
                            ann.y1 = Math.max(16, Math.min(444, ann.y1 + dy));
                            ann.x2 = Math.max(16, Math.min(664, ann.x2 + dx));
                            ann.y2 = Math.max(16, Math.min(444, ann.y2 + dy));
                        }
                        render2DCanvas();
                    }
                } else if (dragState.mode === 'chain' && dragState.startPt) {
                    const cdx = pt.x - dragState.startPt.x;
                    const cdy = pt.y - dragState.startPt.y;
                    const dist = Math.hypot(cdx, cdy);
                    const steps = Math.max(1, Math.min(12, Math.floor(dist / 36)));
                    const baseAng = Math.atan2(cdy, cdx);
                    const pts = [{ x: dragState.startPt.x, y: dragState.startPt.y }];
                    for (let i = 1; i <= steps; i++) {
                        const side = (i % 2 === 1) ? 0.52 : -0.52;
                        const prev = pts[i - 1];
                        pts.push({
                            x: Math.round(prev.x + 38 * Math.cos(baseAng + side)),
                            y: Math.round(prev.y + 38 * Math.sin(baseAng + side))
                        });
                    }
                    dragState.chainPts = pts;
                    render2DCanvas();
                } else {
                    render2DCanvas();
                }
            });

            svg.addEventListener('pointerdown', (e) => {
                const pt = getPt(e);
                const hit = resolveHit(e, pt);
                const hitAtomId = hit.atomId;
                const hitBondId = hit.bondId;
                const hitAnnId = hit.annId;

                if (activeGroup) {
                    if (hitAtomId) {
                        const targetAtom = atoms.find(a => a.id === hitAtomId);
                        if (targetAtom) attachFunctionalGroup(targetAtom, activeGroup);
                    }
                    return;
                }

                if (activeTool === 'erase') {
                    if (hitAtomId) removeAtomById(hitAtomId);
                    else if (hitBondId) removeBondById(hitBondId);
                    else if (hitAnnId) removeAnnotationById(hitAnnId);
                    return;
                }

                if (activeTool === 'chair') {
                    insertChairCyclohexane(pt.x, pt.y);
                    return;
                }

                if (['benzene', 'ring6', 'ring5', 'ring4', 'ring3'].includes(activeTool)) {
                    const sides = activeTool === 'ring3' ? 3 : (activeTool === 'ring4' ? 4 : (activeTool === 'ring5' ? 5 : 6));
                    const anchor = hitAtomId ? atoms.find(a => a.id === hitAtomId) : null;
                    const fuseB = (!anchor && hitBondId) ? bonds.find(b => b.id === hitBondId) : null;
                    insertPolygonRing(pt.x, pt.y, sides, activeTool === 'benzene', anchor, fuseB);
                    return;
                }

                if (activeTool === 'charge_plus' || activeTool === 'charge_minus') {
                    if (hitAtomId) {
                        const target = atoms.find(a => a.id === hitAtomId);
                        if (target) {
                            pushUndo();
                            const delta = activeTool === 'charge_plus' ? 1 : -1;
                            const nextC = Math.max(-3, Math.min(3, (Number(target.charge) || 0) + delta));
                            if (nextC === 0) delete target.charge; else target.charge = nextC;
                            refreshAll();
                        }
                    }
                    return;
                }

                if (activeTool === 'radical') {
                    if (hitAtomId) {
                        const target = atoms.find(a => a.id === hitAtomId);
                        if (target) {
                            pushUndo();
                            target.radical = !target.radical;
                            if (!target.radical) delete target.radical;
                            refreshAll();
                        }
                    }
                    return;
                }

                if (activeTool === 'ring_fill') {
                    if (hitAtomId) {
                        toggleRingFillAtAtom(hitAtomId);
                    } else if (hitBondId) {
                        const b = bonds.find(x => x.id === hitBondId);
                        if (b) toggleRingFillAtAtom(b.a1);
                    }
                    return;
                }

                if (activeTool === 'lasso') {
                    try { if (svg.setPointerCapture && e.pointerId != null) svg.setPointerCapture(e.pointerId); } catch (_) {}
                    if (hitAtomId && selectedAtomIds.has(hitAtomId)) {
                        pushUndo();
                        dragState = { mode: 'move_atom', fromAtomId: hitAtomId, startPt: pt, lastPt: pt, curPt: pt };
                    } else {
                        clearSelection();
                        dragState = { mode: 'lasso', startPt: pt, lastPt: pt, curPt: pt };
                    }
                    render2DCanvas();
                    renderStructuresUI();
                    updateGroupButtons();
                    return;
                }

                if (activeTool === 'rxn_arrow' || activeTool === 'eq_arrow' || activeTool === 'curve_arrow' || activeTool === 'bracket') {
                    dragState = { mode: activeTool, startPt: pt, lastPt: pt, curPt: pt };
                    return;
                }
                if (activeTool === 'plus') {
                    pushUndo();
                    const created = { id: uid('ann'), type: 'plus', x: pt.x, y: pt.y, color: activeColor || undefined };
                    annotations.push(created);
                    clearSelection();
                    selectedAnnId = created.id;
                    render2DCanvas();
                    return;
                }
                if (activeTool === 'text') {
                    const label = window.prompt('Enter reagent / catalyst / label text:', 'NaOH / H2O');
                    if (label) {
                        pushUndo();
                        const created = { id: uid('ann'), type: 'text', x: pt.x, y: pt.y, text: label, color: activeColor || undefined };
                        annotations.push(created);
                        clearSelection();
                        selectedAnnId = created.id;
                        render2DCanvas();
                    }
                    return;
                }

                if (activeTool === 'select') {
                    clearSelection();
                    if (hitAtomId) {
                        pushUndo();
                        selectedAtomId = hitAtomId;
                        const grpHit = atoms.find(a => a.id === hitAtomId);
                        if (grpHit && grpHit.groupId) {
                            groupAtomIds(grpHit.groupId).forEach(id => selectedAtomIds.add(id));
                            selectedAtomId = selectedAtomIds.size === 1 ? hitAtomId : null;
                        }
                        dragState = { mode: 'move_atom', fromAtomId: hitAtomId, startPt: pt, lastPt: pt, curPt: pt };
                    } else if (hitBondId) {
                        pushUndo();
                        selectedBondId = hitBondId;
                        dragState = { mode: 'move_bond', fromBondId: hitBondId, startPt: pt, lastPt: pt, curPt: pt };
                    } else if (hitAnnId) {
                        pushUndo();
                        selectedAnnId = hitAnnId;
                        dragState = { mode: 'move_ann', fromAnnId: hitAnnId, startPt: pt, lastPt: pt, curPt: pt };
                    }
                    render2DCanvas();
                    renderStructuresUI();
                    return;
                }

                if (activeTool === 'chain') {
                    dragState = { mode: 'chain', fromAtomId: hitAtomId, startPt: pt, lastPt: pt, curPt: pt, chainPts: [pt] };
                    return;
                }

                if (hitBondId && !hitAtomId) {
                    const bond = bonds.find(b => b.id === hitBondId);
                    if (bond) {
                        pushUndo();
                        clearSelection();
                        selectedBondId = bond.id;
                        if (['wedge', 'hash', 'bold', 'wavy', 'dative'].includes(activeTool)) {
                            bond.stereo = bond.stereo === activeTool ? 'none' : activeTool;
                            bond.order = 1;
                        } else if (activeTool === 'double') {
                            bond.order = 2; bond.stereo = 'none';
                        } else if (activeTool === 'triple') {
                            bond.order = 3; bond.stereo = 'none';
                        } else {
                            bond.order = (bond.order % 3) + 1;
                            bond.stereo = 'none';
                        }
                        refreshAll();
                    }
                    return;
                }

                if (hitAnnId && !hitAtomId && !hitBondId) {
                    clearSelection();
                    selectedAnnId = hitAnnId;
                    dragState = { mode: 'move_ann', fromAnnId: hitAnnId, startPt: pt, lastPt: pt, curPt: pt };
                    render2DCanvas();
                    return;
                }

                if (hitAtomId) {
                    clearSelection();
                    selectedAtomId = hitAtomId;
                    const hitAtom = atoms.find(a => a.id === hitAtomId);
                    if (hitAtom && activeElement !== 'C' && hitAtom.el !== activeElement) {
                        pushUndo();
                        hitAtom.el = activeElement;
                        refreshAll();
                    }
                    dragState = { mode: 'bond', fromAtomId: hitAtomId, startPt: pt, lastPt: pt, curPt: pt, moved: false };
                    return;
                }

                pushUndo();
                clearSelection();
                const newAtom = { id: uid('a'), el: activeElement, x: pt.x, y: pt.y, z: 0, color: activeColor || undefined };
                atoms.push(newAtom);
                selectedAtomId = newAtom.id;
                dragState = { mode: 'bond', fromAtomId: newAtom.id, startPt: pt, lastPt: pt, curPt: pt, createdOnDown: true };
                refreshAll();
            });

            const handleSvgPointerUp = (e) => {
                if (!dragState) return;
                try { if (svg.releasePointerCapture && e.pointerId != null && svg.hasPointerCapture && svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId); } catch (_) {}
                const pt = getPt(e);

                if (dragState.mode === 'rxn_arrow' || dragState.mode === 'eq_arrow' || dragState.mode === 'curve_arrow') {
                    const dist = Math.hypot(pt.x - dragState.startPt.x, pt.y - dragState.startPt.y);
                    const x2 = dist < 12 ? dragState.startPt.x + 80 : pt.x;
                    const y2 = dist < 12 ? dragState.startPt.y : pt.y;
                    let topText = '';
                    let botText = '';
                    if (dragState.mode === 'rxn_arrow' || dragState.mode === 'eq_arrow') {
                        topText = (window.prompt('Reagent / catalyst above arrow (optional):', '') || '').trim();
                        botText = (window.prompt('Conditions / solvent below arrow (optional):', '') || '').trim();
                    }
                    pushUndo();
                    const created = { id: uid('ann'), type: dragState.mode, x1: dragState.startPt.x, y1: dragState.startPt.y, x2, y2, topText, botText, color: activeColor || undefined };
                    annotations.push(created);
                    clearSelection();
                    selectedAnnId = created.id;
                    dragState = null;
                    render2DCanvas();
                    return;
                }

                if (dragState.mode === 'bracket') {
                    const dist = Math.hypot(pt.x - dragState.startPt.x, pt.y - dragState.startPt.y);
                    const x2 = dist < 12 ? dragState.startPt.x + 90 : pt.x;
                    const y2 = dist < 12 ? dragState.startPt.y + 70 : pt.y;
                    const sub = window.prompt('Repeat unit subscript (e.g. n, m, 10):', 'n');
                    if (sub !== null) {
                        pushUndo();
                        const created = { id: uid('ann'), type: 'bracket', x1: dragState.startPt.x, y1: dragState.startPt.y, x2, y2, sub: sub || 'n', color: activeColor || undefined };
                        annotations.push(created);
                        clearSelection();
                        selectedAnnId = created.id;
                    }
                    dragState = null;
                    render2DCanvas();
                    return;
                }

                if (dragState.mode === 'lasso') {
                    const endX = Math.max(0, Math.min(680, pt.x));
                    const endY = Math.max(0, Math.min(460, pt.y));
                    const xMin = Math.min(dragState.startPt.x, endX);
                    const xMax = Math.max(dragState.startPt.x, endX);
                    const yMin = Math.min(dragState.startPt.y, endY);
                    const yMax = Math.max(dragState.startPt.y, endY);
                    clearSelection();
                    atoms.forEach(a => {
                        if (a.x >= xMin && a.x <= xMax && a.y >= yMin && a.y <= yMax) {
                            selectedAtomIds.add(a.id);
                        }
                    });
                    expandSelectionToGroups();
                    if (selectedAtomIds.size === 1) {
                        selectedAtomId = [...selectedAtomIds][0];
                    }
                    dragState = null;
                    render2DCanvas();
                    renderStructuresUI();
                    updateGroupButtons();
                    if (selectedAtomIds.size > 0 && typeof showToast === 'function') {
                        showToast(t('csSelectedAtomsHint', { n: selectedAtomIds.size }));
                    }
                    return;
                }

                if (dragState.mode === 'chain' && dragState.chainPts && dragState.chainPts.length > 1) {
                    pushUndo();
                    let prevId = dragState.fromAtomId;
                    dragState.chainPts.forEach((cp, idx) => {
                        if (idx === 0 && prevId) return;
                        const id = uid('a');
                        atoms.push({ id, el: 'C', x: cp.x, y: cp.y, z: (idx % 2 ? 8 : -8), color: activeColor || undefined });
                        if (prevId) bonds.push({ id: uid('b'), a1: prevId, a2: id, order: 1, stereo: 'none', color: activeColor || undefined });
                        prevId = id;
                    });
                    dragState = null;
                    refreshAll();
                    return;
                }

                if (dragState.mode === 'bond' && dragState.fromAtomId) {
                    const srcAtom = atoms.find(a => a.id === dragState.fromAtomId);
                    const dist = Math.hypot(pt.x - dragState.startPt.x, pt.y - dragState.startPt.y);
                    const ord = activeTool === 'double' ? 2 : (activeTool === 'triple' ? 3 : 1);
                    const stereo = ['wedge', 'hash', 'bold', 'wavy', 'dative'].includes(activeTool) ? activeTool : 'none';

                    if (dist < 10 && srcAtom && !dragState.createdOnDown) {
                        pushUndo();
                        const ang = nextSproutAngle(srcAtom);
                        const sproutAtom = {
                            id: uid('a'),
                            el: activeElement,
                            x: Math.round(srcAtom.x + BOND_LEN * Math.cos(ang)),
                            y: Math.round(srcAtom.y + BOND_LEN * Math.sin(ang)),
                            z: ((srcAtom.z || 0) >= 0 ? -10 : 10),
                            color: activeColor || undefined
                        };
                        atoms.push(sproutAtom);
                        bonds.push({ id: uid('b'), a1: srcAtom.id, a2: sproutAtom.id, order: ord, stereo, color: activeColor || undefined });
                        selectedAtomId = sproutAtom.id;
                        dragState = null;
                        refreshAll();
                        return;
                    }

                    if (dist >= 10 && srcAtom) {
                        const snapped = snapBondEndpoint(srcAtom, pt, e.shiftKey);
                        const near = snapped.snappedAtom;
                        if (!dragState.createdOnDown) pushUndo();
                        if (near) {
                            const exists = bonds.find(b => (b.a1 === srcAtom.id && b.a2 === near.id) || (b.a1 === near.id && b.a2 === srcAtom.id));
                            if (exists) {
                                exists.order = ord;
                                exists.stereo = stereo;
                            } else {
                                bonds.push({ id: uid('b'), a1: srcAtom.id, a2: near.id, order: ord, stereo, color: activeColor || undefined });
                            }
                            selectedAtomId = near.id;
                        } else {
                            const destAtom = { id: uid('a'), el: activeElement, x: snapped.x, y: snapped.y, z: 8, color: activeColor || undefined };
                            atoms.push(destAtom);
                            bonds.push({ id: uid('b'), a1: srcAtom.id, a2: destAtom.id, order: ord, stereo, color: activeColor || undefined });
                            selectedAtomId = destAtom.id;
                        }
                        dragState = null;
                        refreshAll();
                        return;
                    }
                }

                dragState = null;
                render2DCanvas();
            };
            svg.addEventListener('pointerup', handleSvgPointerUp);
            window.addEventListener('pointerup', handleSvgPointerUp);

            svg.addEventListener('dblclick', (e) => {
                const pt = getPt(e);
                const hit = resolveHit(e, pt);
                if (hit.atomId) {
                    const target = atoms.find(a => a.id === hit.atomId);
                    if (!target) return;
                    const next = window.prompt('Atom / Group symbol (e.g. C, N, O, S, P, F, Cl, Br, I, R, Ph):', target.el || 'C');
                    if (next && next.trim()) {
                        pushUndo();
                        target.el = next.trim().slice(0, 6);
                        refreshAll();
                    }
                } else if (hit.annId) {
                    const ann = annotations.find(x => x.id === hit.annId);
                    if (ann && ann.type === 'text') {
                        const next = window.prompt('Edit label text:', ann.text || '');
                        if (next !== null) {
                            pushUndo();
                            ann.text = next;
                            render2DCanvas();
                        }
                    } else if (ann && (ann.type === 'rxn_arrow' || ann.type === 'eq_arrow')) {
                        const nextTop = window.prompt('Reagent / catalyst above arrow:', ann.topText || '');
                        const nextBot = window.prompt('Conditions / solvent below arrow:', ann.botText || '');
                        if (nextTop !== null || nextBot !== null) {
                            pushUndo();
                            if (nextTop !== null) ann.topText = nextTop.trim();
                            if (nextBot !== null) ann.botText = nextBot.trim();
                            render2DCanvas();
                        }
                    }
                }
            });
        }

        const c3 = document.getElementById('chem-3d-canvas');
        if (c3) {
            c3.addEventListener('pointerdown', (e) => { drag3D = { x: e.clientX, y: e.clientY }; });
            window.addEventListener('pointermove', (e) => {
                if (!drag3D) return;
                rotY += (e.clientX - drag3D.x) * 0.012;
                rotX += (e.clientY - drag3D.y) * 0.012;
                drag3D = { x: e.clientX, y: e.clientY };
                render3DModel();
            });
            window.addEventListener('pointerup', () => { drag3D = null; });
            window.addEventListener('resize', () => render3DModel());
            c3.addEventListener('wheel', (e) => {
                e.preventDefault();
                zoom3D = Math.max(0.5, Math.min(2.4, zoom3D + (e.deltaY < 0 ? 0.1 : -0.1)));
                render3DModel();
            }, { passive: false });

            // Keyboard rotation & zoom for 3D canvas
            c3.addEventListener('keydown', (e) => {
                let handled = true;
                if (e.key === 'ArrowLeft') rotY -= 0.12;
                else if (e.key === 'ArrowRight') rotY += 0.12;
                else if (e.key === 'ArrowUp') rotX -= 0.12;
                else if (e.key === 'ArrowDown') rotX += 0.12;
                else if (e.key === '+' || e.key === '=') zoom3D = Math.min(2.4, zoom3D + 0.1);
                else if (e.key === '-' || e.key === '_') zoom3D = Math.max(0.5, zoom3D - 0.1);
                else handled = false;

                if (handled) {
                    e.preventDefault();
                    render3DModel();
                }
            });
        }

        // Keyboard navigation for 2D SVG canvas
        if (svg) {
            svg.addEventListener('keydown', (e) => {
                if (!atoms.length) return;
                const step = e.shiftKey ? 16 : 6;

                // Cycle through atoms with [ and ]
                if (e.key === ']' || e.key === '[') {
                    e.preventDefault();
                    const idx = atoms.findIndex(a => a.id === selectedAtomId);
                    const nextIdx = e.key === ']'
                        ? (idx + 1) % atoms.length
                        : (idx <= 0 ? atoms.length - 1 : idx - 1);
                    clearSelection();
                    selectedAtomId = atoms[nextIdx].id;
                    render2DCanvas();
                    if (typeof showToast === 'function') {
                        showToast(t('csSelectedAtomIndex', { idx: nextIdx + 1, total: atoms.length, el: atoms[nextIdx].el }));
                    }
                    return;
                }

                // Nudge selected atom with Arrow keys
                if (selectedAtomId && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                    e.preventDefault();
                    const target = atoms.find(a => a.id === selectedAtomId);
                    if (!target) return;
                    pushUndo();
                    if (e.key === 'ArrowLeft') target.x = Math.max(16, target.x - step);
                    if (e.key === 'ArrowRight') target.x = Math.min(664, target.x + step);
                    if (e.key === 'ArrowUp') target.y = Math.max(16, target.y - step);
                    if (e.key === 'ArrowDown') target.y = Math.min(444, target.y + step);
                    refreshAll();
                    return;
                }

                // Rename selected atom with Enter
                if (selectedAtomId && e.key === 'Enter') {
                    e.preventDefault();
                    const target = atoms.find(a => a.id === selectedAtomId);
                    if (!target) return;
                    const next = window.prompt('Atom / Group symbol (e.g. C, N, O, S, P, F, Cl, Br, I, R, Ph):', target.el || 'C');
                    if (next && next.trim()) {
                        pushUndo();
                        target.el = next.trim().slice(0, 6);
                        refreshAll();
                    }
                }
            });
        }

        // Re-draw the 2D and 3D views and the NMR plot when the app switches light/dark, so their colours follow the theme.
        // (The app toggles the tl-dark class on <body>; this replaces a button that does not exist in the page.)
        if (typeof MutationObserver !== 'undefined' && document.body) {
            let lastDark = document.body.classList.contains('tl-dark');
            new MutationObserver(() => {
                const dark = document.body.classList.contains('tl-dark');
                if (dark === lastDark) return;
                lastDark = dark;
                const view = document.getElementById('chem-view-container');
                if (!view || getComputedStyle(view).display === 'none') return;
                requestAnimationFrame(() => {
                    render2DCanvas();
                    render3DModel();
                    const nmrPanel = document.getElementById('cs-nmr-panel');
                    if (nmrPanel && !nmrPanel.hidden) renderNmrSpectrum();
                });
            }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }

        // Initialize aria-pressed states on load
        setTool(activeTool);
        setElement(activeElement);
        setActiveColor(activeColor || 'auto', false);
        bindLibraryAndTable();
        bindV8ProFeatures();
    }

    window.tlChemGetSmiles = function () { try { return generateSmiles(); } catch (e) { return ''; } };

window.tlOpenChemStudio = function () {
        bindChemStudio();
        requestAnimationFrame(() => {
            if (!atoms.length && !restoreCanvasFromLocal()) loadPreset('benzene');
            else refreshAll();
        });
    };


    // ===== Molecules, Reactions Card Library & Structure-Property Table =====
    const TABLE_STORAGE_KEY = 'chem_studio_prop_table_v1';
    const PRESET_META = [
        { key: 'benzene', label: 'Benzene', formula: 'C6H6' },
        { key: 'aspirin', label: 'Aspirin', formula: 'C9H8O4' },
        { key: 'caffeine', label: 'Caffeine', formula: 'C8H10N4O2' },
        { key: 'paracetamol', label: 'Paracetamol', formula: 'C8H9NO2' },
        { key: 'glucose', label: 'β-D-Glucose', formula: 'C6H12O6' },
        { key: 'naphthalene', label: 'Naphthalene', formula: 'C10H8' },
        { key: 'cyclohexane_chair', label: 'Chair Ring', formula: 'C6H12' },
        { key: 'ethanol', label: 'Ethanol', formula: 'C2H5OH' },
        { key: 'water', label: 'Water', formula: 'H2O' },
        { key: 'methane', label: 'Methane', formula: 'CH4' }
    ];

    const REACTION_SCHEMES = [
        {
            id: 'esterification',
            title: 'Esterification',
            subtitle: 'Acetic acid + Ethanol → Ethyl acetate',
            build: () => {
                pushUndo();
                atoms = []; bonds = []; annotations = []; ringFills = []; clearSelection(); reset3DView();
                const addA = (el, x, y, z = 0) => { const id = uid('a'); atoms.push({ id, el, x, y, z }); return id; };
                const addB = (a1, a2, order = 1) => bonds.push({ id: uid('b'), a1, a2, order, stereo: 'none' });
                // Reactant 1: Acetic acid
                const c1 = addA('C', 90, 220), c2 = addA('C', 135, 195), o1 = addA('O', 135, 148), o2 = addA('O', 180, 220), h1 = addA('H', 214, 200);
                addB(c1, c2, 1); addB(c2, o1, 2); addB(c2, o2, 1); addB(o2, h1, 1);
                annotations.push({ id: uid('ann'), type: 'plus', x: 235, y: 205 });
                // Reactant 2: Ethanol
                const e1 = addA('C', 265, 220), e2 = addA('C', 305, 195), eo = addA('O', 345, 220);
                addB(e1, e2, 1); addB(e2, eo, 1);
                // Arrow & reagent
                annotations.push({ id: uid('ann'), type: 'rxn_arrow', x1: 375, y1: 205, x2: 465, y2: 205 });
                annotations.push({ id: uid('ann'), type: 'text', x: 420, y: 185, text: 'H+ / Δ' });
                // Product: Ethyl acetate
                const p1 = addA('C', 495, 220), p2 = addA('C', 538, 195), po1 = addA('O', 538, 150), po2 = addA('O', 580, 220), p3 = addA('C', 620, 195);
                addB(p1, p2, 1); addB(p2, po1, 2); addB(p2, po2, 1); addB(po2, p3, 1);
            }
        },
        {
            id: 'oxidation',
            title: 'Alcohol Oxidation',
            subtitle: 'Ethanol → Acetaldehyde',
            build: () => {
                pushUndo();
                atoms = []; bonds = []; annotations = []; ringFills = []; clearSelection(); reset3DView();
                const addA = (el, x, y, z = 0) => { const id = uid('a'); atoms.push({ id, el, x, y, z }); return id; };
                const addB = (a1, a2, order = 1) => bonds.push({ id: uid('b'), a1, a2, order, stereo: 'none' });
                const c1 = addA('C', 110, 220), c2 = addA('C', 155, 195), o1 = addA('O', 200, 220);
                addB(c1, c2, 1); addB(c2, o1, 1);
                annotations.push({ id: uid('ann'), type: 'rxn_arrow', x1: 245, y1: 205, x2: 365, y2: 205 });
                annotations.push({ id: uid('ann'), type: 'text', x: 305, y: 185, text: '[O] / PCC' });
                const p1 = addA('C', 420, 220), p2 = addA('C', 465, 195), po = addA('O', 465, 148);
                addB(p1, p2, 1); addB(p2, po, 2);
            }
        },
        {
            id: 'nitration',
            title: 'Aromatic Nitration',
            subtitle: 'Benzene → Nitrobenzene',
            build: () => {
                pushUndo();
                atoms = []; bonds = []; annotations = []; ringFills = []; clearSelection(); reset3DView();
                const addA = (el, x, y, z = 0) => { const id = uid('a'); atoms.push({ id, el, x, y, z }); return id; };
                const addB = (a1, a2, order = 1) => bonds.push({ id: uid('b'), a1, a2, order, stereo: 'none' });
                const r1 = [];
                for (let i = 0; i < 6; i++) {
                    const ang = (Math.PI / 3) * i - Math.PI / 6;
                    r1.push(addA('C', 145 + 42 * Math.cos(ang), 215 + 42 * Math.sin(ang)));
                }
                for (let i = 0; i < 6; i++) addB(r1[i], r1[(i + 1) % 6], i % 2 === 0 ? 2 : 1);
                annotations.push({ id: uid('ann'), type: 'rxn_arrow', x1: 215, y1: 215, x2: 345, y2: 215 });
                annotations.push({ id: uid('ann'), type: 'text', x: 280, y: 192, text: 'HNO3 / H2SO4' });
                const r2 = [];
                for (let i = 0; i < 6; i++) {
                    const ang = (Math.PI / 3) * i - Math.PI / 6;
                    r2.push(addA('C', 425 + 42 * Math.cos(ang), 215 + 42 * Math.sin(ang)));
                }
                for (let i = 0; i < 6; i++) addB(r2[i], r2[(i + 1) % 6], i % 2 === 0 ? 2 : 1);
                const n = addA('N', 467, 190), o1 = addA('O', 508, 214), o2 = addA('O', 467, 144);
                addB(r2[0], n, 1); addB(n, o1, 1); addB(n, o2, 2);
            }
        },
        {
            id: 'sn2',
            title: 'SN2 Substitution',
            subtitle: 'Alkyl halide + OH⁻ → Alcohol',
            build: () => {
                pushUndo();
                atoms = []; bonds = []; annotations = []; ringFills = []; clearSelection(); reset3DView();
                const addA = (el, x, y, z = 0) => { const id = uid('a'); atoms.push({ id, el, x, y, z }); return id; };
                const addB = (a1, a2, order = 1) => bonds.push({ id: uid('b'), a1, a2, order, stereo: 'none' });
                const c1 = addA('C', 110, 210), c2 = addA('C', 155, 185), br = addA('Br', 200, 210);
                addB(c1, c2, 1); addB(c2, br, 1);
                annotations.push({ id: uid('ann'), type: 'plus', x: 235, y: 200 });
                addA('O', 270, 200);
                annotations.push({ id: uid('ann'), type: 'rxn_arrow', x1: 310, y1: 200, x2: 420, y2: 200 });
                annotations.push({ id: uid('ann'), type: 'text', x: 365, y: 180, text: 'SN2' });
                const p1 = addA('C', 465, 210), p2 = addA('C', 510, 185), po = addA('O', 555, 210);
                addB(p1, p2, 1); addB(p2, po, 1);
            }
        }
    ];

    let propTableRows = [];

    function loadPropTable() {
        try {
            const raw = localStorage.getItem(TABLE_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) propTableRows = parsed;
            }
        } catch (e) {}
    }

    function savePropTable() {
        try {
            localStorage.setItem(TABLE_STORAGE_KEY, JSON.stringify(propTableRows));
        } catch (e) {}
    }

    function switchWorkspaceTab(target) {
        const tabs = [
            { key: 'editor', tabId: 'tab-cs-editor', panelId: 'cs-editor-panel' },
            { key: 'library', tabId: 'tab-cs-library', panelId: 'cs-library-panel' },
            { key: 'nmr', tabId: 'tab-cs-nmr', panelId: 'cs-nmr-panel' },
            { key: 'helm', tabId: 'tab-cs-helm', panelId: 'cs-helm-panel' }
        ];
        tabs.forEach(item => {
            const on = item.key === target;
            const tEl = document.getElementById(item.tabId);
            const pEl = document.getElementById(item.panelId);
            if (tEl) { tEl.classList.toggle('is-active', on); tEl.setAttribute('aria-selected', String(on)); }
            if (pEl) { pEl.classList.toggle('is-active', on); pEl.hidden = !on; }
        });
        if (target === 'editor') requestAnimationFrame(() => refreshAll());
        else if (target === 'library') { renderLibraryGalleries(); renderPropTable(); }
        else if (target === 'nmr') renderNmrSpectrum();
        else if (target === 'helm') renderHelmDiagram();
    }

    function switchToEditorTab() { switchWorkspaceTab('editor'); }
    function switchToLibraryTab() { switchWorkspaceTab('library'); }

    function buildMiniSvgForSnapshot(snapAtoms, snapBonds, snapRings) {
        if (!snapAtoms || !snapAtoms.length) return '';
        const byId = new Map(snapAtoms.map(a => [a.id, a]));
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        snapAtoms.forEach(a => {
            minX = Math.min(minX, a.x - 18); minY = Math.min(minY, a.y - 18);
            maxX = Math.max(maxX, a.x + 18); maxY = Math.max(maxY, a.y + 18);
        });
        const w = Math.max(60, Math.round(maxX - minX));
        const h = Math.max(50, Math.round(maxY - minY));
        let body = '';
        (snapRings || []).forEach(rf => {
            const pts = (rf.atomIds || []).map(id => byId.get(id)).filter(Boolean);
            if (pts.length >= 3) {
                body += `<polygon points="${pts.map(p => `${p.x},${p.y}`).join(' ')}" fill="${esc(safeSvgColor(rf.color, '#5eead4'))}" fill-opacity="0.42" stroke="none"/>`;
            }
        });
        (snapBonds || []).forEach(b => {
            const a = byId.get(b.a1), c = byId.get(b.a2);
            if (!a || !c) return;
            const dx = c.x - a.x, dy = c.y - a.y, len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len, ny = dx / len;
            const ord = Number(b.order) || 1;
            const offs = ord === 2 ? [-3, 3] : (ord === 3 ? [-4.5, 0, 4.5] : [0]);
            offs.forEach(off => {
                body += `<line x1="${a.x + nx * off}" y1="${a.y + ny * off}" x2="${c.x + nx * off}" y2="${c.y + ny * off}" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>`;
            });
        });
        snapAtoms.forEach(a => {
            if (a.el !== 'C') {
                body += `<text x="${a.x}" y="${a.y}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="700" fill="${esc(ATOM_COLOR[a.el] || '#0f172a')}" font-family="system-ui, sans-serif">${esc(a.el)}</text>`;
            }
        });
        return `<svg viewBox="${Math.round(minX)} ${Math.round(minY)} ${w} ${h}" width="100%" height="74" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
    }

    function renderLibraryGalleries() {
        const molGal = document.getElementById('cs-molecules-gallery');
        const rxnGal = document.getElementById('cs-reactions-gallery');
        const savedAtoms = [...atoms], savedBonds = [...bonds], savedRings = [...ringFills];

        if (molGal) {
            const cardsHtml = PRESET_META.map(m => {
                loadPreset(m.key);
                const svgThumb = buildMiniSvgForSnapshot(atoms, bonds, ringFills);
                return `<button type="button" class="cs-mol-card" data-load-preset="${esc(m.key)}">
                    <div class="cs-mol-thumb">${svgThumb}</div>
                    <div class="cs-mol-name">${esc(m.label)}</div>
                    <div class="cs-mol-formula">${esc(m.formula)}</div>
                </button>`;
            }).join('');
            atoms = savedAtoms; bonds = savedBonds; ringFills = savedRings;
            molGal.innerHTML = cardsHtml;
            molGal.querySelectorAll('[data-load-preset]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const key = btn.getAttribute('data-load-preset');
                    switchToEditorTab();
                    loadPreset(key);
                    if (typeof showToast === 'function') showToast(t('csLoadedKey', { key }));
                });
            });
        }

        if (rxnGal) {
            rxnGal.innerHTML = REACTION_SCHEMES.map(r => `
                <button type="button" class="cs-rxn-card" data-load-rxn="${esc(r.id)}">
                    <div class="cs-rxn-title">${esc(r.title)}</div>
                    <div class="cs-rxn-sub">${esc(r.subtitle)}</div>
                </button>
            `).join('');
            rxnGal.querySelectorAll('[data-load-rxn]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-load-rxn');
                    const scheme = REACTION_SCHEMES.find(x => x.id === id);
                    if (scheme) {
                        switchToEditorTab();
                        scheme.build();
                        refreshAll();
                        if (typeof showToast === 'function') showToast(t('csLoadedReaction', { title: scheme.title }));
                    }
                });
            });
        }
    }

    let selectedSarRowId = null;

    function addCurrentStructureToPropTable(customName = '') {
        if (!atoms.length) {
            if (typeof showToast === 'function') showToast(t('msg_57c5024397'), true);
            return;
        }
        const info = computeFormulaAndMass();
        const smi = generateSmiles();
        const thumbSvg = buildMiniSvgForSnapshot(atoms, bonds, ringFills);
        propTableRows.push({
            id: uid('row'),
            name: customName || info.formula,
            formula: info.formula,
            mw: info.mw,
            exactMass: info.exactMass,
            logP: info.logP,
            tpsa: info.tpsa,
            smiles: smi,
            thumbSvg,
            atomsSnap: atoms.map(a => ({ ...a })),
            bondsSnap: bonds.map(b => ({ ...b })),
            ringFillsSnap: ringFills.map(rf => ({ atomIds: [...(rf.atomIds || [])], color: rf.color }))
        });
        savePropTable();
        renderPropTable();
        if (typeof showToast === 'function') showToast(t('csAddedToPropTable', { name: customName || info.formula }));
    }

    function getFilteredSarRows() {
        const qEl = document.getElementById('cs-sar-search');
        const mwEl = document.getElementById('cs-filter-mw');
        const lpEl = document.getElementById('cs-filter-logp');
        const tpEl = document.getElementById('cs-filter-tpsa');
        const q = qEl ? qEl.value.trim().toLowerCase() : '';
        const maxMw = mwEl ? parseFloat(mwEl.value) : 600;
        const maxLp = lpEl ? parseFloat(lpEl.value) : 6;
        const maxTp = tpEl ? parseFloat(tpEl.value) : 200;

        return propTableRows.filter(r => {
            const mwVal = parseFloat(r.mw) || 0;
            const lpVal = parseFloat(r.logP) || 0;
            const tpVal = parseFloat(r.tpsa) || 0;
            if (mwVal > maxMw || lpVal > maxLp || tpVal > maxTp) return false;
            if (q) {
                const hay = `${r.name || ''} ${r.formula || ''} ${r.smiles || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    function loadSarRowToEditor(row) {
        if (!row) return;
        switchToEditorTab();
        if (Array.isArray(row.atomsSnap) && row.atomsSnap.length) {
            pushUndo();
            atoms = row.atomsSnap.map(a => ({ ...a }));
            bonds = Array.isArray(row.bondsSnap) ? row.bondsSnap.map(b => ({ ...b })) : [];
            ringFills = Array.isArray(row.ringFillsSnap) ? row.ringFillsSnap.map(rf => ({ atomIds: [...(rf.atomIds || [])], color: rf.color })) : [];
            annotations = [];
            clearSelection();
            reset3DView();
            refreshAll();
        } else if (row.smiles) {
            buildFromSmiles(row.smiles);
        }
        if (typeof showToast === 'function') showToast(t('csLoadedRowIntoEditor', { name: row.name || row.formula }));
    }

    function renderSarScatterPlot(filteredRows) {
        const svg = document.getElementById('cs-sar-svg');
        if (!svg) return;
        const xSel = document.getElementById('cs-sar-x');
        const ySel = document.getElementById('cs-sar-y');
        const xKey = xSel ? xSel.value : 'logP';
        const yKey = ySel ? ySel.value : 'mw';
        const labelMap = { logP: 'cLogP', mw: 'MW', tpsa: 'TPSA (Å²)', exactMass: 'Exact Mass' };
        const isDark = document.body.classList.contains('tl-dark');
        const axisClr = isDark ? '#5eead4' : '#0f5e5e';
        const gridClr = isDark ? '#1e3a40' : '#e2e8f0';
        const txtClr = isDark ? '#cbd5e1' : '#475569';

        const W = 340, H = 210, padL = 42, padR = 16, padT = 16, padB = 32;
        const plotW = W - padL - padR, plotH = H - padT - padB;

        if (!filteredRows.length) {
            svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="11.5" fill="${txtClr}" font-family="system-ui, sans-serif">${t('ui_83154976ac')}</text>`;
            return;
        }

        const xs = filteredRows.map(r => parseFloat(r[xKey]) || 0);
        const ys = filteredRows.map(r => parseFloat(r[yKey]) || 0);
        let minX = minVal(xs), maxX = maxVal(xs);
        let minY = minVal(ys), maxY = maxVal(ys);
        if (maxX - minX < 0.5) { minX -= 1; maxX += 1; }
        if (maxY - minY < 0.5) { minY -= 1; maxY += 1; }
        const padX = (maxX - minX) * 0.12, padY = (maxY - minY) * 0.12;
        minX -= padX; maxX += padX; minY -= padY; maxY += padY;

        const mapX = v => padL + ((v - minX) / (maxX - minX)) * plotW;
        const mapY = v => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

        let out = '';
        for (let i = 0; i <= 4; i++) {
            const gy = padT + (plotH * i) / 4;
            const gx = padL + (plotW * i) / 4;
            out += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="${gridClr}" stroke-width="1"/>`;
            out += `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${padT + plotH}" stroke="${gridClr}" stroke-width="1"/>`;
            const yv = maxY - ((maxY - minY) * i) / 4;
            const xv = minX + ((maxX - minX) * i) / 4;
            out += `<text x="${padL - 5}" y="${(gy + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="${txtClr}" font-family="system-ui, sans-serif">${yv.toFixed(1)}</text>`;
            out += `<text x="${gx.toFixed(1)}" y="${padT + plotH + 12}" text-anchor="middle" font-size="8.5" fill="${txtClr}" font-family="system-ui, sans-serif">${xv.toFixed(1)}</text>`;
        }
        out += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="${axisClr}" stroke-width="1.4"/>`;
        out += `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="${axisClr}" stroke-width="1.4"/>`;
        out += `<text x="${padL + plotW / 2}" y="${H - 5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${axisClr}" font-family="system-ui, sans-serif">${labelMap[xKey] || xKey}</text>`;
        out += `<text x="11" y="${padT + plotH / 2}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${axisClr}" font-family="system-ui, sans-serif" transform="rotate(-90 11 ${padT + plotH / 2})">${labelMap[yKey] || yKey}</text>`;

        filteredRows.forEach(r => {
            const cx = mapX(parseFloat(r[xKey]) || 0);
            const cy = mapY(parseFloat(r[yKey]) || 0);
            const isSel = selectedSarRowId === r.id;
            const fill = isSel ? '#f59e0b' : (isDark ? '#2dd4bf' : '#0f6b6c');
            const rad = isSel ? 6.5 : 4.8;
            out += `<circle class="cs-sar-pt" data-sar-id="${esc(r.id)}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad}" fill="${fill}" stroke="#ffffff" stroke-width="1.2" style="cursor:pointer;"><title>${esc(r.name || r.formula)} (${labelMap[xKey]}: ${r[xKey]}, ${labelMap[yKey]}: ${r[yKey]}) — Click to highlight, Double-click to load</title></circle>`;
        });

        svg.innerHTML = out;
        svg.querySelectorAll('.cs-sar-pt').forEach(pt => {
            pt.addEventListener('click', () => {
                selectedSarRowId = pt.getAttribute('data-sar-id');
                renderPropTable();
            });
            pt.addEventListener('dblclick', () => {
                const rid = pt.getAttribute('data-sar-id');
                const row = propTableRows.find(x => x.id === rid);
                if (row) loadSarRowToEditor(row);
            });
        });
    }

    function importSdfFileToTable(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const raw = String(reader.result || '');
            const blocks = raw.split(/\$\$\$\$/).map(b => b.trim()).filter(Boolean);
            if (!blocks.length) {
                if (typeof showToast === 'function') showToast(t('msg_bde5559508'), true);
                return;
            }
            const savedAtoms = [...atoms], savedBonds = [...bonds], savedAnns = [...annotations], savedRings = [...ringFills];
            let importedCount = 0;
            blocks.slice(0, 60).forEach((blk, idx) => {
                const firstLine = (blk.split(/\r?\n/)[0] || '').trim();
                if (importMolV2000(blk)) {
                    const info = computeFormulaAndMass();
                    const smi = generateSmiles();
                    const thumbSvg = buildMiniSvgForSnapshot(atoms, bonds, ringFills);
                    propTableRows.push({
                        id: uid('row'),
                        name: firstLine || `Record #${idx + 1}`,
                        formula: info.formula,
                        mw: info.mw,
                        exactMass: info.exactMass,
                        logP: info.logP,
                        tpsa: info.tpsa,
                        smiles: smi,
                        thumbSvg,
                        atomsSnap: atoms.map(a => ({ ...a })),
                        bondsSnap: bonds.map(b => ({ ...b })),
                        ringFillsSnap: []
                    });
                    importedCount++;
                }
            });
            atoms = savedAtoms; bonds = savedBonds; annotations = savedAnns; ringFills = savedRings;
            savePropTable();
            renderPropTable();
            if (typeof showToast === 'function') {
                showToast(importedCount ? `Imported ${importedCount} compound(s) from ${file.name}` : 'Could not parse V2000 records in file', !importedCount);
            }
        };
        reader.readAsText(file);
    }

    function seedSampleSarDataset() {
        const samples = [
            { name: 'Benzene', key: 'benzene' },
            { name: 'Aspirin', key: 'aspirin' },
            { name: 'Caffeine', key: 'caffeine' },
            { name: 'Paracetamol', key: 'paracetamol' },
            { name: 'β-D-Glucose', key: 'glucose' },
            { name: 'Naphthalene', key: 'naphthalene' },
            { name: 'Ethanol', key: 'ethanol' }
        ];
        const savedAtoms = [...atoms], savedBonds = [...bonds], savedAnns = [...annotations], savedRings = [...ringFills];
        samples.forEach(s => {
            loadPreset(s.key);
            const info = computeFormulaAndMass();
            const smi = generateSmiles();
            const thumbSvg = buildMiniSvgForSnapshot(atoms, bonds, ringFills);
            propTableRows.push({
                id: uid('row'),
                name: s.name,
                formula: info.formula,
                mw: info.mw,
                exactMass: info.exactMass,
                logP: info.logP,
                tpsa: info.tpsa,
                smiles: smi,
                thumbSvg,
                atomsSnap: atoms.map(a => ({ ...a })),
                bondsSnap: bonds.map(b => ({ ...b })),
                ringFillsSnap: []
            });
        });
        atoms = savedAtoms; bonds = savedBonds; annotations = savedAnns; ringFills = savedRings;
        savePropTable();
        renderPropTable();
        if (typeof showToast === 'function') showToast(t('msg_73d440cc6f'));
    }

    function renderPropTable() {
        const tbody = document.getElementById('cs-prop-tbody');
        if (!tbody) return;
        const filtered = getFilteredSarRows();
        renderSarScatterPlot(filtered);

        if (!filtered.length) {
            tbody.innerHTML = `<tr><td colspan="8" class="cs-table-empty">${propTableRows.length ? t('ui_f4a3041bb1') : t('ui_7272d07b09')}</td></tr>`;
            return;
        }
        tbody.innerHTML = filtered.map(row => `
            <tr class="${selectedSarRowId === row.id ? 'cs-sar-row-selected' : ''}" data-sar-row="${esc(row.id)}">
                <td class="cs-td-thumb">${row.thumbSvg || '—'}</td>
                <td><strong>${esc(row.formula)}</strong>${row.name && row.name !== row.formula ? `<div style="font-size:10px;color:#64748b;">${esc(row.name)}</div>` : ''}</td>
                <td>${esc(row.mw)}</td>
                <td>${esc(row.exactMass)}</td>
                <td>${esc(row.logP)}</td>
                <td>${esc(row.tpsa)}</td>
                <td class="cs-td-smiles"><code>${esc(row.smiles)}</code></td>
                <td style="white-space:nowrap;">
                    <button type="button" class="chem-tool-btn" data-load-row="${esc(row.id)}" title="Load into 2D/3D Editor">↗</button>
                    <button type="button" class="chem-tool-btn danger" data-del-row="${esc(row.id)}" title="Remove row">✕</button>
                </td>
            </tr>
        `).join('');
        tbody.querySelectorAll('[data-sar-row]').forEach(tr => {
            tr.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                selectedSarRowId = tr.getAttribute('data-sar-row');
                renderPropTable();
            });
        });
        tbody.querySelectorAll('[data-load-row]').forEach(btn => {
            btn.addEventListener('click', () => {
                const rid = btn.getAttribute('data-load-row');
                const row = propTableRows.find(r => r.id === rid);
                if (row) loadSarRowToEditor(row);
            });
        });
        tbody.querySelectorAll('[data-del-row]').forEach(btn => {
            btn.addEventListener('click', () => {
                const rid = btn.getAttribute('data-del-row');
                propTableRows = propTableRows.filter(r => r.id !== rid);
                if (selectedSarRowId === rid) selectedSarRowId = null;
                savePropTable();
                renderPropTable();
            });
        });
    }

    function exportPropTableCsv() {
        if (!propTableRows.length) return;
        const headers = ['Formula', 'MW', 'ExactMass', 'cLogP', 'TPSA', 'SMILES'];
        const lines = [headers.join(',')];
        propTableRows.forEach(r => {
            const vals = [r.formula, r.mw, r.exactMass, r.logP, r.tpsa, r.smiles].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`);
            lines.push(vals.join(','));
        });
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'chem-studio-properties.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }


    // ===== 1. Name <-> Structure & PubChem Integration =====
    const OFFLINE_NAME_DB = {
        'benzene': 'c1ccccc1',
        'toluene': 'Cc1ccccc1',
        'phenol': 'Oc1ccccc1',
        'aniline': 'Nc1ccccc1',
        'benzoic acid': 'O=C(O)c1ccccc1',
        'benzaldehyde': 'O=Cc1ccccc1',
        'nitrobenzene': 'O=[N+]([O-])c1ccccc1',
        'chlorobenzene': 'Clc1ccccc1',
        'bromobenzene': 'Brc1ccccc1',
        'styrene': 'C=Cc1ccccc1',
        'aspirin': 'CC(=O)Oc1ccccc1C(=O)O',
        'salicylic acid': 'O=C(O)c1ccccc1O',
        'paracetamol': 'CC(=O)Nc1ccc(O)cc1',
        'acetaminophen': 'CC(=O)Nc1ccc(O)cc1',
        'ibuprofen': 'CC(C)Cc1ccc(C(C)C(=O)O)cc1',
        'caffeine': 'Cn1cnc2c1c(=O)n(C)c(=O)n2C',
        'naphthalene': 'c1ccc2ccccc2c1',
        'pyridine': 'c1ccncc1',
        'furan': 'c1ccoc1',
        'thiophene': 'c1ccsc1',
        'pyrrole': 'c1cc[nH]c1',
        'indole': 'c1ccc2[nH]ccc2c1',
        'ethanol': 'CCO',
        'methanol': 'CO',
        'isopropanol': 'CC(O)C',
        'acetone': 'CC(=O)C',
        'acetic acid': 'CC(=O)O',
        'formic acid': 'C(=O)O',
        'ethyl acetate': 'CCOC(=O)C',
        'urea': 'NC(=O)N',
        'glycine': 'NCC(=O)O',
        'alanine': 'CC(N)C(=O)O',
        'dopamine': 'NCCc1ccc(O)c(O)c1',
        'vanillin': 'COc1cc(C=O)ccc1O',
        'cyclohexane': 'C1CCCCC1',
        'cyclopentane': 'C1CCCC1',
        'methane': 'C',
        'water': 'O'
    };

    async function convertNameToStructure() {
        const inp = document.getElementById('chem-name-input');
        const raw = inp ? inp.value.trim() : '';
        if (!raw) {
            if (typeof showToast === 'function') showToast(t('msg_faf651f118'), true);
            return;
        }
        const key = raw.toLowerCase();
        if (OFFLINE_NAME_DB[key]) {
            if (['benzene', 'aspirin', 'caffeine', 'paracetamol', 'naphthalene', 'ethanol', 'water', 'methane'].includes(key)) {
                loadPreset(key);
            } else {
                buildFromSmiles(OFFLINE_NAME_DB[key]);
            }
            if (typeof showToast === 'function') showToast(t('csLoadedOffline', { raw }));
            return;
        }
        // D7: Ask user consent before sending unknown compound name to PubChem
        const allowPubChem = window.confirm(t('csPubchemConfirm', { raw }));
        if (!allowPubChem) {
            if (typeof showToast === 'function') showToast(t('csPubchemDeclined'));
            return;
        }
        // Fallback to PubChem PUG REST API
        if (typeof showToast === 'function') showToast(t('csLookingUp', { raw }));
        try {
            const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(raw)}/property/CanonicalSMILES/JSON`;
            const res = await fetch(url);
            if (!res.ok) throw new Error('Not found');
            const data = await res.json();
            const smi = data && data.PropertyTable && data.PropertyTable.Properties && data.PropertyTable.Properties[0] && (data.PropertyTable.Properties[0].CanonicalSMILES || data.PropertyTable.Properties[0].ConnectivitySMILES);
            if (smi && buildFromSmiles(smi)) {
                const smiInp = document.getElementById('chem-smiles-input');
                if (smiInp) smiInp.value = smi;
                if (typeof showToast === 'function') showToast(t('csLoadedPubchem', { raw }));
            } else {
                throw new Error('Parse failed');
            }
        } catch (err) {
            if (typeof showToast === 'function') showToast(t('csCouldNotResolve', { raw }), true);
        }
    }

    function predictNameFromStructure() {
        if (!atoms.length) {
            if (typeof showToast === 'function') showToast(t('msg_9ff03868a7'), true);
            return;
        }
        const info = computeFormulaAndMass();
        const inp = document.getElementById('chem-name-input');

        // Exact formula/known match heuristics
        const knownByFormula = {
            'C6H6': 'Benzene',
            'C9H8O4': 'Aspirin (Acetylsalicylic acid)',
            'C8H10N4O2': 'Caffeine',
            'C8H9NO2': 'Paracetamol (Acetaminophen)',
            'C6H12O6': 'β-D-Glucose',
            'C10H8': 'Naphthalene',
            'C6H12': 'Cyclohexane',
            'C2H6O': 'Ethanol',
            'H2O': 'Water',
            'CH4': 'Methane',
            'C6H6O': 'Phenol',
            'C7H8': 'Toluene',
            'C7H6O2': 'Benzoic acid',
            'C2H4O2': 'Acetic acid',
            'C3H6O': 'Acetone'
        };
        let predicted = knownByFormula[info.formula];
        if (!predicted) {
            const hasRing = atoms.some(a => !!findRingContainingAtom(a.id));
            const hasDouble = bonds.some(b => (Number(b.order) || 1) === 2);
            const hasO = atoms.some(a => a.el === 'O');
            const hasN = atoms.some(a => a.el === 'N');
            const hasHal = atoms.some(a => ['F', 'Cl', 'Br', 'I'].includes(a.el));
            const parts = [];
            if (hasHal) parts.push('Halogenated');
            if (hasRing && hasDouble) parts.push('Aromatic');
            else if (hasRing) parts.push('Cyclic');
            else parts.push('Aliphatic');
            if (hasO && hasN) parts.push('Amide / Amino-oxygenated');
            else if (hasO) parts.push('Oxygenated');
            else if (hasN) parts.push('Nitrogenous');
            else parts.push('Hydrocarbon');
            predicted = `${parts.join(' ')} (${info.formula})`;
        }
        if (inp) inp.value = predicted;
        if (typeof showToast === 'function') showToast(t('csPredictedName', { name: predicted }));
    }

    function openInPubChem() {
        const smi = generateSmiles();
        const info = computeFormulaAndMass();
        const q = smi || (info.formula !== 'Empty' ? info.formula : 'benzene');
        window.open(`https://pubchem.ncbi.nlm.nih.gov/#query=${encodeURIComponent(q)}`, '_blank', 'noopener');
    }

    // ===== 2. 1H / 13C NMR Spectrum Predictor =====
    let activeNmrMode = 'H1';

    function predictNmrPeaks(mode) {
        if (!atoms.length) return [];
        const byId = new Map(atoms.map(a => [a.id, a]));
        const adj = new Map(atoms.map(a => [a.id, []]));
        bonds.forEach(b => {
            if (adj.has(b.a1) && adj.has(b.a2)) {
                adj.get(b.a1).push({ atom: byId.get(b.a2), order: Number(b.order) || 1 });
                adj.get(b.a2).push({ atom: byId.get(b.a1), order: Number(b.order) || 1 });
            }
        });

        const peaks = [];
        atoms.forEach(a => {
            const nbrs = adj.get(a.id) || [];
            const inRing = !!findRingContainingAtom(a.id);
            const hasDblC = nbrs.some(n => n.atom && n.atom.el === 'C' && n.order === 2);
            const hasDblO = nbrs.some(n => n.atom && n.atom.el === 'O' && n.order === 2);
            const hasSingleO = nbrs.some(n => n.atom && n.atom.el === 'O' && n.order === 1);
            const hasN = nbrs.some(n => n.atom && n.atom.el === 'N');
            const hasHal = nbrs.some(n => n.atom && ['F', 'Cl', 'Br', 'I'].includes(n.atom.el));
            const isArom = inRing && nbrs.some(n => n.order === 2);
            const impH = implicitHCount(a);

            if (mode === 'C13') {
                if (a.el !== 'C') return;
                let shift = 24.0;
                let env = 'Aliphatic C';
                if (hasDblO && hasSingleO) { shift = 172.5; env = 'Carboxylic / Ester C=O'; }
                else if (hasDblO && hasN) { shift = 169.0; env = 'Amide C=O'; }
                else if (hasDblO) { shift = 196.0; env = 'Aldehyde / Ketone C=O'; }
                else if (isArom) {
                    shift = hasSingleO ? 156.0 : (hasN ? 147.0 : (hasHal ? 133.5 : 128.4));
                    env = hasSingleO ? 'Aromatic C-O' : (hasN ? 'Aromatic C-N' : 'Aromatic C');
                } else if (hasDblC) { shift = 124.5; env = 'Alkene C=C'; }
                else if (hasSingleO) { shift = 62.5; env = 'C-O (Alcohol / Ether)'; }
                else if (hasN) { shift = 46.0; env = 'C-N (Amine)'; }
                else if (hasHal) { shift = 38.0; env = 'C-X (Halide)'; }
                else if (impH === 3) { shift = 14.5; env = 'Methyl (-CH3)'; }
                else if (impH === 2) { shift = 28.5; env = 'Methylene (-CH2-)'; }
                peaks.push({ shift, count: 1, mult: 's', env, nuc: '13C' });
            } else {
                // 1H NMR: check implicit H on C, O, N
                if (a.el === 'O' && impH > 0) {
                    const adjCarb = nbrs.some(n => n.atom && n.atom.el === 'C' && (adj.get(n.atom.id) || []).some(x => x.atom && x.atom.el === 'O' && x.order === 2));
                    peaks.push({ shift: adjCarb ? 11.2 : 4.8, count: impH, mult: 'br s', env: adjCarb ? 'Carboxylic -COOH' : 'Hydroxyl -OH', nuc: '1H' });
                    return;
                }
                if (a.el === 'N' && impH > 0) {
                    peaks.push({ shift: 3.6, count: impH, mult: 'br s', env: 'Amine / Amide -NH', nuc: '1H' });
                    return;
                }
                if (a.el !== 'C' || impH <= 0) return;
                let shift = 1.3;
                let env = 'Aliphatic C-H';
                if (hasDblO) { shift = 9.75; env = 'Aldehyde -CHO'; }
                else if (isArom) { shift = hasSingleO ? 6.85 : (hasN ? 6.65 : 7.28); env = 'Aromatic Ar-H'; }
                else if (hasDblC) { shift = 5.45; env = 'Vinylic =C-H'; }
                else if (hasSingleO) { shift = 3.72; env = 'O-C-H (Ether/Alcohol)'; }
                else if (hasN) { shift = 2.65; env = 'N-C-H (Amine)'; }
                else if (hasHal) { shift = 3.45; env = 'X-C-H (Halide)'; }
                else if (impH === 3) { shift = 0.92; env = 'Methyl -CH3'; }
                else if (impH === 2) { shift = 1.35; env = 'Methylene -CH2-'; }
                const nbrH = nbrs.reduce((acc, n) => acc + (n.atom && n.atom.el === 'C' ? implicitHCount(n.atom) : 0), 0);
                const multMap = ['s', 'd', 't', 'q'];
                const mult = nbrH < multMap.length ? multMap[nbrH] : 'm';
                peaks.push({ shift, count: impH, mult, env, nuc: '1H' });
            }
        });

        // Merge peaks within 0.15 ppm (1H) or 1.2 ppm (13C)
        const tol = mode === 'C13' ? 1.2 : 0.15;
        peaks.sort((a, b) => b.shift - a.shift);
        const merged = [];
        peaks.forEach(p => {
            const prev = merged[merged.length - 1];
            if (prev && Math.abs(prev.shift - p.shift) <= tol && prev.env === p.env) {
                prev.count += p.count;
            } else {
                merged.push({ ...p });
            }
        });
        return merged;
    }

    function renderNmrSpectrum() {
        const svg = document.getElementById('cs-nmr-svg');
        const tbody = document.getElementById('cs-nmr-tbody');
        if (!svg || !tbody) return;
        const peaks = predictNmrPeaks(activeNmrMode);
        const maxPpm = activeNmrMode === 'C13' ? 220 : 12;
        const padL = 44, padR = 24, baseY = 212, plotW = 820 - padL - padR;
        const ppmToX = (ppm) => padL + ((maxPpm - Math.max(0, Math.min(maxPpm, ppm))) / maxPpm) * plotW;

        let out = `<rect x="0" y="0" width="820" height="260" fill="transparent"/>`;
        out += `<line x1="${padL}" y1="${baseY}" x2="${820 - padR}" y2="${baseY}" stroke="#0f5e5e" stroke-width="1.6"/>`;

        const step = activeNmrMode === 'C13' ? 20 : 1;
        for (let p = 0; p <= maxPpm; p += step) {
            const x = ppmToX(p);
            out += `<line x1="${x.toFixed(1)}" y1="${baseY}" x2="${x.toFixed(1)}" y2="${baseY + 6}" stroke="#64748b" stroke-width="1.2"/>`;
            out += `<text x="${x.toFixed(1)}" y="${baseY + 20}" text-anchor="middle" font-size="10.5" fill="#475569" font-family="system-ui, sans-serif">${p}</text>`;
        }
        out += `<text x="410" y="250" text-anchor="middle" font-size="11" font-weight="700" fill="#0f5e5e" font-family="system-ui, sans-serif">Chemical Shift δ (ppm) — ${activeNmrMode === 'C13' ? '¹³C NMR' : '¹H NMR'}</text>`;

        if (!peaks.length) {
            out += `<text x="410" y="120" text-anchor="middle" font-size="13" fill="#64748b" font-family="system-ui, sans-serif">No observable ${activeNmrMode === 'C13' ? '¹³C' : '¹H'} signals for current structure.</text>`;
            svg.innerHTML = out;
            tbody.innerHTML = `<tr><td colspan="6" class="cs-table-empty">${t('ui_7f1e6624d7')}</td></tr>`;
            return;
        }

        const maxCount = Math.max(maxVal(peaks, p => p.count), 1);
        peaks.forEach((pk, idx) => {
            const x = ppmToX(pk.shift);
            const h = Math.max(36, Math.min(165, (pk.count / maxCount) * 155));
            const yTop = baseY - h;
            out += `<path d="M ${(x - 5).toFixed(1)} ${baseY} Q ${(x - 1.2).toFixed(1)} ${baseY} ${x.toFixed(1)} ${yTop.toFixed(1)} Q ${(x + 1.2).toFixed(1)} ${baseY} ${(x + 5).toFixed(1)} ${baseY}" fill="rgba(13,148,136,0.18)" stroke="#0f6b6c" stroke-width="1.8"/>`;
            out += `<text x="${x.toFixed(1)}" y="${(yTop - 6).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f5e5e" font-family="system-ui, sans-serif">${pk.shift.toFixed(2)}</text>`;
        });
        svg.innerHTML = out;

        tbody.innerHTML = peaks.map((pk, idx) => `
            <tr>
                <td><strong>#${idx + 1}</strong></td>
                <td><strong>${pk.shift.toFixed(2)}</strong></td>
                <td>${pk.nuc}</td>
                <td>${pk.count}</td>
                <td>${esc(pk.mult)}</td>
                <td>${esc(pk.env)}</td>
            </tr>
        `).join('');
    }

    // ===== 3. HELM Biopolymer Builder =====
    const AA_DATA = {
        A: { name: 'Ala', mw: 71.08, clr: '#93c5fd' }, R: { name: 'Arg', mw: 156.19, clr: '#60a5fa' },
        N: { name: 'Asn', mw: 114.10, clr: '#5eead4' }, D: { name: 'Asp', mw: 115.09, clr: '#fda4af' },
        C: { name: 'Cys', mw: 103.14, clr: '#fde047' }, E: { name: 'Glu', mw: 129.12, clr: '#fb7185' },
        Q: { name: 'Gln', mw: 128.13, clr: '#2dd4bf' }, G: { name: 'Gly', mw: 57.05, clr: '#cbd5e1' },
        H: { name: 'His', mw: 137.14, clr: '#a5b4fc' }, I: { name: 'Ile', mw: 113.16, clr: '#86efac' },
        L: { name: 'Leu', mw: 113.16, clr: '#4ade80' }, K: { name: 'Lys', mw: 128.17, clr: '#38bdf8' },
        M: { name: 'Met', mw: 131.20, clr: '#fcd34d' }, F: { name: 'Phe', mw: 147.18, clr: '#c4b5fd' },
        P: { name: 'Pro', mw: 97.12, clr: '#fdba74' }, S: { name: 'Ser', mw: 87.08, clr: '#99f6e4' },
        T: { name: 'Thr', mw: 101.11, clr: '#67e8f9' }, W: { name: 'Trp', mw: 186.21, clr: '#a78bfa' },
        Y: { name: 'Tyr', mw: 163.18, clr: '#f9a8d4' }, V: { name: 'Val', mw: 99.13, clr: '#bbf7d0' }
    };
    const RNA_DATA = {
        A: { name: 'Ade', mw: 329.21, clr: '#86efac' }, U: { name: 'Ura', mw: 306.17, clr: '#fde047' },
        G: { name: 'Gua', mw: 345.21, clr: '#93c5fd' }, C: { name: 'Cyt', mw: 305.18, clr: '#fda4af' }
    };

    function parseHelmNotation(helmStr) {
        const s = String(helmStr || '').trim();
        const m = s.match(/^(PEPTIDE1|RNA1)\{([^}]*)\}/i);
        if (!m) return { type: 'PEPTIDE1', monomers: [] };
        const type = m[1].toUpperCase();
        const rawTokens = m[2].split('.').map(t => t.trim()).filter(Boolean);
        const monomers = rawTokens.map(tok => {
            if (type === 'RNA1') {
                const bm = tok.match(/\(([AUGCT])\)/i);
                return bm ? bm[1].toUpperCase() : tok.replace(/[^A-Z]/gi, '').slice(0, 1).toUpperCase();
            }
            return tok.replace(/[^A-Z]/gi, '').slice(0, 1).toUpperCase();
        }).filter(Boolean);
        return { type, monomers };
    }

    function buildHelmString(type, monomers) {
        if (type === 'RNA1') {
            return `RNA1{${monomers.map((b, i) => `R(${b})${i < monomers.length - 1 ? 'P' : ''}`).join('.')}}$$$$`;
        }
        return `PEPTIDE1{${monomers.join('.')}}$$$$`;
    }

    function populateHelmMonomerBar() {
        const bar = document.getElementById('cs-helm-monomer-bar');
        const typeSel = document.getElementById('cs-helm-type');
        if (!bar) return;
        const type = typeSel ? typeSel.value : 'PEPTIDE1';
        const dict = type === 'RNA1' ? RNA_DATA : AA_DATA;
        bar.innerHTML = Object.keys(dict).map(k => `
            <button type="button" class="chem-tool-btn cs-mono-btn" data-add-mono="${k}" style="border-bottom:3px solid ${dict[k].clr};" title="Append ${dict[k].name} (${k})">${k}</button>
        `).join('');
        bar.querySelectorAll('[data-add-mono]').forEach(btn => {
            btn.addEventListener('click', () => {
                const mono = btn.getAttribute('data-add-mono');
                const inp = document.getElementById('cs-helm-input');
                if (!inp) return;
                const parsed = parseHelmNotation(inp.value);
                const curType = typeSel ? typeSel.value : parsed.type;
                const nextList = parsed.type === curType ? [...parsed.monomers, mono] : [mono];
                inp.value = buildHelmString(curType, nextList);
                renderHelmDiagram();
            });
        });
    }

    function renderHelmDiagram() {
        const svg = document.getElementById('cs-helm-svg');
        const inp = document.getElementById('cs-helm-input');
        const stats = document.getElementById('cs-helm-stats');
        if (!svg || !inp) return;
        const { type, monomers } = parseHelmNotation(inp.value);
        const typeSel = document.getElementById('cs-helm-type');
        if (typeSel && typeSel.value !== type) {
            typeSel.value = type;
            populateHelmMonomerBar();
        }
        if (!monomers.length) {
            svg.innerHTML = `<text x="410" y="130" text-anchor="middle" font-size="13" fill="#64748b" font-family="system-ui, sans-serif">Click monomer buttons above or enter HELM notation (e.g. PEPTIDE1{A.L.A.P.Y.I}$$$$).</text>`;
            if (stats) stats.textContent = t('msg_5bbe376e4e');
            return;
        }

        const dict = type === 'RNA1' ? RNA_DATA : AA_DATA;
        const mw = monomers.reduce((sum, m) => sum + ((dict[m] && dict[m].mw) || 110), type === 'RNA1' ? 0 : 18.015);
        if (stats) stats.textContent = `${monomers.length} Monomers (${type}) · MW: ${roundHalfUp(mw, 2)} Da`;

        const perRow = 12;
        const stepX = 62;
        const startX = 54;
        const startY = type === 'RNA1' ? 92 : 120;
        let out = '';

        // Draw connecting backbone lines first
        monomers.forEach((m, idx) => {
            if (idx === 0) return;
            const r1 = Math.floor((idx - 1) / perRow), c1 = (idx - 1) % perRow;
            const r2 = Math.floor(idx / perRow), c2 = idx % perRow;
            const x1 = startX + c1 * stepX, y1 = startY + r1 * 88;
            const x2 = startX + c2 * stepX, y2 = startY + r2 * 88;
            out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0f5e5e" stroke-width="2.4"/>`;
        });

        // Draw monomer pills / RNA sugar-phosphate-base nodes
        monomers.forEach((m, idx) => {
            const row = Math.floor(idx / perRow), col = idx % perRow;
            const x = startX + col * stepX, y = startY + row * 88;
            const info = dict[m] || { name: m, clr: '#cbd5e1' };
            if (type === 'RNA1') {
                // Phosphate circle + Ribose diamond + Base badge
                if (idx > 0) {
                    out += `<circle cx="${x - stepX / 2}" cy="${y}" r="8" fill="#fb923c" stroke="#9a3412" stroke-width="1.4"/>`;
                    out += `<text x="${x - stepX / 2}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="800" fill="#ffffff" font-family="system-ui, sans-serif">P</text>`;
                }
                out += `<polygon points="${x},${y - 14} ${x + 14},${y} ${x},${y + 14} ${x - 14},${y}" fill="#2dd4bf" stroke="#0f5e5e" stroke-width="1.5"/>`;
                out += `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="9" font-weight="800" fill="#0f172a" font-family="system-ui, sans-serif">R</text>`;
                out += `<line x1="${x}" y1="${y + 14}" x2="${x}" y2="${y + 28}" stroke="#0f5e5e" stroke-width="1.8"/>`;
                out += `<rect x="${x - 15}" y="${y + 28}" width="30" height="22" rx="6" fill="${info.clr}" stroke="#0f172a" stroke-width="1.3"/>`;
                out += `<text x="${x}" y="${y + 39}" text-anchor="middle" dominant-baseline="central" font-size="11.5" font-weight="800" fill="#0f172a" font-family="system-ui, sans-serif">${esc(m)}</text>`;
            } else {
                out += `<circle cx="${x}" cy="${y}" r="18" fill="${info.clr}" stroke="#0f5e5e" stroke-width="1.6"/>`;
                out += `<text x="${x}" y="${y - 2}" text-anchor="middle" dominant-baseline="central" font-size="12.5" font-weight="800" fill="#0f172a" font-family="system-ui, sans-serif">${esc(m)}</text>`;
                out += `<text x="${x}" y="${y + 10}" text-anchor="middle" dominant-baseline="central" font-size="7.5" font-weight="700" fill="#334155" font-family="system-ui, sans-serif">${esc(info.name)}</text>`;
            }
        });
        svg.innerHTML = out;
    }

    function bindV8ProFeatures() {
        // Local Trace Image Overlay (file picker + Ctrl/Cmd+V paste)
        const traceBtn = document.getElementById('btn-chem-trace-img');
        const traceFileInp = document.getElementById('chem-trace-file');
        const traceBar = document.getElementById('cs-trace-bar');
        const traceOpInp = document.getElementById('cs-trace-opacity');
        const traceOpVal = document.getElementById('cs-trace-opacity-val');
        const traceScInp = document.getElementById('cs-trace-scale');
        const traceScVal = document.getElementById('cs-trace-scale-val');
        const traceClearBtn = document.getElementById('btn-cs-clear-trace');

        const loadTraceOverlayFile = (file) => {
            if (!file) return;
            if (!file.type || !file.type.startsWith('image/')) {
                if (typeof showToast === 'function') showToast(t('csImageNotImage'), true);
                return;
            }
            if (file.size > 10 * 1024 * 1024) {
                if (typeof showToast === 'function') showToast(t('csTraceTooLarge'), true);
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                traceImageUrl = typeof reader.result === 'string' ? reader.result : null;
                if (!traceImageUrl) return;
                if (traceBar) traceBar.hidden = false;
                if (traceBtn) traceBtn.classList.add('is-on');
                render2DCanvas();
                if (typeof showToast === 'function') showToast(t('csTraceLoaded'));
            };
            reader.onerror = () => {
                if (typeof showToast === 'function') showToast(t('csTraceReadError'), true);
            };
            reader.readAsDataURL(file);
        };

        const clearTraceOverlay = () => {
            traceImageUrl = null;
            if (traceBar) traceBar.hidden = true;
            if (traceBtn) traceBtn.classList.remove('is-on');
            if (traceFileInp) traceFileInp.value = '';
            render2DCanvas();
        };

        if (traceBtn && traceFileInp) {
            traceBtn.addEventListener('click', () => traceFileInp.click());
            traceFileInp.addEventListener('change', () => {
                const f = traceFileInp.files && traceFileInp.files[0];
                traceFileInp.value = '';
                loadTraceOverlayFile(f);
            });
        }
        if (traceOpInp) {
            traceOpInp.addEventListener('input', () => {
                const pct = Math.max(0, Math.min(90, Number(traceOpInp.value) || 0));
                traceOpacity = pct / 100;
                if (traceOpVal) traceOpVal.textContent = `${pct}%`;
                render2DCanvas();
            });
        }
        if (traceScInp) {
            traceScInp.addEventListener('input', () => {
                const pct = Math.max(40, Math.min(180, Number(traceScInp.value) || 100));
                traceScale = pct / 100;
                if (traceScVal) traceScVal.textContent = `${pct}%`;
                render2DCanvas();
            });
        }
        if (traceClearBtn) {
            traceClearBtn.addEventListener('click', () => {
                clearTraceOverlay();
                if (typeof showToast === 'function') showToast(t('csTraceCleared'));
            });
        }
        document.addEventListener('paste', (ev) => {
            const chemCont = document.getElementById('chem-view-container');
            if (!chemCont || chemCont.style.display === 'none') return;
            const tgt = ev.target;
            if (tgt && (tgt.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName))) return;
            const items = ev.clipboardData && ev.clipboardData.items;
            if (!items) return;
            for (let i = 0; i < items.length; i++) {
                if (items[i].type && items[i].type.startsWith('image/')) {
                    const blob = items[i].getAsFile();
                    if (blob) {
                        ev.preventDefault();
                        loadTraceOverlayFile(blob);
                        break;
                    }
                }
            }
        });

        // Name <-> Structure & PubChem
        const fromNameBtn = document.getElementById('btn-chem-from-name');
        const toNameBtn = document.getElementById('btn-chem-to-name');
        const pubchemBtn = document.getElementById('btn-chem-pubchem');
        const nameInp = document.getElementById('chem-name-input');
        if (fromNameBtn) fromNameBtn.addEventListener('click', convertNameToStructure);
        if (toNameBtn) toNameBtn.addEventListener('click', predictNameFromStructure);
        if (pubchemBtn) pubchemBtn.addEventListener('click', openInPubChem);
        if (nameInp) {
            nameInp.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter') { ev.preventDefault(); convertNameToStructure(); }
            });
        }

        // NMR Tab & Controls
        const tabNmr = document.getElementById('tab-cs-nmr');
        if (tabNmr) tabNmr.addEventListener('click', () => switchWorkspaceTab('nmr'));
        const btnH1 = document.getElementById('btn-nmr-h1');
        const btnC13 = document.getElementById('btn-nmr-c13');
        if (btnH1) btnH1.addEventListener('click', () => {
            activeNmrMode = 'H1';
            btnH1.classList.add('is-on'); btnH1.setAttribute('aria-pressed', 'true');
            if (btnC13) { btnC13.classList.remove('is-on'); btnC13.setAttribute('aria-pressed', 'false'); }
            renderNmrSpectrum();
        });
        if (btnC13) btnC13.addEventListener('click', () => {
            activeNmrMode = 'C13';
            btnC13.classList.add('is-on'); btnC13.setAttribute('aria-pressed', 'true');
            if (btnH1) { btnH1.classList.remove('is-on'); btnH1.setAttribute('aria-pressed', 'false'); }
            renderNmrSpectrum();
        });
        const btnNmrRef = document.getElementById('btn-nmr-refresh');
        if (btnNmrRef) btnNmrRef.addEventListener('click', renderNmrSpectrum);
        const btnNmrExp = document.getElementById('btn-nmr-export-svg');
        if (btnNmrExp) btnNmrExp.addEventListener('click', () => {
            const svg = document.getElementById('cs-nmr-svg');
            if (!svg) return;
            const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = `chem-studio-${activeNmrMode}-nmr.svg`; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        // HELM Biopolymer Tab & Controls
        const tabHelm = document.getElementById('tab-cs-helm');
        if (tabHelm) tabHelm.addEventListener('click', () => switchWorkspaceTab('helm'));
        const helmType = document.getElementById('cs-helm-type');
        if (helmType) helmType.addEventListener('change', () => {
            populateHelmMonomerBar();
            const inp = document.getElementById('cs-helm-input');
            if (inp) {
                inp.value = helmType.value === 'RNA1'
                    ? 'RNA1{R(A)P.R(U)P.R(G)P.R(C)}$$$$'
                    : 'PEPTIDE1{A.L.A.P.Y.I}$$$$';
            }
            renderHelmDiagram();
        });
        const btnHelmRender = document.getElementById('btn-helm-render');
        if (btnHelmRender) btnHelmRender.addEventListener('click', renderHelmDiagram);
        const btnHelmPreset = document.getElementById('btn-helm-load-preset');
        if (btnHelmPreset) btnHelmPreset.addEventListener('click', () => {
            const sel = document.getElementById('cs-helm-preset');
            const inp = document.getElementById('cs-helm-input');
            if (sel && inp) { inp.value = sel.value; renderHelmDiagram(); }
        });
        const btnHelmCopy = document.getElementById('btn-helm-copy');
        if (btnHelmCopy) btnHelmCopy.addEventListener('click', () => {
            const inp = document.getElementById('cs-helm-input');
            if (inp && inp.value && navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(inp.value).then(() => {
                    if (typeof showToast === 'function') showToast(t('msg_25656aee8a'));
                }).catch(() => {});
            }
        });
        const btnHelmClear = document.getElementById('btn-helm-clear');
        if (btnHelmClear) btnHelmClear.addEventListener('click', () => {
            const inp = document.getElementById('cs-helm-input');
            const t = helmType ? helmType.value : 'PEPTIDE1';
            if (inp) inp.value = `${t}{}$$$$`;
            renderHelmDiagram();
        });
        const btnHelmExp = document.getElementById('btn-helm-export-svg');
        if (btnHelmExp) btnHelmExp.addEventListener('click', () => {
            const svg = document.getElementById('cs-helm-svg');
            if (!svg) return;
            const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = 'chem-studio-helm-biopolymer.svg'; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        populateHelmMonomerBar();
    }

    function bindLibraryAndTable() {
        loadPropTable();
        const tabEd = document.getElementById('tab-cs-editor');
        const tabLib = document.getElementById('tab-cs-library');
        if (tabEd) tabEd.addEventListener('click', switchToEditorTab);
        if (tabLib) tabLib.addEventListener('click', switchToLibraryTab);

        const addBtn = document.getElementById('btn-cs-add-row');
        if (addBtn) addBtn.addEventListener('click', addCurrentStructureToPropTable);

        const csvBtn = document.getElementById('btn-cs-export-csv');
        if (csvBtn) csvBtn.addEventListener('click', exportPropTableCsv);

        const clrBtn = document.getElementById('btn-cs-clear-table');
        if (clrBtn) {
            clrBtn.addEventListener('click', () => {
                propTableRows = [];
                selectedSarRowId = null;
                savePropTable();
                renderPropTable();
            });
        }

        const sdfBtn = document.getElementById('btn-cs-import-sdf');
        const sdfInp = document.getElementById('cs-sdf-file-input');
        if (sdfBtn && sdfInp) {
            sdfBtn.addEventListener('click', () => { sdfInp.value = ''; sdfInp.click(); });
            sdfInp.addEventListener('change', () => {
                if (sdfInp.files && sdfInp.files[0]) importSdfFileToTable(sdfInp.files[0]);
            });
        }

        const seedBtn = document.getElementById('btn-cs-seed-sar');
        if (seedBtn) seedBtn.addEventListener('click', seedSampleSarDataset);

        const searchEl = document.getElementById('cs-sar-search');
        const mwEl = document.getElementById('cs-filter-mw');
        const lpEl = document.getElementById('cs-filter-logp');
        const tpEl = document.getElementById('cs-filter-tpsa');
        const xSel = document.getElementById('cs-sar-x');
        const ySel = document.getElementById('cs-sar-y');
        const syncSliderLabels = () => {
            const mwV = document.getElementById('cs-filter-mw-val');
            const lpV = document.getElementById('cs-filter-logp-val');
            const tpV = document.getElementById('cs-filter-tpsa-val');
            if (mwV && mwEl) mwV.textContent = mwEl.value;
            if (lpV && lpEl) lpV.textContent = Number(lpEl.value).toFixed(1);
            if (tpV && tpEl) tpV.textContent = tpEl.value;
        };
        [searchEl, mwEl, lpEl, tpEl, xSel, ySel].forEach(el => {
            if (!el) return;
            el.addEventListener('input', () => { syncSliderLabels(); renderPropTable(); });
            el.addEventListener('change', () => { syncSliderLabels(); renderPropTable(); });
        });

        const resetFBtn = document.getElementById('btn-cs-reset-filters');
        if (resetFBtn) {
            resetFBtn.addEventListener('click', () => {
                if (searchEl) searchEl.value = '';
                if (mwEl) mwEl.value = '600';
                if (lpEl) lpEl.value = '6';
                if (tpEl) tpEl.value = '200';
                syncSliderLabels();
                renderPropTable();
            });
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.tlOpenChemStudio);
    else window.tlOpenChemStudio();
})();

/* Chem Studio on / off now lives in js/ui/section-gate.js (shared with Results and DFD Studio). */
