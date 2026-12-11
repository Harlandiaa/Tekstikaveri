// Loaded after page.js on sites in the "always colour" list: colours the page once it's ready.
(async function () {
  const s = await AkSettings.getSettings();
  if (s.enabled && globalThis.TkPage) globalThis.TkPage.colour('page');
})();
