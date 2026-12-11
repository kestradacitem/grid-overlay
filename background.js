// Grid Overlay — service worker: toggle command, screenshot for spacing scan.
async function sendToTab(tabId, msg) {
  try { return await chrome.tabs.sendMessage(tabId, msg); }
  catch {
    // tab was open before install/update: inject, then retry
    await chrome.scripting.executeScript({ target: { tabId }, files: ["analyze.js", "content.js"] });
    return await chrome.tabs.sendMessage(tabId, msg);
  }
}
chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd === "toggle-overlay" && tab?.id) sendToTab(tab.id, { type: "toggle" }).catch(() => {});
});
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.type === "capture") {
    chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" })
      .then(data => reply({ ok: true, data }), e => reply({ ok: false, error: String(e.message || e) }));
    return true;
  }
  if (m.type === "toTab") {
    sendToTab(m.tabId, m.msg).then(r => reply(r), e => reply({ error: String(e.message || e) }));
    return true;
  }
});
