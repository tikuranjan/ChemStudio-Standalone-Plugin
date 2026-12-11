/* Chem Studio — ribbon popover menus (from the standalone studio.js).
 * Only the popover behaviour is included here. The toast and theme helpers in
 * studio.js are intentionally left out: TableLifter already has its own showToast()
 * and theme handling, and the standalone theme key would switch the whole app to dark.
 * Triggers: .cs-pop-trigger[data-pop-target="<popover id>"]
 * Opens one popover at a time; closes on outside click or Escape. */
(function initRibbonPopovers() {
  function closeAll() {
    document.querySelectorAll('#chem-view-container .cs-popover').forEach(p => { p.hidden = true; });
    document.querySelectorAll('#chem-view-container .cs-pop-trigger').forEach(b => b.setAttribute('aria-expanded', 'false'));
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest && e.target.closest('#chem-view-container .cs-pop-trigger');
    if (trigger) {
      const targetId = trigger.getAttribute('data-pop-target');
      const target = targetId && document.getElementById(targetId);
      const willOpen = target ? target.hidden : false;
      closeAll();
      if (target && willOpen) {
        target.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    if (!e.target.closest || !e.target.closest('#chem-view-container .cs-popover')) {
      closeAll();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
  });
})();
