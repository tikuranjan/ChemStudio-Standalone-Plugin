/**
 * core/host-bridge.js
 * Unified Host Adapter Bridge for Chem Studio Standalone.
 * Auto-detects: MS Excel (Office.js), Zoho Sheet (Widget SDK / postMessage),
 * Google Docs (Apps Script HtmlService), or Standalone Web.
 */
(function () {
    const params = new URLSearchParams(window.location.search);
    const forcedHost = (params.get('host') || '').toLowerCase();

    function detectHost() {
        if (forcedHost) return forcedHost;
        if (typeof window.google !== 'undefined' && window.google.script && window.google.script.run) {
            return 'google-docs';
        }
        if (typeof window.Office !== 'undefined' && window.Office.context) {
            return 'excel';
        }
        if (typeof window.ZOHO !== 'undefined' && (window.ZOHO.SHEET || window.ZOHO.embeddedApp)) {
            return 'zoho-sheet';
        }
        if (window.parent && window.parent !== window) {
            return 'iframe';
        }
        return 'standalone';
    }

    const activeHost = detectHost();
    window.CHEM_STUDIO_HOST = activeHost;

    function updateHostBadge() {
        const badge = document.getElementById('cs-host-badge');
        if (!badge) return;
        const labels = {
            'excel': 'MS Excel Add-in',
            'zoho-sheet': 'Zoho Sheet Extension',
            'google-docs': 'Google Docs Add-on',
            'iframe': 'Embedded Plugin',
            'standalone': 'Standalone Web'
        };
        badge.textContent = labels[activeHost] || 'Standalone Web';
    }

    function stripDataUrlPrefix(dataUrl) {
        if (!dataUrl || typeof dataUrl !== 'string') return '';
        const idx = dataUrl.indexOf(',');
        return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
    }

    function buildExportMessage(payload) {
        const smiles = (typeof window.tlChemGetSmiles === 'function') ? window.tlChemGetSmiles() : '';
        const pngDataUrl = (payload && payload.chemData && payload.chemData.chemPngDataUrl) || '';
        const svgDataUrl = (payload && payload.chemImage) || '';
        const caption = (payload && payload.text) || 'Chemical Structure';
        const chemState = payload && payload.chemData ? {
            atoms: payload.chemData.atoms || [],
            bonds: payload.chemData.bonds || [],
            annotations: payload.chemData.annotations || [],
            ringFills: payload.chemData.ringFills || [],
            groups: payload.chemData.groups || [],
            activeColor: payload.chemData.activeColor || null
        } : null;

        return {
            type: 'CHEM_STUDIO_INSERT',
            id: (payload && payload.id) || null,
            caption,
            smiles,
            pngDataUrl,
            pngBase64: stripDataUrlPrefix(pngDataUrl),
            svgDataUrl,
            chemJson: chemState ? JSON.stringify(chemState) : ''
        };
    }

    function downloadFallback(msg) {
        const href = msg.pngDataUrl || msg.svgDataUrl;
        if (!href) {
            window.showToast('Nothing to export — draw a structure first.', true);
            return;
        }
        const ext = msg.pngDataUrl ? 'png' : 'svg';
        const a = document.createElement('a');
        a.href = href;
        a.download = `chem-studio-structure.${ext}`;
        a.click();
        window.showToast(`Downloaded ${msg.caption} (${ext.toUpperCase()})`);
    }

    /**
     * Hook invoked by chem-studio.js when the user clicks "Insert into Sheet/Doc".
     */
    window.tlInsertOrUpdateChemShape = function (payload) {
        const msg = buildExportMessage(payload);

        // 1. Google Docs Add-on (Apps Script HtmlService)
        if (activeHost === 'google-docs' && window.google && window.google.script && window.google.script.run) {
            window.showToast('Inserting structure into Google Docs...');
            window.google.script.run
                .withSuccessHandler(() => {
                    window.showToast('Inserted into Google Docs!');
                    if (window.google.script.host && window.google.script.host.close) {
                        setTimeout(() => window.google.script.host.close(), 500);
                    }
                })
                .withFailureHandler((err) => {
                    window.showToast('Google Docs insert failed: ' + (err && err.message ? err.message : err), true);
                })
                .insertChemStructure(msg);
            return;
        }

        // 2. MS Excel Add-in (Office Dialog API -> parent taskpane)
        if (activeHost === 'excel' && window.Office && window.Office.context && window.Office.context.ui) {
            if (typeof window.Office.context.ui.messageParent === 'function') {
                window.Office.context.ui.messageParent(JSON.stringify(msg));
                window.showToast('Sent structure to MS Excel!');
                return;
            }
            if (typeof window.insertIntoExcelDirect === 'function') {
                window.insertIntoExcelDirect(msg);
                return;
            }
        }

        // 3. Zoho Sheet Extension (Widget SDK or parent frame)
        if (activeHost === 'zoho-sheet') {
            if (typeof window.zohoInsertChemStructure === 'function') {
                window.zohoInsertChemStructure(msg);
                return;
            }
            if (window.parent && window.parent !== window) {
                window.parent.postMessage(msg, '*');
                window.showToast('Sent structure to Zoho Sheet!');
                return;
            }
        }

        // 4. Generic embedded iframe host
        if (activeHost === 'iframe' && window.parent && window.parent !== window) {
            window.parent.postMessage(msg, '*');
            window.showToast('Sent structure to host application!');
            return;
        }

        // 5. Standalone Web fallback
        downloadFallback(msg);
    };

    // Listen for host-to-studio messages (e.g., reopening an existing molecule for editing)
    window.addEventListener('message', (event) => {
        const data = event && event.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'CHEM_STUDIO_LOAD' && data.chemData && typeof window.tlEditChemShape === 'function') {
            window.tlEditChemShape({ id: data.id || null, chemData: data.chemData });
        }
    });

    // Support initial chemJson passed via window.__INITIAL_CHEM_DATA__ (used by Google Docs edit mode)
    function loadInitialStateIfPresent() {
        if (window.__INITIAL_CHEM_DATA__ && typeof window.tlEditChemShape === 'function') {
            try {
                const parsed = typeof window.__INITIAL_CHEM_DATA__ === 'string'
                    ? JSON.parse(window.__INITIAL_CHEM_DATA__)
                    : window.__INITIAL_CHEM_DATA__;
                window.tlEditChemShape({ id: 'host-edit', chemData: parsed });
            } catch (e) {
                console.warn('Failed to parse initial chem data:', e);
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        updateHostBadge();

        // Theme toggle
        const themeBtn = document.getElementById('btn-cs-theme-toggle');
        const savedTheme = localStorage.getItem('cs_standalone_theme');
        if (savedTheme === 'dark') document.body.classList.add('tl-dark');
        if (themeBtn) {
            themeBtn.addEventListener('click', () => {
                const isDark = document.body.classList.toggle('tl-dark');
                localStorage.setItem('cs_standalone_theme', isDark ? 'dark' : 'light');
                themeBtn.textContent = isDark ? '☀️ Light' : '🌙 Dark';
            });
            themeBtn.textContent = document.body.classList.contains('tl-dark') ? '☀️ Light' : '🌙 Dark';
        }


        // In-App Setup & Help Modal wiring
        const helpBtn = document.getElementById('btn-cs-open-help');
        const helpModal = document.getElementById('cs-help-modal');
        const helpIframe = document.getElementById('cs-help-iframe');
        const helpNewTab = document.getElementById('cs-help-newtab');
        const helpCloseBtn = document.getElementById('btn-cs-close-help');

        function getHelpUrl() {
            const hashMap = { 'google-docs': '#google-docs', 'excel': '#excel', 'zoho-sheet': '#zoho-sheet' };
            return 'help.html' + (hashMap[activeHost] || '');
        }
        function openHelpModal() {
            if (!helpModal) return;
            const url = getHelpUrl();
            if (helpIframe) helpIframe.src = url;
            if (helpNewTab) helpNewTab.href = url;
            helpModal.hidden = false;
            if (helpCloseBtn) helpCloseBtn.focus();
        }
        function closeHelpModal() {
            if (!helpModal || helpModal.hidden) return;
            helpModal.hidden = true;
            if (helpBtn) helpBtn.focus();
        }
        if (helpBtn) helpBtn.addEventListener('click', openHelpModal);
        if (helpCloseBtn) helpCloseBtn.addEventListener('click', closeHelpModal);
        if (helpModal) {
            helpModal.addEventListener('click', (ev) => {
                if (ev.target && ev.target.hasAttribute('data-close-help')) closeHelpModal();
            });
            document.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape' && !helpModal.hidden) closeHelpModal();
            });
        }

        setTimeout(loadInitialStateIfPresent, 250);
    });
})();
