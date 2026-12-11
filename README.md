# Chem Studio — Standalone Plugin Package

Standalone extraction of **Chem Studio** (2D Chemical Structure Editor, 3D VSEPR Molecular Modeler, ¹H/¹³C NMR Simulator, HELM Biopolymer Builder, and SAR Data Table) ready to run on the web or package as a plugin for **MS Excel**, **Zoho Sheet**, and **Google Docs**.

## Package Structure

```text
ChemStudio-Standalone-Plugin/
├── core/
│   ├── index.html              # Standalone app shell (auto-detects host)
│   ├── chem-studio.js          # Core engine (extracted unmodified from TableLifter)
│   ├── chem-studio-ui.js       # Ribbon popover controller
│   ├── chem-studio-pro.css     # Pro theme & layout styles
│   ├── chem-studio-sample.css  # Ribbon & palette styles
│   ├── standalone.css          # Standalone shell, dark mode & toast styles
│   ├── i18n-shim.js            # Extracted English i18n dictionary + showToast()
│   ├── host-bridge.js          # Unified Excel / Zoho Sheet / Google Docs / Web bridge
│   └── assets/                 # App icons (16/32/48/128 px)
└── adapters/
    ├── excel/
    │   ├── manifest.xml        # Office Add-in manifest
    │   ├── taskpane.html       # Excel Taskpane UI
    │   └── taskpane.js         # Office.js Dialog + shapes.addImage() + cell writer
    ├── zoho-sheet/
    │   ├── plugin-manifest.json # Zoho Marketplace Extension manifest
    │   └── zoho-adapter.js     # Zoho Sheet Widget SDK bridge
    └── google-docs/
        ├── Code.gs             # Apps Script menu + insertInlineImage() + round-trip edit
        ├── ChemStudioDialog.html # Modal dialog wrapper (1120x740)
        └── appsscript.json     # Minimal OAuth scopes (documents.currentonly)
```

---

## 1. Run Standalone Locally (Instant Preview)

Serve the package root over HTTP(S):

```bash
# Using Python
python3 -m http.server 3000

# Or using Node
npx serve -l 3000 .
```

Then open `http://localhost:3000/core/index.html` in your browser. Clicking **Insert** downloads the cropped PNG structure.

---

## 2. Deploy to MS Excel (Office Add-in)

1. Host the package over **HTTPS** (e.g., `https://localhost:3000` with a dev cert via `npx office-addin-dev-certs install`, or deploy to your domain such as `https://tablelifter.in/chem-studio/`).
2. Update `https://localhost:3000` in `adapters/excel/manifest.xml` if deploying to a custom domain.
3. Sideload `adapters/excel/manifest.xml` in Excel Desktop or Excel on the Web (**Insert → Get Add-ins → Upload My Add-in**).
4. Click **Chem Studio** on the **Insert** tab → **Open Chem Studio Editor** → draw a molecule → click **Insert** to place the PNG on the sheet and write Formula/MW/SMILES to the active row.

---

## 3. Deploy to Zoho Sheet (Zoho Marketplace Extension)

1. Install Zoho Extension Toolkit (`npm install -g zoho-extension-toolkit`).
2. Copy `core/` and `adapters/zoho-sheet/plugin-manifest.json` into your ZET project (`app/` folder).
3. Include Zoho's `ZohoEmbededAppSDK.min.js` and `adapters/zoho-sheet/zoho-adapter.js` in `core/index.html`.
4. Run `zet pack` and upload the zip to the Zoho Developer Console under **Zoho Sheet Extensions**.

---

## 4. Deploy to Google Docs (Google Workspace Add-on)

1. Host `core/` on any HTTPS static host (GitHub Pages, Cloudflare Pages, Netlify, or `tablelifter.in`).
2. Open any Google Doc → **Extensions → Apps Script**.
3. Copy `adapters/google-docs/Code.gs` into `Code.gs` and `adapters/google-docs/ChemStudioDialog.html` into a new HTML file named `ChemStudioDialog`.
4. Replace `https://YOUR_HTTPS_HOST` in `ChemStudioDialog.html` with your hosted URL.
5. Save, reload the Google Doc, and click **Chem Studio → Open 2D / 3D Editor**.
   * Structures are inserted at the cursor as inline PNGs with `CHEM_STUDIO_JSON:` stored in the image's Alt Description so **Chem Studio → Edit Selected Molecule** can reopen them for editing.
# ChemStudio-Standalone-Plugin
