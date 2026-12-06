'use strict';
// Accept privileged IPC only from the expected top-level document in a live app window.
const { pathToFileURL } = require('node:url');

function trustedIpcSender(event, windows) {
  try {
    const frame = event.senderFrame;
    if (!frame || frame.parent !== null) return false;
    const url = new URL(frame.url);
    url.hash = '';
    return windows.some(({ window, file }) =>
      window && !window.isDestroyed() &&
      event.sender === window.webContents &&
      url.href === pathToFileURL(file).href);
  } catch (_) {
    return false;
  }
}

module.exports = { trustedIpcSender };
