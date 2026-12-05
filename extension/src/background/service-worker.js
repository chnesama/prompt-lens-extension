import { MENU_ID_REVERSE, MESSAGE_TYPES } from '../shared/constants.js';
import { putPendingTask } from '../shared/storage.js';

let menuRegistrationChain = Promise.resolve();

export function registerMenus() {
  if (typeof chrome === 'undefined' || !chrome.contextMenus) {
    return Promise.resolve();
  }
  const menuTitle = chrome.i18n?.getMessage?.('contextMenuTitle') || '反推提示词';

  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }

  // Serialize removeAll -> create so concurrent onInstalled / onStartup events never race
  // and trigger "Cannot create item with duplicate id", and always consume runtime.lastError.
  menuRegistrationChain = menuRegistrationChain
    .catch(() => {})
    .then(
      () =>
        new Promise(resolve => {
          chrome.contextMenus.removeAll(() => {
            void chrome.runtime?.lastError;
            chrome.contextMenus.create(
              {
                id: MENU_ID_REVERSE,
                title: menuTitle,
                contexts: ['image', 'page', 'link', 'frame'],
              },
              () => {
                if (chrome.runtime?.lastError && chrome.contextMenus.update) {
                  chrome.contextMenus.update(
                    MENU_ID_REVERSE,
                    {
                      title: menuTitle,
                      contexts: ['image', 'page', 'link', 'frame'],
                    },
                    () => {
                      void chrome.runtime?.lastError;
                      resolve();
                    }
                  );
                  return;
                }
                resolve();
              }
            );
          });
        })
    );

  return menuRegistrationChain;
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(details => {
    void registerMenus();
    if (details?.reason === 'install' && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    }
  });
}
if (typeof chrome !== 'undefined' && chrome.runtime?.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    void registerMenus();
  });
}

async function resolveFromTab(tabId, frameId, info) {
  const payload = {
    type: MESSAGE_TYPES.RESOLVE_TARGET,
    srcUrl: info.srcUrl || '',
    linkUrl: info.linkUrl || '',
  };
  const sendOpts = typeof frameId === 'number' ? { frameId } : undefined;

  try {
    return await chrome.tabs.sendMessage(tabId, payload, sendOpts);
  } catch {
    // Page may have been open before the extension was installed; try injecting picker on demand.
    try {
      await chrome.scripting.executeScript({
        target: typeof frameId === 'number' ? { tabId, frameIds: [frameId] } : { tabId },
        files: ['src/content/picker.js'],
      });
      return await chrome.tabs.sendMessage(tabId, payload, sendOpts);
    } catch {
      return null;
    }
  }
}

const MAX_SESSION_DATA_URL_CHARS = 6_000_000;

export async function safePutPendingTask(task) {
  const safeTask =
    task?.dataUrl && task.dataUrl.length > MAX_SESSION_DATA_URL_CHARS
      ? { ...task, dataUrl: null }
      : task;
  try {
    await putPendingTask(safeTask);
  } catch {
    if (safeTask?.dataUrl) {
      try {
        await putPendingTask({ ...safeTask, dataUrl: null });
      } catch {
        // Ignore session storage errors so the service worker never emits unhandled rejections.
      }
    }
  }
}

if (typeof chrome !== 'undefined' && chrome.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== MENU_ID_REVERSE || !tab?.id) return;

    // CRITICAL: Call sidePanel.open() synchronously inside the user gesture before any await!
    const openPromise = chrome.sidePanel
      .open({ tabId: tab.id })
      .catch(() => chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {}));

    void (async () => {
      try {
        const resolved = await resolveFromTab(tab.id, info.frameId, info);
        await openPromise;

        const urls = Array.isArray(resolved?.urls) ? [...resolved.urls] : [];
        if (info.srcUrl && !urls.includes(info.srcUrl)) {
          urls.push(info.srcUrl);
        }

        const found = Boolean(resolved?.found || urls.length > 0 || resolved?.dataUrl);

        const task = {
          taskId: crypto.randomUUID(),
          createdAt: Date.now(),
          tabId: tab.id,
          windowId: tab.windowId,
          frameId: typeof info.frameId === 'number' ? info.frameId : 0,
          pageUrl: resolved?.pageUrl || info.pageUrl || tab.url || '',
          found,
          kind: resolved?.kind || (info.srcUrl ? 'srcUrl' : 'none'),
          urls,
          dataUrl: resolved?.dataUrl || null,
          alt: resolved?.alt || '',
          rect: resolved?.rect || null,
          inCrossOriginFrame: Boolean(resolved?.inCrossOriginFrame),
          dpr: resolved?.dpr || 1,
          errorHint: found
            ? ''
            : '未在右键位置检测到图片。如果是特殊网页或浏览器内置页面，可直接把图片拖进侧栏或按 ⌘V / Ctrl+V 粘贴截图。',
        };

        await safePutPendingTask(task);
      } catch {
        // Avoid unhandled promise rejections in the MV3 service worker.
      }
    })();
  });
}

// Relay captureVisibleTab requests from the sidepanel (Layer D screenshot fallback).
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== MESSAGE_TYPES.CAPTURE_VISIBLE_TAB) return false;
    const windowId = typeof message.windowId === 'number' ? message.windowId : undefined;
    chrome.tabs
      .captureVisibleTab(windowId, { format: 'png' })
      .then(dataUrl => sendResponse({ ok: true, dataUrl }))
      .catch(err => sendResponse({ ok: false, reason: err?.message || '无法截取当前标签页画面' }));
    return true;
  });
}
