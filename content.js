// content.js
(function () {
  const EXTERNAL_PREVIEW_URL = 'https://xy77.github.io/preview.html';
  const EXTERNAL_PREVIEW_ORIGIN = 'https://xy77.github.io';
  const EXTERNAL_PREVIEW_STORAGE_KEY = 'zen_preview_html';
  const PREVIEW_MESSAGE_SOURCE = 'float-extension-preview';
  const PREVIEW_RENDER_MESSAGE_TYPE = 'render';
  const PREVIEW_ACK_MESSAGE_TYPE = 'ack';

  function isExternalPreviewPage() {
    return window.location.href.split('#')[0].split('?')[0] === EXTERNAL_PREVIEW_URL;
  }

  function installExternalPreviewReceiver() {
    if (window.__float_external_preview_receiver__) return;
    window.__float_external_preview_receiver__ = true;

    // 网页自身会在加载时读取 zen_preview_html 并渲染。这里只保存并刷新，
    // 避免在消息回调里异步 document.write 导致外部脚本被浏览器拦截。
    // 重发可能跨越导航，用 sessionStorage 去重，防止同一消息反复刷新。
    const payloadIdKey = 'float_preview_payload_id';

    function renderExternalPreviewError(message) {
      const safeMessage = String(message || '预览失败。')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

      document.body.innerHTML = `<h2>预览失败</h2><pre style="white-space: pre-wrap;">${safeMessage}</pre>`;
    }

    window.addEventListener('message', (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.source !== PREVIEW_MESSAGE_SOURCE || data.type !== PREVIEW_RENDER_MESSAGE_TYPE) return;

      const payloadId = data.payload && data.payload.id ? data.payload.id : '';

      let shouldReload = false;
      try {
        if (!payloadId || sessionStorage.getItem(payloadIdKey) !== payloadId) {
          const html = data.payload && data.payload.frameHtml;
          if (typeof html !== 'string') throw new Error('预览内容无效。');
          localStorage.setItem(EXTERNAL_PREVIEW_STORAGE_KEY, html);
          sessionStorage.setItem(payloadIdKey, payloadId);
          shouldReload = true;
        }
      } catch (error) {
        renderExternalPreviewError(error && error.message ? error.message : '无法保存预览内容。');
        return;
      }

      if (event.source && payloadId) {
        event.source.postMessage({
          source: PREVIEW_MESSAGE_SOURCE,
          type: PREVIEW_ACK_MESSAGE_TYPE,
          id: payloadId
        }, event.origin || '*');
      }
      if (shouldReload) window.location.reload();
    });
  }

  if (isExternalPreviewPage()) {
    installExternalPreviewReceiver();
  }

  // 防止重复注入
  if (window.__glass_memo_injected__) return;
  window.__glass_memo_injected__ = true;

	  const STORAGE_KEY = 'glass_memo_state';
	  const UPDATE_BADGE_STORAGE_KEY = 'float_update_badge_state';
	  const MIN_WIDTH = 300;
	  const MIN_HEIGHT = 200;
	  const CLICK_SEQUENCE_DELAY = 260;
	  const DAILY_UPDATE_CHECK_HOUR = 13;

  // 初始化宿主容器和 Shadow DOM
  const host = document.createElement('div');
  host.id = 'glass-memo-host';
  // 确保宿主容器本身不影响页面布局，层级最高
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0',
    height: '0',
    zIndex: '2147483647',
    overflow: 'visible'
  });
  document.documentElement.appendChild(host);

  let pageZoom = 1;
  let memoViewportWidth = window.innerWidth;
  let memoViewportHeight = window.innerHeight;
  let memoLayoutReady = false;
  // 浏览器网页缩放与触摸板的可视区域缩放是两个独立比例。
  const memoScale = () => pageZoom * (window.visualViewport ? window.visualViewport.scale : 1);
  const memoViewport = () => ({
    width: (window.visualViewport ? window.visualViewport.width : window.innerWidth) * memoScale(),
    height: (window.visualViewport ? window.visualViewport.height : window.innerHeight) * memoScale()
  });
  const memoPointerX = (event) => (event.clientX - (window.visualViewport ? window.visualViewport.offsetLeft : 0)) * memoScale();
  const memoPointerY = (event) => (event.clientY - (window.visualViewport ? window.visualViewport.offsetTop : 0)) * memoScale();

  function applyMemoZoom(zoomFactor) {
    if (!(zoomFactor > 0)) return;
    pageZoom = zoomFactor;
    const scale = memoScale();
    host.style.setProperty('zoom', String(1 / scale), 'important');
    // 手势缩放后可视区域还能平移，将 UI 原点跟到当前可视区域左上角。
    host.style.setProperty('left', `${(window.visualViewport ? window.visualViewport.offsetLeft : 0) * scale}px`, 'important');
    host.style.setProperty('top', `${(window.visualViewport ? window.visualViewport.offsetTop : 0) * scale}px`, 'important');
    const viewport = memoViewport();
    if (memoLayoutReady) {
      state.x = clamp(state.x * viewport.width / memoViewportWidth, 0, Math.max(0, viewport.width - 56));
      state.y = clamp(state.y * viewport.height / memoViewportHeight, 0, Math.max(0, viewport.height - 56));
      updateLayout();
    }
    memoViewportWidth = viewport.width;
    memoViewportHeight = viewport.height;
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === 'float-ui:zoom-changed') applyMemoZoom(message.zoomFactor);
  });
  window.addEventListener('resize', () => {
    chrome.runtime.sendMessage({ type: 'float-ui:get-zoom' }, (response) => {
      if (!chrome.runtime.lastError && response) applyMemoZoom(response.zoomFactor);
    });
  });

  if (window.visualViewport) {
    let viewportFrame = null;
    const syncVisualViewport = () => {
      if (viewportFrame !== null) return;
      viewportFrame = window.requestAnimationFrame(() => {
        viewportFrame = null;
        applyMemoZoom(pageZoom);
      });
    };
    window.visualViewport.addEventListener('resize', syncVisualViewport);
    window.visualViewport.addEventListener('scroll', syncVisualViewport);
  }

  const shadow = host.attachShadow({ mode: 'closed' });

  // 注入样式
  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
    }
    
	    #wrapper {
	      position: absolute;
	      width: 56px;
	      height: 56px;
		      --memo-button-bg: #ffffff;
		      --memo-button-hover-bg: #f8f9fa;
		      --memo-button-shadow: 0 0 0 1px rgba(160, 210, 255, 0.24), 0 0 18px rgba(120, 190, 255, 0.42), 0 0 42px rgba(120, 190, 255, 0.24), 0 12px 24px -10px rgba(0, 0, 0, 0.45);
		      --memo-panel-bg: rgba(255, 255, 255, 0.05);
		      --memo-panel-border: rgba(255, 255, 255, 0.05);
		      --memo-panel-shadow: 0 25px 50px -12px rgba(0,0,0,0.25);
		      --memo-text-color: #333;
		      --memo-caret-color: #333;
		      --memo-muted-text-color: #5f6368;
		      --memo-input-bg: rgba(255, 255, 255, 0.72);
		      --memo-input-border: rgba(60, 64, 67, 0.18);
		      --memo-modal-bg: rgba(255, 255, 255, 0.92);
		      --memo-action-bg: #202124;
		      --memo-action-color: #ffffff;
		      --memo-particle-color: 218,218,240;
	    }

	    #wrapper[data-theme="dark"] {
		      --memo-button-bg: #ffffff;
		      --memo-button-hover-bg: #f8f9fa;
		      --memo-button-shadow: 0 0 0 1px rgba(160, 210, 255, 0.24), 0 0 18px rgba(120, 190, 255, 0.42), 0 0 42px rgba(120, 190, 255, 0.24), 0 12px 24px -10px rgba(0, 0, 0, 0.45);
		      --memo-panel-bg: rgba(18, 18, 22, 0.58);
		      --memo-panel-border: rgba(160, 210, 255, 0.42);
		      --memo-panel-shadow: 0 0 0 1px rgba(160, 210, 255, 0.20), 0 0 22px rgba(120, 190, 255, 0.32), 0 0 58px rgba(120, 190, 255, 0.18), 0 25px 50px -12px rgba(0,0,0,0.55);
		      --memo-text-color: #f1f3f4;
		      --memo-caret-color: #ffffff;
		      --memo-muted-text-color: #c6c9d4;
		      --memo-input-bg: rgba(255, 255, 255, 0.10);
		      --memo-input-border: rgba(160, 210, 255, 0.30);
		      --memo-modal-bg: rgba(24, 25, 32, 0.94);
		      --memo-action-bg: #ffffff;
		      --memo-action-color: #202124;
		      --memo-particle-color: 110,155,205;
	    }

    /* 悬浮按钮 */
    #float-btn {
      position: relative;
      width: 100%;
      height: 100%;
	      background-color: var(--memo-button-bg);
      border-radius: 50%;
	      box-shadow: var(--memo-button-shadow);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
	      transition: transform 0.2s, background-color 0.2s, box-shadow 0.2s;
      user-select: none;
      touch-action: none;
      animation: memo-button-breathe 3.8s ease-in-out infinite;
      isolation: isolate;
      overflow: visible;
      will-change: filter;
    }
    #float-btn::before {
      content: "";
      position: absolute;
      inset: -9px;
      border-radius: 50%;
      pointer-events: none;
      z-index: 0;
      opacity: 0.2;
      transform: scale(0.92);
      background: radial-gradient(circle, rgba(120, 190, 255, 0.13) 0%, rgba(120, 190, 255, 0.07) 45%, rgba(161, 66, 244, 0) 72%);
      box-shadow: 0 0 12px rgba(120, 190, 255, 0.20), 0 0 24px rgba(161, 66, 244, 0.10);
      animation: memo-button-halo-breathe 3.2s ease-in-out infinite;
      will-change: transform, opacity, box-shadow;
    }
    #float-btn:hover {
	      background-color: var(--memo-button-hover-bg);
      transform: scale(1.05);
    }
    #float-btn svg {
      position: relative;
      z-index: 1;
      transform-box: fill-box;
      transform-origin: center;
      filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.2));
      animation: memo-icon-breathe 3.2s ease-in-out infinite;
      will-change: transform, filter, opacity;
    }

	    #update-badge {
	      position: absolute;
	      top: 3px;
	      right: 3px;
	      z-index: 2;
	      width: 11px;
	      height: 11px;
	      display: none;
	      border-radius: 50%;
	      background: #e5483f;
	      box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.92), 0 4px 10px rgba(229, 72, 63, 0.34);
	      pointer-events: none;
	    }

	    #update-badge.show {
	      display: block;
	    }

    @keyframes memo-button-breathe {
      0%, 100% {
        filter: brightness(1);
      }
      50% {
        filter: brightness(1.02);
      }
    }

    @keyframes memo-button-halo-breathe {
      0%, 100% {
        opacity: 0.16;
        transform: scale(0.92);
        box-shadow: 0 0 10px rgba(120, 190, 255, 0.16), 0 0 20px rgba(161, 66, 244, 0.08);
      }
      50% {
        opacity: 0.38;
        transform: scale(1.02);
        box-shadow: 0 0 16px rgba(120, 190, 255, 0.22), 0 0 30px rgba(161, 66, 244, 0.12);
      }
    }

    @keyframes memo-icon-breathe {
      0%, 100% {
        opacity: 0.96;
        transform: scale(1);
        filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.2));
      }
      50% {
        opacity: 1;
        transform: scale(1.035);
        filter: drop-shadow(0px 2px 7px rgba(26,115,232,0.25));
      }
    }

    @media (prefers-reduced-motion: reduce) {
      #float-btn,
      #float-btn::before,
      #float-btn svg {
        animation: none;
      }
    }

    /* 玻璃态面板 */
    #wrapper.opening-code-editor {
      transition: left 150ms ease-out, top 150ms ease-out;
    }

    #wrapper.opening-code-editor .glass-panel {
      transition: opacity 150ms ease-out, transform 150ms ease-out;
    }

    .glass-panel {
      position: absolute;
      right: 0;
      top: 100%;
      margin-top: 16px;
      display: flex;
      flex-direction: column;
      border-radius: 16px;
	      background: var(--memo-panel-bg);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
		      box-shadow: var(--memo-panel-shadow);
	      border: 1px solid var(--memo-panel-border);
      overflow: hidden;
      box-sizing: border-box;
	      color: var(--memo-text-color);
      font-family: system-ui, -apple-system, sans-serif;
      transform-origin: top right;
			      transition: opacity 0.3s, transform 0.3s, filter 0.2s, background 0.2s, border-color 0.2s, box-shadow 0.2s;
	      
	      /* 隐藏状态 */
	      opacity: 0;
	      pointer-events: none;
		      transform: translateY(-10px) scale(0.95);
		    }

	    .glass-panel.show {
		      opacity: 1;
		      pointer-events: auto;
		      transform: translateY(0) scale(1);
		    }

	    .glass-panel.closing {
		      pointer-events: none;
		      animation: memo-panel-scale-hide 0.28s cubic-bezier(0.2, 0, 0, 1) both;
		    }

	    @keyframes memo-panel-scale-hide {
	      0% {
	        opacity: 1;
	        filter: blur(0);
	        transform: translateY(0) scale(1);
	      }
	      55% {
	        opacity: 0.72;
	        filter: blur(0.2px);
	        transform: translateY(-3px) scale(0.92);
	      }
	      100% {
	        opacity: 0;
	        filter: blur(0.6px);
	        transform: translateY(-8px) scale(0.72);
	      }
	    }

    canvas#bg-canvas {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      z-index: 0;
      pointer-events: none;
    }

    /* Editor */
    #editor {
      position: relative;
      flex-grow: 1;
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      resize: none;
      border: none;
      outline: none;
      background: transparent;
      padding: 10px;
      font-family: Consolas, monospace;
      font-size: 16px;
	      color: var(--memo-text-color);
	      caret-color: var(--memo-caret-color);
      z-index: 10;
      line-height: 1.5;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    #editor::-webkit-scrollbar {
      width: 0;
      height: 0;
      display: none;
    }

    #replace-code-dialog {
      position: fixed;
      box-sizing: border-box;
      width: 416px;
      max-width: calc(100vw - 32px);
      padding: 24px;
      border: 0;
      border-radius: 8px;
      background: #fff;
      color: rgba(0, 0, 0, .88);
      box-shadow: 0 6px 16px rgba(0, 0, 0, .14), 0 3px 6px rgba(0, 0, 0, .08);
      font: 14px/1.57 system-ui, -apple-system, sans-serif;
    }

    #replace-code-dialog::backdrop {
      background: rgba(0, 0, 0, .45);
    }

    .replace-code-message {
      display: flex;
      gap: 12px;
    }

    .replace-code-icon {
      flex: none;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #faad14;
      color: #fff;
      font: 700 16px/22px system-ui, sans-serif;
      text-align: center;
    }

    #replace-code-title {
      margin: 0 0 8px;
      font-size: 16px;
      font-weight: 600;
    }

    #replace-code-description { margin: 0; }

    .replace-code-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 24px;
    }

    .replace-code-actions button {
      padding: 4px 15px;
      border: 1px solid #d9d9d9;
      border-radius: 6px;
      background: #fff;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }

    .replace-code-actions button:focus-visible {
      outline: 2px solid #1677ff;
      outline-offset: 2px;
    }

    #replace-code-confirm {
      border-color: #d32029;
      background: #d32029;
      color: #fff;
    }

    #replace-code-confirm:hover {
      border-color: #b91c24;
      background: #b91c24;
    }

	    #download-dialog {
	      position: absolute;
	      inset: 0;
	      z-index: 130;
	      display: none;
	      align-items: center;
	      justify-content: center;
	      padding: 18px;
	      box-sizing: border-box;
	      background: rgba(0, 0, 0, 0.08);
	      backdrop-filter: blur(5px);
	      -webkit-backdrop-filter: blur(5px);
	    }

	    #download-dialog.show {
	      display: flex;
	    }

	    .download-box {
	      width: min(100%, 340px);
	      box-sizing: border-box;
	      border: 1px solid var(--memo-panel-border);
	      border-radius: 12px;
	      background: var(--memo-modal-bg);
	      box-shadow: 0 18px 45px rgba(0, 0, 0, 0.22);
	      color: var(--memo-text-color);
	      padding: 14px;
	    }

	    .download-title {
	      margin: 0 0 10px;
	      font: 600 14px/1.4 system-ui, -apple-system, sans-serif;
	    }

	    .download-row {
	      display: flex;
	      align-items: stretch;
	      min-width: 0;
	    }

	    #download-name-input {
	      min-width: 0;
	      flex: 1 1 auto;
	      box-sizing: border-box;
	      border: 1px solid var(--memo-input-border);
	      border-right: none;
	      border-radius: 8px 0 0 8px;
	      background: var(--memo-input-bg);
	      color: var(--memo-text-color);
	      outline: none;
	      padding: 9px 10px;
	      font: 14px/1.4 system-ui, -apple-system, sans-serif;
	    }

	    #download-name-input:focus {
	      border-color: rgba(26, 115, 232, 0.55);
	    }

	    #download-extension {
	      flex: 0 0 auto;
	      display: inline-flex;
	      align-items: center;
	      border: 1px solid var(--memo-input-border);
	      border-radius: 0 8px 8px 0;
	      background: rgba(128, 134, 139, 0.12);
	      color: var(--memo-muted-text-color);
	      padding: 0 10px;
	      font: 600 14px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	      user-select: none;
	    }

	    .download-actions {
	      display: flex;
	      justify-content: flex-end;
	      gap: 8px;
	      margin-top: 12px;
	    }

	    .download-actions button {
	      border: 1px solid transparent;
	      border-radius: 8px;
	      cursor: pointer;
	      padding: 8px 12px;
	      font: 600 13px/1 system-ui, -apple-system, sans-serif;
	    }

	    #download-cancel {
	      background: transparent;
	      border-color: var(--memo-input-border);
	      color: var(--memo-text-color);
	    }

	    #download-confirm {
	      background: var(--memo-action-bg);
	      color: var(--memo-action-color);
	    }

	    #update-popover {
	      position: absolute;
	      top: 68px;
	      right: -4px;
	      z-index: 80;
	      display: none;
	      flex-direction: column;
	      gap: 10px;
	      width: 150px;
	      box-sizing: border-box;
	      padding: 12px;
	      border: 1px solid rgba(255, 255, 255, 0.34);
	      border-radius: 12px;
	      background: linear-gradient(180deg, rgba(255, 255, 255, 0.68), rgba(255, 255, 255, 0.42));
	      color: var(--memo-text-color);
	      box-shadow: 0 18px 38px -20px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.28) inset;
	      font-family: system-ui, -apple-system, sans-serif;
	      backdrop-filter: blur(18px) saturate(1.35);
	      -webkit-backdrop-filter: blur(18px) saturate(1.35);
	    }

	    #update-popover::before {
	      content: "";
	      position: absolute;
	      top: -7px;
	      right: 22px;
	      width: 12px;
	      height: 12px;
	      transform: rotate(45deg);
	      border-left: 1px solid rgba(255, 255, 255, 0.34);
	      border-top: 1px solid rgba(255, 255, 255, 0.34);
	      background: rgba(255, 255, 255, 0.62);
	      backdrop-filter: blur(18px) saturate(1.35);
	      -webkit-backdrop-filter: blur(18px) saturate(1.35);
	    }

	    #wrapper[data-theme="dark"] #update-popover {
	      border-color: rgba(160, 210, 255, 0.28);
	      background: linear-gradient(180deg, rgba(24, 25, 32, 0.72), rgba(24, 25, 32, 0.46));
	      box-shadow: 0 18px 42px -20px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(160, 210, 255, 0.14) inset;
	    }

	    #wrapper[data-theme="dark"] #update-popover::before {
	      border-color: rgba(160, 210, 255, 0.28);
	      background: rgba(24, 25, 32, 0.66);
	    }

	    #update-popover.show {
	      display: flex;
	    }

	    #update-popover-row {
	      display: flex;
	      flex-direction: column;
	      align-items: center;
	      gap: 10px;
	    }

	    #update-popover-actions {
	      width: 100%;
	    }

	    #update-popover-actions .update-button {
	      width: 100%;
	    }

	    #version-label {
	      display: block;
	      color: var(--memo-muted-text-color);
	      font: 700 13px/1.2 system-ui, -apple-system, sans-serif;
	      letter-spacing: 0;
	      user-select: none;
	    }

	    .update-button {
	      min-height: 28px;
	      border: 1px solid rgba(128, 134, 139, 0.22);
	      border-radius: 999px;
	      background: rgba(255, 255, 255, 0.64);
	      color: var(--memo-text-color);
	      cursor: pointer;
	      padding: 0 12px;
	      font: 600 12px/1 system-ui, -apple-system, sans-serif;
	      transition: transform 0.16s, background-color 0.16s, border-color 0.16s;
	    }

	    .update-button:hover:not(:disabled) {
	      transform: translateY(-1px);
	      border-color: rgba(60, 64, 67, 0.28);
	      background: rgba(255, 255, 255, 0.86);
	    }

	    .update-button.primary {
	      border-color: transparent;
	      background: var(--memo-action-bg);
	      color: var(--memo-action-color);
	    }

	    .update-button:disabled {
	      cursor: not-allowed;
	      opacity: 0.55;
	    }

	    #update-status,
	    #update-changelog {
	      box-sizing: border-box;
	      width: 100%;
	      color: var(--memo-muted-text-color);
	      font: 12px/1.45 system-ui, -apple-system, sans-serif;
	    }

	    #update-status {
	      min-height: 17px;
	    }

	    #update-status.error {
	      color: #b3261e;
	    }

	    #update-status.success {
	      color: #137333;
	    }

	    #wrapper[data-theme="dark"] #update-status.error {
	      color: #ffb4ab;
	    }

	    #wrapper[data-theme="dark"] #update-status.success {
	      color: #8bd58f;
	    }

	    #update-changelog {
	      display: none;
	      max-height: 70px;
	      overflow: auto;
	      white-space: pre-wrap;
	      border-left: 2px solid var(--memo-input-border);
	      padding-left: 8px;
	    }

	    #update-changelog.show {
	      display: block;
	    }

    /* 调整边缘 Resizers */
    .resizer {
      position: absolute;
      z-index: 100;
      background: transparent;
      touch-action: none;
      user-select: none;
    }
	    .resizer-l { left: 0; top: 0; bottom: 0; width: 8px; cursor: ew-resize; }
	    .resizer-b { bottom: 0; left: 0; right: 0; height: 8px; cursor: ns-resize; }
	    .resizer-bl { bottom: 0; left: 0; width: 16px; height: 16px; cursor: nesw-resize; }

    #drag-guard {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: none;
      background: transparent;
      pointer-events: auto;
      touch-action: none;
      user-select: none;
    }

    #drag-guard.active {
      display: block;
    }
    `;
  shadow.appendChild(style);

  // 构建 HTML 结构
  const wrapper = document.createElement('div');
  wrapper.id = 'wrapper';
    wrapper.innerHTML = `
    <div id="drag-guard"></div>
      <div id="float-btn">
      <span id="update-badge" aria-hidden="true"></span>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12.0001 1.6001C12.0001 7.34385 16.6563 12.0001 22.4001 12.0001C16.6563 12.0001 12.0001 16.6563 12.0001 22.4001C12.0001 16.6563 7.34385 12.0001 1.6001 12.0001C7.34385 12.0001 12.0001 7.34385 12.0001 1.6001Z" fill="url(#gemini-gradient)" />
        <defs>
          <linearGradient id="gemini-gradient" x1="1.6" y1="12" x2="22.4" y2="12" gradientUnits="userSpaceOnUse">
            <stop stop-color="#1A73E8" />
            <stop offset="0.5" stop-color="#A142F4" />
            <stop offset="1" stop-color="#E8406E" />
          </linearGradient>
        </defs>
      </svg>
    </div>

	    <div id="update-popover" aria-hidden="true">
	      <div id="update-popover-row">
	        <span id="version-label">--</span>
	        <div id="update-popover-actions">
	          <button id="check-update-btn" class="update-button" type="button">检查更新</button>
	          <button id="update-now-btn" class="update-button primary" type="button" hidden>立即更新</button>
	        </div>
	      </div>
	      <div id="update-status" role="status" aria-live="polite"></div>
	      <div id="update-changelog"></div>
	    </div>

    <div id="panel" class="glass-panel">
      <canvas id="bg-canvas"></canvas>
      
	      <div class="resizer resizer-l" data-dir="l"></div>
	      <div class="resizer resizer-b" data-dir="b"></div>
	      <div class="resizer resizer-bl" data-dir="bl"></div>
	      
	      <div id="download-dialog" aria-hidden="true">
	        <div class="download-box" role="dialog" aria-modal="true" aria-labelledby="download-title">
	          <p id="download-title" class="download-title"></p>
	          <div class="download-row">
	            <input id="download-name-input" type="text" autocomplete="off" spellcheck="false" aria-label="文件名">
	            <span id="download-extension" aria-label="文件格式"></span>
	          </div>
	          <div class="download-actions">
	            <button id="download-cancel" type="button">取消</button>
	            <button id="download-confirm" type="button">下载</button>
	          </div>
	        </div>
	      </div>

	      <textarea id="editor" spellcheck="false" placeholder=""></textarea>
    </div>
  `;
  shadow.appendChild(wrapper);
  const replaceCodeDialog = document.createElement('dialog');
  replaceCodeDialog.id = 'replace-code-dialog';
  replaceCodeDialog.setAttribute('aria-labelledby', 'replace-code-title');
  replaceCodeDialog.setAttribute('aria-describedby', 'replace-code-description');
  replaceCodeDialog.innerHTML = `
    <div class="replace-code-message">
      <span class="replace-code-icon" aria-hidden="true">!</span>
      <div>
        <h2 id="replace-code-title">提示</h2>
        <p id="replace-code-description">编辑器内有内容，是否丢弃并替换？</p>
      </div>
    </div>
    <div class="replace-code-actions">
      <button id="replace-code-cancel" type="button" autofocus>取消</button>
      <button id="replace-code-confirm" type="button">丢弃并替换</button>
    </div>
  `;
  shadow.appendChild(replaceCodeDialog);

    const floatBtn = shadow.getElementById('float-btn');
	    const updateBadge = shadow.getElementById('update-badge');
	    const panel = shadow.getElementById('panel');
	    const editor = shadow.getElementById('editor');
	    const canvas = shadow.getElementById('bg-canvas');
	    const dragGuard = shadow.getElementById('drag-guard');
	    const downloadDialog = shadow.getElementById('download-dialog');
	    const downloadNameInput = shadow.getElementById('download-name-input');
	    const downloadExtension = shadow.getElementById('download-extension');
	    const downloadCancel = shadow.getElementById('download-cancel');
	    const downloadConfirm = shadow.getElementById('download-confirm');
	    const updatePopover = shadow.getElementById('update-popover');
	    const versionLabel = shadow.getElementById('version-label');
	    const checkUpdateBtn = shadow.getElementById('check-update-btn');
	    const updateNowBtn = shadow.getElementById('update-now-btn');
	    const updateStatus = shadow.getElementById('update-status');
	    const updateChangelog = shadow.getElementById('update-changelog');
  const ctx = canvas.getContext('2d');

  // ==================== 状态管理与防抖同步 ====================
	  let state = {
	    x: window.innerWidth - 100,
	    y: 100,
	    w: 380,
		    h: 350,
		    panelRight: 0,
		    isOpen: false,
		    theme: 'light',
		    themeUpdatedAt: 0,
		    content: '',
		    contentUpdatedAt: 0
		  };
		  let isComposing = false;
		  let pendingContentSync = null;
		  let particleColor = '218,218,240';
		  let panelCloseTimer = null;

	  const saveState = debounce(() => {
	    chrome.storage.local.get([STORAGE_KEY], (res) => {
	      const stored = res[STORAGE_KEY] || {};
		      const storedContentUpdatedAt = getContentUpdatedAt(stored);
		      const localContentUpdatedAt = getContentUpdatedAt(state);
		      const contentSource = storedContentUpdatedAt > localContentUpdatedAt ? stored : state;
		      const storedThemeUpdatedAt = getThemeUpdatedAt(stored);
		      const localThemeUpdatedAt = getThemeUpdatedAt(state);
		      const themeSource = storedThemeUpdatedAt > localThemeUpdatedAt ? stored : state;

		      chrome.storage.local.set({
		        [STORAGE_KEY]: {
		          ...stored,
	          x: state.x,
	          y: state.y,
	          w: state.w,
		          h: state.h,
		          panelRight: state.panelRight,
		          isOpen: state.isOpen,
		          theme: normalizeTheme(themeSource.theme),
		          themeUpdatedAt: getThemeUpdatedAt(themeSource),
		          content: contentSource.content || '',
		          contentUpdatedAt: getContentUpdatedAt(contentSource)
		        }
	      });
	    });
	  }, 100);

	  function updateLayout() {
	    wrapper.style.left = `${state.x}px`;
		    wrapper.style.top = `${state.y}px`;
	    panel.style.width = `${state.w}px`;
	    panel.style.height = `${state.h}px`;
	    panel.style.right = `${state.panelRight}px`;
	    wrapper.dataset.theme = normalizeTheme(state.theme);
	    syncParticleColor();
	    
	    if (state.isOpen) {
	      panel.classList.remove('closing');
	      panel.classList.add('show');
	    } else {
	      panel.classList.remove('show');
	    }
	  }

		  function getContentUpdatedAt(source) {
		    return typeof source.contentUpdatedAt === 'number' ? source.contentUpdatedAt : 0;
		  }

		  function getThemeUpdatedAt(source) {
		    return typeof source.themeUpdatedAt === 'number' ? source.themeUpdatedAt : 0;
		  }

		  function normalizeTheme(theme) {
		    return theme === 'dark' ? 'dark' : 'light';
		  }

		  function syncParticleColor() {
		    particleColor = getComputedStyle(wrapper).getPropertyValue('--memo-particle-color').trim() || '218,218,240';
		  }

		  function nextContentUpdatedAt() {
		    const pendingContentUpdatedAt = pendingContentSync ? pendingContentSync.contentUpdatedAt : 0;
		    return Math.max(Date.now(), getContentUpdatedAt(state) + 1, pendingContentUpdatedAt + 1);
		  }

		  function nextThemeUpdatedAt() {
		    return Math.max(Date.now(), getThemeUpdatedAt(state) + 1);
		  }

	  function isEditorFocused() {
	    return shadow.activeElement === editor;
	  }

	  function setEditorValuePreservingSelection(nextContent) {
	    const hadFocus = isEditorFocused();
	    const selectionStart = editor.selectionStart;
	    const selectionEnd = editor.selectionEnd;
	    const selectionDirection = editor.selectionDirection;

	    editor.value = nextContent;

	    if (hadFocus) {
	      const max = nextContent.length;
	      editor.setSelectionRange(
	        Math.min(selectionStart, max),
	        Math.min(selectionEnd, max),
	        selectionDirection
	      );
	    }
	  }

	  function applySyncedContent(nextContent, contentUpdatedAt) {
	    const normalizedContent = typeof nextContent === 'string' ? nextContent : '';

	    if (editor.value !== normalizedContent) {
	      setEditorValuePreservingSelection(normalizedContent);
	    }

	    state.content = normalizedContent;
	    state.contentUpdatedAt = contentUpdatedAt;
	  }

	  function handleIncomingContent(newVal) {
	    const incomingContentUpdatedAt = getContentUpdatedAt(newVal);
	    const localContentUpdatedAt = getContentUpdatedAt(state);
	    const incomingContent = typeof newVal.content === 'string' ? newVal.content : '';

	    if (incomingContentUpdatedAt < localContentUpdatedAt) return;

	    if (incomingContentUpdatedAt === localContentUpdatedAt) {
	      if (incomingContent === state.content) {
	        state.content = incomingContent;
	      }
	      return;
	    }

	    if (editor.value === incomingContent) {
	      state.content = incomingContent;
	      state.contentUpdatedAt = incomingContentUpdatedAt;
	      pendingContentSync = null;
	      return;
	    }

	    if (isComposing) {
	      pendingContentSync = {
	        content: incomingContent,
	        contentUpdatedAt: incomingContentUpdatedAt
	      };
	      return;
	    }

	    pendingContentSync = null;
	    applySyncedContent(incomingContent, incomingContentUpdatedAt);
	  }

	  function applyPendingContentSync() {
	    if (!pendingContentSync || isComposing) return;

	    const pending = pendingContentSync;
	    pendingContentSync = null;

	    if (pending.contentUpdatedAt > getContentUpdatedAt(state)) {
	      applySyncedContent(pending.content, pending.contentUpdatedAt);
	    }
	  }

		  function recordEditorContent(nextContent) {
		    state.content = nextContent;
		    state.contentUpdatedAt = nextContentUpdatedAt();
		    pendingContentSync = null;
		    saveState();
		  }

		  function handleIncomingTheme(newVal) {
		    const incomingThemeUpdatedAt = getThemeUpdatedAt(newVal);
		    if (incomingThemeUpdatedAt < getThemeUpdatedAt(state)) return;

		    state.theme = normalizeTheme(newVal.theme);
		    state.themeUpdatedAt = incomingThemeUpdatedAt;
		  }

		  function toggleTheme() {
		    state.theme = normalizeTheme(state.theme) === 'dark' ? 'light' : 'dark';
		    state.themeUpdatedAt = nextThemeUpdatedAt();
		    updateLayout();
		    saveState();
		  }

		  function parseSemverParts(version) {
		    return String(version || '')
		      .trim()
		      .replace(/^v/i, '')
		      .split('.')
		      .map(part => {
		        const match = part.match(/^\d+/);
		        return match ? Number(match[0]) : 0;
		      });
		  }

		  function compareSemverValues(left, right) {
		    const leftParts = parseSemverParts(left);
		    const rightParts = parseSemverParts(right);
		    const length = Math.max(leftParts.length, rightParts.length, 3);

		    for (let index = 0; index < length; index += 1) {
		      const leftValue = leftParts[index] || 0;
		      const rightValue = rightParts[index] || 0;
		      if (leftValue > rightValue) return 1;
		      if (leftValue < rightValue) return -1;
		    }

		    return 0;
		  }

		  function getCurrentExtensionVersion() {
		    return (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '';
		  }

		  function getLocalDateKey(date) {
		    const target = date || new Date();
		    const year = target.getFullYear();
		    const month = String(target.getMonth() + 1).padStart(2, '0');
		    const day = String(target.getDate()).padStart(2, '0');
		    return `${year}-${month}-${day}`;
		  }

		  function applyUpdateBadgeState(badgeState) {
		    const nextState = badgeState && typeof badgeState === 'object' ? badgeState : {};
		    const latestVersion = nextState.latestVersion || '';
		    const shouldShow = Boolean(nextState.visible && latestVersion && compareSemverValues(latestVersion, getCurrentExtensionVersion()) > 0);

		    updateBadge.classList.toggle('show', shouldShow);
		  }

		  function writeUpdateBadgeState(nextState) {
		    chrome.storage.local.set({
		      [UPDATE_BADGE_STORAGE_KEY]: {
		        ...nextState,
		        updatedAt: Date.now()
		      }
		    });
		  }

		  function showUpdateBadgeForVersion(version, checkedDate) {
		    writeUpdateBadgeState({
		      visible: true,
		      latestVersion: version || '',
		      checkedDate: checkedDate || getLocalDateKey()
		    });
		  }

		  function clearUpdateBadge(checkedDate) {
		    writeUpdateBadgeState({
		      visible: false,
		      latestVersion: '',
		      checkedDate: checkedDate || getLocalDateKey()
		    });
		  }

  // 初始化加载
  chrome.runtime.sendMessage({ type: 'float-ui:get-zoom' }, (response) => {
    const error = chrome.runtime.lastError;
    applyMemoZoom(!error && response ? response.zoomFactor : 1);
    state.x = memoViewport().width - 100;
    chrome.storage.local.get([STORAGE_KEY], (res) => {
    if (res[STORAGE_KEY]) {
      const saved = res[STORAGE_KEY];
      state.w = Math.max(MIN_WIDTH, saved.w || 380);
      state.h = Math.max(MIN_HEIGHT, saved.h || 350);
	      state.panelRight = saved.panelRight || 0;
	      state.isOpen = saved.isOpen || false;
	      state.theme = normalizeTheme(saved.theme);
	      state.themeUpdatedAt = getThemeUpdatedAt(saved);
	      state.content = saved.content || '';
	      state.contentUpdatedAt = getContentUpdatedAt(saved);

	      // 防止主包装越界
      const maxLeft = memoViewport().width - 56 - 20;
      const maxTop = memoViewport().height - 56 - 20;
      state.x = Math.min(Math.max(20, saved.x || memoViewport().width - 100), maxLeft);
      state.y = Math.min(Math.max(20, saved.y || 100), maxTop);
    }
    memoLayoutReady = true;
    updateLayout();
	    applySyncedContent(state.content, state.contentUpdatedAt);
    
    // 初始化时确切获取到了面板设定尺寸后再生成粒子，避免出现集中在左上角的现象
    initParticles();

    // 初始化时如果面板是打开状态，则启动粒子动画
    if (state.isOpen) {
      drawParticles();
    }
  });

  });

	  chrome.storage.local.get([UPDATE_BADGE_STORAGE_KEY], (res) => {
	    const badgeState = res[UPDATE_BADGE_STORAGE_KEY];

	    if (badgeState && badgeState.visible && badgeState.latestVersion && compareSemverValues(badgeState.latestVersion, getCurrentExtensionVersion()) <= 0) {
	      clearUpdateBadge(badgeState.checkedDate);
	      return;
	    }

	    applyUpdateBadgeState(badgeState);
	  });

  // 跨页同步监听
  chrome.storage.onChanged.addListener((changes) => {
    if (changes[STORAGE_KEY]) {
      const newVal = changes[STORAGE_KEY].newValue;
      if (!newVal) return;
	      
	      handleIncomingContent(newVal);
	      handleIncomingTheme(newVal);
	      
	      if (!isAiDragging && !isResizing) {
        state.x = newVal.x; 
        state.y = newVal.y;
        state.w = newVal.w; 
        state.h = newVal.h;
        state.panelRight = newVal.panelRight;
        state.isOpen = newVal.isOpen;
        updateLayout();
        
        // 跨页同步面板状态时，控制动画启停
        if (state.isOpen && !animationId) {
            drawParticles();
        }
      }
    }

	    if (changes[UPDATE_BADGE_STORAGE_KEY]) {
	      applyUpdateBadgeState(changes[UPDATE_BADGE_STORAGE_KEY].newValue);
	    }
  });

	  function handleEditorShortcut(e) {
	    if (!(e.ctrlKey || e.metaKey)) return false;

	    const key = e.key.toLowerCase();
	    if (key === 's') {
	      e.preventDefault();
	      e.stopPropagation();
	      handlePreview();
	      return true;
	    }

	    if (key === 'd') {
	      e.preventDefault();
	      e.stopPropagation();
	      handleDownload();
	      return true;
	    }

	    return false;
	  }

	  function handleInputKeyboardEvent(e) {
	    if (e.type === 'keydown' && e.currentTarget === editor && handleEditorShortcut(e)) {
	      return;
	    }

	    e.stopPropagation();
	  }

	  function isolateInputKeyboardEvents(inputElement) {
	    [
	      'keydown',
	      'keyup',
	      'keypress'
	    ].forEach((eventName) => {
	      inputElement.addEventListener(eventName, handleInputKeyboardEvent, true);
	    });
	  }

	  isolateInputKeyboardEvents(editor);
	  isolateInputKeyboardEvents(downloadNameInput);

	  editor.addEventListener('compositionstart', () => {
	    isComposing = true;
	  });

	  editor.addEventListener('compositionend', (e) => {
	    isComposing = false;
	    // 选定汉字后，更新状态并触发保存
	    recordEditorContent(e.target.value);
	  });

	  editor.addEventListener('input', (e) => {
	    // 如果处于拼音合成状态，则不执行任何操作；否则正常更新并保存
	    if (!isComposing) {
	      recordEditorContent(e.target.value);
	    }
	  });

	  editor.addEventListener('blur', applyPendingContentSync);

    // ==================== 拖拽与缩放逻辑 ====================
    let isAiDragging = false;
    let isAiMoved = false;
    let isResizing = false;
    let initialAiX, initialAiY;
    let activePointerId = null;
    let activePointerTarget = null;
    let activePointerMove = null;
    let activePointerEnd = null;
    let activePointerCancel = null;
    let previousUserSelect = '';
    let previousWebkitUserSelect = '';
    const pointerListenerOptions = { capture: true };

    function clamp(value, min, max) {
      return Math.min(Math.max(value, min), max);
    }

    function setPointerCaptureSafely(target, pointerId) {
      if (!target.setPointerCapture) return;
      try {
        target.setPointerCapture(pointerId);
      } catch (_) {
        // 页面可能在 capture 建立前取消 pointer 流。
      }
    }

    function releasePointerCaptureSafely(target, pointerId) {
      if (!target.releasePointerCapture) return;
      try {
        target.releasePointerCapture(pointerId);
      } catch (_) {
        // pointercancel 或窗口失焦后，忽略已失效的 pointerId。
      }
    }

    function beginPointerInteraction(e, target, onMove, onEnd, cursor) {
      if (activePointerId !== null) return false;

      activePointerId = e.pointerId;
      activePointerTarget = target;
      previousUserSelect = document.documentElement.style.userSelect;
      previousWebkitUserSelect = document.documentElement.style.webkitUserSelect;
      document.documentElement.style.userSelect = 'none';
      document.documentElement.style.webkitUserSelect = 'none';

      dragGuard.style.cursor = cursor;
      dragGuard.classList.add('active');
      setPointerCaptureSafely(target, activePointerId);

      activePointerMove = (ev) => {
        if (ev.pointerId !== activePointerId) return;
        onMove(ev);
      };

      activePointerEnd = (ev) => {
        if (ev.pointerId !== activePointerId) return;
        onEnd();
        cleanupPointerInteraction();
      };

      activePointerCancel = () => {
        onEnd();
        cleanupPointerInteraction();
      };

      window.addEventListener('pointermove', activePointerMove, pointerListenerOptions);
      window.addEventListener('pointerup', activePointerEnd, pointerListenerOptions);
      window.addEventListener('pointercancel', activePointerEnd, pointerListenerOptions);
      window.addEventListener('blur', activePointerCancel, { once: true });
      return true;
    }

    function cleanupPointerInteraction() {
      if (activePointerTarget && activePointerId !== null) {
        releasePointerCaptureSafely(activePointerTarget, activePointerId);
      }

      window.removeEventListener('pointermove', activePointerMove, pointerListenerOptions);
      window.removeEventListener('pointerup', activePointerEnd, pointerListenerOptions);
      window.removeEventListener('pointercancel', activePointerEnd, pointerListenerOptions);
      window.removeEventListener('blur', activePointerCancel);

      dragGuard.classList.remove('active');
      dragGuard.style.cursor = '';
      document.documentElement.style.userSelect = previousUserSelect;
      document.documentElement.style.webkitUserSelect = previousWebkitUserSelect;

      activePointerId = null;
      activePointerTarget = null;
      activePointerMove = null;
      activePointerEnd = null;
      activePointerCancel = null;
    }

    // 1. 拖拽主容器 (仅悬浮按钮)
    function startAiDragEvent(e) {
      if (e.button !== 0) return;
      if (e.target.classList.contains('resizer')) return;

      e.stopPropagation();
      isAiMoved = false;
      isAiDragging = false;
      wrapper.style.transition = '';

      const rect = wrapper.getBoundingClientRect();
      initialAiX = (e.clientX - rect.left) * memoScale();
      initialAiY = (e.clientY - rect.top) * memoScale();

      let latestX = memoPointerX(e);
      let latestY = memoPointerY(e);
      let dragFrame = null;

	      const applyDrag = () => {
	        dragFrame = null;
	        clearClickSequence();
	        isAiDragging = true;
	        isAiMoved = true;
        state.x = latestX - initialAiX;
        state.y = latestY - initialAiY;

        wrapper.style.left = state.x + 'px';
        wrapper.style.top = state.y + 'px';
      };

      const moveDrag = (ev) => {
        ev.preventDefault();
        latestX = memoPointerX(ev);
        latestY = memoPointerY(ev);

        if (dragFrame === null) {
          dragFrame = requestAnimationFrame(applyDrag);
        }
      };

      const endDrag = () => {
        if (dragFrame !== null) {
          cancelAnimationFrame(dragFrame);
          applyDrag();
        }

        // 屏幕边缘回弹保护
        const rect = wrapper.getBoundingClientRect();
        const screenW = memoViewport().width;
        const screenH = memoViewport().height;
        const padding = 20;

        let newLeft = state.x;
        let newTop = state.y;
        let overBounds = false;

        if (newLeft < padding) { newLeft = padding; overBounds = true; }
        if (newTop < padding) { newTop = padding; overBounds = true; }
        if (newLeft + (rect.width * memoScale()) > screenW - padding) { newLeft = screenW - (rect.width * memoScale()) - padding; overBounds = true; }
        if (newTop + (rect.height * memoScale()) > screenH - padding) { newTop = screenH - (rect.height * memoScale()) - padding; overBounds = true; }

        if (overBounds) {
          wrapper.style.transition = 'left 0.3s ease-out, top 0.3s ease-out';
          state.x = newLeft;
          state.y = newTop;
          wrapper.style.left = newLeft + 'px';
          wrapper.style.top = newTop + 'px';

          setTimeout(() => {
            wrapper.style.transition = '';
          }, 300);
        }

        setTimeout(() => {
          isAiDragging = false;
          if (isAiMoved) saveState();
        }, 0);
      };

      if (!beginPointerInteraction(e, floatBtn, moveDrag, endDrag, 'grabbing')) {
        return;
      }
    }

    floatBtn.addEventListener('pointerdown', startAiDragEvent);

	  // 2. 展开、收起与双击切换主题
	  let clickSequenceCount = 0;
	  let clickSequenceTimer = null;

	  function clearClickSequence() {
	    if (clickSequenceTimer !== null) {
	      clearTimeout(clickSequenceTimer);
	    }

	    clickSequenceCount = 0;
	    clickSequenceTimer = null;
	  }

	  function clearPanelClosingAnimation() {
	    if (panelCloseTimer !== null) {
	      clearTimeout(panelCloseTimer);
	      panelCloseTimer = null;
	    }
	    panel.classList.remove('closing');
	  }

	  function playPanelCloseAnimation() {
	    clearPanelClosingAnimation();
	    void panel.offsetWidth;
	    panel.classList.add('closing');
	    panelCloseTimer = setTimeout(() => {
	      panel.classList.remove('closing');
	      panelCloseTimer = null;
	    }, 300);
	  }

	  function showPanel() {
	    clearPanelClosingAnimation();
	    state.isOpen = true;
	    updateLayout();
	    saveState();

	    if (!animationId) {
	      drawParticles();
	    }
	  }

	  function togglePanel() {
	    if (state.isOpen) {
	      hideDownloadDialog();
	      playPanelCloseAnimation();
	      state.isOpen = false;
	      updateLayout();
	      saveState();
	      return;
	    } else {
	      showPanel();
	    }
	  }

	  function flushClickSequence() {
	    const count = clickSequenceCount;
	    clearClickSequence();

	    if (count >= 2) {
	      toggleTheme();
	      if (!state.isOpen) {
	        showPanel();
	      }
	      return;
	    }

	    for (let i = 0; i < count; i++) {
	      togglePanel();
	    }
	  }

	  floatBtn.addEventListener('click', () => {
	    if (isAiMoved) return;

	    clickSequenceCount += 1;

	    if (clickSequenceTimer !== null) {
	      clearTimeout(clickSequenceTimer);
	    }

	    if (clickSequenceCount >= 2) {
	      flushClickSequence();
	      return;
	    }

	    clickSequenceTimer = setTimeout(flushClickSequence, CLICK_SEQUENCE_DELAY);
	  });

	  floatBtn.addEventListener('contextmenu', (e) => {
	    e.preventDefault();
	    e.stopPropagation();
	    clearClickSequence();
	    showUpdatePopover();
	  });

	  ['pointerdown', 'click', 'contextmenu'].forEach((eventName) => {
	    updatePopover.addEventListener(eventName, (e) => {
	      e.stopPropagation();
	    });
	  });

	  function hideUpdatePopoverForPageAction(e) {
	    hideUpdatePopover();
	  }

	  document.addEventListener('pointerdown', hideUpdatePopoverForPageAction);
	  document.addEventListener('click', hideUpdatePopoverForPageAction);

	  document.addEventListener('keydown', (e) => {
	    if (e.key === 'Escape') {
	      hideUpdatePopover();
	    }
	  }, true);

    // 3. 拖拽调整大小 (仅允许 l, b, bl)
    function startPanelResize(e, dir) {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      isResizing = true;
      panel.style.transition = 'none';

      const startX = memoPointerX(e);
      const startY = memoPointerY(e);
      const startW = state.w;
      const startH = state.h;
      let latestX = startX;
      let latestY = startY;
      let resizeFrame = null;

      function applyResize() {
        resizeFrame = null;
        let newW = startW;
        let newH = startH;

        if (dir.includes('l')) {
          newW = startW + (startX - latestX);
        }
        if (dir.includes('b')) {
          newH = startH + (latestY - startY);
        }

        newW = clamp(newW, MIN_WIDTH, 800);
        newH = clamp(newH, MIN_HEIGHT, 800);

        state.w = newW;
        state.h = newH;

        panel.style.width = newW + 'px';
        panel.style.height = newH + 'px';
      }

      function doResize(ev) {
        ev.preventDefault();
        latestX = memoPointerX(ev);
        latestY = memoPointerY(ev);

        if (resizeFrame === null) {
          resizeFrame = requestAnimationFrame(applyResize);
        }
      }

      function stopResize() {
        if (resizeFrame !== null) {
          cancelAnimationFrame(resizeFrame);
          applyResize();
        }

        isResizing = false;
        panel.style.transition = '';
        saveState();
      }

      const cursor = dir === 'l' ? 'ew-resize' : dir === 'b' ? 'ns-resize' : 'nesw-resize';
      if (!beginPointerInteraction(e, e.currentTarget, doResize, stopResize, cursor)) {
        isResizing = false;
        panel.style.transition = '';
      }
    }

    shadow.querySelectorAll('.resizer').forEach(handle => {
      handle.addEventListener('pointerdown', (e) => {
        startPanelResize(e, handle.dataset.dir);
      });
    });

  // ==================== 动效与视觉交互 ====================

	  let particles = [];
	  const PARTICLE_COUNT = 99;
	  let animationId = null;
	  let mouseNode = { x: null, y: null, max: 20000 };

  function initParticles() {
    canvas.width = panel.clientWidth || state.w || MIN_WIDTH;
    canvas.height = panel.clientHeight || state.h || MIN_HEIGHT;
    particles = [];
    for (let p = 0; p < PARTICLE_COUNT; p++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        xa: 2 * Math.random() - 1,
        ya: 2 * Math.random() - 1,
        max: 6000
      });
    }
  }

  function drawParticles() {
    if (!state.isOpen) {
      cancelAnimationFrame(animationId);
      animationId = null;
      return;
    }

    animationId = requestAnimationFrame(drawParticles);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // 渲染节点
	    ctx.fillStyle = "rgba(" + particleColor + ", 0.8)";
    let allNodes = [mouseNode].concat(particles);

    particles.forEach(function (i) {
      i.x += i.xa;
      i.y += i.ya;

      // 碰壁反弹
      i.xa *= (i.x > canvas.width || i.x < 0) ? -1 : 1;
      i.ya *= (i.y > canvas.height || i.y < 0) ? -1 : 1;

      // 绘制粒子
      ctx.fillRect(i.x - 0.5, i.y - 0.5, 1, 1);

      for (let v = 0; v < allNodes.length; v++) {
        let x = allNodes[v];
        if (i !== x && x.x !== null && x.y !== null) {
          let dx = i.x - x.x;
          let dy = i.y - x.y;
          let distSq = dx * dx + dy * dy;

          if (distSq < x.max) {
            // 鼠标交互引力
            if (x === mouseNode && distSq >= x.max / 2) {
              i.x -= 0.03 * dx;
              i.y -= 0.03 * dy;
            }

            let ratio = (x.max - distSq) / x.max;
            ctx.beginPath();
            ctx.lineWidth = ratio / 2;
	            ctx.strokeStyle = "rgba(" + particleColor + "," + (ratio + 0.2) + ")";
            ctx.moveTo(i.x, i.y);
            ctx.lineTo(x.x, x.y);
            ctx.stroke();
          }
        }
      }
      allNodes.splice(allNodes.indexOf(i), 1);
    });
  }

  // 面板内鼠标跟踪
  panel.addEventListener('mousemove', function(e) {
    const rect = panel.getBoundingClientRect();
    mouseNode.x = (e.clientX - rect.left) * memoScale();
    mouseNode.y = (e.clientY - rect.top) * memoScale();
  });

  // 鼠标移出面板时清除吸附节点
  panel.addEventListener('mouseleave', function() {
    mouseNode.x = null;
    mouseNode.y = null;
  });

  const resizeObserver = new ResizeObserver(debounce(() => {
    if (state.isOpen) {
      canvas.width = panel.clientWidth;
      canvas.height = panel.clientHeight;
      // 注意：尺寸变化不重置粒子数组，保持平滑过度
    }
  }, 100));
  
  resizeObserver.observe(panel);
  
  // ==================== 业务逻辑与快捷键 ====================

	  const UPDATE_MESSAGE_TYPES = {
	    STATUS: 'float-updater:get-status',
	    CHECK: 'float-updater:check',
	    UPDATE: 'float-updater:update'
	  };
	  let latestUpdatePayload = null;
	  let latestNativeHostInfo = null;

	  function setUpdateStatus(message, type) {
	    updateStatus.textContent = message || '';
	    updateStatus.classList.toggle('error', type === 'error');
	    updateStatus.classList.toggle('success', type === 'success');
	  }

	  function syncUpdateActionVisibility() {
	    const shouldShow = Boolean(latestUpdatePayload);
	    checkUpdateBtn.hidden = shouldShow;
	    updateNowBtn.hidden = !shouldShow;
	  }

	  function setUpdateBusy(isBusy) {
	    checkUpdateBtn.disabled = isBusy;
	    syncUpdateActionVisibility();
	    updateNowBtn.disabled = isBusy || !latestUpdatePayload || (latestNativeHostInfo && latestNativeHostInfo.ok === false);
	  }

	  function setUpdateChangelog(changelog) {
	    const normalized = String(changelog || '').trim();
	    updateChangelog.textContent = normalized;
	    updateChangelog.classList.toggle('show', Boolean(normalized));
	  }

	  function sendUpdateMessage(type, payload) {
	    return new Promise((resolve, reject) => {
	      chrome.runtime.sendMessage({ type, payload }, (response) => {
	        const lastError = chrome.runtime.lastError;
	        if (lastError) {
	          reject(new Error(lastError.message || '扩展后台通信失败。'));
	          return;
	        }
	        resolve(response);
	      });
	    });
	  }

	  function updateVersionLabel(version) {
	    const currentVersion = version || (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '--';
	    versionLabel.textContent = currentVersion;
	  }

	  function showUpdatePopover() {
	    updateVersionLabel();
	    updatePopover.classList.add('show');
	    updatePopover.setAttribute('aria-hidden', 'false');
	  }

	  function hideUpdatePopover() {
	    updatePopover.classList.remove('show');
	    updatePopover.setAttribute('aria-hidden', 'true');
	  }

	  async function initUpdaterUi() {
	    updateVersionLabel();

	    try {
	      const result = await sendUpdateMessage(UPDATE_MESSAGE_TYPES.STATUS);
	      if (result && result.ok) {
	        updateVersionLabel(result.version);
	      }
	    } catch (_) {
	      setUpdateStatus('更新后台未就绪，请重新加载扩展后再试。', 'error');
	    }
	  }

	  async function checkForUpdate() {
	    latestUpdatePayload = null;
	    latestNativeHostInfo = null;
	    syncUpdateActionVisibility();
	    showUpdatePopover();
	    setUpdateChangelog('');
	    setUpdateStatus('正在检查更新...', '');
	    setUpdateBusy(true);

	    try {
	      const result = await sendUpdateMessage(UPDATE_MESSAGE_TYPES.CHECK);

	      if (!result || !result.ok) {
	        setUpdateStatus((result && result.message) || '检查更新失败。', 'error');
	        return;
	      }

	      updateVersionLabel(result.currentVersion || result.version);

	      if (!result.updateAvailable) {
	        clearUpdateBadge();
	        setUpdateStatus(result.isDowngrade ? '当前版本高于 latest.json 中的版本。' : '当前已经是最新版本。', 'success');
	        return;
	      }

	      latestUpdatePayload = result.latest;
	      showUpdateBadgeForVersion(result.latest && result.latest.version);
	      latestNativeHostInfo = result.nativeHost;
	      syncUpdateActionVisibility();
	      showPanel();
	      setUpdateChangelog(result.latest.changelog);

	      if (latestNativeHostInfo && latestNativeHostInfo.ok === false) {
	        setUpdateStatus(`发现 ${result.latest.version}，但 updater 不可用：${latestNativeHostInfo.message}`, 'error');
	        return;
	      }

	      if (latestNativeHostInfo && latestNativeHostInfo.extensionDir) {
	        latestUpdatePayload.extensionDir = latestNativeHostInfo.extensionDir;
	      }

	      setUpdateStatus(`发现新版本 ${result.latest.version}。`, '');
	    } catch (error) {
	      setUpdateStatus(error.message || '检查更新失败。', 'error');
	    } finally {
	      setUpdateBusy(false);
	    }
	  }

	  async function updateNow() {
	    if (!latestUpdatePayload) {
	      showUpdatePopover();
	      setUpdateStatus('请先检查更新。', 'error');
	      return;
	    }

	    showUpdatePopover();
	    setUpdateStatus('正在下载并安装更新...', '');
	    setUpdateBusy(true);

	    try {
	      const result = await sendUpdateMessage(UPDATE_MESSAGE_TYPES.UPDATE, {
	        latest: latestUpdatePayload,
	        extensionDir: latestUpdatePayload.extensionDir || ''
	      });

	      if (!result || !result.ok) {
	        setUpdateStatus((result && result.message) || '更新失败。', 'error');
	        return;
	      }

	      setUpdateStatus('更新成功，正在重新加载插件并刷新页面。', 'success');
	      latestUpdatePayload = null;
	      latestNativeHostInfo = null;
	      clearUpdateBadge();
	      syncUpdateActionVisibility();
	      setTimeout(() => {
	        window.location.reload();
	      }, 1200);
	    } catch (error) {
	      setUpdateStatus(error.message || '更新失败。', 'error');
	    } finally {
	      setUpdateBusy(false);
	    }
	  }

	  function getNextDailyUpdateCheckDelay() {
	    const now = new Date();
	    const next = new Date(now);
	    next.setHours(DAILY_UPDATE_CHECK_HOUR, 0, 0, 0);

	    if (next <= now) {
	      next.setDate(next.getDate() + 1);
	    }

	    return next.getTime() - now.getTime();
	  }

	  async function runSilentUpdateCheck() {
	    const today = getLocalDateKey();

	    chrome.storage.local.get([UPDATE_BADGE_STORAGE_KEY], async (res) => {
	      const badgeState = res[UPDATE_BADGE_STORAGE_KEY] || {};

	      if (badgeState.checkedDate === today) return;

	      writeUpdateBadgeState({
	        ...badgeState,
	        checkedDate: today,
	        visible: Boolean(badgeState.visible),
	        latestVersion: badgeState.latestVersion || ''
	      });

	      try {
	        const result = await sendUpdateMessage(UPDATE_MESSAGE_TYPES.CHECK);

	        if (!result || !result.ok) {
	          return;
	        }

	        if (result.updateAvailable && result.latest && result.latest.version) {
	          showUpdateBadgeForVersion(result.latest.version, today);
	          return;
	        }

	        clearUpdateBadge(today);
	      } catch (error) {
	        console.info('[Float] 静默检查更新失败：', error && error.message ? error.message : error);
	      }
	    });
	  }

	  function scheduleDailySilentUpdateCheck() {
	    window.setTimeout(() => {
	      runSilentUpdateCheck();
	      window.setInterval(runSilentUpdateCheck, 24 * 60 * 60 * 1000);
	    }, getNextDailyUpdateCheckDelay());
	  }

	  initUpdaterUi();
	  scheduleDailySilentUpdateCheck();
	  checkUpdateBtn.addEventListener('click', checkForUpdate);
	  updateNowBtn.addEventListener('click', updateNow);

	  function detectFormat(text) {
	    const t = text.trim();
	    if (!t) return 'txt';
	    if (/<(?:!doctype|html)\b/i.test(t)) return 'html';
	    if (isReactCode(t)) return 'react';
	    if (t.startsWith('{') || t.startsWith('[')) {
	      return 'json';
	    }
	    if (isMarkdownText(t)) return 'md';
	    return 'txt';
	  }

	  function isReactCode(text) {
	    if (!text) return false;

	    return (
	      /\bfrom\s+['"]react(?:\/[^'"]*)?['"]/.test(text) ||
	      /\bReactDOM\b|\bcreateRoot\s*\(/.test(text) ||
	      /\buse(State|Effect|Memo|Ref|Callback|Reducer|Context|LayoutEffect)\s*\(/.test(text) ||
	      /<[A-Z][A-Za-z0-9_.$-]*(\s|>|\/)/.test(text) ||
	      /return\s*\(?\s*<[a-zA-Z][\w:.-]*(\s|>|\/)/.test(text) ||
	      /=>\s*\(?\s*<[a-zA-Z][\w:.-]*(\s|>|\/)/.test(text)
	    );
	  }

		  function escapeHtml(value) {
		    return String(value)
		      .replace(/&/g, '&amp;')
		      .replace(/</g, '&lt;')
		      .replace(/>/g, '&gt;')
		      .replace(/"/g, '&quot;')
		      .replace(/'/g, '&#39;');
		  }

	  function isMarkdownText(text) {
	    if (!text) return false;

	    return (
	      /^#{1,6}\s+\S+/m.test(text) ||
	      /^>\s+\S+/m.test(text) ||
	      /^\s*[-*+]\s+\S+/m.test(text) ||
	      /^\s*\d+\.\s+\S+/m.test(text) ||
	      /```[\s\S]*```/.test(text) ||
	      /\[[^\]]+\]\([^)]+\)/.test(text) ||
	      /\*\*[^*\n]+\*\*/.test(text) ||
	      /`[^`\n]+`/.test(text) ||
	      /^\|.+\|\s*$/m.test(text)
	    );
	  }

	  function renderMarkdownInline(text) {
	    let html = escapeHtml(text);

	    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
	    html = html.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
	    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
	    html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');
	    html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
	    html = html.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
	    return html;
	  }

	  function parseMarkdownTableRow(line) {
	    return line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
	  }

	  function buildMarkdownPreviewHtml(markdown) {
	    const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
	    let html = '';
	    let paragraph = [];
	    let listItems = [];
	    let listType = null;
	    let quoteLines = [];
	    let inCode = false;
	    let codeLanguage = '';
	    let codeLines = [];

	    function flushParagraph() {
	      if (!paragraph.length) return;
	      html += `<p>${renderMarkdownInline(paragraph.join(' '))}</p>`;
	      paragraph = [];
	    }

	    function flushList() {
	      if (!listItems.length) return;
	      const tag = listType === 'ol' ? 'ol' : 'ul';
	      html += `<${tag}>${listItems.map(item => `<li>${renderMarkdownInline(item)}</li>`).join('')}</${tag}>`;
	      listItems = [];
	      listType = null;
	    }

	    function flushQuote() {
	      if (!quoteLines.length) return;
	      html += `<blockquote>${quoteLines.map(line => `<p>${renderMarkdownInline(line)}</p>`).join('')}</blockquote>`;
	      quoteLines = [];
	    }

	    function flushCode() {
	      html += `<pre><code${codeLanguage ? ` class="language-${escapeHtml(codeLanguage)}"` : ''}>${escapeHtml(codeLines.join('\n'))}</code></pre>`;
	      codeLanguage = '';
	      codeLines = [];
	    }

	    for (let i = 0; i < lines.length; i++) {
	      const line = lines[i];
	      const trimmed = line.trim();

	      if (/^```/.test(trimmed)) {
	        if (inCode) {
	          flushCode();
	          inCode = false;
	        } else {
	          flushParagraph();
	          flushList();
	          flushQuote();
	          inCode = true;
	          codeLanguage = trimmed.replace(/^```/, '').trim();
	        }
	        continue;
	      }

	      if (inCode) {
	        codeLines.push(line);
	        continue;
	      }

	      if (!trimmed) {
	        flushParagraph();
	        flushList();
	        flushQuote();
	        continue;
	      }

	      const tableSeparator = lines[i + 1] && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1]);
	      if (/^\s*\|.+\|\s*$/.test(line) && tableSeparator) {
	        flushParagraph();
	        flushList();
	        flushQuote();
	        const headers = parseMarkdownTableRow(line);
	        i += 2;
	        const rows = [];
	        while (i < lines.length && /^\s*\|.+\|\s*$/.test(lines[i])) {
	          rows.push(parseMarkdownTableRow(lines[i]));
	          i += 1;
	        }
	        i -= 1;
	        html += `<table><thead><tr>${headers.map(cell => `<th>${renderMarkdownInline(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${renderMarkdownInline(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
	        continue;
	      }

	      const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
	      if (heading) {
	        flushParagraph();
	        flushList();
	        flushQuote();
	        const level = heading[1].length;
	        html += `<h${level}>${renderMarkdownInline(heading[2])}</h${level}>`;
	        continue;
	      }

	      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
	        flushParagraph();
	        flushList();
	        flushQuote();
	        html += '<hr>';
	        continue;
	      }

	      const quote = line.match(/^>\s?(.*)$/);
	      if (quote) {
	        flushParagraph();
	        flushList();
	        quoteLines.push(quote[1]);
	        continue;
	      }

	      const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
	      const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
	      if (unordered || ordered) {
	        flushParagraph();
	        flushQuote();
	        const nextType = ordered ? 'ol' : 'ul';
	        if (listType && listType !== nextType) flushList();
	        listType = nextType;
	        listItems.push((unordered || ordered)[1]);
	        continue;
	      }

	      flushList();
	      flushQuote();
	      paragraph.push(trimmed);
	    }

	    if (inCode) flushCode();
	    flushParagraph();
	    flushList();
	    flushQuote();

	    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Markdown 预览</title>
  <style>
    body {
      margin: 0;
      background: #f6f7fb;
      color: #202124;
      font: 16px/1.65 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    main {
      max-width: 860px;
      margin: 0 auto;
      padding: 32px 24px 56px;
    }
    h1, h2, h3, h4, h5, h6 {
      line-height: 1.25;
      margin: 1.4em 0 0.55em;
    }
    h1 { font-size: 2rem; border-bottom: 1px solid #d9dee8; padding-bottom: 0.3em; }
    h2 { font-size: 1.5rem; border-bottom: 1px solid #e4e7ef; padding-bottom: 0.25em; }
    p, ul, ol, blockquote, pre, table {
      margin: 0 0 1em;
    }
    a { color: #1a73e8; }
    blockquote {
      border-left: 4px solid #b7c2d6;
      color: #526070;
      padding-left: 14px;
    }
    code {
      background: #e9edf5;
      border-radius: 4px;
      padding: 0.12em 0.35em;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.92em;
    }
    pre {
      overflow: auto;
      background: #111827;
      color: #e5e7eb;
      border-radius: 8px;
      padding: 14px;
    }
    pre code {
      background: transparent;
      padding: 0;
      color: inherit;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      border: 1px solid #d9dee8;
      padding: 8px 10px;
      text-align: left;
    }
    th { background: #eef2f8; }
  </style>
</head>
<body>
  <main>${html || '<p></p>'}</main>
</body>
</html>`;
	  }

	  function serializeForScript(value) {
	    return JSON.stringify(value).replace(/</g, '\\u003C');
	  }

	  function escapeJsSingleQuotedString(value) {
	    return String(value)
	      .replace(/\\/g, '\\\\')
	      .replace(/'/g, "\\'")
	      .replace(/\r/g, '\\r')
	      .replace(/\n/g, '\\n');
	  }

	  function parseNamedImportSpecifiers(specifiers) {
	    return specifiers
	      .split(',')
	      .map(item => item.trim())
	      .filter(Boolean)
	      .map(item => {
	        const parts = item.replace(/^type\s+/i, '').split(/\s+as\s+/i).map(part => part.trim());
	        return {
	          imported: parts[0],
	          local: parts[1] || parts[0]
	        };
	      })
	      .filter(({ imported, local }) => isValidJsIdentifier(imported) && isValidJsIdentifier(local));
	  }

	  function isValidJsIdentifier(value) {
	    return /^[A-Za-z_$][\w$]*$/.test(String(value || ''));
	  }

	  function parseImportClauseBindings(importClause) {
	    const clause = String(importClause || '').trim();
	    const namedMatch = clause.match(/\{([\s\S]*?)\}/);
	    const namespaceMatch = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
	    const withoutNamed = clause
	      .replace(/\{[\s\S]*?\}/, '')
	      .replace(/\*\s+as\s+[A-Za-z_$][\w$]*/, '')
	      .replace(/^type\s+/i, '')
	      .split(',')
	      .map(part => part.trim())
	      .filter(Boolean);
	    const defaultLocal = isValidJsIdentifier(withoutNamed[0]) ? withoutNamed[0] : null;

	    return {
	      defaultLocal,
	      namespaceLocal: namespaceMatch && isValidJsIdentifier(namespaceMatch[1]) ? namespaceMatch[1] : null,
	      named: namedMatch ? parseNamedImportSpecifiers(namedMatch[1]) : []
	    };
	  }

	  function isCssImportPath(importPath) {
	    return /\.css(?:\?|$)/.test(importPath);
	  }

	  function toPreviewStylesheetHref(importPath) {
	    if (/^https?:\/\//.test(importPath)) return importPath;
	    if (importPath.startsWith('//')) return `https:${importPath}`;
	    if (importPath.startsWith('.') || importPath.startsWith('/')) return null;
	    return `https://unpkg.com/${importPath}`;
	  }

		  function prepareReactSource(source) {
		    let prepared = source;
		    let defaultComponentName = null;
		    const providedRuntimeNames = new Set([
		      'Component',
		      'Fragment',
		      'PureComponent',
		      'StrictMode',
		      'Suspense',
		      'React',
		      'ReactDOM',
		      'ReactDOMClient',
		      'createContext',
		      'createRoot',
		      'forwardRef',
		      'lazy',
		      'memo',
		      'startTransition',
		      'useCallback',
		      'useContext',
		      'useDeferredValue',
		      'useEffect',
		      'useId',
		      'useImperativeHandle',
		      'useLayoutEffect',
		      'useMemo',
		      'useReducer',
		      'useRef',
		      'useState',
		      'useSyncExternalStore',
		      'useTransition'
		    ]);
		    const unsupportedImports = [];
		    const stylesheetLinks = [];
		    const missingStyleImports = [];
		    const importPrelude = [];

		    function addImportPrelude(line, localName) {
		      if (localName && providedRuntimeNames.has(localName)) return;
		      importPrelude.push(line);
		      if (localName) {
		        providedRuntimeNames.add(localName);
		      }
		    }

		    function registerReactImport(importClause) {
		      const bindings = parseImportClauseBindings(importClause);

		      if (bindings.defaultLocal && bindings.defaultLocal !== 'React') {
		        addImportPrelude(`const ${bindings.defaultLocal} = React;`, bindings.defaultLocal);
		      }

		      if (bindings.namespaceLocal && bindings.namespaceLocal !== 'React') {
		        addImportPrelude(`const ${bindings.namespaceLocal} = React;`, bindings.namespaceLocal);
		      }

		      bindings.named.forEach(({ imported, local }) => {
		        if (local === imported && providedRuntimeNames.has(local)) return;
		        addImportPrelude(`const ${local} = React.${imported};`, local);
		      });
		    }

		    function registerReactDomImport(importClause) {
		      const bindings = parseImportClauseBindings(importClause);

		      if (bindings.defaultLocal && bindings.defaultLocal !== 'ReactDOM' && bindings.defaultLocal !== 'ReactDOMClient') {
		        addImportPrelude(`const ${bindings.defaultLocal} = ReactDOM;`, bindings.defaultLocal);
		      }

		      if (bindings.namespaceLocal && bindings.namespaceLocal !== 'ReactDOM' && bindings.namespaceLocal !== 'ReactDOMClient') {
		        addImportPrelude(`const ${bindings.namespaceLocal} = ReactDOM;`, bindings.namespaceLocal);
		      }

		      bindings.named.forEach(({ imported, local }) => {
		        if (imported === 'createRoot') {
		          if (local !== 'createRoot') {
		            addImportPrelude(`const ${local} = ReactDOM.createRoot.bind(ReactDOM);`, local);
		          }
		          return;
		        }

		        addImportPrelude(`const ${local} = ReactDOM.${imported};`, local);
		      });
		    }

		    function getFallbackImportExpression(imported, local, importPath) {
		      const normalizedPath = importPath.toLowerCase();

		      if (local === 'motion') return '__ReactPreviewImports.motion';
		      if (local === 'AnimatePresence') return '__ReactPreviewImports.AnimatePresence';
		      if (local === 'cva' || /class-variance-authority/.test(normalizedPath)) {
		        return '__ReactPreviewImports.createClassVariant';
		      }
		      if (/^(cn|clsx|classnames|classNames|twMerge)$/.test(local) || /(?:utils|lib\/utils|classnames|clsx|tailwind-merge)/.test(normalizedPath)) {
		        return '__ReactPreviewImports.combineClassNames';
		      }
		      if (/^[A-Z]/.test(local) || /^[A-Z]/.test(imported) || /(?:components|ui|recharts|radix|headlessui|framer-motion)/.test(normalizedPath)) {
		        return `__ReactPreviewImports.createComponent('${escapeJsSingleQuotedString(local)}')`;
		      }

		      return `__ReactPreviewImports.createValue('${escapeJsSingleQuotedString(local)}')`;
		    }

		    function registerUnsupportedRuntimeImport(importClause, importPath) {
		      const trimmedClause = importClause.trim();
		      if (/^type\b/i.test(trimmedClause)) return;

		      const bindings = parseImportClauseBindings(trimmedClause);

		      if (bindings.defaultLocal) {
		        addImportPrelude(`const ${bindings.defaultLocal} = ${getFallbackImportExpression('default', bindings.defaultLocal, importPath)};`, bindings.defaultLocal);
		      }

		      if (bindings.namespaceLocal) {
		        addImportPrelude(`const ${bindings.namespaceLocal} = __ReactPreviewImports.createNamespace('${escapeJsSingleQuotedString(bindings.namespaceLocal)}');`, bindings.namespaceLocal);
		      }

		      bindings.named.forEach(({ imported, local }) => {
		        addImportPrelude(`const ${local} = ${getFallbackImportExpression(imported, local, importPath)};`, local);
		      });
		    }

		    function registerLucideReactImport(importClause) {
		      const namespaceMatch = importClause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
		      if (namespaceMatch) {
		        addImportPrelude(`const ${namespaceMatch[1]} = __ReactPreviewImports.lucideReact || {};`, namespaceMatch[1]);
	      }

	      const namedMatch = importClause.match(/\{([\s\S]*?)\}/);
	      if (namedMatch) {
	        parseNamedImportSpecifiers(namedMatch[1]).forEach(({ imported, local }) => {
	          addImportPrelude(`const ${local} = (__ReactPreviewImports.lucideReact && __ReactPreviewImports.lucideReact.${imported}) || __ReactPreviewMissingIcon('${escapeJsSingleQuotedString(imported)}');`, local);
	        });
	      }

	      const withoutNamed = importClause.replace(/\{[\s\S]*?\}/, '').replace(/\*\s+as\s+[A-Za-z_$][\w$]*/, '');
	      const defaultMatch = withoutNamed.match(/^\s*([A-Za-z_$][\w$]*)\s*,?\s*$/);
	      if (defaultMatch) {
	        addImportPrelude(`const ${defaultMatch[1]} = __ReactPreviewImports.lucideReact || {};`, defaultMatch[1]);
		      }
		    }

		    function registerStyleImport(importPath) {
		      const href = toPreviewStylesheetHref(importPath);

		      if (href) {
		        stylesheetLinks.push(href);
		      } else {
		        missingStyleImports.push(importPath);
		      }
		    }

		    prepared = prepared.replace(/^\s*import\s+['"]([^'"]+)['"];?\s*$/gm, (_, importPath) => {
		      if (isCssImportPath(importPath)) {
		        registerStyleImport(importPath);
		      }

		      return '';
		    });
		    prepared = prepared.replace(/^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+\.css(?:\?[^'"]*)?)['"];?\s*$/gm, (_, localName, importPath) => {
		      registerStyleImport(importPath);
		      addImportPrelude(`const ${localName} = new Proxy({}, { get: (_, key) => String(key) });`, localName);
		      return '';
		    });
		    prepared = prepared.replace(/^\s*import\s+([\s\S]*?)\s+from\s+['"]react['"];?\s*/gm, (_, importClause) => {
		      registerReactImport(importClause.trim());
		      return '';
		    });
		    prepared = prepared.replace(/^\s*import\s+([\s\S]*?)\s+from\s+['"](?:react-dom|react-dom\/client)['"];?\s*/gm, (_, importClause) => {
		      registerReactDomImport(importClause.trim());
		      return '';
		    });
	    prepared = prepared.replace(/^\s*import\s+([\s\S]*?)\s+from\s+['"]lucide-react['"];?\s*/gm, (_, importClause) => {
	      registerLucideReactImport(importClause.trim());
	      return '';
	    });
	    prepared = prepared.replace(/^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?\s*/gm, (statement, importClause, importPath) => {
	      unsupportedImports.push(statement.trim());
	      registerUnsupportedRuntimeImport(importClause, importPath);
	      return '';
	    });

	    prepared = prepared.replace(/\bexport\s+default\s+function\s+([A-Za-z_$][\w$]*)/g, (_, name) => {
	      defaultComponentName = name;
	      return `function ${name}`;
	    });
	    prepared = prepared.replace(/\bexport\s+default\s+class\s+([A-Za-z_$][\w$]*)/g, (_, name) => {
	      defaultComponentName = name;
	      return `class ${name}`;
	    });
	    prepared = prepared.replace(/\bexport\s+default\s+function\s*\(/g, 'const __ReactPreviewDefault = function (');
	    prepared = prepared.replace(/\bexport\s+default\s+class\s*/g, 'const __ReactPreviewDefault = class ');
	    prepared = prepared.replace(/\bexport\s+default\s+/g, 'const __ReactPreviewDefault = ');
	    prepared = prepared.replace(/\bexport\s+(const|let|var|function|class)\s+/g, '$1 ');
	    prepared = prepared.replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, '');

	    if (defaultComponentName) {
	      prepared += `\nconst __ReactPreviewDefault = ${defaultComponentName};`;
	    }

		    return {
		      source: prepared,
		      unsupportedImports,
		      stylesheetLinks,
		      missingStyleImports,
		      importPrelude
		    };
		  }

	  function buildReactPreviewHtml(source) {
	    const prepared = prepareReactSource(source);
	    const hasManualRender = /\bReactDOM\.render\s*\(/.test(prepared.source) ||
	      /\b(?:ReactDOM\.)?createRoot\s*\([\s\S]{0,500}\)\s*\.render\s*\(/.test(prepared.source) ||
	      /\b[A-Za-z_$][\w$]*\.render\s*\(\s*</.test(prepared.source);
	    const unsupportedImportMessage = prepared.unsupportedImports.length
	      ? `console.warn('React 预览暂时只内置 React/ReactDOM，已忽略这些 import：\\n${prepared.unsupportedImports.map(escapeJsSingleQuotedString).join('\\n')}');`
	      : '';
	    const stylesheetTags = prepared.stylesheetLinks
	      .map(href => `<link rel="stylesheet" href="${escapeHtml(href)}">`)
	      .join('\n  ');
	    const missingStyleWarning = prepared.missingStyleImports.length
	      ? `<div id="style-warning">这些本地样式文件无法在预览页中直接读取：${prepared.missingStyleImports.map(escapeHtml).join('，')}。如果样式仍不对，请把 CSS 改成远程 URL import，或把样式内容直接放进 React 代码生成的 style 标签里。</div>`
	      : '';
	    const sourceWithRuntime = `
		${unsupportedImportMessage}
const __ReactPreviewImports = window.__ReactPreviewImports || {};
const __ReactPreviewMissingIcon = window.__ReactPreviewMissingIcon;
${prepared.importPrelude.join('\n')}

		const {
		  Component,
	  Fragment,
	  PureComponent,
	  StrictMode,
	  Suspense,
	  createContext,
	  forwardRef,
	  lazy,
	  memo,
	  startTransition,
	  useCallback,
	  useContext,
	  useDeferredValue,
	  useEffect,
	  useId,
	  useImperativeHandle,
	  useLayoutEffect,
	  useMemo,
	  useReducer,
	  useRef,
	  useState,
	  useSyncExternalStore,
	  useTransition
	} = React;
	const createRoot = ReactDOM.createRoot.bind(ReactDOM);
	const ReactDOMClient = ReactDOM;

${prepared.source}

${hasManualRender ? '' : `
const __ReactPreviewComponent =
  typeof __ReactPreviewDefault !== 'undefined' ? __ReactPreviewDefault :
  typeof App !== 'undefined' ? App :
  typeof Main !== 'undefined' ? Main :
  typeof Preview !== 'undefined' ? Preview :
  null;

if (!__ReactPreviewComponent) {
  throw new Error('未找到可渲染组件：请定义 App/Main/Preview，使用 export default，或手动调用 createRoot(...).render(...)。');
}

createRoot(document.getElementById('root')).render(
  React.createElement(__ReactPreviewComponent)
);
`}
`;

	    return `<!DOCTYPE html>
<html>
<head>
	  <meta charset="utf-8">
	  <meta name="viewport" content="width=device-width, initial-scale=1">
	  <title>React 预览</title>
	  ${stylesheetTags}
	  <script>
	    window.tailwind = window.tailwind || {};
	    window.tailwind.config = {
	      darkMode: 'class'
	    };
	  </script>
	  <script src="https://cdn.tailwindcss.com"></script>
	  <style>
    html, body, #root {
      min-height: 100%;
      margin: 0;
    }
    body {
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #f6f7fb;
      color: #202124;
    }
	    #root {
	      box-sizing: border-box;
	      min-height: 100vh;
	    }
	    #error {
	      display: none;
      box-sizing: border-box;
      margin: 16px;
      padding: 14px 16px;
      border: 1px solid rgba(185, 28, 28, 0.25);
      border-radius: 8px;
      background: #fff5f5;
      color: #7f1d1d;
      white-space: pre-wrap;
	      font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	    }
	    #style-warning {
	      box-sizing: border-box;
	      margin: 16px;
	      padding: 10px 12px;
	      border: 1px solid rgba(180, 83, 9, 0.24);
	      border-radius: 8px;
	      background: #fffbeb;
	      color: #92400e;
	      font: 13px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
	    }
	  </style>
	</head>
	<body>
	  ${missingStyleWarning}
	  <div id="root"></div>
	  <pre id="error"></pre>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
	  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
		  <script id="react-preview-source" type="application/json">${serializeForScript(sourceWithRuntime)}</script>
		  <script>
		    const errorEl = document.getElementById('error');

		    function showError(error) {
		      const message = error && error.stack ? error.stack : String(error);
		      errorEl.style.display = 'block';
		      errorEl.textContent = message;
		      console.error(error);
		    }

	    function createMissingIcon(name) {
	      return function ReactPreviewMissingIcon(props) {
	        const {
	          size = 24,
	          color = 'currentColor',
	          strokeWidth = 2,
	          className,
	          style,
	          ...rest
	        } = props || {};
	        const label = String(name).replace(/[^A-Z0-9]/g, '').slice(0, 2) || '?';

	        return React.createElement(
	          'svg',
	          {
	            ...rest,
	            className,
	            style,
	            width: size,
	            height: size,
	            viewBox: '0 0 24 24',
	            fill: 'none',
	            stroke: color,
	            strokeWidth,
	            strokeLinecap: 'round',
	            strokeLinejoin: 'round',
	            role: 'img',
	            'aria-label': name
	          },
	          React.createElement('title', null, name),
	          React.createElement('rect', { x: 4, y: 4, width: 16, height: 16, rx: 3 }),
	          React.createElement('path', { d: 'M8 9h8M8 13h8M8 17h5' }),
	          React.createElement('text', {
	            x: 12,
	            y: 15,
	            textAnchor: 'middle',
	            fontSize: 6,
	            fill: color,
	            stroke: 'none',
	            fontFamily: 'system-ui, sans-serif'
	          }, label)
	        );
	      };
	    }

	    function combineClassNames(...values) {
	      const classes = [];

	      values.forEach((value) => {
	        if (!value) return;

	        if (typeof value === 'string') {
	          classes.push(value);
	          return;
	        }

	        if (Array.isArray(value)) {
	          classes.push(combineClassNames(...value));
	          return;
	        }

	        if (typeof value === 'object') {
	          Object.entries(value).forEach(([key, enabled]) => {
	            if (enabled) classes.push(key);
	          });
	        }
	      });

	      return classes.filter(Boolean).join(' ');
	    }

	    function filterPreviewDomProps(props) {
	      const domProps = {};
	      const allowedProps = new Set([
	        'id',
	        'title',
	        'role',
	        'type',
	        'href',
	        'src',
	        'alt',
	        'name',
	        'target',
	        'rel',
	        'placeholder',
	        'value',
	        'defaultValue',
	        'checked',
	        'defaultChecked',
	        'disabled',
	        'htmlFor',
	        'width',
	        'height',
	        'viewBox'
	      ]);

	      Object.entries(props || {}).forEach(([key, value]) => {
	        if (key === 'children' || key === 'asChild' || key === 'className' || key === 'style') return;
	        if (key.startsWith('aria-') || key.startsWith('data-') || allowedProps.has(key) || (/^on[A-Z]/.test(key) && typeof value === 'function')) {
	          domProps[key] = value;
	        }
	      });

	      return domProps;
	    }

	    function getFallbackTagName(name) {
	      if (/button|trigger|toggle/i.test(name)) return 'button';
	      if (/input/i.test(name)) return 'input';
	      if (/textarea/i.test(name)) return 'textarea';
	      if (/label/i.test(name)) return 'label';
	      if (/img|image|avatar/i.test(name)) return 'img';
	      if (/link/i.test(name)) return 'a';
	      if (/table/i.test(name)) return 'table';
	      if (/thead/i.test(name)) return 'thead';
	      if (/tbody/i.test(name)) return 'tbody';
	      if (/tr|row/i.test(name)) return 'tr';
	      if (/th/i.test(name)) return 'th';
	      if (/td|cell/i.test(name)) return 'td';
	      return 'div';
	    }

	    function createPreviewFallbackComponent(name) {
	      return React.forwardRef(function PreviewFallbackComponent(props, ref) {
	        const {
	          children,
	          className,
	          style,
	          asChild,
	          ...rest
	        } = props || {};
	        const domProps = filterPreviewDomProps(rest);

	        if (asChild && React.isValidElement(children)) {
	          return React.cloneElement(children, {
	            ...domProps,
	            ref,
	            className: combineClassNames(children.props && children.props.className, className),
	            style: {
	              ...(children.props && children.props.style),
	              ...(style || {})
	            }
	          });
	        }

	        if (/^(ResponsiveContainer)$/i.test(name)) {
	          return React.createElement('div', {
	            ...domProps,
	            ref,
	            className,
	            style: {
	              width: '100%',
	              minHeight: 220,
	              ...(style || {})
	            },
	            'data-preview-component': name
	          }, children);
	        }

	        if (/^(LineChart|BarChart|AreaChart|PieChart|ScatterChart|ComposedChart|RadarChart|RadialBarChart)$/i.test(name)) {
	          return React.createElement('div', {
	            ...domProps,
	            ref,
	            className,
	            style: {
	              minHeight: 220,
	              border: '1px solid rgba(60, 64, 67, 0.18)',
	              borderRadius: 8,
	              padding: 12,
	              ...(style || {})
	            },
	            'data-preview-component': name
	          }, children);
	        }

	        if (/^(XAxis|YAxis|Tooltip|Legend|CartesianGrid|Line|Bar|Area|Pie|Cell|Scatter|Radar|RadialBar)$/i.test(name)) {
	          return null;
	        }

	        const tagName = getFallbackTagName(name);
	        const fallbackProps = {
	          ...domProps,
	          ref,
	          className,
	          style,
	          'data-preview-component': name
	        };

	        if (tagName === 'button' && !fallbackProps.type) {
	          fallbackProps.type = 'button';
	        }

	        if ((tagName === 'input' || tagName === 'img') && children) {
	          return React.createElement(tagName, fallbackProps);
	        }

	        return React.createElement(tagName, fallbackProps, children);
	      });
	    }

	    function createPreviewNamespace(name) {
	      return new Proxy({}, {
	        get(target, prop) {
	          if (typeof prop !== 'string') return target[prop];
	          if (prop === 'toString') return () => name;
	          if (!target[prop]) {
	            target[prop] = createPreviewFallbackComponent(name + '.' + prop);
	          }
	          return target[prop];
	        }
	      });
	    }

	    const motion = new Proxy({}, {
	      get(target, tagName) {
	        if (typeof tagName !== 'string') return target[tagName];
	        if (!target[tagName]) {
	          target[tagName] = React.forwardRef(function MotionFallback(props, ref) {
	            const {
	              children,
	              className,
	              style,
	              initial,
	              animate,
	              exit,
	              transition,
	              variants,
	              whileHover,
	              whileTap,
	              layout,
	              ...rest
	            } = props || {};

	            return React.createElement(tagName, {
	              ...filterPreviewDomProps(rest),
	              ref,
	              className,
	              style
	            }, children);
	          });
	        }
	        return target[tagName];
	      }
	    });

		    async function loadReactPreviewImports() {
		      const imports = {
		        combineClassNames,
		        createClassVariant(...baseValues) {
		          return (...variantValues) => combineClassNames(...baseValues, ...variantValues);
		        },
		        createComponent: createPreviewFallbackComponent,
		        createNamespace: createPreviewNamespace,
		        createValue(name) {
		          const fallback = (...values) => values.filter(Boolean).join(' ');
		          fallback.displayName = name;
		          return fallback;
		        },
		        motion,
		        AnimatePresence({ children }) {
		          return React.createElement(React.Fragment, null, children);
		        },
		        lucideReact: new Proxy({}, {
		          get(target, prop) {
		            if (typeof prop !== 'string') return target[prop];
		            if (!target[prop]) {
		              target[prop] = createMissingIcon(prop);
		            }
		            return target[prop];
		          }
		        })
		      };

		      window.__ReactPreviewImports = imports;
		      window.__ReactPreviewMissingIcon = createMissingIcon;
		    }

	    window.addEventListener('error', (event) => {
	      showError(event.error || event.message);
	    });

    window.addEventListener('unhandledrejection', (event) => {
      showError(event.reason || 'Unhandled promise rejection');
    });

	    (async () => {
	      try {
	        if (!window.React || !window.ReactDOM || !window.Babel) {
	          throw new Error('React 预览运行时加载失败，请检查网络或把 React/Babel 运行时打包进扩展。');
	        }

	        await loadReactPreviewImports();

	        const source = JSON.parse(document.getElementById('react-preview-source').textContent);
	        const compiled = Babel.transform(source, {
	          filename: 'preview.tsx',
	          sourceType: 'script',
	          presets: [
	            ['env', { modules: false }],
	            ['react', { runtime: 'classic' }],
	            ['typescript', { allExtensions: true, isTSX: true }]
	          ]
	        }).code;

	        new Function('React', 'ReactDOM', compiled + '\\n//# sourceURL=react-preview.jsx')(window.React, window.ReactDOM);
	      } catch (error) {
	        showError(error);
	      }
	    })();
	  </script>
</body>
</html>`;
	  }

	  const FORMAT_META = {
	    json: {
	      extension: 'json',
	      mime: 'application/json',
	      defaultBaseName: 'json'
	    },
	    html: {
	      extension: 'html',
	      mime: 'text/html',
	      defaultBaseName: 'html'
	    },
	    react: {
	      extension: 'html',
	      mime: 'text/html',
	      defaultBaseName: 'react'
	    },
	    md: {
	      extension: 'md',
	      mime: 'text/markdown',
	      defaultBaseName: 'md'
	    },
	    txt: {
	      extension: 'txt',
	      mime: 'text/plain',
	      defaultBaseName: 'text'
	    }
	  };

	  function getFormatMeta(format) {
	    return FORMAT_META[format] || FORMAT_META.txt;
	  }

	  function getDefaultFileBaseName(format) {
	    return `${getFormatMeta(format).defaultBaseName}_${Date.now()}`;
	  }

	  function sanitizeFileBaseName(value, extension) {
	    const suffix = `.${extension}`;
	    let name = String(value || '').trim();

	    if (name.toLowerCase().endsWith(suffix.toLowerCase())) {
	      name = name.slice(0, -suffix.length);
	    }

	    name = name
	      .replace(/[\\/:*?"<>|]+/g, '-')
	      .replace(/\s+/g, ' ')
	      .replace(/^\.+|\.+$/g, '')
	      .trim();

	    return name || `memo_${Date.now()}`;
	  }

	  function hideDownloadDialog() {
	    downloadDialog.classList.remove('show');
	    downloadDialog.setAttribute('aria-hidden', 'true');
	  }

	  function openDownloadDialog() {
	    const format = detectFormat(editor.value);
	    const meta = getFormatMeta(format);

	    if (!state.isOpen) {
	      clearPanelClosingAnimation();
	      state.isOpen = true;
	      updateLayout();
	      saveState();
	      if (!animationId) {
	        drawParticles();
	      }
	    }

	    downloadDialog.dataset.format = format;
	    downloadNameInput.value = getDefaultFileBaseName(format);
	    downloadExtension.textContent = `.${meta.extension}`;
	    downloadDialog.classList.add('show');
	    downloadDialog.setAttribute('aria-hidden', 'false');

	    requestAnimationFrame(() => {
	      downloadNameInput.focus();
	      downloadNameInput.select();
	    });
	  }

	  function downloadCurrentContent() {
	    const text = editor.value;
	    const format = downloadDialog.dataset.format || detectFormat(text);
	    const meta = getFormatMeta(format);
	    const fileBaseName = sanitizeFileBaseName(downloadNameInput.value, meta.extension);
	    const downloadContent = format === 'react' ? buildReactPreviewHtml(text) : text;
	    const blob = new Blob([downloadContent], { type: `${meta.mime};charset=utf-8` });
	    const url = URL.createObjectURL(blob);
	    const a = document.createElement('a');

	    a.href = url;
	    a.download = `${fileBaseName}.${meta.extension}`;
	    a.click();
	    URL.revokeObjectURL(url);
	    hideDownloadDialog();
	    editor.focus();
	  }

	  function getPreviewTitle(format) {
	    const labels = {
	      html: 'HTML 预览',
	      react: 'React 预览',
	      md: 'Markdown 预览',
	      json: 'JSON 预览',
	      txt: '文本预览'
	    };

	    return labels[format] || labels.txt;
	  }

	  function buildJsonPreviewHtml(source) {
	    let body = '';

	    try {
	      const parsed = JSON.parse(source);
	      body = `<pre>${escapeHtml(JSON.stringify(parsed, null, 2))}</pre>`;
	    } catch (error) {
	      body = `
	        <div class="error-box">
	          <strong>JSON Parse Error</strong>
	          <p>${escapeHtml(error && error.message ? error.message : String(error))}</p>
	        </div>
	        <h2>Raw Text</h2>
	        <pre>${escapeHtml(source)}</pre>
	      `;
	    }

	    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
	  <title>JSON 预览</title>
  <style>
    body {
      margin: 0;
      padding: 24px;
      background: #f6f7fb;
      color: #202124;
      font: 14px/1.55 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    h2 {
      margin: 20px 0 10px;
      font-size: 15px;
    }
    pre {
      box-sizing: border-box;
      overflow: auto;
      margin: 0;
      padding: 16px;
      min-height: calc(100vh - 48px);
      border: 1px solid #d9dee8;
      border-radius: 8px;
      background: #ffffff;
      color: #1f2937;
      white-space: pre-wrap;
      word-break: break-word;
      font: 13px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .error-box {
      margin: 0 0 14px;
      padding: 14px 16px;
      border: 1px solid rgba(185, 28, 28, 0.25);
      border-radius: 8px;
      background: #fff5f5;
      color: #7f1d1d;
    }
    .error-box p {
      margin: 6px 0 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
    }
  </style>
</head>
<body>${body}</body>
</html>`;
	  }

	  function buildTextPreviewHtml(source) {
	    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>文本预览</title>
  <style>
    body {
      margin: 0;
      padding: 24px;
      background: #f6f7fb;
      color: #202124;
    }
    pre {
      box-sizing: border-box;
      margin: 0;
      padding: 16px;
      min-height: calc(100vh - 48px);
      overflow: auto;
      border: 1px solid #d9dee8;
      border-radius: 8px;
      background: #ffffff;
      white-space: pre-wrap;
      word-break: break-word;
      font: 14px/1.65 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
  </style>
</head>
<body><pre>${escapeHtml(source)}</pre></body>
</html>`;
	  }

	  function buildPreviewHtmlForSource(source, format) {
	    if (format === 'json') {
	      return buildJsonPreviewHtml(source);
	    }

	    if (format === 'html') {
	      return source;
	    }

	    if (format === 'react') {
	      return buildReactPreviewHtml(source);
	    }

	    if (format === 'md') {
	      return buildMarkdownPreviewHtml(source);
	    }

	    return buildTextPreviewHtml(source);
	  }

	  const PREVIEW_POST_INTERVAL_MS = 80;
	  const PREVIEW_POST_MAX_ATTEMPTS = 80;

	  function createPreviewId() {
	    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
	      return window.crypto.randomUUID();
	    }

	    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
	  }

	  function openPreviewPlaceholderWindow() {
	    const previewWindow = window.open(EXTERNAL_PREVIEW_URL, '_blank');

	    if (!previewWindow) {
	      throw new Error('预览窗口被浏览器拦截，请允许此页面打开弹出式窗口后重试。');
	    }

	    return previewWindow;
	  }

  let activePreviewPoster = null;

  function postPreviewPayload(previewWindow, payload) {
    // 连续点击全屏时先停掉上一个 payload 的重发定时器，避免两个 payload 交错把预览页反复重写。
    if (typeof activePreviewPoster === 'function') activePreviewPoster();

    if (!previewWindow || previewWindow.closed) {
      throw new Error('预览窗口已经关闭。');
    }

    let acknowledged = false;
	    let attempts = 0;
	    const message = {
	      source: PREVIEW_MESSAGE_SOURCE,
	      type: PREVIEW_RENDER_MESSAGE_TYPE,
	      payload
	    };

    function cleanup() {
      acknowledged = true;
      window.removeEventListener('message', handleAck);
      window.clearInterval(timer);
      if (activePreviewPoster === cleanup) activePreviewPoster = null;
    }

	    function handleAck(event) {
	      if (event.origin !== EXTERNAL_PREVIEW_ORIGIN || event.source !== previewWindow) return;
	      const data = event.data;
	      if (!data || typeof data !== 'object') return;
	      if (data.source !== PREVIEW_MESSAGE_SOURCE || data.type !== PREVIEW_ACK_MESSAGE_TYPE) return;
	      if (data.id !== payload.id) return;
	      cleanup();
	    }

	    function post() {
	      if (acknowledged) return;

	      if (!previewWindow || previewWindow.closed || attempts >= PREVIEW_POST_MAX_ATTEMPTS) {
	        cleanup();
	        return;
	      }

	      attempts += 1;
	      previewWindow.postMessage(message, EXTERNAL_PREVIEW_ORIGIN);
	    }

    activePreviewPoster = cleanup;
    window.addEventListener('message', handleAck);
    const timer = window.setInterval(post, PREVIEW_POST_INTERVAL_MS);
    post();
  }

	  function buildPreviewPayload(source) {
	    const previewSource = typeof source === 'string' ? source : '';
	    const format = detectFormat(previewSource);
	    const title = getPreviewTitle(format);

	    return {
	      id: createPreviewId(),
	      format,
	      title,
	      source: previewSource,
	      createdAt: Date.now(),
	      frameHtml: buildPreviewHtmlForSource(previewSource, format)
	    };
	  }

	  function buildPreviewErrorPayload(title, message) {
	    return {
	      id: createPreviewId(),
	      format: 'txt',
	      title: title || '预览失败',
	      source: message || '预览失败。',
	      createdAt: Date.now(),
	      frameHtml: buildTextPreviewHtml(message || '预览失败。')
	    };
	  }

	  function renderPreviewIntoWindow(source, previewWindow) {
	    postPreviewPayload(previewWindow, buildPreviewPayload(source));
	  }

	  function renderPreviewErrorIntoWindow(previewWindow, title, message) {
	    try {
	      if (previewWindow && !previewWindow.closed) {
	        postPreviewPayload(previewWindow, buildPreviewErrorPayload(title, message));
	      }
	    } catch (error) {
	      console.error('[Float] 打开预览错误页失败：', error);
	    }
	  }

	  function handlePreview() {
	    let previewWindow = null;

	    try {
	      previewWindow = openPreviewPlaceholderWindow();
	      renderPreviewIntoWindow(editor.value, previewWindow);
	    } catch (error) {
	      console.error('[Float] 打开预览失败：', error);
	      renderPreviewErrorIntoWindow(previewWindow, '预览失败', error && error.message ? error.message : '打开预览失败。');
	    }
	  }

	  function handleDownload() {
	    openDownloadDialog();
	  }

	  const GEMINI_HOSTNAME = 'gemini.google.com';
	  const GEMINI_FULLSCREEN_BUTTON_ATTR = 'data-float-gemini-fullscreen-button';
	  const GEMINI_FULLSCREEN_TEXT_ATTR = 'data-float-gemini-fullscreen-text';
	  const GEMINI_FULLSCREEN_BUTTON_LABEL = '全屏';
	  const GEMINI_FULLSCREEN_STYLE_ID = 'float-gemini-fullscreen-style';
	  const GEMINI_CODE_MESSAGE_SOURCE = 'float-extension-gemini-canvas';
	  const GEMINI_CODE_REQUEST_TYPE = 'request-code';
	  const GEMINI_CODE_RESPONSE_TYPE = 'response-code';
	  const GEMINI_CODE_RESPONSE_TIMEOUT_MS = 700;

	  function isGeminiPage() {
	    return window.location.hostname === GEMINI_HOSTNAME;
	  }

	  function normalizeGeminiLabel(value) {
	    return String(value || '').replace(/\s+/g, '').trim().toLowerCase();
	  }

	  function getGeminiControlLabels(element) {
	    return [
	      element.textContent,
	      element.getAttribute('aria-label'),
	      element.getAttribute('title')
	    ].map(normalizeGeminiLabel).filter(Boolean);
	  }

	  function matchesGeminiControlLabel(element, chineseLabel, englishLabel) {
	    const labels = getGeminiControlLabels(element);
	    const variants = new Set([
	      chineseLabel,
	      englishLabel,
	      `显示${chineseLabel}`,
	      `切换到${chineseLabel}`,
	      `${chineseLabel}视图`,
	      `${chineseLabel}模式`,
	      `show${englishLabel}`,
	      `switchto${englishLabel}`,
	      `${englishLabel}view`,
	      `${englishLabel}mode`
	    ]);

	    return labels.some((label) => variants.has(label));
	  }

	  function isGeminiCodeControl(element) {
	    return matchesGeminiControlLabel(element, '代码', 'code');
	  }

	  function isGeminiPreviewControl(element) {
	    return matchesGeminiControlLabel(element, '预览', 'preview');
	  }

	  function isVisiblePageElement(element) {
	    if (!element || !element.isConnected) return false;

	    const rect = element.getBoundingClientRect();
	    if (rect.width <= 0 || rect.height <= 0) return false;

	    const style = window.getComputedStyle(element);
	    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
	  }

	  function isLikelyGeminiSegmentControl(element) {
	    return element.matches('button, a, [role="button"], [role="tab"], [role="radio"]') ||
	      element.tabIndex >= 0 ||
	      element.hasAttribute('jsaction');
	  }

	  function getCommonAncestor(left, right) {
	    const ancestors = new Set();
	    let current = left;

	    while (current) {
	      ancestors.add(current);
	      current = current.parentElement;
	    }

	    current = right;
	    while (current) {
	      if (ancestors.has(current)) return current;
	      current = current.parentElement;
	    }

	    return null;
	  }

	  function getDirectChildOfAncestor(ancestor, descendant) {
	    let child = descendant;

	    while (child && child.parentElement !== ancestor) {
	      child = child.parentElement;
	    }

	    return child;
	  }

	  function findGeminiCanvasSegmentPair() {
	    if (!isGeminiPage()) return null;

	    const controls = Array.from(document.querySelectorAll('button, [role="button"], [role="tab"], [role="radio"], [aria-label]'))
	      .filter((element) => element instanceof HTMLElement)
	      .filter((element) => !element.hasAttribute(GEMINI_FULLSCREEN_BUTTON_ATTR))
	      .filter(isLikelyGeminiSegmentControl)
	      .filter(isVisiblePageElement);
	    const codeControls = controls.filter(isGeminiCodeControl);
	    const previewControls = controls.filter(isGeminiPreviewControl);
	    let bestPair = null;
	    let bestScore = Infinity;

	    codeControls.forEach((codeControl) => {
	      previewControls.forEach((previewControl) => {
	        if (codeControl === previewControl) return;
	        if (!(codeControl.compareDocumentPosition(previewControl) & Node.DOCUMENT_POSITION_FOLLOWING)) return;

	        const codeRect = codeControl.getBoundingClientRect();
	        const previewRect = previewControl.getBoundingClientRect();
	        const centerDelta = Math.abs((codeRect.top + codeRect.height / 2) - (previewRect.top + previewRect.height / 2));
	        if (centerDelta > 32) return;

	        const horizontalGap = Math.max(0, previewRect.left - codeRect.right);
	        if (horizontalGap > 260) return;

	        const container = getCommonAncestor(codeControl, previewControl);
	        if (!container || container === document.body || container === document.documentElement) return;
	        if (container.querySelector(`[${GEMINI_FULLSCREEN_BUTTON_ATTR}]`)) return;

	        const score = centerDelta * 10 + horizontalGap + Math.max(0, codeRect.top) / 20;
	        if (score < bestScore) {
	          bestScore = score;
	          bestPair = { codeControl, previewControl, container };
	        }
	      });
	    });

	    return bestPair;
	  }

	  function ensureGeminiFullscreenButtonStyle() {
	    if (document.getElementById(GEMINI_FULLSCREEN_STYLE_ID)) return;

	    const styleElement = document.createElement('style');
	    styleElement.id = GEMINI_FULLSCREEN_STYLE_ID;
	    styleElement.textContent = `
	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}] {
	        cursor: pointer !important;
	        min-width: max-content !important;
	        white-space: nowrap !important;
	        user-select: none !important;
	      }

	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}][${GEMINI_FULLSCREEN_TEXT_ATTR}],
	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}] [${GEMINI_FULLSCREEN_TEXT_ATTR}],
	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}][${GEMINI_FULLSCREEN_TEXT_ATTR}] *,
	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}] [${GEMINI_FULLSCREEN_TEXT_ATTR}] * {
	        color: var(--float-gemini-fullscreen-text-color, inherit) !important;
	        font-family: var(--float-gemini-fullscreen-font-family, inherit) !important;
	        font-size: var(--float-gemini-fullscreen-font-size, inherit) !important;
	        font-style: var(--float-gemini-fullscreen-font-style, inherit) !important;
	        font-weight: var(--float-gemini-fullscreen-font-weight, inherit) !important;
	        line-height: var(--float-gemini-fullscreen-line-height, inherit) !important;
	        letter-spacing: var(--float-gemini-fullscreen-letter-spacing, inherit) !important;
	        text-transform: var(--float-gemini-fullscreen-text-transform, inherit) !important;
	        font-feature-settings: var(--float-gemini-fullscreen-font-feature-settings, normal) !important;
	        font-variation-settings: var(--float-gemini-fullscreen-font-variation-settings, normal) !important;
	      }

	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}][data-float-gemini-status="error"],
	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}][data-float-gemini-status="error"][${GEMINI_FULLSCREEN_TEXT_ATTR}],
	      [${GEMINI_FULLSCREEN_BUTTON_ATTR}][data-float-gemini-status="error"] [${GEMINI_FULLSCREEN_TEXT_ATTR}] {
	        color: #b3261e !important;
	      }
	    `;
	    (document.head || document.documentElement).appendChild(styleElement);
	  }

	  function sanitizeGeminiFullscreenButtonClone(root) {
	    const elements = [root];
	    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
	    let node = walker.nextNode();

	    while (node) {
	      elements.push(node);
	      node = walker.nextNode();
	    }

	    elements.forEach((element) => {
	      Array.from(element.attributes).forEach((attribute) => {
	        const name = attribute.name.toLowerCase();
	        if (
	          name === 'id' ||
	          name === 'href' ||
	          name === 'disabled' ||
	          name === 'aria-selected' ||
	          name === 'aria-current' ||
	          name === 'aria-pressed' ||
	          name.startsWith('js') ||
	          name.startsWith('data-')
	        ) {
	          element.removeAttribute(attribute.name);
	        }
	      });

	      const selectedClasses = Array.from(element.classList || []).filter((className) => (
	        /(^|[-_])(selected|active|checked|current)([-_]|$)/i.test(className)
	      ));

	      if (selectedClasses.length) {
	        element.classList.remove(...selectedClasses);
	      }
	    });
	  }

	  function getFirstTextElement(element) {
	    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	    let node = walker.nextNode();

	    while (node) {
	      if (node.nodeValue && node.nodeValue.trim()) {
	        return node.parentElement || element;
	      }
	      node = walker.nextNode();
	    }

	    return element;
	  }

	  function applyGeminiFullscreenTextStyle(button, referenceControl) {
	    const sourceElement = getFirstTextElement(referenceControl);
	    if (!sourceElement) return;

	    const sourceStyle = window.getComputedStyle(sourceElement);
	    const styleProperties = {
	      '--float-gemini-fullscreen-text-color': sourceStyle.color,
	      '--float-gemini-fullscreen-font-family': sourceStyle.fontFamily,
	      '--float-gemini-fullscreen-font-size': sourceStyle.fontSize,
	      '--float-gemini-fullscreen-font-style': sourceStyle.fontStyle,
	      '--float-gemini-fullscreen-font-weight': sourceStyle.fontWeight,
	      '--float-gemini-fullscreen-line-height': sourceStyle.lineHeight,
	      '--float-gemini-fullscreen-letter-spacing': sourceStyle.letterSpacing,
	      '--float-gemini-fullscreen-text-transform': sourceStyle.textTransform,
	      '--float-gemini-fullscreen-font-feature-settings': sourceStyle.fontFeatureSettings,
	      '--float-gemini-fullscreen-font-variation-settings': sourceStyle.fontVariationSettings
	    };

	    Object.entries(styleProperties).forEach(([property, value]) => {
	      button.style.setProperty(property, value || 'inherit');
	    });
	  }

	  function setGeminiFullscreenButtonLabel(button, label) {
	    const textNodes = [];
	    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
	    let node = walker.nextNode();

	    while (node) {
	      if (node.nodeValue && node.nodeValue.trim()) {
	        textNodes.push(node);
	      }
	      node = walker.nextNode();
	    }

	    button.removeAttribute(GEMINI_FULLSCREEN_TEXT_ATTR);
	    button.querySelectorAll(`[${GEMINI_FULLSCREEN_TEXT_ATTR}]`).forEach((element) => {
	      element.removeAttribute(GEMINI_FULLSCREEN_TEXT_ATTR);
	    });

	    if (textNodes.length) {
	      textNodes[0].nodeValue = label;
	      if (textNodes[0].parentElement) {
	        textNodes[0].parentElement.setAttribute(GEMINI_FULLSCREEN_TEXT_ATTR, 'true');
	      } else {
	        button.setAttribute(GEMINI_FULLSCREEN_TEXT_ATTR, 'true');
	      }
	      textNodes.slice(1).forEach((textNode) => {
	        textNode.nodeValue = '';
	      });
	    } else {
	      const textElement = document.createElement('span');
	      textElement.setAttribute(GEMINI_FULLSCREEN_TEXT_ATTR, 'true');
	      textElement.textContent = label;
	      button.appendChild(textElement);
	    }

	    button.setAttribute('aria-label', label);
	    button.setAttribute('title', label);
	  }

	  function flashGeminiFullscreenButtonLabel(button, label, type = '') {
	    setGeminiFullscreenButtonLabel(button, label);
	    button.dataset.floatGeminiStatus = type;

	    window.setTimeout(() => {
	      if (!button.isConnected) return;
	      setGeminiFullscreenButtonLabel(button, GEMINI_FULLSCREEN_BUTTON_LABEL);
	      delete button.dataset.floatGeminiStatus;
	    }, 1400);
	  }

	  function getGeminiButtonInsertionPoint(pair) {
	    if (pair.codeControl.parentElement && pair.codeControl.parentElement === pair.previewControl.parentElement) {
	      return {
	        parent: pair.previewControl.parentElement,
	        before: pair.previewControl
	      };
	    }

	    const codeChild = getDirectChildOfAncestor(pair.container, pair.codeControl);
	    const previewChild = getDirectChildOfAncestor(pair.container, pair.previewControl);

	    if (codeChild && previewChild && codeChild.parentElement === previewChild.parentElement) {
	      return {
	        parent: previewChild.parentElement,
	        before: previewChild
	      };
	    }

	    return {
	      parent: pair.previewControl.parentElement,
	      before: pair.previewControl
	    };
	  }

	  function createGeminiFullscreenButton(referenceControl) {
	    const button = referenceControl.cloneNode(true);
	    sanitizeGeminiFullscreenButtonClone(button);
	    button.setAttribute(GEMINI_FULLSCREEN_BUTTON_ATTR, 'true');
	    if (!button.getAttribute('role') && !(button instanceof HTMLButtonElement)) {
	      button.setAttribute('role', 'button');
	    }
	    button.setAttribute('tabindex', '0');
	    setGeminiFullscreenButtonLabel(button, GEMINI_FULLSCREEN_BUTTON_LABEL);
	    applyGeminiFullscreenTextStyle(button, referenceControl);

	    if (button instanceof HTMLButtonElement) {
	      button.type = 'button';
	      button.disabled = false;
	    }

	    ['pointerdown', 'mousedown', 'mouseup', 'dblclick', 'contextmenu'].forEach((eventName) => {
	      button.addEventListener(eventName, (event) => {
	        event.stopPropagation();
	      }, true);
	    });

	    button.addEventListener('click', (event) => {
	      event.preventDefault();
	      event.stopImmediatePropagation();
	      previewGeminiCanvasCode(button);
	    }, true);

	    button.addEventListener('keydown', (event) => {
	      if (event.key !== 'Enter' && event.key !== ' ') {
	        event.stopPropagation();
	        return;
	      }

	      event.preventDefault();
	      event.stopImmediatePropagation();
	      previewGeminiCanvasCode(button);
	    }, true);

	    return button;
	  }

	  function injectGeminiCanvasFullscreenButton() {
	    const pair = findGeminiCanvasSegmentPair();
	    if (!pair) return;

	    const insertionPoint = getGeminiButtonInsertionPoint(pair);
	    if (!insertionPoint.parent || insertionPoint.parent.querySelector(`[${GEMINI_FULLSCREEN_BUTTON_ATTR}]`)) return;

	    ensureGeminiFullscreenButtonStyle();
	    const button = createGeminiFullscreenButton(pair.codeControl);
	    insertionPoint.parent.insertBefore(button, insertionPoint.before);
	  }

	  function getGeminiCodeRoot(anchorElement) {
	    let current = anchorElement.parentElement;

	    while (current && current !== document.body) {
	      if (current.querySelector('textarea, [contenteditable="true"], pre, code, .monaco-editor, .cm-editor, .CodeMirror')) {
	        return current;
	      }
	      current = current.parentElement;
	    }

	    return document.body;
	  }

	  function normalizeExtractedGeminiCode(text) {
	    const normalized = String(text || '')
	      .replace(/\u00a0/g, ' ')
	      .replace(/\r\n?/g, '\n')
	      .trim();

	    return /^\[object .+\]$/.test(normalized) ? '' : normalized;
	  }

	  function getElementContextText(element) {
	    return [
	      element.getAttribute('aria-label'),
	      element.getAttribute('placeholder'),
	      element.getAttribute('data-placeholder'),
	      element.getAttribute('title'),
	      element.closest('[aria-label]') && element.closest('[aria-label]').getAttribute('aria-label')
	    ].filter(Boolean).join(' ').toLowerCase();
	  }

	  function isLikelyGeminiPromptInput(element) {
	    const context = getElementContextText(element);
	    return /ask gemini|prompt|message|send|向.*gemini|问问|提问|输入提示|发送消息|发送/.test(context);
	  }

	  function getJoinedLineText(root, selector) {
	    const lines = Array.from(root.querySelectorAll(selector))
	      .map((line) => normalizeExtractedGeminiCode(line.textContent))
	      .filter(Boolean);

	    return lines.join('\n');
	  }

	  function collectGeminiCodeCandidates(root, pageCandidates = []) {
	    const candidates = [];
	    const seenElements = new Set();
	    const seenTexts = new Set();

	    function addCandidate(element, text, source, priority) {
	      if (element && seenElements.has(element)) return;

	      const normalized = normalizeExtractedGeminiCode(text);
	      if (!normalized || seenTexts.has(normalized)) return;

	      if (element) {
	        seenElements.add(element);
	      }
	      seenTexts.add(normalized);
	      candidates.push({
	        element,
	        text: normalized,
	        source,
	        priority,
	        isFullModel: /model|state-doc|getvalue|codemirror|monaco/i.test(source)
	      });
	    }

	    pageCandidates.forEach((candidate) => {
	      if (!candidate || typeof candidate !== 'object') return;

	      const priority = typeof candidate.priority === 'number' ? candidate.priority : 180;
	      addCandidate(null, candidate.text, `page-${candidate.source || 'model'}`, priority);
	    });

	    root.querySelectorAll('.monaco-editor').forEach((monacoEditor) => {
	      addCandidate(monacoEditor, getJoinedLineText(monacoEditor, '.view-lines .view-line'), 'monaco-visible-lines', 120);
	      const monacoTextarea = monacoEditor.querySelector('textarea');
	      if (monacoTextarea) {
	        addCandidate(monacoTextarea, monacoTextarea.value, 'monaco-textarea', 80);
	      }
	    });

	    root.querySelectorAll('.cm-editor, .CodeMirror').forEach((codeMirrorEditor) => {
	      addCandidate(codeMirrorEditor, getJoinedLineText(codeMirrorEditor, '.cm-line, .CodeMirror-line'), 'codemirror-visible-lines', 115);
	      const codeMirrorContent = codeMirrorEditor.querySelector('.cm-content, .CodeMirror-code');
	      if (codeMirrorContent) {
	        addCandidate(codeMirrorContent, codeMirrorContent.textContent, 'codemirror-content', 95);
	      }
	    });

	    root.querySelectorAll('textarea').forEach((textarea) => {
	      addCandidate(textarea, textarea.value, 'textarea', 85);
	    });

	    root.querySelectorAll('pre code, pre, code').forEach((codeElement) => {
	      addCandidate(codeElement, codeElement.textContent, 'code-block', 75);
	    });

	    root.querySelectorAll('[contenteditable="true"]').forEach((editableElement) => {
	      if (editableElement.closest('.cm-editor, .CodeMirror')) return;
	      addCandidate(editableElement, editableElement.textContent, 'contenteditable', 65);
	    });

	    return candidates;
	  }

	  function looksLikePreviewableCode(text) {
	    return /<(!doctype|html|head|body|script|style|div|section|canvas|svg)\b/i.test(text) ||
	      /\b(import|export|function|const|let|var|class|return)\b/.test(text) ||
	      /=>|<\/[a-z][^>]*>|\bReact\b|\buseState\b|\bcreateRoot\b/.test(text) ||
	      /^\s*[{[]/.test(text) ||
	      /^#{1,6}\s+\S/m.test(text) ||
	      /```/.test(text);
	  }

	  function scoreGeminiCodeCandidate(candidate, anchorElement) {
	    const text = candidate.text;
	    const format = detectFormat(text);
	    let score = candidate.priority;

	    score += Math.min(text.length, 10000) / 25;

	    if (candidate.isFullModel) {
	      score += 180;
	    }

	    if (format !== 'txt') {
	      score += 90;
	    } else if (looksLikePreviewableCode(text)) {
	      score += 45;
	    }

	    if (!candidate.element) {
	      score += 35;
	    } else if (isVisiblePageElement(candidate.element)) {
	      score += 25;
	    } else {
	      score -= 20;
	    }

	    if (candidate.element && isLikelyGeminiPromptInput(candidate.element)) {
	      score -= 500;
	    }

	    if (anchorElement && candidate.element && candidate.element.getBoundingClientRect) {
	      const anchorRect = anchorElement.getBoundingClientRect();
	      const candidateRect = candidate.element.getBoundingClientRect();
	      const verticalDistance = Math.abs(candidateRect.top - anchorRect.bottom);
	      score += Math.max(0, 200 - Math.min(verticalDistance, 200)) / 4;

	      if (candidateRect.top >= anchorRect.top - 24) {
	        score += 20;
	      }
	    }

	    if (text.length < 10 && format === 'txt') {
	      score -= 120;
	    }

	    return score;
	  }

	  function requestGeminiCanvasCodeFromPage() {
	    return new Promise((resolve) => {
	      if (!isGeminiPage()) {
	        resolve([]);
	        return;
	      }

	      const requestId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
	      const cleanup = () => {
	        window.removeEventListener('message', handleResponse);
	      };
	      const timer = window.setTimeout(() => {
	        cleanup();
	        resolve([]);
	      }, GEMINI_CODE_RESPONSE_TIMEOUT_MS);

	      function handleResponse(event) {
	        const data = event.data;
	        if (event.source !== window || !data || typeof data !== 'object') return;
	        if (data.source !== GEMINI_CODE_MESSAGE_SOURCE) return;
	        if (data.type !== GEMINI_CODE_RESPONSE_TYPE || data.requestId !== requestId) return;

	        window.clearTimeout(timer);
	        cleanup();
	        resolve(Array.isArray(data.candidates) ? data.candidates : []);
	      }

	      window.addEventListener('message', handleResponse);
	      window.postMessage({
	        source: GEMINI_CODE_MESSAGE_SOURCE,
	        type: GEMINI_CODE_REQUEST_TYPE,
	        requestId
	      }, '*');
	    });
	  }

	  async function readGeminiCanvasCode(anchorElement) {
	    const root = getGeminiCodeRoot(anchorElement);
	    const pageCandidates = await requestGeminiCanvasCodeFromPage();
	    const candidates = collectGeminiCodeCandidates(root, pageCandidates);
	    const rankedCandidates = candidates
	      .map((candidate) => ({
	        ...candidate,
	        score: scoreGeminiCodeCandidate(candidate, anchorElement)
	      }))
	      .sort((left, right) => right.score - left.score);
	    const bestCandidate = rankedCandidates[0];

	    if (!bestCandidate || bestCandidate.score < 20) {
	      throw new Error('没有找到可预览的 Canvas 代码。请确认 Gemini Canvas 已打开，并且代码内容已经渲染出来。');
	    }

	    return bestCandidate.text;
	  }

	  const HOST_CODE_ID_ATTR = 'data-float-host-code-id';
	  const HOST_CODE_FOOTER_ATTR = 'data-float-host-code-footer';
	  const HOST_CODE_HEADER_ATTR = 'data-float-host-code-header';
	  const HOST_CODE_VARIANT_ATTR = 'data-float-host-code-variant';
  const HOST_CODE_LAYOUT_ATTR = 'data-float-host-code-layout';
  const HOST_CODE_NOWRAP_ATTR = 'data-float-host-code-nowrap';
  const HOST_CODE_CORNER_ATTR = 'data-float-gemini-corner';
  const HOST_CODE_LAYOUT_VERSION = '5';
	  const HOST_CODE_FULLSCREEN_STYLE_ID = 'float-host-code-fullscreen-style';
	  const HOST_CODE_SUPPORTED_HOSTS = [
	    'gemini.google.com',
	    'qianwen.com',
	    'tongyi.aliyun.com',
	    'chat.deepseek.com',
	    'deepseek.com',
	    'doubao.com',
	    'kimi.com',
	    'kimi.moonshot.cn'
	  ];
	  const HOST_CODE_FULLSCREEN_ICON =
	    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" ' +
	    'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
	    '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>' +
	    '</svg>';

	  function isSupportedCodeBlockPage() {
	    const hostname = window.location.hostname.toLowerCase();
	    return HOST_CODE_SUPPORTED_HOSTS.some((host) => (
	      hostname === host || hostname.endsWith(`.${host}`)
	    ));
	  }

	  function ensureHostCodeFullscreenStyle() {
	    if (document.getElementById(HOST_CODE_FULLSCREEN_STYLE_ID)) return;

	    ensureGeminiFullscreenButtonStyle();

	    const styleElement = document.createElement('style');
	    styleElement.id = HOST_CODE_FULLSCREEN_STYLE_ID;
	    styleElement.textContent = `
	      .float-host-code-fullscreen-btn {
	        display: inline-flex !important;
	        align-items: center !important;
	        justify-content: center !important;
	        gap: 5px !important;
	        box-sizing: border-box !important;
	        margin: 0 !important;
	        padding: 4px 8px !important;
	        border: 0 !important;
	        border-radius: 6px !important;
	        background: transparent !important;
	        color: inherit !important;
	        font-family: inherit !important;
	        font-size: 12px !important;
	        font-weight: 500 !important;
	        line-height: 1.3 !important;
	        letter-spacing: normal !important;
	        text-transform: none !important;
        cursor: pointer !important;
        white-space: nowrap !important;
        user-select: none !important;
        vertical-align: middle !important;
        flex: 0 0 auto !important;
        align-self: center !important;
        float: none !important;
        opacity: .75 !important;
	        transition: opacity .15s ease, background-color .15s ease !important;
	      }

	      .float-host-code-fullscreen-btn:hover,
	      .float-host-code-fullscreen-btn:focus-visible {
	        opacity: 1 !important;
	        background-color: rgba(128, 128, 128, .16) !important;
	      }

	      .float-host-code-fullscreen-btn svg {
	        flex: none !important;
	        width: 15px !important;
	        height: 15px !important;
	      }

	      .float-host-code-fullscreen-btn[data-float-gemini-status="error"] {
	        color: #b3261e !important;
	      }

      /* Gemini 全屏按钮使用独立配色，避免深色代码块的继承色让按钮不可见。 */
      .float-host-code-fullscreen-btn[data-float-code-contrast] {
        border: 1px solid #c5c7cb !important;
        border-radius: 6px !important;
        background: #e8eaed !important;
        color: #202124 !important;
        opacity: 1 !important;
        box-shadow: 0 1px 3px rgba(0, 0, 0, .16) !important;
      }

      .float-host-code-fullscreen-btn[data-float-code-contrast] > span,
      .float-host-code-fullscreen-btn[data-float-code-contrast] > svg {
        color: #202124 !important;
        opacity: 1 !important;
      }

      .float-host-code-fullscreen-btn[data-float-code-contrast]:hover {
        background: #dadce0 !important;
      }

      .float-host-code-fullscreen-btn[data-float-code-contrast]:focus-visible {
        outline: 2px solid #80868b !important;
        outline-offset: 2px !important;
      }

      /* 找不到原生工具栏时自建的一行；按钮样式与插入原生行的完全一致 */
      [${HOST_CODE_HEADER_ATTR}],
      [${HOST_CODE_FOOTER_ATTR}] {
        display: flex !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 8px !important;
        box-sizing: border-box !important;
        width: 100% !important;
        min-width: 0 !important;
        min-height: 30px !important;
        margin: 0 !important;
        float: none !important;
        clear: both !important;
        grid-column: 1 / -1 !important;
      }

      [${HOST_CODE_HEADER_ATTR}] {
        padding: 2px 8px 4px !important;
      }

      /* Gemini 的头部是「语言标签一行 + 操作图标另一行」的两行工具栏，
         把按钮插进原生容器总会被挤到上面那一行。按截图要求，不再插原生工具栏，
         改为在代码块右上角（头部栏下方、代码区右上角空白）单独浮一个按钮。
         用 0 高度的 header 当定位锚点：不占布局、不进 pre，读取代码时也不会带上「全屏」二字。 */
      [${HOST_CODE_HEADER_ATTR}][${HOST_CODE_CORNER_ATTR}] {
        position: relative !important;
        display: block !important;
        height: 0 !important;
        min-height: 0 !important;
        padding: 0 !important;
        margin: 0 !important;
        border: 0 !important;
        overflow: visible !important;
        pointer-events: none !important;
        z-index: 5 !important;
      }

      [${HOST_CODE_HEADER_ATTR}][${HOST_CODE_CORNER_ATTR}] > .float-host-code-toolbar {
        position: absolute !important;
        top: 4px !important;
        right: 10px !important;
        pointer-events: auto !important;
      }

      .float-host-code-toolbar {
        display: inline-flex !important;
        align-items: center !important;
        gap: 8px !important;
        flex-wrap: nowrap !important;
        flex: 0 0 auto !important;
      }

      /* 代码块底部单起一行，右对齐 */
      [${HOST_CODE_FOOTER_ATTR}] {
        padding: 5px 8px 6px !important;
        margin-top: 6px !important;
        border-top: 1px solid rgba(128, 128, 128, .14) !important;
      }
    `;
	    (document.head || document.documentElement).appendChild(styleElement);
	  }

	  // Monaco / CodeMirror / 可编辑区不是只读代码块，跳过，避免和 Canvas 编辑器重复注入。
	  function isCodeEditorElement(element) {
	    const editorSelector = '.monaco-editor, .cm-editor, .CodeMirror, [contenteditable="true"]';
	    if (element.matches(editorSelector)) return true;

	    const scope = element.parentElement;
	    if (!scope) return false;
	    // closest 会匹配 scope 自身；querySelector 不会，容易漏掉「编辑器 > pre」这种结构。
	    if (scope.closest(editorSelector)) return true;
	    return Boolean(scope.querySelector(editorSelector));
	  }

	  let hostCodeIdSeed = 0;

  // 每个代码块一个稳定 id：一屏多个代码块时，按钮不会串到别的代码上。
  function ensureHostCodeId(element) {
    const existing = element.getAttribute(HOST_CODE_ID_ATTR);
    if (existing) return existing;

    // 站点流式重渲染替换了整个 <pre>：若旧按钮/自建行还在、而旧 id 已无对应代码块，
    // 复用这个 id，避免再注入一整套按钮造成重复。
    const scope = element.parentElement;
    if (scope) {
      const orphanMarker = Array.from(scope.querySelectorAll(
        `[${HOST_CODE_FOOTER_ATTR}][${HOST_CODE_ID_ATTR}], ` +
        `[${HOST_CODE_HEADER_ATTR}][${HOST_CODE_ID_ATTR}], ` +
        `[${GEMINI_FULLSCREEN_BUTTON_ATTR}][${HOST_CODE_ID_ATTR}]`
      )).find((marker) => {
        const id = marker.getAttribute(HOST_CODE_ID_ATTR);
        return id && !document.querySelector(
          `pre[${HOST_CODE_ID_ATTR}="${id}"], code[${HOST_CODE_ID_ATTR}="${id}"]`
        );
      });

      if (orphanMarker) {
        const reused = orphanMarker.getAttribute(HOST_CODE_ID_ATTR);
        element.setAttribute(HOST_CODE_ID_ATTR, reused);
        return reused;
      }
    }

    hostCodeIdSeed += 1;
    const id = `float-host-code-${hostCodeIdSeed}`;
    element.setAttribute(HOST_CODE_ID_ATTR, id);
    return id;
  }

	  function findHostCodeContainer(element) {
	    let current = element.parentElement;
	    let depth = 0;

	    while (current && current !== document.body && current !== document.documentElement && depth < 5) {
	      const identity = `${current.tagName} ${current.className || ''} ${current.getAttribute('data-test-id') || ''}`;
	      if (/code[-_ ]?block|codeblock|code[-_ ]?container|code[-_ ]?snippet/i.test(identity)) return current;
	      if (current.querySelectorAll('pre, code').length > 2) break;
	      if (current.querySelector('button, [role="button"]')) return current;
	      current = current.parentElement;
	      depth += 1;
	    }

	    return element.parentElement;
	  }

	  // 千问把行号渲染成真实文本节点（截图里的 1~13），textContent 会把行号一起带进 postMessage，
	  // 导致 <!DOCTYPE html> 前面多出数字、浏览器进入 quirks 模式，预览样式和手动复制代码时不一致。
	  // 这里只对千问做清洗，其余站点沿用原来的 textContent 提取逻辑。
	  const QIANWEN_HOSTS = ['qianwen.com', 'tongyi.aliyun.com'];

	  function isQianwenCodeBlockPage() {
	    const hostname = window.location.hostname.toLowerCase();
	    return QIANWEN_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
	  }

	  function isSequentialNumbers(numbers) {
	    return numbers.length >= 3 && numbers.every((number, index) => (
	      index === 0 || number === numbers[index - 1] + 1
	    ));
	  }

	  // 文本兜底：兼容「行号单独成列」与「行号贴在每行开头」两种 DOM 输出形态。
	  function stripQianwenLineNumbers(text) {
	    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');

	    let leading = 0;
	    while (leading < lines.length && /^[ \t\u00a0]*\d{1,4}[ \t\u00a0]*$/.test(lines[leading])) {
	      leading += 1;
	    }
	    if (isSequentialNumbers(lines.slice(0, leading).map((line) => Number(line.trim())))) {
	      return lines.slice(leading).join('\n').replace(/^\n+/, '');
	    }

	    if (lines.length >= 3) {
	      const parsed = lines.map((line) => {
	        const match = line.match(/^[ \t\u00a0]*(\d{1,4})(?:[ \t\u00a0]*\|[ \t\u00a0]*|[ \t\u00a0]+)?([\s\S]*)$/);
	        return match ? { number: Number(match[1]), rest: match[2] } : null;
	      });
	      const hits = parsed.filter(Boolean);

	      // 必须覆盖多数行且编号连续，避免误删以数字开头的代码（如 `1px solid`）。
	      if (hits.length >= 3 && hits.length / lines.length >= 0.6 &&
	          isSequentialNumbers(hits.map((hit) => hit.number))) {
	        return lines.map((line, index) => (parsed[index] ? parsed[index].rest : line)).join('\n');
	      }
	    }

	    return lines.join('\n');
	  }

	  // DOM 层面精确剔除行号节点：只有「内容是纯数字」且「类名/属性表明是行号」才删，
	  // 避免误删 data-line-number 标记下真正的代码行。
	  function isQianwenLineNumberNode(node) {
	    if (!/^\s*\d{1,4}\s*$/.test(node.textContent || '')) return false;
	    if (node.children.length) return false;

	    const identity = [
	      node.tagName,
	      String(node.className || ''),
	      Array.from(node.attributes || []).map((attr) => attr.name).join(' ')
	    ].join(' ');

	    return /line[-_ ]?(number|no|index)|lineno|linenums|gutter|hljs-ln|data-line/i.test(identity) ||
	      node.getAttribute('aria-hidden') === 'true' ||
	      node.getAttribute('data-line-number') !== null;
	  }

	  function readQianwenCode(element, preserveWhitespace) {
	    const clone = element.cloneNode(true);
	    Array.from(clone.querySelectorAll('span, div, td, i, b, em, small')).forEach((node) => {
	      if (isQianwenLineNumberNode(node)) node.remove();
	    });
	    return preserveWhitespace ? clone.textContent : stripQianwenLineNumbers(clone.textContent);
	  }

	  // 豆包把行号渲染成真实 DOM 节点，且往往没有 line-number 类名。
  // 仅当「纯数字 + 位于行容器首位」时才判定为行号，避免删掉代码里合法的数字行。
  const DOUBAO_HOSTS = ['doubao.com'];

  function isDoubaoCodeBlockPage() {
    const hostname = window.location.hostname.toLowerCase();
    return DOUBAO_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  }

  function isDoubaoLineNumberNode(node) {
    if (!node || node.nodeType !== 1 || node.children.length) return false;
    if (!/^\s*\d{1,4}\s*$/.test(node.textContent || '')) return false;
    if (isQianwenLineNumberNode(node)) return true;

    const parent = node.parentElement;
    if (!parent || !/line|row|gutter/i.test(String(parent.className || ''))) return false;
    const siblings = Array.from(parent.childNodes);
    const before = siblings.slice(0, siblings.indexOf(node));
    return before.every((item) => item.nodeType === 3 && !item.nodeValue.trim());
  }

  // textContent 会丢掉 div / br / 按行渲染容器带来的换行：豆包的代码块常把每一行
  // 拆成一个 <div class="line">，直接用 textContent 会把整段代码拼成一行，
  // postMessage 里的内容因此「缺行 / 挤成一行」，预览样式自然与手动复制时不同。
  function collectHostCodeText(root, isLineNumberNode, preserveWhitespace) {
    let out = '';
    let endsWithBlockBreak = false;
    const blockTags = new Set(['DIV', 'P', 'LI', 'TR', 'SECTION']);

    function walk(node) {
      if (node.nodeType === 3) {
        out += node.nodeValue;
        if (node.nodeValue) endsWithBlockBreak = false;
        return;
      }
      if (node.nodeType !== 1) return;

      const element = node;
      if (element.tagName === 'BR') {
        out += '\n';
        endsWithBlockBreak = false;
        return;
      }
      if (isLineNumberNode(element)) return;

      let isBlock = blockTags.has(element.tagName);
      if (!isBlock && element !== root && /line|row/i.test(String(element.className || ''))) {
        let display = '';
        try { display = window.getComputedStyle(element).display || ''; } catch (error) { /* 忽略 */ }
        isBlock = /^(block|flex|grid|list-item|table-row|flow-root)$/.test(display);
      }

      if (isBlock && out && !out.endsWith('\n')) {
        out += '\n';
        endsWithBlockBreak = true;
      }
      const lineStart = out.length;
      Array.from(element.childNodes).forEach(walk);
      if (isBlock && (!out.endsWith('\n') || (preserveWhitespace && element !== root && out.length === lineStart))) {
        out += '\n';
        endsWithBlockBreak = true;
      }
    }

    walk(root);
    if (preserveWhitespace) return endsWithBlockBreak ? out.slice(0, -1) : out;
    return out.replace(/\n{3,}/g, '\n\n');
  }

  function readDoubaoCode(element, preserveWhitespace) {
    if (!element) return '';

    // 一个 <pre> 里可能有多个并列 <code>（每行一个），只取第一个就会丢掉后面的代码。
    const codes = element.tagName === 'CODE'
      ? [element]
      : Array.from(element.querySelectorAll('code')).filter((item) => !item.querySelector('code'));

    if (codes.length > 1) {
      const text = codes.map((code) => collectHostCodeText(code, isDoubaoLineNumberNode, preserveWhitespace)).join('\n');
      return preserveWhitespace ? text : text.replace(/\n{3,}/g, '\n\n');
    }

    const structured = collectHostCodeText(element, isDoubaoLineNumberNode, preserveWhitespace);
    if (preserveWhitespace) return structured;
    const plain = stripQianwenLineNumbers(element.textContent || '');

    // 行号被剔除后 structured 会略短；若短得离谱说明结构化提取漏了内容，退回纯文本。
    return structured.length >= plain.length * 0.6 ? structured : plain;
  }

  function readHostCode(element, { preserveWhitespace = false } = {}) {
    if (!element) return '';
    if (isDoubaoCodeBlockPage()) {
      const text = readDoubaoCode(element, preserveWhitespace);
      return preserveWhitespace ? text : normalizeExtractedGeminiCode(stripQianwenLineNumbers(text));
    }
    const codeElement = element.querySelector('code');
    const target = codeElement || element;
    const raw = isQianwenCodeBlockPage() ? readQianwenCode(target, preserveWhitespace) : target.textContent;
    return preserveWhitespace ? raw : normalizeExtractedGeminiCode(raw);
  }

	  // 主流 markdown 渲染器用 <pre><code>；少数站点只有独立的多行 <code>。
	  function findHostCodeBlocks() {
	    if (!isSupportedCodeBlockPage()) return [];

	    const pres = Array.from(document.querySelectorAll('pre'))
	      .filter((element) => element instanceof HTMLElement);
	    const standaloneCodes = Array.from(document.querySelectorAll('code'))
	      .filter((element) => element instanceof HTMLElement)
	      .filter((element) => !element.closest('pre'))
	      .filter((element) => readHostCode(element).includes('\n'));

	    return pres.concat(standaloneCodes)
	      .filter(isVisiblePageElement)
	      .filter((element) => !isCodeEditorElement(element))
	      .filter((element) => readHostCode(element).length >= 8)
	      .map((element) => ({
	        element,
	        codeId: ensureHostCodeId(element),
	        container: findHostCodeContainer(element)
	      }));
	  }

  // 收集代码块正上方各层祖先里的原生按钮（带几何信息），供通用 / Gemini 两套定位策略共用。
  function collectHostCodeToolbarButtonEntries(element, container) {
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return [];

    const scopes = [];
    let current = element.parentElement;
    for (let depth = 0; current && depth < 6 &&
         current !== document.body && current !== document.documentElement; depth += 1) {
      if (!scopes.includes(current)) scopes.push(current);
      current = current.parentElement;
    }
    if (container && !scopes.includes(container)) scopes.push(container);

    const seen = new Set();
    const buttons = [];
    scopes.forEach((scope) => {
      Array.from(scope.querySelectorAll('button, [role="button"]'))
        .filter((item) => item instanceof HTMLElement)
        .filter((item) => !item.hasAttribute(GEMINI_FULLSCREEN_BUTTON_ATTR))
        .filter((item) => !item.closest(`[${HOST_CODE_HEADER_ATTR}], [${HOST_CODE_FOOTER_ATTR}]`))
        .filter(isVisiblePageElement)
        .forEach((item) => {
          if (seen.has(item)) return;
          const itemRect = item.getBoundingClientRect();
          // 严格限定在代码块正上方，避免抓到相邻代码块或页面其它 UI 的按钮。
          if (itemRect.bottom > rect.top + 12) return;
          if (itemRect.top < rect.top - 110) return;
          if (itemRect.right < rect.left - 24 || itemRect.left > rect.right + 24) return;
          seen.add(item);
          buttons.push({ item, rect: itemRect });
        });
    });

    return buttons;
  }

  function groupHostCodeButtonsByRow(buttons) {
    const rows = [];
    buttons.slice().sort((a, b) => a.rect.top - b.rect.top).forEach((entry) => {
      const row = rows.find((candidate) => Math.abs(candidate.top - entry.rect.top) <= 10);
      if (row) row.entries.push(entry);
      else rows.push({ top: entry.rect.top, entries: [entry] });
    });
    return rows;
  }

  // 顶部「全屏」必须紧挨在站点自带工具栏第一个按钮的左边，且同一行。
  // 从代码块向上收集若干层祖先，按几何位置挑出「正上方那一行的按钮组」，
  // 再插到这一组最前面；插到末尾会被 flex 挤到下一行，或跑到最右边。
  function getHostCodeHeaderInsertionPoint(container, element) {
    const buttons = collectHostCodeToolbarButtonEntries(element, container);
    if (!buttons.length) return null;

	    // 按钮最多的一行是真正的工具栏行；并列时取离代码块最近的一行。
	    const rows = groupHostCodeButtonsByRow(buttons);
	    rows.sort((a, b) => (b.entries.length - a.entries.length) || (b.top - a.top));

    const row = rows[0];
    // 按从左到右排序，取这一行最左边的原生按钮作为锚点。
    row.entries.sort((a, b) => a.rect.left - b.rect.left);
    const first = row.entries[0].item;
    if (!first.parentElement) return null;

    // 只在同一父容器里插入，避免跨层级把按钮塞进 space-between / flex-wrap 的外层容器。
    // 若这一行的按钮分属多个父容器，取「包含最多按钮」的那个父容器作为插入目标。
    const parents = new Map();
    row.entries.forEach((entry) => {
      const parent = entry.item.parentElement;
      if (!parent) return;
      if (!parents.has(parent)) parents.set(parent, []);
      parents.get(parent).push(entry);
    });
    if (!parents.size) return null;

    let bestParent = first.parentElement;
    let bestCount = 0;
    parents.forEach((entries, parent) => {
      if (entries.length > bestCount) {
        bestCount = entries.length;
        bestParent = parent;
      }
    });
    const leftMostInBest = parents.get(bestParent)
      .slice()
      .sort((a, b) => a.rect.left - b.rect.left)[0].item;

    return { parent: bestParent, before: leftMostInBest };
  }

  // Gemini 的头部是「语言标签一行 + 操作图标另一行」的两行工具栏。
  // 试过按几何挑「离代码块最近的一行」插到图标左边，站点重排后仍会跑到 HTML 右侧。
  // 按截图要求改为：不再插进原生工具栏，在代码块右上角（头部栏下方、代码区右上空白）
  // 单独浮一个按钮。0 高度的 header 只作定位锚点，不占布局、不进 pre，
  // 因此读取代码时不会把「全屏」二字混进 postMessage。仅 Gemini 使用。
  function ensureGeminiCornerHeader(element, codeId) {
    let header = findHostCodeRow(HOST_CODE_HEADER_ATTR, codeId);
    if (!header) {
      header = document.createElement('div');
      header.setAttribute(HOST_CODE_HEADER_ATTR, 'true');
      header.setAttribute(HOST_CODE_ID_ATTR, codeId);
      element.insertAdjacentElement('beforebegin', header);
    } else if (header.nextElementSibling !== element) {
      // 站点流式重渲染换了 <pre>：把锚点挪回这个代码块正上方。
      element.insertAdjacentElement('beforebegin', header);
    }
    header.setAttribute(HOST_CODE_CORNER_ATTR, 'true');
    return header;
  }

  // 站点工具栏多为 flex + space-between，新增一个子项后可能被挤到下一行。
  // 只给「真正插入按钮的那一个父容器」加 nowrap，不动页面其它布局。
  function keepHostCodeToolbarOnOneLine(parent) {
    if (!parent || parent.hasAttribute(HOST_CODE_NOWRAP_ATTR)) return;
    let display = '';
    try { display = window.getComputedStyle(parent).display || ''; } catch (error) { return; }
    if (!/flex|grid/.test(display)) return;
    parent.setAttribute(HOST_CODE_NOWRAP_ATTR, 'true');
    parent.style.setProperty('flex-wrap', 'nowrap', 'important');
  }

  const hostCodeElementCache = new Map();

  // 流式回答会重渲染 <pre> 节点，抹掉我们打的 data-float-host-code-id。
  // 只靠 id 查元素会返回 null，进而把空内容送进 postMessage，预览看起来「丢了代码」。
  function findNearestHostCodeElement(button) {
    const buttonTop = button.getBoundingClientRect().top;
    let scope = button.parentElement;

    for (let depth = 0; scope && depth < 8; depth += 1, scope = scope.parentElement) {
      const pres = Array.from(scope.querySelectorAll('pre'))
        .filter((item) => item instanceof HTMLElement)
        .filter((item) => !isCodeEditorElement(item))
        .filter(isVisiblePageElement);
      const codes = Array.from(scope.querySelectorAll('code'))
        .filter((item) => item instanceof HTMLElement)
        .filter((item) => !item.closest('pre'))
        .filter((item) => !isCodeEditorElement(item))
        .filter(isVisiblePageElement);
      const candidates = pres.concat(codes);
      if (!candidates.length) continue;

      candidates.sort((left, right) => (
        Math.abs(left.getBoundingClientRect().top - buttonTop) -
        Math.abs(right.getBoundingClientRect().top - buttonTop)
      ));
      return candidates[0];
    }

    return null;
  }

  function getHostCodeElement(button) {
    const id = button.getAttribute(HOST_CODE_ID_ATTR);
    const tagged = id
      ? document.querySelector(`pre[${HOST_CODE_ID_ATTR}="${id}"], code[${HOST_CODE_ID_ATTR}="${id}"]`)
      : null;
    if (tagged) return tagged;

    const nearest = findNearestHostCodeElement(button);
    if (nearest) return nearest;

    return (id && hostCodeElementCache.get(id)) || null;
  }

	  // 自建行按 codeId 全局查找：站点重排 DOM 后也不会重复创建。
	  function findHostCodeRow(attr, codeId) {
	    return document.querySelector(`[${attr}][${HOST_CODE_ID_ATTR}="${codeId}"]`);
	  }

	  function ensureHostCodeHeader(element, codeId) {
	    let header = findHostCodeRow(HOST_CODE_HEADER_ATTR, codeId);
	    if (!header) {
	      header = document.createElement('div');
	      header.setAttribute(HOST_CODE_HEADER_ATTR, 'true');
	      header.setAttribute(HOST_CODE_ID_ATTR, codeId);
	      element.insertAdjacentElement('beforebegin', header);
	    }
	    return header;
	  }

	  // 代码块底部单独起一行，右对齐；width:100% 保证在 flex/grid 容器里都占满一行。
	  function ensureHostCodeFooter(element, codeId) {
	    let footer = findHostCodeRow(HOST_CODE_FOOTER_ATTR, codeId);
	    if (!footer) {
	      footer = document.createElement('div');
	      footer.setAttribute(HOST_CODE_FOOTER_ATTR, 'true');
	      footer.setAttribute(HOST_CODE_ID_ATTR, codeId);
	      element.insertAdjacentElement('afterend', footer);
	    }
	    return footer;
	  }

  const collapsedHostCodeIds = new Set();
  const hostCodeOriginalStyles = new WeakMap();
  const collapseStyleProperties = ['max-height', 'height', 'min-height', 'overflow-y', 'box-sizing'];

  function applyHostCodeCollapse(element, collapsed) {
    if (!element) return;
    if (collapsed) {
      if (!hostCodeOriginalStyles.has(element)) {
        hostCodeOriginalStyles.set(element, collapseStyleProperties.map((name) => (
          [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]
        )));
      }
      const text = element.querySelector('code') || element;
      const computed = window.getComputedStyle(text);
      const lineHeight = parseFloat(computed.lineHeight) || (parseFloat(computed.fontSize) || 14) * 1.2;
      // 包含 padding 的总高度也不超过十行，不改代码内容或横向滚动。
      element.style.setProperty('box-sizing', 'border-box', 'important');
      element.style.setProperty('max-height', `${lineHeight * 10}px`, 'important');
      element.style.setProperty('height', 'auto', 'important');
      element.style.setProperty('min-height', '0', 'important');
      element.style.setProperty('overflow-y', 'hidden', 'important');
    } else {
      const original = hostCodeOriginalStyles.get(element);
      if (!original) return;
      original.forEach(([name, value, priority]) => {
        if (value) element.style.setProperty(name, value, priority);
        else element.style.removeProperty(name);
      });
      hostCodeOriginalStyles.delete(element);
    }
  }

  function findHostReplyRoot(element) {
    // 优先使用各站点的回复正文边界，避免把整个会话或代码块当作回复。
    const selectors = [
      'model-response', '[data-message-author-role="assistant"]',
      '[data-testid="assistant-message"]', '[data-role="assistant"]',
      '.segment-assistant', '.ds-markdown', '.markdown-body', '.markdown',
      '[class*="message-content"]', '[class*="messageContent"]', 'article'
    ];
    for (const selector of selectors) {
      const reply = element.closest(selector);
      if (reply && reply !== element && !reply.closest('pre')) return reply;
    }
    return findHostCodeContainer(element) || element;
  }

  let cancelHostReplyScroll = null;

  function scrollHostReplyToCenter(element, edge = 'top') {
    if (cancelHostReplyScroll) cancelHostReplyScroll();
    const reply = findHostReplyRoot(element);
    let scroller = reply.parentElement;
    while (scroller && scroller !== document.documentElement && scroller !== document.body) {
      const style = window.getComputedStyle(scroller);
      if (/(auto|scroll|overlay)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight) break;
      scroller = scroller.parentElement;
    }
    if (!scroller || scroller === document.body || scroller === document.documentElement) {
      scroller = document.scrollingElement || document.documentElement;
    }
    const root = scroller === document.scrollingElement || scroller === document.documentElement;
    const rect = root ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const viewportCenter = (Math.max(0, rect.top) + Math.min(window.innerHeight, rect.bottom)) / 2;
    const start = scroller.scrollTop;
    const target = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight,
      start + reply.getBoundingClientRect()[edge] - viewportCenter));
    const oldBehavior = [scroller.style.getPropertyValue('scroll-behavior'), scroller.style.getPropertyPriority('scroll-behavior')];
    const oldAnchor = [scroller.style.getPropertyValue('overflow-anchor'), scroller.style.getPropertyPriority('overflow-anchor')];
    scroller.style.setProperty('scroll-behavior', 'auto', 'important');
    scroller.style.setProperty('overflow-anchor', 'none', 'important');
    let frameId = 0;
    const cleanup = () => {
      window.cancelAnimationFrame(frameId);
      for (const [name, saved] of [['scroll-behavior', oldBehavior], ['overflow-anchor', oldAnchor]]) {
        if (saved[0]) scroller.style.setProperty(name, saved[0], saved[1]);
        else scroller.style.removeProperty(name);
      }
      window.removeEventListener('wheel', cleanup, true);
      window.removeEventListener('touchstart', cleanup, true);
      if (cancelHostReplyScroll === cleanup) cancelHostReplyScroll = null;
    };
    cancelHostReplyScroll = cleanup;
    window.addEventListener('wheel', cleanup, { capture: true, passive: true });
    window.addEventListener('touchstart', cleanup, { capture: true, passive: true });
    const started = performance.now();
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600;
    function step(now) {
      const progress = duration ? Math.min(1, (now - started) / duration) : 1;
      scroller.scrollTop = start + (target - start) * (1 - Math.pow(1 - progress, 3));
      if (progress < 1) frameId = window.requestAnimationFrame(step);
      else cleanup();
    }
    frameId = window.requestAnimationFrame(step);
  }

  async function copyHostCode(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const focused = document.activeElement;
    const input = document.createElement('textarea');
    input.value = text;
    input.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(input);
    try {
      input.select();
      if (!document.execCommand('copy')) throw new Error('剪贴板写入失败');
    } finally {
      input.remove();
      if (focused && focused.focus) focused.focus({ preventScroll: true });
    }
  }

  function syncHostCodeCollapseButtons(codeId) {
    const collapsed = collapsedHostCodeIds.has(codeId);
    document.querySelectorAll(`[data-float-code-action="collapse"][${HOST_CODE_ID_ATTR}="${codeId}"]`).forEach((button) => {
      const label = collapsed ? '展开' : '折叠';
      if (button.textContent !== label) button.textContent = label;
      button.setAttribute('aria-expanded', String(!collapsed));
    });
  }

  let pendingCodeReplacement = null;
  let codeEditorMotionTimer = null;

  function openCodeInEditor(code) {
    editor.value = code;
    recordEditorContent(editor.value);
    const { width, height } = memoViewport();
    window.clearTimeout(codeEditorMotionTimer);
    // 覆盖拖动回弹的行内过渡，并先提交当前位置，让新位置从当前画面渐进过渡。
    wrapper.style.transition = '';
    wrapper.classList.add('opening-code-editor');
    const ballWidth = wrapper.offsetWidth;
    state.x = Math.max(0, width * 0.9 - ballWidth);
    state.y = height * 0.1;
    showPanel();
    codeEditorMotionTimer = window.setTimeout(() => {
      wrapper.classList.remove('opening-code-editor');
    }, 150);
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
  }

  function editHostCode(element) {
    const code = readHostCode(element, { preserveWhitespace: true });
    if (!code || replaceCodeDialog.open) return;
    if (editor.value.length === 0) {
      openCodeInEditor(code);
      return;
    }
    pendingCodeReplacement = code;
    replaceCodeDialog.showModal();
  }

  shadow.getElementById('replace-code-cancel').addEventListener('click', () => {
    pendingCodeReplacement = null;
    replaceCodeDialog.close();
  });
  replaceCodeDialog.addEventListener('cancel', () => {
    pendingCodeReplacement = null;
  });
  shadow.getElementById('replace-code-confirm').addEventListener('click', () => {
    const code = pendingCodeReplacement;
    pendingCodeReplacement = null;
    replaceCodeDialog.close();
    if (code !== null) openCodeInEditor(code);
  });

  function ensureHostCodeActions(element, codeId, footer, variant) {
    const longCode = readHostCode(element).split('\n').length > 15;
    if (!longCode && collapsedHostCodeIds.delete(codeId)) applyHostCodeCollapse(element, false);
    const actions = variant === 'top'
      ? [['collapse', '折叠'], ['scroll-down', '向下滚动'], ['edit', '编辑']]
      : [['collapse', '折叠'], ['scroll-up', '向上滚动'], ['edit', '编辑'], ['copy', '复制']];
    for (const [action, label] of actions) {
      let button = footer.querySelector(`[data-float-code-action="${action}"]`);
      if (!longCode && (action === 'collapse' || action.startsWith('scroll-'))) {
        if (button) button.remove();
        continue;
      }
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'float-host-code-fullscreen-btn';
        button.setAttribute('data-float-code-action', action);
        button.setAttribute(HOST_CODE_ID_ATTR, codeId);
        if (isGeminiPage()) button.setAttribute('data-float-code-contrast', 'true');
        button.textContent = label;
        let copyTimer = null;
        let copySequence = 0;
        button.addEventListener('click', async (event) => {
          event.preventDefault();
          event.stopImmediatePropagation();
          const code = getHostCodeElement(button);
          if (!code) return;
          if (action === 'copy') {
            const sequence = ++copySequence;
            window.clearTimeout(copyTimer);
            try {
              await copyHostCode(readHostCode(code));
              if (sequence !== copySequence) return;
              button.textContent = '已复制';
            } catch (error) {
              if (sequence !== copySequence) return;
              button.textContent = '复制失败';
            }
            copyTimer = window.setTimeout(() => { button.textContent = '复制'; }, 1000);
          } else if (action === 'edit') {
            editHostCode(code);
          } else if (action === 'scroll-up' || action === 'scroll-down') {
            scrollHostReplyToCenter(code, action === 'scroll-down' ? 'bottom' : 'top');
          } else {
            const collapsed = !collapsedHostCodeIds.has(codeId);
            if (collapsed) collapsedHostCodeIds.add(codeId);
            else collapsedHostCodeIds.delete(codeId);
            applyHostCodeCollapse(code, collapsed);
            syncHostCodeCollapseButtons(codeId);
          }
        }, true);
        footer.insertBefore(button, footer.querySelector(`[${HOST_CODE_VARIANT_ATTR}="${variant}"]`));
      }
      if (action === 'collapse') {
        const collapsed = collapsedHostCodeIds.has(codeId);
        if (collapsed && !hostCodeOriginalStyles.has(element)) applyHostCodeCollapse(element, true);
        const label = collapsed ? '展开' : '折叠';
        if (button.textContent !== label) button.textContent = label;
        button.setAttribute('aria-expanded', String(!collapsed));
      }
    }
    let before = footer.querySelector(`[${HOST_CODE_VARIANT_ATTR}="${variant}"]`);
    for (const [action] of actions.slice().reverse()) {
      const button = footer.querySelector(`[data-float-code-action="${action}"]`);
      if (!button) continue;
      if (button.nextElementSibling !== before) footer.insertBefore(button, before);
      before = button;
    }
  }

  function ensureHostCodeTopActions(element, codeId) {
    const topButton = getHostCodeButtons(codeId).find((button) => button.getAttribute(HOST_CODE_VARIANT_ATTR) === 'top');
    if (!topButton) return;
    let toolbar = topButton.parentElement;
    if (!toolbar.classList.contains('float-host-code-toolbar')) {
      toolbar = document.createElement('span');
      toolbar.className = 'float-host-code-toolbar';
      topButton.before(toolbar);
      toolbar.appendChild(topButton);
    }
    ensureHostCodeActions(element, codeId, toolbar, 'top');
  }


	  function createHostCodeFullscreenButton(codeId, variant) {
	    const button = document.createElement('button');
	    button.type = 'button';
	    button.className = 'float-host-code-fullscreen-btn';
    button.setAttribute(GEMINI_FULLSCREEN_BUTTON_ATTR, 'true');
    button.setAttribute(HOST_CODE_VARIANT_ATTR, variant);
    button.setAttribute(HOST_CODE_ID_ATTR, codeId);
    button.setAttribute(HOST_CODE_LAYOUT_ATTR, HOST_CODE_LAYOUT_VERSION);
    if (isGeminiPage()) button.setAttribute('data-float-code-contrast', 'true');
	    button.innerHTML = `${HOST_CODE_FULLSCREEN_ICON}<span>全屏</span>`;
	    button.setAttribute('aria-label', '全屏');
	    button.setAttribute('title', '在 preview.html 中全屏预览这段代码');

	    ['pointerdown', 'mousedown', 'mouseup', 'dblclick', 'contextmenu'].forEach((eventName) => {
	      button.addEventListener(eventName, (event) => {
	        event.stopPropagation();
	      }, true);
	    });

	    const runPreview = () => {
	      runCodeFullscreenPreview(
	        button,
	        () => readHostCode(getHostCodeElement(button)),
	        '没有读取到代码内容，请等代码生成完成后再试。'
	      );
	    };

	    button.addEventListener('click', (event) => {
	      event.preventDefault();
	      event.stopImmediatePropagation();
	      runPreview();
	    }, true);

	    button.addEventListener('keydown', (event) => {
	      if (event.key !== 'Enter' && event.key !== ' ') {
	        event.stopPropagation();
	        return;
	      }

	      event.preventDefault();
	      event.stopImmediatePropagation();
	      runPreview();
	    }, true);

	    return button;
	  }

	  let hostCodeLegacyCleaned = false;

	  // 旧版把按钮放在自建行里；升级后要清掉残留，否则 hasTop/hasBottom 会跳过重新定位。
	  function cleanupLegacyHostCodeButtons() {
	    if (hostCodeLegacyCleaned) return;
	    hostCodeLegacyCleaned = true;

	    Array.from(document.querySelectorAll(
	      `[${GEMINI_FULLSCREEN_BUTTON_ATTR}][${HOST_CODE_VARIANT_ATTR}]`
	    )).filter((button) => button.getAttribute(HOST_CODE_LAYOUT_ATTR) !== HOST_CODE_LAYOUT_VERSION)
	      .forEach((button) => {
	        const row = button.closest(`[${HOST_CODE_HEADER_ATTR}], [${HOST_CODE_FOOTER_ATTR}]`);
	        button.remove();
        if (row && !row.querySelector(`[${GEMINI_FULLSCREEN_BUTTON_ATTR}]`)) row.remove();
      });

    // 旧版曾给 Gemini 原生工具栏加过 nowrap；现在按钮不再插进去，顺手撤销这个副作用。
    if (isGeminiPage()) {
      Array.from(document.querySelectorAll(`[${HOST_CODE_NOWRAP_ATTR}]`)).forEach((parent) => {
        parent.style.removeProperty('flex-wrap');
        parent.style.removeProperty('white-space');
        parent.removeAttribute(HOST_CODE_NOWRAP_ATTR);
      });
    }
  }

	  function getHostCodeButtons(codeId) {
	    return Array.from(document.querySelectorAll(
	      `[${GEMINI_FULLSCREEN_BUTTON_ATTR}][${HOST_CODE_VARIANT_ATTR}][${HOST_CODE_ID_ATTR}="${codeId}"]`
	    )).filter((button) => button.getAttribute(HOST_CODE_LAYOUT_ATTR) === HOST_CODE_LAYOUT_VERSION);
	  }

	  function injectHostCodeFullscreenButtons() {
	    if (!isSupportedCodeBlockPage()) return;
	    cleanupLegacyHostCodeButtons();

    findHostCodeBlocks().forEach(({ element, codeId, container }) => {
      hostCodeElementCache.set(codeId, element);
      ensureHostCodeFullscreenStyle();
      ensureHostCodeActions(element, codeId, ensureHostCodeFooter(element, codeId), 'bottom');
      ensureHostCodeTopActions(element, codeId);
      const existingButtons = getHostCodeButtons(codeId);
	      const hasTop = existingButtons.some((button) => button.getAttribute(HOST_CODE_VARIANT_ATTR) === 'top');
	      const hasBottom = existingButtons.some((button) => button.getAttribute(HOST_CODE_VARIANT_ATTR) === 'bottom');
	      if (hasTop && hasBottom) return;

	      ensureHostCodeFullscreenStyle();

      if (!hasTop) {
        const gemini = isGeminiPage();
        const insertionPoint = container && !gemini
          ? getHostCodeHeaderInsertionPoint(container, element)
          : null;
        const topButton = createHostCodeFullscreenButton(codeId, 'top');

        if (gemini) {
          // 不再插原生工具栏：固定在代码块右上角，位置不受站点两行工具栏 / 重排影响。
          ensureGeminiCornerHeader(element, codeId).appendChild(topButton);
        } else if (insertionPoint && insertionPoint.parent) {
          // before 为 null 时等价于 appendChild；落在原生工具栏父容器里即与原有按钮同一行。
          insertionPoint.parent.insertBefore(topButton, insertionPoint.before);
          keepHostCodeToolbarOnOneLine(insertionPoint.parent);
        } else {
          ensureHostCodeHeader(element, codeId).appendChild(topButton);
        }
      }

	      if (!hasBottom) {
	        ensureHostCodeFooter(element, codeId).appendChild(createHostCodeFullscreenButton(codeId, 'bottom'));
	      }
      ensureHostCodeTopActions(element, codeId);
	    });
	  }

	  function getCodeFullscreenButtonGroup(button) {
	    const id = button.getAttribute(HOST_CODE_ID_ATTR);
	    if (!id) return [button];
	    const siblings = getHostCodeButtons(id);
	    return siblings.length ? siblings : [button];
	  }

	  // Canvas 与各站点回答内代码块共用同一条预览链路：读取代码 → 打开 preview.html → 渲染。
  // 明确不写回便签编辑器，避免覆盖用户已经输入的内容。
	  async function runCodeFullscreenPreview(button, readCode, emptyMessage) {
	    const buttons = getCodeFullscreenButtonGroup(button);
	    let previewWindow = null;

	    try {
	      buttons.forEach((item) => setGeminiFullscreenButtonLabel(item, '读取中'));
	      previewWindow = openPreviewPlaceholderWindow();
	      const code = normalizeExtractedGeminiCode(await readCode());

	      if (!code) throw new Error(emptyMessage || '没有找到可预览的代码。');

      // 只把代码送进预览窗口，不写回便签编辑器，避免覆盖用户已经输入的内容。
      renderPreviewIntoWindow(code, previewWindow);
      buttons.forEach((item) => flashGeminiFullscreenButtonLabel(item, '已打开'));
      console.info('[Float] 已读取页面代码并打开全屏预览（未改动便签内容）。');
	    } catch (error) {
	      const message = error && error.message ? error.message : '读取页面代码失败。';
	      console.warn(`[Float] ${message}`);
	      renderPreviewErrorIntoWindow(previewWindow, '预览失败', message);
	      buttons.forEach((item) => flashGeminiFullscreenButtonLabel(item, '读取失败', 'error'));
	    }
	  }

	  function previewGeminiCanvasCode(button) {
	    return runCodeFullscreenPreview(
	      button,
	      () => readGeminiCanvasCode(button),
	      '没有找到可预览的 Canvas 代码。请确认 Gemini Canvas 已打开，并且代码内容已经渲染出来。'
	    );
	  }

	  function initHostCodeFullscreenInjection() {
	    if (!isSupportedCodeBlockPage()) return;

	    let scheduled = false;
	    const scheduleInjection = () => {
	      if (scheduled) return;
	      scheduled = true;
	      requestAnimationFrame(() => {
	        scheduled = false;
	        injectGeminiCanvasFullscreenButton();
	        injectHostCodeFullscreenButtons();
	      });
	    };

	    scheduleInjection();

	    const observer = new MutationObserver(scheduleInjection);
	    observer.observe(document.documentElement, {
	      childList: true,
	      subtree: true,
          characterData: true
	    });

	    window.addEventListener('pagehide', () => {
	      observer.disconnect();
	    }, { once: true });
	  }

	  initHostCodeFullscreenInjection();

	  downloadCancel.addEventListener('click', () => {
	    hideDownloadDialog();
	    editor.focus();
	  });

	  downloadConfirm.addEventListener('click', downloadCurrentContent);

	  downloadDialog.addEventListener('mousedown', (e) => {
	    if (e.target === downloadDialog) {
	      hideDownloadDialog();
	      editor.focus();
	    }
	  });

	  downloadNameInput.addEventListener('keydown', (e) => {
	    if (e.key === 'Enter') {
	      e.preventDefault();
	      downloadCurrentContent();
	    }

	    if (e.key === 'Escape') {
	      e.preventDefault();
	      hideDownloadDialog();
	      editor.focus();
	    }
	  });

  // 工具函数
  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }
})();
