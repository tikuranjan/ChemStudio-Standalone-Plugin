/**
 * adapters/google-docs/Code.gs
 * Google Docs Add-on backend for Chem Studio.
 *
 * Setup:
 * 1. Open a Google Doc -> Extensions -> Apps Script.
 * 2. Paste this file as Code.gs.
 * 3. Create an HTML file named "ChemStudioDialog.html" that loads your hosted
 *    core/index.html (or inlines core/index.html + CSS/JS).
 * 4. Reload the Google Doc and click "Chem Studio -> Open 2D/3D Editor".
 */

function onOpen() {
  DocumentApp.getUi()
    .createMenu('Chem Studio')
    .addItem('Open 2D / 3D Editor', 'openChemStudioDialog')
    .addItem('Edit Selected Molecule', 'editSelectedMolecule')
    .addSeparator()
    .addItem('Setup & Help Guide', 'openChemStudioHelp')
    .addToUi();
}

function openChemStudioDialog(initialChemJson) {
  var template = HtmlService.createTemplateFromFile('ChemStudioDialog');
  template.initialChemJson = initialChemJson || '';
  template.pageMode = 'editor';
  var html = template.evaluate()
    .setWidth(1120)
    .setHeight(740)
    .setSandboxMode(HtmlService.SandboxMode.IFRAME);
  DocumentApp.getUi().showModalDialog(html, 'Chem Studio — 2D/3D Chemical Editor');
}

/**
 * Called via google.script.run.insertChemStructure(msg) from core/host-bridge.js
 */
function insertChemStructure(msg) {
  if (!msg || !msg.pngBase64) {
    throw new Error('No PNG image data received from Chem Studio.');
  }

  var doc = DocumentApp.getActiveDocument();
  var bytes = Utilities.base64Decode(msg.pngBase64);
  var blob = Utilities.newBlob(bytes, 'image/png', 'chem-studio-structure.png');

  var cursor = doc.getCursor();
  var inlineImage = null;

  if (cursor) {
    inlineImage = cursor.insertInlineImage(blob);
  } else {
    var body = doc.getBody();
    var p = body.appendParagraph('');
    inlineImage = p.appendInlineImage(blob);
  }

  if (inlineImage) {
    inlineImage.setAltTitle(msg.caption || 'Chemical Structure');
    if (msg.chemJson) {
      inlineImage.setAltDescription('CHEM_STUDIO_JSON:' + msg.chemJson);
    }
    // Constrain wide structures to page width (~420pt) while preserving aspect ratio
    var w = inlineImage.getWidth();
    var h = inlineImage.getHeight();
    if (w > 420) {
      var scale = 420 / w;
      inlineImage.setWidth(Math.round(w * scale));
      inlineImage.setHeight(Math.round(h * scale));
    }
  }

  return { ok: true };
}

/**
 * Re-opens a previously inserted Chem Studio image for editing.
 */
function editSelectedMolecule() {
  var doc = DocumentApp.getActiveDocument();
  var selection = doc.getSelection();
  if (!selection) {
    DocumentApp.getUi().alert('Select a Chem Studio molecule image first.');
    return;
  }

  var elements = selection.getRangeElements();
  for (var i = 0; i < elements.length; i++) {
    var el = elements[i].getElement();
    if (el.getType() === DocumentApp.ElementType.INLINE_IMAGE) {
      var desc = el.asInlineImage().getAltDescription() || '';
      if (desc.indexOf('CHEM_STUDIO_JSON:') === 0) {
        var chemJson = desc.slice('CHEM_STUDIO_JSON:'.length);
        openChemStudioDialog(chemJson);
        return;
      }
    }
  }

  DocumentApp.getUi().alert('The selected element does not contain editable Chem Studio data.');
}


function openChemStudioHelp() {
  var template = HtmlService.createTemplateFromFile('ChemStudioDialog');
  template.initialChemJson = '';
  template.pageMode = 'help';
  var html = template.evaluate()
    .setWidth(1040)
    .setHeight(720)
    .setSandboxMode(HtmlService.SandboxMode.IFRAME);
  DocumentApp.getUi().showModalDialog(html, 'Chem Studio — Setup & Help Guide');
}
