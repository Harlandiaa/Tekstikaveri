// Injects the web page colouring script into a tab (once), then runs a TkPage command there.
// Used by the toolbar popup and the right-click menu; both have temporary access to the
// current tab ("activeTab") because the user just clicked.
(function (root) {
  const PAGE_FILES = ['lib/settings.js', 'lib/fi-forms.js', 'lib/fi-match.js', 'lib/render.js', 'page.js'];

  async function ensurePageScript(tabId) {
    const [{ result: loaded }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => !!globalThis.TkPage
    });
    if (loaded) return;
    await chrome.scripting.insertCSS({ target: { tabId }, files: ['content.css'] });
    await chrome.scripting.executeScript({ target: { tabId }, files: PAGE_FILES });
  }

  // command: 'page' | 'selection' | 'remove' | 'state'. Resolves to TkPage.state().
  async function runPageCommand(tabId, command) {
    if (command === 'state') {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => (globalThis.TkPage ? globalThis.TkPage.state() : { active: false, mode: null, stats: null })
      });
      return result;
    }
    await ensurePageScript(tabId);
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [command],
      func: (cmd) => (cmd === 'remove' ? globalThis.TkPage.remove() : globalThis.TkPage.colour(cmd))
    });
    return result;
  }

  root.TkInject = { PAGE_FILES, ensurePageScript, runPageCommand };
})(typeof globalThis !== 'undefined' ? globalThis : this);
