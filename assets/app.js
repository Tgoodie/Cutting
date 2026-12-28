/*!
 * 图片分割 · 应用逻辑
 * 本地图片切割工具：宫格 / 长图 / 自由切线 / 预览 / 单张下载 / ZIP 打包
 */
(function () {
  'use strict';

  const Core = window.SplitCore;
  if (!Core) {
    console.error('图片分割核心脚本未加载');
    return;
  }

  const $ = function (id) { return document.getElementById(id); };
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const MAX_GRID = 12;
  const MAX_FREE_LINES = 12;
  const MAX_LONG_SEGMENTS = 30;
  const MAX_HANDLES = 36;
  const MAX_EXPORT_EDGE = 1600;
  const THUMB_MAX = 420;
  const NATIVE_CHUNK_BYTES = 96 * 1024;
  const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
  const FORMAT_LABEL = { png: 'PNG', jpeg: 'JPG', webp: 'WebP' };
  const DEFAULT_STATUS = '图片只在本地处理，不会上传';

  const dom = {
    tabs: $('tabs'),
    tabGrid: $('tab-grid'),
    tabLong: $('tab-long'),
    tabFree: $('tab-free'),
    stage: $('stage'),
    viewport: $('viewport'),
    imageWrap: $('imageWrap'),
    mainImage: $('mainImage'),
    cutLayer: $('cutLayer'),
    emptyState: $('emptyState'),
    emptyChooseBtn: $('emptyChooseBtn'),
    emptyDemoBtn: $('emptyDemoBtn'),
    stageTopbar: document.querySelector('.stage-topbar'),
    fileChipName: $('fileChipName'),
    dimChip: $('dimChip'),
    dropOverlay: $('dropOverlay'),
    stageLoading: $('stageLoading'),
    stageLoadingText: $('stageLoadingText'),
    dragTip: $('dragTip'),
    stageHelpText: $('stageHelpText'),
    stageStats: $('stageStats'),
    headerChangeBtn: $('headerChangeBtn'),
    headerHelpBtn: $('headerHelpBtn'),
    quickDropBtn: $('quickDropBtn'),
    quickDropTitle: $('quickDropTitle'),
    quickDropDesc: $('quickDropDesc'),
    changeImageBtn: $('changeImageBtn'),
    sourceThumb: $('sourceThumb'),
    sourceBadge: $('sourceBadge'),
    sourceName: $('sourceName'),
    sourceMeta: $('sourceMeta'),
    modeGrid: $('modeGrid'),
    modeLong: $('modeLong'),
    modeFree: $('modeFree'),
    rowsInput: $('rowsInput'),
    colsInput: $('colsInput'),
    longCountInput: $('longCountInput'),
    longSizeInput: $('longSizeInput'),
    longCountBlock: $('longCountBlock'),
    longSizeBlock: $('longSizeBlock'),
    longSizeHint: $('longSizeHint'),
    freeXCount: $('freeXCount'),
    freeYCount: $('freeYCount'),
    addXLineBtn: $('addXLineBtn'),
    addYLineBtn: $('addYLineBtn'),
    removeXLineBtn: $('removeXLineBtn'),
    removeYLineBtn: $('removeYLineBtn'),
    lineSettingsToggle: $('lineSettingsToggle'),
    lineSettingsPanel: $('lineSettingsPanel'),
    lineSettingsList: $('lineSettingsList'),
    lineSettingsCount: $('lineSettingsCount'),
    lineSettingsChevron: $('lineSettingsChevron'),
    keepOriginal: $('keepOriginal'),
    originalHint: $('originalHint'),
    formatSelect: $('formatSelect'),
    qualityRow: $('qualityRow'),
    qualityRange: $('qualityRange'),
    qualityValue: $('qualityValue'),
    chooseExportDirBtn: $('chooseExportDirBtn'),
    chooseExportDirLabel: $('chooseExportDirLabel'),
    resetExportDirBtn: $('resetExportDirBtn'),
    exportLocationHint: $('exportLocationHint'),
    helpStep1: $('helpStep1'),
    helpStep3: $('helpStep3'),
    helpExportTip: $('helpExportTip'),
    resultText: $('resultText'),
    resultBadge: $('resultBadge'),
    generateBtn: $('generateBtn'),
    generateLabel: $('generateLabel'),
    generateIcon: $('generateIcon'),
    generateCount: $('generateCount'),
    fileInput: $('fileInput'),
    previewDialog: $('previewDialog'),
    previewTitle: $('previewTitle'),
    previewMeta: $('previewMeta'),
    previewBody: $('previewBody'),
    previewGrid: $('previewGrid'),
    previewClose: $('previewClose'),
    previewCloseFooter: $('previewCloseFooter'),
    downloadZipBtn: $('downloadZipBtn'),
    zipIcon: $('zipIcon'),
    zipLabel: $('zipLabel'),
    saveAllGalleryBtn: $('saveAllGalleryBtn'),
    saveAllGalleryLabel: $('saveAllGalleryLabel'),
    modalStatus: $('modalStatus'),
    modalStatusText: $('modalStatusText'),
    helpDialog: $('helpDialog'),
    helpClose: $('helpClose'),
    helpCloseFooter: $('helpCloseFooter'),
    toast: $('toast'),
    toastIcon: $('toastIcon'),
    toastText: $('toastText')
  };

  const initialGrid = {
    rows: 2,
    cols: 4,
    xCuts: Core.equalCuts(4),
    yCuts: Core.equalCuts(2)
  };

  const state = {
    mode: 'grid',
    image: null,
    loadSeq: 0,
    modes: {
      grid: initialGrid,
      long: {
        axis: 'y',
        axisTouched: false,
        method: 'count',
        count: 3,
        size: 1080,
        sizeTouched: false,
        xCuts: [],
        yCuts: []
      },
      free: {
        xCuts: initialGrid.xCuts.slice(),
        yCuts: initialGrid.yCuts.slice(),
        dirty: false
      }
    },
    output: {
      keepOriginal: true,
      format: 'png',
      quality: 0.92
    },
    exportDir: {
      handle: null,
      name: '',
      supported: typeof window.showDirectoryPicker === 'function'
    },
    lineSettingsOpen: false,
    drag: null,
    overlay: null,
    generating: false,
    preview: null,
    previewBusy: false,
    toastTimer: null,
    modalStatusTimer: null
  };

  // ---------------------------------------------------------------------------
  // 基础工具
  // ---------------------------------------------------------------------------

  function createElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function createIcon(name, className) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', className || 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  function setIcon(iconElement, name) {
    if (!iconElement) return;
    const use = iconElement.querySelector('use') || iconElement;
    if (use && use.setAttribute) use.setAttribute('href', '#i-' + name);
  }

  function clampNumber(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function roundedPercent(value, digits) {
    return (value * 100).toFixed(digits === undefined ? 4 : digits) + '%';
  }

  function yieldToUI() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 0);
    });
  }

  function isModalOpen() {
    return dom.previewDialog.open || dom.helpDialog.open;
  }

  function getNativeBridge() {
    if (window.SplitAndroidBridge && typeof window.SplitAndroidBridge.beginFile === 'function') {
      return window.SplitAndroidBridge;
    }
    return null;
  }

  function isNativeApp() {
    return Boolean(getNativeBridge());
  }

  function syncBodyLock() {
    document.body.classList.toggle('modal-open', isModalOpen());
  }

  function showToast(message, kind) {
    if (!dom.toast) return;
    const tone = kind === 'error' ? 'error' : 'success';
    if (state.toastTimer) clearTimeout(state.toastTimer);
    dom.toastText.textContent = message;
    dom.toast.classList.toggle('is-error', tone === 'error');
    dom.toast.classList.add('is-visible');
    dom.toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    setIcon(dom.toastIcon, tone === 'error' ? 'info' : 'check');
    state.toastTimer = setTimeout(function () {
      dom.toast.classList.remove('is-visible');
      state.toastTimer = null;
    }, tone === 'error' ? 4200 : 2800);
  }

  function currentModeData() {
    return state.modes[state.mode];
  }

  function cutsForAxis(axis) {
    return axis === 'x' ? currentModeData().xCuts : currentModeData().yCuts;
  }

  function axisLength(axis) {
    if (!state.image) return 1;
    return axis === 'x' ? state.image.width : state.image.height;
  }

  function getLayout() {
    if (!state.image) return null;
    const mode = currentModeData();
    return Core.buildRegions({
      width: state.image.width,
      height: state.image.height,
      xCuts: mode.xCuts,
      yCuts: mode.yCuts
    });
  }

  function markFreeDirty() {
    if (state.mode === 'free') state.modes.free.dirty = true;
  }

  function formatTypeLabel(type, name) {
    const normalized = String(type || '').toLowerCase();
    if (normalized.indexOf('png') >= 0) return 'PNG';
    if (normalized.indexOf('jpeg') >= 0 || normalized.indexOf('jpg') >= 0) return 'JPG';
    if (normalized.indexOf('webp') >= 0) return 'WebP';
    if (normalized.indexOf('gif') >= 0) return 'GIF';
    if (normalized.indexOf('avif') >= 0) return 'AVIF';
    if (normalized.indexOf('bmp') >= 0) return 'BMP';
    const extension = String(name || '').split('.').pop();
    return extension && extension !== name ? extension.toUpperCase().slice(0, 5) : '图片';
  }

  // ---------------------------------------------------------------------------
  // 画布尺寸、图片与状态渲染
  // ---------------------------------------------------------------------------

  function fitImage() {
    if (!state.image) {
      dom.imageWrap.hidden = true;
      return;
    }
    const vw = dom.viewport.clientWidth;
    const vh = dom.viewport.clientHeight;
    if (!vw || !vh) return;
    const narrow = vw < 560;
    const padX = narrow ? 10 : 18;
    const padTop = narrow ? 40 : 46;
    const padBottom = narrow ? 12 : 16;
    const availableWidth = Math.max(1, vw - padX * 2);
    const availableHeight = Math.max(1, vh - padTop - padBottom);
    const aspect = state.image.width / state.image.height;
    let width = availableWidth;
    let height = width / aspect;
    if (height > availableHeight) {
      height = availableHeight;
      width = height * aspect;
    }
    width = Math.max(1, Math.floor(width));
    height = Math.max(1, Math.floor(height));
    dom.imageWrap.hidden = false;
    dom.imageWrap.style.width = width + 'px';
    dom.imageWrap.style.height = height + 'px';
    dom.imageWrap.style.left = Math.round((vw - width) / 2) + 'px';
    dom.imageWrap.style.top = Math.round(padTop + (availableHeight - height) / 2) + 'px';
  }

  function updateStageState() {
    const hasImage = Boolean(state.image);
    dom.stage.classList.toggle('has-image', hasImage);
    dom.emptyState.hidden = hasImage;
    if (!hasImage) {
      dom.imageWrap.hidden = true;
      if (dom.cutLayer) dom.cutLayer.replaceChildren();
      state.overlay = null;
    }
  }

  function syncModeUI() {
    const tabs = dom.tabs.querySelectorAll('[data-mode]');
    tabs.forEach(function (tab) {
      const active = tab.dataset.mode === state.mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
    [dom.modeGrid, dom.modeLong, dom.modeFree].forEach(function (panel) {
      panel.hidden = panel.dataset.mode !== state.mode;
    });
    const helpText = {
      grid: '拖动绿色切线或交点，自由调整位置',
      long: '拖动切线，调整每一段的位置',
      free: '拖动切线，或添加 / 减少切线'
    };
    dom.stageHelpText.textContent = helpText[state.mode] || helpText.grid;
  }

  function syncControls() {
    const grid = state.modes.grid;
    dom.rowsInput.value = String(grid.rows);
    dom.colsInput.value = String(grid.cols);
    dom.modeGrid.querySelectorAll('[data-grid-step]').forEach(function (button) {
      const axis = button.dataset.gridStep;
      const delta = Number(button.dataset.delta);
      const value = axis === 'rows' ? grid.rows : grid.cols;
      button.disabled = (delta < 0 && value <= 1) || (delta > 0 && value >= MAX_GRID);
    });

    const longMode = state.modes.long;
    dom.modeLong.querySelectorAll('[data-long-axis]').forEach(function (button) {
      const active = button.dataset.longAxis === longMode.axis;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    dom.modeLong.querySelectorAll('[data-long-method]').forEach(function (button) {
      const active = button.dataset.longMethod === longMode.method;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    dom.longCountInput.value = String(longMode.count);
    dom.modeLong.querySelectorAll('[data-long-count-delta]').forEach(function (button) {
      const delta = Number(button.dataset.longCountDelta);
      button.disabled = (delta < 0 && longMode.count <= 2) || (delta > 0 && longMode.count >= MAX_LONG_SEGMENTS);
    });
    dom.longCountBlock.hidden = longMode.method !== 'count';
    dom.longSizeBlock.hidden = longMode.method !== 'size';

    if (state.image) {
      const total = axisLength(longMode.axis);
      const minSize = Math.max(1, Math.ceil(total / MAX_LONG_SEGMENTS));
      const maxSize = Math.max(minSize, total);
      dom.longSizeInput.min = String(minSize);
      dom.longSizeInput.max = String(maxSize);
      dom.longSizeInput.value = String(clampNumber(Math.round(longMode.size), minSize, maxSize));
    } else {
      dom.longSizeInput.value = String(Math.round(longMode.size));
    }

    const free = state.modes.free;
    dom.addXLineBtn.disabled = free.xCuts.length >= MAX_FREE_LINES;
    dom.addYLineBtn.disabled = free.yCuts.length >= MAX_FREE_LINES;
    dom.removeXLineBtn.disabled = free.xCuts.length === 0;
    dom.removeYLineBtn.disabled = free.yCuts.length === 0;
  }

  function updateSourceUI() {
    const image = state.image;
    if (!image) {
      dom.sourceThumb.removeAttribute('src');
      dom.sourceThumb.alt = '';
      dom.sourceBadge.textContent = '';
      dom.sourceName.textContent = '还没有图片';
      dom.sourceName.removeAttribute('title');
      dom.sourceMeta.textContent = '选择一张图片开始';
      dom.fileChipName.textContent = '';
      dom.dimChip.textContent = '';
      return;
    }
    const typeLabel = formatTypeLabel(image.type, image.name);
    const badge = image.isDemo ? '示例' : typeLabel;
    const sizeText = Core.formatBytes(image.size);
    dom.sourceBadge.textContent = badge;
    dom.sourceName.textContent = image.name;
    dom.sourceName.title = image.name;
    dom.sourceMeta.textContent = image.isDemo
      ? '示例图片 · ' + typeLabel
      : [typeLabel, sizeText].filter(Boolean).join(' · ');
    dom.sourceThumb.alt = image.name;
    if (dom.sourceThumb.getAttribute('src') !== image.url) {
      dom.sourceThumb.src = image.url;
    }
    dom.fileChipName.textContent = image.name;
    dom.fileChipName.title = image.name;
    dom.dimChip.textContent = image.width + ' × ' + image.height + ' px';
  }

  function updateExportLocationUI() {
    const native = isNativeApp();
    const supported = typeof window.showDirectoryPicker === 'function';
    state.exportDir.supported = supported;

    if (native) {
      state.exportDir.handle = null;
      state.exportDir.name = '';
      dom.chooseExportDirBtn.hidden = true;
      dom.resetExportDirBtn.hidden = true;
      dom.exportLocationHint.textContent = '手机相册（ZIP 存下载）';
      dom.exportLocationHint.classList.add('is-selected');
      dom.exportLocationHint.title = '单张切图自动保存到手机相册，ZIP 保存到下载文件夹';
      return;
    }

    dom.chooseExportDirBtn.hidden = false;
    const hasDirectory = Boolean(state.exportDir.handle);
    dom.chooseExportDirBtn.disabled = !supported;
    dom.chooseExportDirBtn.classList.toggle('is-selected', hasDirectory);
    dom.chooseExportDirLabel.textContent = hasDirectory ? '更换' : '选择文件夹';
    dom.chooseExportDirBtn.title = supported
      ? (hasDirectory ? '更换导出文件夹' : '选择一个文件夹作为导出位置')
      : '当前浏览器不支持选择导出文件夹';
    dom.chooseExportDirBtn.setAttribute(
      'aria-label',
      hasDirectory ? '更换导出文件夹' : '选择导出文件夹'
    );
    dom.resetExportDirBtn.hidden = !hasDirectory;
    dom.exportLocationHint.classList.toggle('is-selected', hasDirectory);

    if (hasDirectory) {
      dom.exportLocationHint.textContent = '文件夹「' + state.exportDir.name + '」';
      dom.exportLocationHint.title = '浏览器只显示文件夹名称，完整路径不会共享';
    } else if (!supported) {
      dom.exportLocationHint.textContent = '当前浏览器不支持自选文件夹';
      dom.exportLocationHint.title = '请使用新版 Chrome 或 Edge；仍可使用浏览器默认下载';
    } else {
      dom.exportLocationHint.textContent = '浏览器默认下载文件夹';
      dom.exportLocationHint.title = '未选择时，文件会进入浏览器默认下载文件夹';
    }
  }

  function updateExportUI() {
    dom.keepOriginal.checked = state.output.keepOriginal;
    dom.formatSelect.value = state.output.format;
    dom.qualityRow.hidden = state.output.format === 'png';
    dom.qualityRange.value = String(Math.round(state.output.quality * 100));
    dom.qualityValue.textContent = Math.round(state.output.quality * 100) + '%';
    updateExportLocationUI();

    if (!state.image) {
      dom.originalHint.textContent = '按原始尺寸导出，细节更完整';
      return;
    }
    const scale = Core.outputScale(state.image.width, state.image.height, state.output.keepOriginal, MAX_EXPORT_EDGE);
    if (state.output.keepOriginal) {
      dom.originalHint.textContent = '按原始尺寸 ' + state.image.width + ' × ' + state.image.height + ' 导出，细节更完整';
    } else if (scale >= 1) {
      dom.originalHint.textContent = '图片长边不足 ' + MAX_EXPORT_EDGE + ' px，仍按原始尺寸导出';
    } else {
      dom.originalHint.textContent = '长边限制为 ' + MAX_EXPORT_EDGE + ' px，导出更快';
    }
  }

  function updateSummary() {
    const layout = getLayout();
    const count = layout ? layout.regions.length : 0;
    const mode = currentModeData();
    const lineCount = (mode.xCuts ? mode.xCuts.length : 0) + (mode.yCuts ? mode.yCuts.length : 0);
    dom.lineSettingsCount.textContent = lineCount + ' 条';
    dom.freeXCount.textContent = String(state.modes.free.xCuts.length);
    dom.freeYCount.textContent = String(state.modes.free.yCuts.length);

    if (!state.image) {
      dom.resultText.textContent = '选择图片后开始切割';
      dom.resultBadge.textContent = '—';
      dom.generateCount.textContent = '0';
      dom.stageStats.textContent = '等待导入图片';
      dom.generateBtn.disabled = true;
      dom.longSizeHint.textContent = '按固定长度切分，最后一段可以较短；移动切线后会以实际位置为准。';
      return;
    }

    dom.resultText.textContent = '1 张原图 → ' + count + ' 张切图';
    dom.stageStats.textContent = count + ' 张切图 · ' + lineCount + ' 条切线';
    dom.generateCount.textContent = String(count);
    if (state.mode === 'long') {
      dom.resultBadge.textContent = state.modes.long.axis === 'y'
        ? '上下 ' + layout.rows + ' 段'
        : '左右 ' + layout.cols + ' 段';
    } else {
      dom.resultBadge.textContent = layout.rows + ' × ' + layout.cols;
    }
    dom.generateBtn.disabled = state.generating;
    if (!state.generating) dom.generateLabel.textContent = '生成切图预览';

    const longMode = state.modes.long;
    if (longMode.method === 'size') {
      const parts = state.mode === 'long'
        ? (longMode.axis === 'y' ? layout.rows : layout.cols)
        : Math.max(1, Math.ceil(axisLength(longMode.axis) / Math.max(1, longMode.size)));
      dom.longSizeHint.textContent = '当前切出 ' + parts + ' 段；修改长度会重新生成，拖动切线可继续微调。';
    } else {
      dom.longSizeHint.textContent = '按固定长度切分，最后一段可以较短；移动切线后会以实际位置为准。';
    }
  }

  function setGenerateBusy(active, label) {
    state.generating = active;
    dom.generateBtn.classList.toggle('is-busy', active);
    dom.generateBtn.disabled = active || !state.image;
    dom.generateBtn.setAttribute('aria-busy', active ? 'true' : 'false');
    dom.generateLabel.textContent = active ? (label || '正在生成预览…') : '生成切图预览';
  }

  function refreshUI() {
    const scrollTop = state.lineSettingsOpen ? dom.lineSettingsList.scrollTop : 0;
    syncModeUI();
    updateStageState();
    syncControls();
    fitImage();
    renderCutOverlay();
    if (state.lineSettingsOpen) {
      renderLineSettings();
      dom.lineSettingsList.scrollTop = scrollTop;
    }
    updateSummary();
    updateSourceUI();
    updateExportUI();
  }

  // ---------------------------------------------------------------------------
  // 切线渲染
  // ---------------------------------------------------------------------------

  function updateOverlayPositions() {
    if (!state.overlay || !state.image) return;
    const mode = currentModeData();
    const x = mode.xCuts;
    const y = mode.yCuts;
    const xLength = state.image.width;
    const yLength = state.image.height;

    state.overlay.xLines.forEach(function (line, index) {
      const cut = x[index];
      if (cut === undefined) return;
      line.style.left = roundedPercent(cut);
      line.setAttribute('aria-valuenow', (cut * 100).toFixed(1));
      line.setAttribute('aria-valuetext', Math.round(cut * xLength) + ' 像素');
    });
    state.overlay.yLines.forEach(function (line, index) {
      const cut = y[index];
      if (cut === undefined) return;
      line.style.top = roundedPercent(cut);
      line.setAttribute('aria-valuenow', (cut * 100).toFixed(1));
      line.setAttribute('aria-valuetext', Math.round(cut * yLength) + ' 像素');
    });
    state.overlay.handles.forEach(function (handle) {
      const xi = Number(handle.dataset.xIndex);
      const yi = Number(handle.dataset.yIndex);
      if (x[xi] === undefined || y[yi] === undefined) return;
      handle.style.left = roundedPercent(x[xi]);
      handle.style.top = roundedPercent(y[yi]);
    });
  }

  function renderCutOverlay() {
    dom.cutLayer.replaceChildren();
    state.overlay = { xLines: [], yLines: [], handles: [] };
    dom.cutLayer.classList.remove('is-dragging', 'is-dense');
    if (!state.image) return;

    const mode = currentModeData();
    const x = mode.xCuts;
    const y = mode.yCuts;
    const fragment = document.createDocumentFragment();

    if (x.length > 6 || y.length > 6) dom.cutLayer.classList.add('is-dense');

    x.forEach(function (cut, index) {
      const line = createElement('div', 'cut-line vertical');
      line.dataset.axis = 'x';
      line.dataset.index = String(index);
      line.style.left = roundedPercent(cut);
      line.tabIndex = 0;
      line.setAttribute('role', 'slider');
      line.setAttribute('aria-label', '竖切线 ' + (index + 1));
      line.setAttribute('aria-orientation', 'horizontal');
      line.setAttribute('aria-valuemin', '0');
      line.setAttribute('aria-valuemax', '100');
      line.setAttribute('aria-valuenow', (cut * 100).toFixed(1));
      line.setAttribute('aria-valuetext', Math.round(cut * state.image.width) + ' 像素');
      line.title = '拖动调整第 ' + (index + 1) + ' 条竖切线';
      line.appendChild(createElement('span', 'cut-rule'));
      fragment.appendChild(line);
      state.overlay.xLines.push(line);
    });

    y.forEach(function (cut, index) {
      const line = createElement('div', 'cut-line horizontal');
      line.dataset.axis = 'y';
      line.dataset.index = String(index);
      line.style.top = roundedPercent(cut);
      line.tabIndex = 0;
      line.setAttribute('role', 'slider');
      line.setAttribute('aria-label', '横切线 ' + (index + 1));
      line.setAttribute('aria-orientation', 'vertical');
      line.setAttribute('aria-valuemin', '0');
      line.setAttribute('aria-valuemax', '100');
      line.setAttribute('aria-valuenow', (cut * 100).toFixed(1));
      line.setAttribute('aria-valuetext', Math.round(cut * state.image.height) + ' 像素');
      line.title = '拖动调整第 ' + (index + 1) + ' 条横切线';
      line.appendChild(createElement('span', 'cut-rule'));
      fragment.appendChild(line);
      state.overlay.yLines.push(line);
    });

    if (x.length && y.length && x.length * y.length <= MAX_HANDLES) {
      x.forEach(function (xCut, xi) {
        y.forEach(function (yCut, yi) {
          const handle = createElement('button', 'cut-handle');
          handle.type = 'button';
          handle.tabIndex = -1;
          handle.dataset.xIndex = String(xi);
          handle.dataset.yIndex = String(yi);
          handle.style.left = roundedPercent(xCut);
          handle.style.top = roundedPercent(yCut);
          handle.setAttribute('aria-label', '移动第 ' + (xi + 1) + ' 条竖切线与第 ' + (yi + 1) + ' 条横切线的交点');
          handle.title = '拖动交点，同时移动横竖两条切线';
          fragment.appendChild(handle);
          state.overlay.handles.push(handle);
        });
      });
    }

    dom.cutLayer.appendChild(fragment);
  }

  // ---------------------------------------------------------------------------
  // 切割线设置折叠面板
  // ---------------------------------------------------------------------------

  function makeToolButton(action, icon, label, danger) {
    const button = createElement('button', 'line-tool' + (danger ? ' is-danger' : ''));
    button.type = 'button';
    button.dataset.lineAction = action;
    button.appendChild(createIcon(icon));
    button.appendChild(createElement('span', 'line-tool-label', label));
    return button;
  }

  function renderLineSettings() {
    if (!dom.lineSettingsPanel || dom.lineSettingsPanel.hidden) return;
    const previousScroll = dom.lineSettingsList.scrollTop;
    const mode = currentModeData();
    const fragment = document.createDocumentFragment();

    const toolbar = createElement('div', 'line-toolbar');
    if (state.mode === 'grid') {
      toolbar.appendChild(makeToolButton('equal', 'reset', '均分切割线'));
    } else if (state.mode === 'long') {
      toolbar.appendChild(makeToolButton('rebuild', 'reset', '重新生成'));
    } else if (state.mode === 'free') {
      toolbar.appendChild(makeToolButton('import-grid', 'grid', '带入宫格切线'));
      const clearButton = makeToolButton('clear', 'trash', '清空切线', true);
      clearButton.disabled = !mode.xCuts.length && !mode.yCuts.length;
      toolbar.appendChild(clearButton);
    }
    fragment.appendChild(toolbar);

    function appendGroup(axis, cuts) {
      if (!cuts.length) return;
      const isVertical = axis === 'x';
      const length = axisLength(axis);
      const group = createElement('div', 'line-group');
      const title = createElement('div', 'line-group-title');
      title.appendChild(createElement('span', '', isVertical ? '竖切线' : '横切线'));
      title.appendChild(createElement('em', '', cuts.length + ' 条'));
      group.appendChild(title);

      cuts.forEach(function (cut, index) {
        const row = createElement('div', 'line-row');
        row.dataset.axis = axis;
        row.dataset.index = String(index);

        const name = createElement('span', 'line-name');
        name.appendChild(createElement('i', isVertical ? 'line-mark' : 'line-mark is-h'));
        name.appendChild(createElement('span', '', (isVertical ? '竖线 ' : '横线 ') + (index + 1)));
        row.appendChild(name);

        const valueWrap = createElement('div', 'line-value');
        const input = createElement('input');
        input.type = 'number';
        input.inputMode = 'numeric';
        input.step = '1';
        input.min = '1';
        input.max = String(Math.max(1, length - 1));
        input.value = String(Math.round(cut * length));
        input.dataset.cutInput = 'true';
        input.setAttribute('aria-label', (isVertical ? '第 ' + (index + 1) + ' 条竖切线位置（像素）' : '第 ' + (index + 1) + ' 条横切线位置（像素）'));
        valueWrap.appendChild(input);
        valueWrap.appendChild(createElement('span', '', 'px'));
        row.appendChild(valueWrap);

        row.appendChild(createElement('span', 'line-percent', (cut * 100).toFixed(1) + '%'));

        if (state.mode === 'free') {
          const remove = createElement('button', 'line-remove');
          remove.type = 'button';
          remove.dataset.removeAxis = axis;
          remove.dataset.removeIndex = String(index);
          remove.title = '删除切线';
          remove.setAttribute('aria-label', '删除第 ' + (index + 1) + ' 条' + (isVertical ? '竖切线' : '横切线'));
          remove.appendChild(createIcon('trash'));
          row.appendChild(remove);
        }
        group.appendChild(row);
      });
      fragment.appendChild(group);
    }

    appendGroup('x', mode.xCuts);
    appendGroup('y', mode.yCuts);

    if (!mode.xCuts.length && !mode.yCuts.length) {
      fragment.appendChild(createElement('div', 'line-empty', '还没有切线，本次会导出 1 张原图。'));
    }

    dom.lineSettingsList.replaceChildren(fragment);
    dom.lineSettingsList.scrollTop = previousScroll;
  }

  function updateLineSettingsValuesInPlace() {
    if (!state.lineSettingsOpen || !state.image) return;
    const mode = currentModeData();
    dom.lineSettingsList.querySelectorAll('.line-row').forEach(function (row) {
      const axis = row.dataset.axis;
      const index = Number(row.dataset.index);
      const cuts = axis === 'x' ? mode.xCuts : mode.yCuts;
      const cut = cuts[index];
      if (cut === undefined) return;
      const length = axisLength(axis);
      const input = row.querySelector('[data-cut-input]');
      if (input) {
        input.max = String(Math.max(1, length - 1));
        input.value = String(Math.round(cut * length));
      }
      const percent = row.querySelector('.line-percent');
      if (percent) percent.textContent = (cut * 100).toFixed(1) + '%';
    });
  }

  function setLineSettingsOpen(open) {
    state.lineSettingsOpen = Boolean(open);
    dom.lineSettingsPanel.hidden = !state.lineSettingsOpen;
    dom.lineSettingsToggle.setAttribute('aria-expanded', state.lineSettingsOpen ? 'true' : 'false');
    if (state.lineSettingsOpen) {
      renderLineSettings();
      dom.lineSettingsList.scrollTop = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // 图片加载与模式数据
  // ---------------------------------------------------------------------------

  function clampLongSize() {
    if (!state.image) return;
    const longMode = state.modes.long;
    const total = axisLength(longMode.axis);
    const minSize = Math.max(1, Math.ceil(total / MAX_LONG_SEGMENTS));
    const maxSize = Math.max(minSize, total);
    longMode.size = Math.round(clampNumber(Number(longMode.size) || minSize, minSize, maxSize));
  }

  function rebuildLongCuts() {
    const longMode = state.modes.long;
    if (!state.image) {
      longMode.xCuts = [];
      longMode.yCuts = [];
      return;
    }
    const length = axisLength(longMode.axis);
    let cuts;
    if (longMode.method === 'size') {
      clampLongSize();
      const size = Math.max(1, Math.round(longMode.size));
      cuts = [];
      for (let position = size; position < length; position += size) {
        cuts.push(position / length);
      }
    } else {
      const count = clampNumber(Math.round(Number(longMode.count) || 3), 2, MAX_LONG_SEGMENTS);
      longMode.count = count;
      cuts = Core.equalCuts(count);
    }
    cuts = Core.normalizeCuts(cuts);
    if (longMode.axis === 'y') {
      longMode.xCuts = [];
      longMode.yCuts = cuts;
    } else {
      longMode.xCuts = cuts;
      longMode.yCuts = [];
    }
  }

  function resetForNewImage() {
    const grid = state.modes.grid;
    grid.xCuts = Core.equalCuts(grid.cols);
    grid.yCuts = Core.equalCuts(grid.rows);

    const free = state.modes.free;
    free.xCuts = grid.xCuts.slice();
    free.yCuts = grid.yCuts.slice();
    free.dirty = false;

    const longMode = state.modes.long;
    if (!longMode.axisTouched) {
      longMode.axis = state.image.height >= state.image.width ? 'y' : 'x';
    }
    if (longMode.method === 'size' && !longMode.sizeTouched) {
      const total = axisLength(longMode.axis);
      longMode.size = Math.max(1, Math.ceil(total / Math.max(1, longMode.count)));
    }
    clampLongSize();
    rebuildLongCuts();
  }

  function setStageLoading(active, text) {
    dom.stageLoading.hidden = !active;
    if (text) dom.stageLoadingText.textContent = text;
  }

  async function loadImageBlob(blob, options) {
    const settings = options || {};
    const sequence = ++state.loadSeq;
    const name = String(settings.name || '未命名图片');
    setStageLoading(true, settings.loadingText || '正在读取图片…');
    const url = URL.createObjectURL(blob);
    const element = new Image();
    element.decoding = 'async';
    let ready = false;
    try {
      element.src = url;
      await element.decode();
      if (!element.naturalWidth || !element.naturalHeight) throw new Error('图片尺寸无效');
      ready = true;
    } catch (error) {
      URL.revokeObjectURL(url);
      if (sequence === state.loadSeq) {
        setStageLoading(false);
        if (!settings.silent) {
          showToast('无法读取这张图片，请换一张 JPG、PNG 或 WebP 图片。', 'error');
        }
      }
      return false;
    }
    if (!ready) return false;
    if (sequence !== state.loadSeq) {
      URL.revokeObjectURL(url);
      return false;
    }

    if (dom.previewDialog.open) dom.previewDialog.close();
    const previous = state.image;
    state.image = {
      url: url,
      source: element,
      name: name,
      width: element.naturalWidth,
      height: element.naturalHeight,
      size: typeof blob.size === 'number' ? blob.size : 0,
      type: blob.type || 'image/*',
      isDemo: Boolean(settings.isDemo)
    };
    if (previous && previous.url) URL.revokeObjectURL(previous.url);

    dom.mainImage.src = url;
    dom.mainImage.alt = '待分割的图片：' + name;
    dom.sourceThumb.src = url;
    dom.sourceThumb.alt = name;

    state.drag = null;
    resetForNewImage();
    setStageLoading(false);
    refreshUI();
    return true;
  }

  function chooseFile() {
    if (state.generating) return;
    dom.fileInput.value = '';
    dom.fileInput.click();
  }

  async function handleUpload(file) {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      showToast('请选择图片文件，例如 JPG、PNG 或 WebP。', 'error');
      return;
    }
    const name = String(file.name || '剪贴板图片').trim() || '剪贴板图片';
    if (file.size > 10 * 1024 * 1024 && !state.image) {
      setStageLoading(true, '图片较大，正在读取…');
    }
    const loaded = await loadImageBlob(file, {
      name: name,
      loadingText: file.size > 10 * 1024 * 1024 ? '图片较大，正在读取…' : '正在读取图片…'
    });
    if (loaded) {
      showToast('已载入「' + name + '」');
    }
  }

  async function loadDemoImage(options) {
    const settings = options || {};
    const token = ++state.loadSeq;
    setStageLoading(true, '正在准备示例图片…');
    let blob;
    try {
      blob = await createDemoBlob();
    } catch (error) {
      if (token === state.loadSeq) {
        setStageLoading(false);
        refreshUI();
        if (settings.showErrors) showToast('示例图片准备失败，请选择你自己的图片。', 'error');
      }
      return;
    }
    if (token !== state.loadSeq) return;
    await loadImageBlob(blob, {
      name: '山野清晨',
      isDemo: true,
      silent: !settings.showErrors,
      loadingText: '正在准备示例图片…'
    });
  }

  // ---------------------------------------------------------------------------
  // 切线编辑
  // ---------------------------------------------------------------------------

  function setGridCount(kind, rawValue) {
    const grid = state.modes.grid;
    const fallback = kind === 'rows' ? grid.rows : grid.cols;
    const parsed = Math.round(Number(rawValue));
    const value = Number.isFinite(parsed) ? clampNumber(parsed, 1, MAX_GRID) : fallback;
    if (kind === 'rows') {
      if (grid.rows === value) {
        dom.rowsInput.value = String(grid.rows);
        return;
      }
      grid.rows = value;
      grid.yCuts = Core.equalCuts(value);
    } else {
      if (grid.cols === value) {
        dom.colsInput.value = String(grid.cols);
        return;
      }
      grid.cols = value;
      grid.xCuts = Core.equalCuts(value);
    }
    refreshUI();
  }

  function setLongAxis(axis) {
    if (axis !== 'x' && axis !== 'y') return;
    const longMode = state.modes.long;
    longMode.axis = axis;
    longMode.axisTouched = true;
    if (state.image && longMode.method === 'size') clampLongSize();
    rebuildLongCuts();
    refreshUI();
  }

  function setLongMethod(method) {
    if (method !== 'count' && method !== 'size') return;
    const longMode = state.modes.long;
    if (longMode.method === method) return;
    if (method === 'count' && state.image) {
      const activeCuts = longMode.axis === 'x' ? longMode.xCuts : longMode.yCuts;
      longMode.count = clampNumber(activeCuts.length + 1, 2, MAX_LONG_SEGMENTS);
    }
    longMode.method = method;
    if (method === 'size' && state.image) {
      if (!longMode.sizeTouched) {
        const total = axisLength(longMode.axis);
        longMode.size = Math.max(1, Math.ceil(total / Math.max(1, longMode.count)));
      }
      clampLongSize();
    }
    rebuildLongCuts();
    refreshUI();
  }

  function setLongCount(rawValue) {
    const longMode = state.modes.long;
    const parsed = Math.round(Number(rawValue));
    const value = Number.isFinite(parsed) ? clampNumber(parsed, 2, MAX_LONG_SEGMENTS) : longMode.count;
    longMode.count = value;
    if (longMode.method === 'count') {
      rebuildLongCuts();
      refreshUI();
    } else {
      syncControls();
    }
  }

  function setLongSize(rawValue) {
    if (!state.image) return;
    const longMode = state.modes.long;
    const total = axisLength(longMode.axis);
    const minSize = Math.max(1, Math.ceil(total / MAX_LONG_SEGMENTS));
    const maxSize = Math.max(minSize, total);
    const parsed = Math.round(Number(rawValue));
    const inputValue = Number.isFinite(parsed) ? parsed : longMode.size;
    const nextValue = clampNumber(inputValue, minSize, maxSize);
    if (!Number.isFinite(parsed) || nextValue !== inputValue) {
      showToast('每段长度需在 ' + minSize + '–' + maxSize + ' px 之间。', 'error');
    }
    longMode.size = nextValue;
    longMode.sizeTouched = true;
    rebuildLongCuts();
    refreshUI();
  }

  function addFreeCut(axis) {
    if (state.mode !== 'free') return;
    const free = state.modes.free;
    const cuts = axis === 'x' ? free.xCuts : free.yCuts;
    if (cuts.length >= MAX_FREE_LINES) {
      showToast((axis === 'x' ? '竖切线' : '横切线') + '最多 ' + MAX_FREE_LINES + ' 条。', 'error');
      return;
    }
    const position = Core.largestGapCut(cuts);
    const insertAt = cuts.findIndex(function (cut) { return cut > position; });
    if (insertAt === -1) cuts.push(position);
    else cuts.splice(insertAt, 0, position);
    free.dirty = true;
    refreshUI();
    showToast('已添加一条' + (axis === 'x' ? '竖切线' : '横切线') + '，可拖动或输入像素精调。');
  }

  function removeFreeCut(axis, index) {
    if (state.mode !== 'free') return;
    const free = state.modes.free;
    const cuts = axis === 'x' ? free.xCuts : free.yCuts;
    if (!Number.isInteger(index) || index < 0 || index >= cuts.length) return;
    cuts.splice(index, 1);
    free.dirty = true;
    refreshUI();
  }

  function removeLastFreeCut(axis) {
    if (state.mode !== 'free') return;
    const free = state.modes.free;
    const cuts = axis === 'x' ? free.xCuts : free.yCuts;
    if (!cuts.length) return;
    removeFreeCut(axis, cuts.length - 1);
  }

  function importGridToFree() {
    const free = state.modes.free;
    const grid = state.modes.grid;
    free.xCuts = grid.xCuts.slice();
    free.yCuts = grid.yCuts.slice();
    free.dirty = false;
    refreshUI();
    showToast('已带入当前宫格切线。');
  }

  function clearFreeCuts() {
    const free = state.modes.free;
    if (!free.xCuts.length && !free.yCuts.length) return;
    free.xCuts = [];
    free.yCuts = [];
    free.dirty = true;
    refreshUI();
    showToast('已清空全部自由切线。');
  }

  function equalizeCurrentCuts() {
    const mode = currentModeData();
    if (state.mode === 'grid') {
      const grid = state.modes.grid;
      grid.xCuts = Core.equalCuts(grid.cols);
      grid.yCuts = Core.equalCuts(grid.rows);
      refreshUI();
      showToast('已按当前行列均分切割线。');
      return;
    }
    if (state.mode === 'long') {
      rebuildLongCuts();
      refreshUI();
      showToast('已重新生成分段。');
    }
  }

  function setCutByPixel(axis, index, rawPixel) {
    if (!state.image) return;
    const cuts = cutsForAxis(axis);
    if (index < 0 || index >= cuts.length) return;
    const length = axisLength(axis);
    const parsed = Math.round(Number(rawPixel));
    if (!Number.isFinite(parsed)) {
      updateLineSettingsValuesInPlace();
      return;
    }
    const pixel = clampNumber(parsed, 1, Math.max(1, length - 1));
    cuts[index] = Core.clampCut(cuts, index, pixel / length);
    markFreeDirty();
    renderCutOverlay();
    updateLineSettingsValuesInPlace();
    updateSummary();
  }

  function nudgeCut(axis, index, direction) {
    if (!state.image) return;
    const cuts = cutsForAxis(axis);
    if (cuts[index] === undefined) return;
    const step = state.dragStep || 0.005;
    cuts[index] = Core.clampCut(cuts, index, cuts[index] + direction * step);
    markFreeDirty();
    renderCutOverlay();
    updateSummary();
    updateLineSettingsValuesInPlace();
  }

  function updateLineInputFromKeyboardEvent(event, axis, index) {
    const cuts = cutsForAxis(axis);
    if (cuts[index] === undefined) return;
    let direction = 0;
    if (axis === 'x') {
      if (event.key === 'ArrowLeft') direction = -1;
      else if (event.key === 'ArrowRight') direction = 1;
    } else {
      if (event.key === 'ArrowUp') direction = -1;
      else if (event.key === 'ArrowDown') direction = 1;
    }
    if (!direction) return;
    state.dragStep = event.shiftKey ? 0.02 : (event.altKey ? 0.001 : 0.005);
    event.preventDefault();
    nudgeCut(axis, index, direction);
    const selector = '.cut-line[data-axis="' + axis + '"][data-index="' + index + '"]';
    window.requestAnimationFrame(function () {
      const target = dom.cutLayer.querySelector(selector);
      if (target) target.focus({ preventScroll: true });
    });
    state.dragStep = 0.005;
  }

  // ---------------------------------------------------------------------------
  // 鼠标 / 触摸拖动切线
  // ---------------------------------------------------------------------------

  function markActiveDragElements(drag) {
    if (!state.overlay) return;
    state.overlay.xLines.forEach(function (line) { line.classList.remove('is-active'); });
    state.overlay.yLines.forEach(function (line) { line.classList.remove('is-active'); });
    state.overlay.handles.forEach(function (handle) { handle.classList.remove('is-active'); });
    if (drag.type === 'line') {
      const list = drag.axis === 'x' ? state.overlay.xLines : state.overlay.yLines;
      if (list[drag.index]) list[drag.index].classList.add('is-active');
    } else {
      if (state.overlay.xLines[drag.xi]) state.overlay.xLines[drag.xi].classList.add('is-active');
      if (state.overlay.yLines[drag.yi]) state.overlay.yLines[drag.yi].classList.add('is-active');
      if (drag.target) drag.target.classList.add('is-active');
    }
  }

  function updateDragTip(clientX, clientY) {
    const drag = state.drag;
    if (!drag || !state.image) {
      dom.dragTip.classList.remove('is-visible', 'below');
      return;
    }
    const mode = currentModeData();
    let text = '';
    if (drag.type === 'line') {
      const length = axisLength(drag.axis);
      const cut = drag.axis === 'x' ? mode.xCuts[drag.index] : mode.yCuts[drag.index];
      if (cut === undefined) return;
      text = (drag.axis === 'x' ? '竖线 ' : '横线 ') + (drag.index + 1)
        + ' · ' + Math.round(cut * length) + ' px · ' + (cut * 100).toFixed(1) + '%';
    } else {
      const xCut = mode.xCuts[drag.xi];
      const yCut = mode.yCuts[drag.yi];
      if (xCut === undefined || yCut === undefined) return;
      text = '交点 · X ' + Math.round(xCut * state.image.width) + ' px · Y '
        + Math.round(yCut * state.image.height) + ' px';
    }
    dom.dragTip.textContent = text;
    dom.dragTip.classList.add('is-visible');
    dom.dragTip.classList.remove('below');
    const stageRect = dom.stage.getBoundingClientRect();
    const tipWidth = dom.dragTip.offsetWidth;
    const tipHeight = dom.dragTip.offsetHeight;
    let x = clampNumber(clientX - stageRect.left, tipWidth / 2 + 8, stageRect.width - tipWidth / 2 - 8);
    let y = clientY - stageRect.top - 16;
    let below = false;
    if (y - tipHeight < 8) {
      y = clientY - stageRect.top + 20;
      below = true;
    }
    const maxY = stageRect.height - tipHeight - 8;
    y = clampNumber(y, 8, Math.max(8, maxY));
    dom.dragTip.classList.toggle('below', below);
    dom.dragTip.style.left = x + 'px';
    dom.dragTip.style.top = y + 'px';
  }

  function beginDrag(event) {
    if (!state.image) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const handle = event.target.closest('.cut-handle');
    const line = handle ? null : event.target.closest('.cut-line');
    if (!handle && !line) return;
    event.preventDefault();
    const mode = currentModeData();
    const rect = dom.imageWrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointX = clampNumber((event.clientX - rect.left) / rect.width, 0, 1);
    const pointY = clampNumber((event.clientY - rect.top) / rect.height, 0, 1);
    let drag;

    if (handle) {
      const xi = Number(handle.dataset.xIndex);
      const yi = Number(handle.dataset.yIndex);
      if (mode.xCuts[xi] === undefined || mode.yCuts[yi] === undefined) return;
      drag = {
        type: 'handle',
        xi: xi,
        yi: yi,
        xOffset: pointX - mode.xCuts[xi],
        yOffset: pointY - mode.yCuts[yi],
        target: handle
      };
    } else {
      const axis = line.dataset.axis;
      const index = Number(line.dataset.index);
      const cuts = axis === 'x' ? mode.xCuts : mode.yCuts;
      if (cuts[index] === undefined) return;
      drag = {
        type: 'line',
        axis: axis,
        index: index,
        offset: (axis === 'x' ? pointX : pointY) - cuts[index],
        target: line
      };
    }

    state.drag = {
      type: drag.type,
      xi: drag.xi,
      yi: drag.yi,
      axis: drag.axis,
      index: drag.index,
      offset: drag.offset,
      xOffset: drag.xOffset,
      yOffset: drag.yOffset,
      target: drag.target,
      pointerId: event.pointerId,
      moved: false
    };
    state.overlay = state.overlay || { xLines: [], yLines: [], handles: [] };
    markActiveDragElements(state.drag);
    dom.cutLayer.classList.add('is-dragging');
    try {
      if (drag.target.setPointerCapture) drag.target.setPointerCapture(event.pointerId);
    } catch (error) { /* 忽略不支持指针捕获的环境 */ }
    if (line) line.focus({ preventScroll: true });
    updateDragTip(event.clientX, event.clientY);
  }

  function moveDrag(event) {
    const drag = state.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    if (!state.image) return;
    const rect = dom.imageWrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointX = clampNumber((event.clientX - rect.left) / rect.width, 0, 1);
    const pointY = clampNumber((event.clientY - rect.top) / rect.height, 0, 1);
    const mode = currentModeData();

    if (drag.type === 'line') {
      const cuts = drag.axis === 'x' ? mode.xCuts : mode.yCuts;
      if (cuts[drag.index] === undefined) return;
      const raw = (drag.axis === 'x' ? pointX : pointY) - drag.offset;
      const next = Core.clampCut(cuts, drag.index, raw);
      if (next !== cuts[drag.index]) {
        cuts[drag.index] = next;
        drag.moved = true;
        markFreeDirty();
      }
    } else {
      const rawX = pointX - drag.xOffset;
      const rawY = pointY - drag.yOffset;
      if (mode.xCuts[drag.xi] === undefined || mode.yCuts[drag.yi] === undefined) return;
      const nextX = Core.clampCut(mode.xCuts, drag.xi, rawX);
      const nextY = Core.clampCut(mode.yCuts, drag.yi, rawY);
      if (nextX !== mode.xCuts[drag.xi] || nextY !== mode.yCuts[drag.yi]) {
        mode.xCuts[drag.xi] = nextX;
        mode.yCuts[drag.yi] = nextY;
        drag.moved = true;
        markFreeDirty();
      }
    }

    if (drag.moved) updateOverlayPositions();
    updateDragTip(event.clientX, event.clientY);
  }

  function finishDrag(event) {
    const drag = state.drag;
    if (!drag) return;
    if (event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return;
    try {
      if (drag.target && drag.target.hasPointerCapture && drag.target.hasPointerCapture(drag.pointerId)) {
        drag.target.releasePointerCapture(drag.pointerId);
      }
    } catch (error) { /* 忽略 */ }
    state.drag = null;
    dom.cutLayer.classList.remove('is-dragging');
    if (state.overlay) {
      state.overlay.xLines.forEach(function (line) { line.classList.remove('is-active'); });
      state.overlay.yLines.forEach(function (line) { line.classList.remove('is-active'); });
      state.overlay.handles.forEach(function (handle) { handle.classList.remove('is-active'); });
    }
    dom.dragTip.classList.remove('is-visible', 'below');
    if (drag.moved) {
      updateOverlayPositions();
      updateLineSettingsValuesInPlace();
      updateSummary();
    }
  }

  // ---------------------------------------------------------------------------
  // 图片切割与导出
  // ---------------------------------------------------------------------------

  function drawRegionCanvas(region, scale, flatten) {
    const width = Math.max(1, Math.round(region.width * scale));
    const height = Math.max(1, Math.round(region.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器不支持画布导出');
    if (flatten) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      state.image.source,
      region.x0,
      region.y0,
      region.width,
      region.height,
      0,
      0,
      width,
      height
    );
    return canvas;
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) {
          reject(new Error('无法编码图片'));
          return;
        }
        resolve(blob);
      }, mime, quality);
    });
  }

  async function ensureDirectoryWritePermission(handle) {
    if (!handle) return false;
    const options = { mode: 'readwrite' };
    try {
      if (typeof handle.queryPermission === 'function') {
        const permission = await handle.queryPermission(options);
        if (permission === 'granted') return true;
      }
      if (typeof handle.requestPermission === 'function') {
        return (await handle.requestPermission(options)) === 'granted';
      }
    } catch (error) {
      console.warn('文件夹权限检查失败', error);
    }
    return false;
  }

  async function chooseExportDirectory() {
    if (isNativeApp() || state.generating || state.previewBusy) return;
    if (typeof window.showDirectoryPicker !== 'function') {
      showToast('当前浏览器不支持选择导出文件夹，请使用新版 Chrome 或 Edge。', 'error');
      return;
    }
    try {
      const handle = await window.showDirectoryPicker({
        id: 'image-split-output',
        mode: 'readwrite',
        startIn: 'downloads'
      });
      if (!handle) return;
      const allowed = await ensureDirectoryWritePermission(handle);
      if (!allowed) {
        showToast('没有获得该文件夹的写入权限。', 'error');
        return;
      }
      state.exportDir.handle = handle;
      state.exportDir.name = handle.name || '已选文件夹';
      updateExportLocationUI();
      showToast('导出位置已设为「' + state.exportDir.name + '」');
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      console.error(error);
      const reason = error && error.name === 'NotAllowedError'
        ? '浏览器拒绝了该文件夹的读写权限'
        : (error && error.message ? error.message : '请重试');
      showToast('无法选择文件夹：' + reason, 'error');
    }
  }

  function resetExportDirectory() {
    if (isNativeApp() || !state.exportDir.handle) return;
    state.exportDir.handle = null;
    state.exportDir.name = '';
    updateExportLocationUI();
    showToast('已改回浏览器默认下载文件夹。');
  }

  async function getUniqueFileHandle(directoryHandle, fileName) {
    const dotIndex = fileName.lastIndexOf('.');
    const baseName = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
    const extension = dotIndex > 0 ? fileName.slice(dotIndex) : '';
    for (let index = 0; index < 1000; index += 1) {
      const candidate = index === 0 ? fileName : baseName + ' (' + index + ')' + extension;
      try {
        await directoryHandle.getFileHandle(candidate);
      } catch (error) {
        if (error && error.name === 'NotFoundError') {
          const handle = await directoryHandle.getFileHandle(candidate, { create: true });
          return { handle: handle, name: candidate };
        }
        if (!error || error.name !== 'TypeMismatchError') throw error;
      }
    }
    throw new Error('同名文件过多，无法自动命名');
  }

  function parseBridgeResponse(response) {
    if (response && typeof response === 'object') return response;
    if (typeof response === 'string') {
      try {
        return JSON.parse(response);
      } catch (error) { /* fall through */ }
    }
    return { ok: false, error: '原生保存接口返回异常' };
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : '');
      };
      reader.onerror = function () {
        reject(reader.error || new Error('无法读取导出数据'));
      };
      reader.readAsDataURL(blob);
    });
  }

  async function saveBlobToNative(bridge, blob, fileName) {
    const mime = blob.type || 'application/octet-stream';
    const target = mime.indexOf('image/') === 0 ? 'gallery' : 'downloads';
    let token = '';
    try {
      const started = parseBridgeResponse(bridge.beginFile(fileName, mime, target));
      if (!started.ok || !started.token) throw new Error(started.error || '无法开始保存原生文件');
      token = started.token;
      for (let offset = 0; offset < blob.size; offset += NATIVE_CHUNK_BYTES) {
        const chunk = blob.slice(offset, Math.min(offset + NATIVE_CHUNK_BYTES, blob.size));
        const base64 = await blobToBase64(chunk);
        const appended = parseBridgeResponse(bridge.appendChunk(token, base64));
        if (!appended.ok) throw new Error(appended.error || '写入手机文件失败');
      }
      const finished = parseBridgeResponse(bridge.finishFile(token));
      token = '';
      if (!finished.ok) throw new Error(finished.error || '保存到手机失败');
      return {
        mode: finished.mode || target,
        fileName: finished.fileName || fileName,
        directoryName: ''
      };
    } catch (error) {
      if (token) {
        try { bridge.abortFile(token); } catch (abortError) { /* 忽略清理失败 */ }
      }
      throw error;
    }
  }

  async function saveBlob(blob, fileName) {
    if (isNativeApp()) {
      return saveBlobToNative(getNativeBridge(), blob, fileName);
    }
    if (state.exportDir.handle) {
      const allowed = await ensureDirectoryWritePermission(state.exportDir.handle);
      if (!allowed) {
        throw new Error('导出文件夹的写入权限已失效，请重新选择导出位置');
      }
      const target = await getUniqueFileHandle(state.exportDir.handle, fileName);
      const writable = await target.handle.createWritable();
      try {
        await writable.write(blob);
        await writable.close();
      } catch (error) {
        try {
          if (writable && typeof writable.abort === 'function') await writable.abort();
        } catch (abortError) { /* 忽略清理失败 */ }
        throw error;
      }
      return {
        mode: 'directory',
        fileName: target.name,
        directoryName: state.exportDir.name
      };
    }

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    return { mode: 'download', fileName: fileName, directoryName: '' };
  }

  function buildPreviewData(layout) {
    const format = state.output.format;
    const scale = Core.outputScale(
      state.image.width,
      state.image.height,
      state.output.keepOriginal,
      MAX_EXPORT_EDGE
    );
    const baseName = Core.safeBaseName(state.image.name);
    const total = layout.regions.length;
    const indexDigits = Math.max(2, String(total).length);
    const items = layout.regions.map(function (region, index) {
      return {
        region: region,
        row: region.row + 1,
        col: region.col + 1,
        title: String(index + 1).padStart(indexDigits, '0'),
        fileName: Core.outputFileName(baseName, index + 1, total, format),
        outputWidth: Math.max(1, Math.round(region.width * scale)),
        outputHeight: Math.max(1, Math.round(region.height * scale)),
        thumbUrl: ''
      };
    });
    return {
      baseName: baseName,
      format: format,
      scale: scale,
      keepOriginal: state.output.keepOriginal,
      count: total,
      items: items,
      layout: layout,
      rows: layout.rows,
      cols: layout.cols,
      mode: state.mode,
      indexDigits: indexDigits,
      zipName: Core.zipFileName(state.image.name, total),
      metadata: {
        sourceWidth: state.image.width,
        sourceHeight: state.image.height,
        axis: state.modes.long.axis
      }
    };
  }

  function buildPreviewMeta(preview) {
    const sizeLabel = preview.scale < 1
      ? '长边限制 ' + MAX_EXPORT_EDGE + ' px'
      : '原始尺寸';
    return preview.rows + ' 行 × ' + preview.cols + ' 列 · ' + preview.count
      + ' 张切图 · ' + FORMAT_LABEL[preview.format] + ' · ' + sizeLabel;
  }

  function itemLocation(preview, item) {
    if (preview.mode === 'long') {
      if (preview.rows > 1 && preview.cols === 1) return '第 ' + item.row + ' 段';
      if (preview.cols > 1 && preview.rows === 1) return '第 ' + item.col + ' 段';
    }
    if (preview.rows > 1 && preview.cols > 1) {
      return '第 ' + item.row + ' 行 · 第 ' + item.col + ' 列';
    }
    if (preview.cols > 1) return '第 ' + item.col + ' 列';
    if (preview.rows > 1) return '第 ' + item.row + ' 行';
    return '整张图片';
  }

  function defaultModalStatusText() {
    if (isNativeApp()) {
      return '图片将存入手机相册 · ZIP 将保存到下载';
    }
    if (state.exportDir.handle) {
      return '保存到文件夹「' + state.exportDir.name + '」 · 图片不会上传';
    }
    return DEFAULT_STATUS;
  }

  function zipActionLabel(preview) {
    if (isNativeApp()) return '保存 ZIP';
    return (state.exportDir.handle ? '打包保存 ' : '打包下载 ') + preview.count + ' 张';
  }

  function exportResultStatus(result) {
    if (result && result.mode === 'gallery') {
      return '已保存到相册：' + result.fileName;
    }
    if (result && result.mode === 'downloads') {
      return '已保存到下载文件夹：' + result.fileName;
    }
    if (result && result.mode === 'directory') {
      return '已保存到「' + result.directoryName + '」：' + result.fileName;
    }
    return '已开始下载：' + (result ? result.fileName : '');
  }

  function setModalStatus(text, kind, resetAfter) {
    if (state.modalStatusTimer) {
      clearTimeout(state.modalStatusTimer);
      state.modalStatusTimer = null;
    }
    const tone = kind || 'info';
    dom.modalStatus.classList.toggle('is-error', tone === 'error');
    dom.modalStatus.classList.toggle('is-success', tone === 'success');
    dom.modalStatusText.textContent = text;
    const icon = dom.modalStatus.querySelector('use');
    if (icon) {
      icon.setAttribute('href', tone === 'error' ? '#i-info' : tone === 'success' ? '#i-check' : '#i-lock');
    }
    if (resetAfter && resetAfter > 0) {
      state.modalStatusTimer = setTimeout(function () {
        state.modalStatusTimer = null;
        if (dom.previewDialog.open && !state.previewBusy) {
          setModalStatus(defaultModalStatusText(), 'info');
        }
      }, resetAfter);
    }
  }

  function resetModalStatus() {
    setModalStatus(defaultModalStatusText(), 'info');
  }

  function setModalBusy(busy) {
    state.previewBusy = busy;
    dom.previewDialog.classList.toggle('is-busy', busy);
    dom.previewClose.disabled = busy;
    dom.previewCloseFooter.disabled = busy;
    dom.downloadZipBtn.disabled = busy;
    dom.saveAllGalleryBtn.disabled = busy;
    dom.previewGrid.querySelectorAll('.thumb-download').forEach(function (button) {
      button.disabled = busy;
    });
    if (!busy && state.preview) {
      dom.zipLabel.textContent = zipActionLabel(state.preview);
    }
  }

  function cleanupPreview() {
    if (state.modalStatusTimer) {
      clearTimeout(state.modalStatusTimer);
      state.modalStatusTimer = null;
    }
    const preview = state.preview;
    if (preview) {
      preview.items.forEach(function (item) {
        if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
      });
    }
    state.preview = null;
    state.previewBusy = false;
    dom.previewGrid.replaceChildren();
    dom.previewMeta.textContent = '';
    dom.previewDialog.classList.remove('is-busy');
    dom.previewClose.disabled = false;
    dom.previewCloseFooter.disabled = false;
    dom.downloadZipBtn.disabled = false;
    dom.zipBtn && dom.zipBtn.classList.remove('is-busy');
    dom.zipLabel.textContent = isNativeApp() ? '保存 ZIP' : '打包下载';
    dom.downloadZipBtn.classList.remove('is-busy');
    dom.saveAllGalleryBtn.classList.remove('is-busy');
    dom.saveAllGalleryBtn.disabled = false;
    dom.saveAllGalleryLabel.textContent = '全部存相册';
    resetModalStatus();
    syncBodyLock();
  }

  function openPreviewDialog() {
    if (!dom.previewDialog.open) {
      dom.previewDialog.showModal();
      syncBodyLock();
    }
    dom.previewBody.scrollTop = 0;
  }

  function attemptClosePreview() {
    if (state.previewBusy || state.generating) return;
    if (dom.previewDialog.open) dom.previewDialog.close();
  }

  function showPreviewLoading(preview) {
    dom.previewMeta.textContent = buildPreviewMeta(preview);
    const loading = createElement('div', 'preview-loading');
    loading.setAttribute('role', 'status');
    loading.appendChild(createElement('span', 'spinner'));
    loading.appendChild(createElement('strong', '', '正在生成切图预览'));
    const text = createElement('span', 'preview-loading-text', '0 / ' + preview.count);
    loading.appendChild(text);
    loading.appendChild(createElement('span', 'preview-loading-note', '正在裁切并生成缩略图，图片不会离开本机。'));
    dom.previewGrid.replaceChildren(loading);
    dom.previewBody.scrollTop = 0;
    setModalStatus('正在生成切图预览 0 / ' + preview.count, 'info');
    return text;
  }

  function renderPreviewDialog(preview) {
    dom.previewMeta.textContent = buildPreviewMeta(preview);
    const saveToDirectory = Boolean(state.exportDir.handle);
    const actionWord = saveToDirectory ? '保存' : '下载';
    const fragment = document.createDocumentFragment();
    preview.items.forEach(function (item, index) {
      const tile = createElement('article', 'preview-tile');
      tile.title = item.fileName;

      const thumb = createElement('div', 'preview-thumb');
      const image = document.createElement('img');
      image.src = item.thumbUrl;
      image.alt = '切图 ' + item.title + '：' + itemLocation(preview, item);
      image.loading = 'lazy';
      image.decoding = 'async';
      thumb.appendChild(image);
      thumb.appendChild(createElement('span', 'preview-index', item.title));
      tile.appendChild(thumb);

      const info = createElement('div', 'preview-tile-info');
      const copy = createElement('div', 'preview-tile-copy');
      copy.appendChild(createElement('strong', '', '切片 ' + item.title));
      copy.appendChild(createElement(
        'span',
        '',
        itemLocation(preview, item) + ' · ' + item.outputWidth + ' × ' + item.outputHeight + ' px'
      ));
      info.appendChild(copy);

      const download = createElement('button', 'thumb-download');
      download.type = 'button';
      download.dataset.previewIndex = String(index);
      download.title = actionWord + '切片 ' + item.title;
      download.setAttribute('aria-label', actionWord + '切片 ' + item.title + '（' + item.fileName + '）');
      download.appendChild(createIcon('download'));
      info.appendChild(download);

      tile.appendChild(info);
      fragment.appendChild(tile);
    });
    dom.previewGrid.replaceChildren(fragment);
    dom.previewBody.scrollTop = 0;
    dom.zipLabel.textContent = zipActionLabel(preview);
    dom.saveAllGalleryLabel.textContent = '全部存相册';
    dom.saveAllGalleryBtn.classList.remove('is-busy');
    if (isNativeApp()) {
      dom.downloadZipBtn.title = '将 ZIP 保存到手机下载文件夹';
    } else {
      dom.downloadZipBtn.title = saveToDirectory
        ? '将 ZIP 保存到文件夹「' + state.exportDir.name + '」'
        : '将 ZIP 下载到浏览器默认下载文件夹';
    }
    resetModalStatus();
  }

  async function generatePreview() {
    if (state.generating || state.previewBusy || dom.previewDialog.open) return;
    if (!state.image) {
      showToast('请先选择一张图片。', 'error');
      return;
    }
    const layout = getLayout();
    if (!layout) return;
    const preview = buildPreviewData(layout);
    state.preview = preview;
    state.generating = true;
    setGenerateBusy(true, '正在生成预览…');

    try {
      openPreviewDialog();
      setModalBusy(true);
      dom.downloadZipBtn.classList.add('is-busy');
      dom.zipLabel.textContent = '正在生成预览…';
      setModalStatus('正在生成切图预览 0 / ' + preview.count, 'info');
      const loadingText = showPreviewLoading(preview);
      await yieldToUI();

      for (let index = 0; index < preview.items.length; index += 1) {
        const item = preview.items[index];
        if (state.preview !== preview) throw new Error('预览会话已结束');
        const thumbnailScale = Math.min(1, THUMB_MAX / Math.max(item.region.width, item.region.height));
        const canvas = drawRegionCanvas(item.region, thumbnailScale, preview.format === 'jpeg');
        const blob = await canvasToBlob(canvas, 'image/png');
        item.thumbUrl = URL.createObjectURL(blob);
        const progress = index + 1;
        if (loadingText) loadingText.textContent = progress + ' / ' + preview.count;
        dom.modalStatusText.textContent = '正在生成切图预览 ' + progress + ' / ' + preview.count;
        await yieldToUI();
      }

      if (state.preview !== preview) return;
      renderPreviewDialog(preview);
      dom.downloadZipBtn.classList.remove('is-busy');
      setModalBusy(false);
      state.generating = false;
      setGenerateBusy(false);
    } catch (error) {
      console.error(error);
      state.generating = false;
      setGenerateBusy(false);
      state.previewBusy = false;
      dom.downloadZipBtn.classList.remove('is-busy');
      if (dom.previewDialog.open) {
        dom.previewDialog.close();
      } else {
        cleanupPreview();
      }
      window.setTimeout(function () {
        showToast('生成预览失败：' + (error && error.message ? error.message : '请换一张图片重试。'), 'error');
      }, 60);
    }
  }

  async function downloadPreviewItem(index, button) {
    const preview = state.preview;
    if (!preview || state.previewBusy) return;
    const item = preview.items[index];
    if (!item) return;
    setModalBusy(true);
    if (button) button.classList.add('is-busy');
    setModalStatus('正在导出切片 ' + item.title + '…', 'info');
    let succeeded = false;
    let savedResult = null;
    let errorMessage = '';
    try {
      const canvas = drawRegionCanvas(item.region, preview.scale, preview.format === 'jpeg');
      const mime = MIME[preview.format] || MIME.png;
      const quality = preview.format === 'png' ? undefined : state.output.quality;
      const blob = await canvasToBlob(canvas, mime, quality);
      savedResult = await saveBlob(blob, item.fileName);
      succeeded = true;
    } catch (error) {
      console.error(error);
      errorMessage = error && error.message ? error.message : '导出失败';
    } finally {
      if (button) button.classList.remove('is-busy');
      setModalBusy(false);
      if (succeeded) {
        setModalStatus(exportResultStatus(savedResult), 'success', 3200);
      } else {
        setModalStatus('导出失败：' + errorMessage, 'error');
      }
    }
  }

  async function saveAllToGallery() {
    const preview = state.preview;
    if (!preview || state.previewBusy || !isNativeApp()) return;
    setModalBusy(true);
    dom.saveAllGalleryBtn.classList.add('is-busy');
    dom.saveAllGalleryLabel.textContent = '正在保存到相册…';
    setModalStatus('正在准备保存到相册…', 'info');
    let savedCount = 0;
    let succeeded = false;
    let errorMessage = '';
    try {
      for (let index = 0; index < preview.items.length; index += 1) {
        if (state.preview !== preview) throw new Error('预览会话已结束');
        const item = preview.items[index];
        dom.saveAllGalleryLabel.textContent = '正在保存 ' + (index + 1) + ' / ' + preview.count;
        dom.modalStatusText.textContent = '正在保存到相册 ' + (index + 1) + ' / ' + preview.count;
        await yieldToUI();
        const canvas = drawRegionCanvas(item.region, preview.scale, preview.format === 'jpeg');
        const mime = MIME[preview.format] || MIME.png;
        const quality = preview.format === 'png' ? undefined : state.output.quality;
        const blob = await canvasToBlob(canvas, mime, quality);
        const saved = await saveBlob(blob, item.fileName);
        if (!saved || saved.mode !== 'gallery') throw new Error('保存目标不是手机相册');
        savedCount = index + 1;
        await yieldToUI();
      }
      succeeded = true;
    } catch (error) {
      console.error(error);
      errorMessage = error && error.message ? error.message : '保存到相册失败';
    } finally {
      dom.saveAllGalleryBtn.classList.remove('is-busy');
      dom.saveAllGalleryLabel.textContent = '全部存相册';
      setModalBusy(false);
      if (succeeded) {
        setModalStatus('已保存 ' + savedCount + ' 张到相册', 'success', 3600);
      } else {
        setModalStatus(
          '保存到相册失败：' + errorMessage + (savedCount ? '（已保存 ' + savedCount + ' 张）' : ''),
          'error'
        );
      }
    }
  }

  async function downloadZip() {
    const preview = state.preview;
    if (!preview || state.previewBusy) return;
    setModalBusy(true);
    dom.downloadZipBtn.classList.add('is-busy');
    dom.zipLabel.textContent = '正在打包 0 / ' + preview.count;
    setModalStatus('正在准备 ZIP 打包…', 'info');
    const files = [];
    let succeeded = false;
    let savedResult = null;
    let errorMessage = '';
    try {
      for (let index = 0; index < preview.items.length; index += 1) {
        const item = preview.items[index];
        if (state.preview !== preview) throw new Error('预览会话已结束');
        dom.zipLabel.textContent = '正在打包 ' + (index + 1) + ' / ' + preview.count;
        dom.modalStatusText.textContent = '正在导出并打包 ' + (index + 1) + ' / ' + preview.count;
        await yieldToUI();
        const canvas = drawRegionCanvas(item.region, preview.scale, preview.format === 'jpeg');
        const mime = MIME[preview.format] || MIME.png;
        const quality = preview.format === 'png' ? undefined : state.output.quality;
        const blob = await canvasToBlob(canvas, mime, quality);
        const buffer = await blob.arrayBuffer();
        files.push({ name: item.fileName, data: new Uint8Array(buffer) });
        await yieldToUI();
      }
      dom.zipLabel.textContent = '正在整理 ZIP…';
      dom.modalStatusText.textContent = '正在整理 ZIP 文件…';
      await yieldToUI();
      const zipBytes = Core.buildZip(files);
      const zipBlob = new Blob([zipBytes], { type: 'application/zip' });
      savedResult = await saveBlob(zipBlob, preview.zipName);
      succeeded = true;
    } catch (error) {
      console.error(error);
      errorMessage = error && error.message ? error.message : '打包失败';
    } finally {
      dom.zipLabel.textContent = zipActionLabel(preview);
      dom.downloadZipBtn.classList.remove('is-busy');
      setModalBusy(false);
      if (succeeded) {
        setModalStatus(exportResultStatus(savedResult), 'success', 3200);
      } else {
        setModalStatus('打包失败：' + errorMessage, 'error');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 使用说明
  // ---------------------------------------------------------------------------

  function openHelpDialog() {
    if (dom.previewDialog.open || dom.helpDialog.open) return;
    dom.helpDialog.showModal();
    syncBodyLock();
  }

  function closeHelpDialog() {
    if (dom.helpDialog.open) dom.helpDialog.close();
  }

  // ---------------------------------------------------------------------------
  // 事件绑定
  // ---------------------------------------------------------------------------

  function bindEvents() {
    dom.tabs.addEventListener('click', function (event) {
      const tab = event.target.closest('[data-mode]');
      if (!tab) return;
      switchMode(tab.dataset.mode);
    });

    dom.tabs.addEventListener('keydown', function (event) {
      const current = event.target.closest('.tab');
      if (!current) return;
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      const tabs = Array.from(dom.tabs.querySelectorAll('.tab'));
      let index = tabs.indexOf(current);
      if (event.key === 'ArrowRight') index = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') index = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = tabs.length - 1;
      event.preventDefault();
      tabs[index].focus();
      switchMode(tabs[index].dataset.mode);
    });

    [dom.headerChangeBtn, dom.changeImageBtn, dom.emptyChooseBtn, dom.quickDropBtn].forEach(function (button) {
      if (button) button.addEventListener('click', chooseFile);
    });

    dom.emptyDemoBtn.addEventListener('click', function () {
      loadDemoImage({ showErrors: true });
    });

    dom.fileInput.addEventListener('change', function (event) {
      const file = event.target.files && event.target.files[0];
      if (file) handleUpload(file);
      dom.fileInput.value = '';
    });

    let fileDragDepth = 0;
    function hasFiles(event) {
      const transfer = event.dataTransfer;
      if (!transfer) return false;
      const types = Array.from(transfer.types || []).map(function (type) {
        return String(type).toLowerCase();
      });
      return types.indexOf('files') >= 0 || Boolean(transfer.files && transfer.files.length);
    }
    function clearDragState() {
      fileDragDepth = 0;
      dom.stage.classList.remove('is-dragover');
      if (dom.quickDropBtn) dom.quickDropBtn.classList.remove('is-dragover');
    }
    window.addEventListener('dragenter', function (event) {
      if (!hasFiles(event) || isModalOpen()) return;
      event.preventDefault();
      fileDragDepth += 1;
      dom.stage.classList.add('is-dragover');
      if (dom.quickDropBtn) dom.quickDropBtn.classList.add('is-dragover');
    });
    window.addEventListener('dragover', function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (isModalOpen()) {
        event.dataTransfer.dropEffect = 'none';
        return;
      }
      event.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', function (event) {
      if (!hasFiles(event)) return;
      if (!event.relatedTarget) {
        clearDragState();
        return;
      }
      fileDragDepth = Math.max(0, fileDragDepth - 1);
      if (fileDragDepth === 0) {
        dom.stage.classList.remove('is-dragover');
        if (dom.quickDropBtn) dom.quickDropBtn.classList.remove('is-dragover');
      }
    });
    window.addEventListener('drop', function (event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      clearDragState();
      if (isModalOpen()) return;
      const files = event.dataTransfer.files;
      if (files && files.length) {
        if (files.length > 1) showToast('一次处理一张图片，已选取第一张。');
        handleUpload(files[0]);
      }
    });
    window.addEventListener('dragend', clearDragState);

    window.addEventListener('paste', function (event) {
      if (isModalOpen()) return;
      const items = event.clipboardData && event.clipboardData.items;
      if (!items) return;
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        if (item.type && item.type.indexOf('image/') === 0) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            handleUpload(file);
          }
          break;
        }
      }
    });

    dom.modeGrid.addEventListener('click', function (event) {
      const button = event.target.closest('[data-grid-step]');
      if (!button) return;
      const grid = state.modes.grid;
      const axis = button.dataset.gridStep;
      const delta = Number(button.dataset.delta);
      setGridCount(axis, (axis === 'rows' ? grid.rows : grid.cols) + delta);
    });

    dom.rowsInput.addEventListener('change', function () { setGridCount('rows', dom.rowsInput.value); });
    dom.colsInput.addEventListener('change', function () { setGridCount('cols', dom.colsInput.value); });

    dom.modeLong.addEventListener('click', function (event) {
      const axisButton = event.target.closest('[data-long-axis]');
      if (axisButton) {
        setLongAxis(axisButton.dataset.longAxis);
        return;
      }
      const methodButton = event.target.closest('[data-long-method]');
      if (methodButton) {
        setLongMethod(methodButton.dataset.longMethod);
        return;
      }
      const countButton = event.target.closest('[data-long-count-delta]');
      if (countButton) {
        setLongCount(state.modes.long.count + Number(countButton.dataset.longCountDelta));
      }
    });

    dom.longCountInput.addEventListener('change', function () { setLongCount(dom.longCountInput.value); });
    dom.longSizeInput.addEventListener('change', function () { setLongSize(dom.longSizeInput.value); });

    [dom.rowsInput, dom.colsInput, dom.longCountInput, dom.longSizeInput, dom.qualityRange].forEach(function (input) {
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          input.blur();
        }
      });
    });

    dom.addXLineBtn.addEventListener('click', function () { addFreeCut('x'); });
    dom.addYLineBtn.addEventListener('click', function () { addFreeCut('y'); });
    dom.removeXLineBtn.addEventListener('click', function () { removeLastFreeCut('x'); });
    dom.removeYLineBtn.addEventListener('click', function () { removeLastFreeCut('y'); });

    dom.lineSettingsToggle.addEventListener('click', function () {
      setLineSettingsOpen(!state.lineSettingsOpen);
    });

    dom.lineSettingsList.addEventListener('change', function (event) {
      const input = event.target.closest('[data-cut-input]');
      if (!input) return;
      const row = input.closest('.line-row');
      setCutByPixel(row.dataset.axis, Number(row.dataset.index), input.value);
    });

    dom.lineSettingsList.addEventListener('click', function (event) {
      const remove = event.target.closest('[data-remove-axis]');
      if (remove) {
        removeFreeCut(remove.dataset.removeAxis, Number(remove.dataset.removeIndex));
        return;
      }
      const tool = event.target.closest('[data-line-action]');
      if (!tool) return;
      const action = tool.dataset.lineAction;
      if (action === 'equal' || action === 'rebuild') {
        equalizeCurrentCuts();
        return;
      }
      if (action === 'import-grid') {
        importGridToFree();
        return;
      }
      if (action === 'clear') {
        if (tool.dataset.confirm !== '1') {
          tool.dataset.confirm = '1';
          const label = tool.querySelector('.line-tool-label');
          if (label) label.textContent = '再点一次确认';
          tool.classList.add('is-danger');
          window.setTimeout(function () {
            if (!tool.isConnected) return;
            tool.dataset.confirm = '';
            if (label) label.textContent = '清空切线';
          }, 2600);
          return;
        }
        clearFreeCuts();
      }
    });

    dom.cutLayer.addEventListener('pointerdown', beginDrag);
    dom.cutLayer.addEventListener('keydown', function (event) {
      const line = event.target.closest('.cut-line');
      if (!line) return;
      const axis = line.dataset.axis;
      const index = Number(line.dataset.index);
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (state.mode === 'free') {
          event.preventDefault();
          removeFreeCut(axis, index);
        } else if (event.key === 'Backspace') {
          event.preventDefault();
        }
        return;
      }
      updateLineInputFromKeyboardEvent(event, axis, index);
    });
    dom.cutLayer.addEventListener('lostpointercapture', function (event) {
      if (state.drag && state.drag.target === event.target) finishDrag(event);
    });

    window.addEventListener('pointermove', moveDrag, { passive: false });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);

    dom.keepOriginal.addEventListener('change', function () {
      state.output.keepOriginal = dom.keepOriginal.checked;
      updateExportUI();
    });

    dom.formatSelect.addEventListener('change', function () {
      state.output.format = dom.formatSelect.value;
      updateExportUI();
    });

    dom.qualityRange.addEventListener('input', function () {
      const value = Number(dom.qualityRange.value);
      state.output.quality = clampNumber(value / 100, 0.6, 1);
      dom.qualityValue.textContent = Math.round(state.output.quality * 100) + '%';
    });

    dom.chooseExportDirBtn.addEventListener('click', chooseExportDirectory);
    dom.resetExportDirBtn.addEventListener('click', resetExportDirectory);

    dom.generateBtn.addEventListener('click', generatePreview);

    dom.previewClose.addEventListener('click', attemptClosePreview);
    dom.previewCloseFooter.addEventListener('click', attemptClosePreview);
    dom.previewDialog.addEventListener('cancel', function (event) {
      if (state.previewBusy || state.generating) event.preventDefault();
    });
    dom.previewDialog.addEventListener('click', function (event) {
      if (event.target === dom.previewDialog) attemptClosePreview();
    });
    dom.previewDialog.addEventListener('close', cleanupPreview);

    dom.previewGrid.addEventListener('click', function (event) {
      const button = event.target.closest('[data-preview-index]');
      if (!button) return;
      downloadPreviewItem(Number(button.dataset.previewIndex), button);
    });

    dom.downloadZipBtn.addEventListener('click', downloadZip);
    dom.saveAllGalleryBtn.addEventListener('click', saveAllToGallery);

    dom.headerHelpBtn.addEventListener('click', openHelpDialog);
    dom.helpClose.addEventListener('click', closeHelpDialog);
    dom.helpCloseFooter.addEventListener('click', closeHelpDialog);
    dom.helpDialog.addEventListener('click', function (event) {
      if (event.target === dom.helpDialog) closeHelpDialog();
    });
    dom.helpDialog.addEventListener('close', syncBodyLock);

    window.addEventListener('beforeunload', function () {
      if (state.image && state.image.url) URL.revokeObjectURL(state.image.url);
      if (state.preview) {
        state.preview.items.forEach(function (item) {
          if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
        });
      }
    });
  }

  function switchMode(mode) {
    if (!['grid', 'long', 'free'].includes(mode) || mode === state.mode) return;
    if (mode === 'free' && !state.modes.free.dirty && state.image) {
      state.modes.free.xCuts = state.modes.grid.xCuts.slice();
      state.modes.free.yCuts = state.modes.grid.yCuts.slice();
    }
    state.mode = mode;
    refreshUI();
  }

  function observeResize() {
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(function () {
        fitImage();
      });
      observer.observe(dom.viewport);
    }
    window.addEventListener('resize', fitImage);
  }

  // ---------------------------------------------------------------------------
  // 示例图片：程序绘制的山野清晨（不依赖外部图片文件）
  // ---------------------------------------------------------------------------

  function seededRandom(seed) {
    let value = seed >>> 0;
    return function () {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function fillRidge(context, points, bottom, fillStyle) {
    const first = points[0];
    const last = points[points.length - 1];
    context.save();
    context.beginPath();
    context.moveTo(first[0], first[1]);
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      const middle = (previous[0] + current[0]) / 2;
      context.bezierCurveTo(middle, previous[1], middle, current[1], current[0], current[1]);
    }
    context.lineTo(last[0], bottom);
    context.lineTo(first[0], bottom);
    context.closePath();
    context.fillStyle = fillStyle;
    context.fill();
    context.restore();
  }

  function ridgeYAt(points, x) {
    if (x <= points[0][0]) return points[0][1];
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      if (x <= current[0]) {
        const ratio = (x - previous[0]) / Math.max(1, current[0] - previous[0]);
        return previous[1] + (current[1] - previous[1]) * ratio;
      }
    }
    return points[points.length - 1][1];
  }

  function drawPine(context, x, baseY, height, width, color) {
    const top = baseY - height;
    context.save();
    context.fillStyle = color;
    context.fillRect(x - 1.2, baseY - height * 0.22, 2.4, height * 0.32);
    context.beginPath();
    context.moveTo(x, top);
    context.lineTo(x + width * 0.22, top + height * 0.26);
    context.lineTo(x + width * 0.11, top + height * 0.26);
    context.lineTo(x + width * 0.35, top + height * 0.55);
    context.lineTo(x + width * 0.16, top + height * 0.55);
    context.lineTo(x + width * 0.5, baseY - height * 0.08);
    context.lineTo(x - width * 0.5, baseY - height * 0.08);
    context.lineTo(x - width * 0.16, top + height * 0.55);
    context.lineTo(x - width * 0.35, top + height * 0.55);
    context.lineTo(x - width * 0.11, top + height * 0.26);
    context.lineTo(x - width * 0.22, top + height * 0.26);
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawFern(context, x0, y0, cx, cy, x1, y1, size, color, highlight) {
    const steps = 18;
    context.save();
    context.strokeStyle = color;
    context.lineCap = 'round';
    context.lineWidth = Math.max(2, size * 0.045);
    context.beginPath();
    context.moveTo(x0, y0);
    context.quadraticCurveTo(cx, cy, x1, y1);
    context.stroke();

    for (let index = 2; index <= steps; index += 1) {
      const t = index / steps;
      const mt = 1 - t;
      const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
      const dx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
      const dy = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
      const tangent = Math.atan2(dy, dx);
      const normal = tangent + Math.PI / 2;
      const leafLength = size * (0.95 * (Math.sin(Math.PI * t) * 0.87 + 0.13)) * (1 - t * 0.15);
      for (let side = -1; side <= 1; side += 2) {
        const tipX = x + Math.cos(normal) * side * leafLength * 0.95 + Math.cos(tangent) * leafLength * 0.18;
        const tipY = y + Math.sin(normal) * side * leafLength * 0.95 + Math.sin(tangent) * leafLength * 0.18;
        const centerX = (x + tipX) / 2;
        const centerY = (y + tipY) / 2;
        context.save();
        context.translate(centerX, centerY);
        context.rotate(tangent + Math.PI / 2 * -side * 0.8);
        context.fillStyle = highlight && index % 2 === 0 ? highlight : color;
        context.globalAlpha = 0.92;
        context.beginPath();
        context.ellipse(0, 0, leafLength * 0.56, leafLength * 0.17, 0, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
    }
    context.restore();
  }

  function drawDemoScene(context) {
    const W = 1600;
    const H = 1000;
    const sunX = 1120;
    const sunY = 286;
    const random = seededRandom(20261228);

    // 天空
    let gradient = context.createLinearGradient(0, 0, 0, 720);
    gradient.addColorStop(0, '#DBEBE5');
    gradient.addColorStop(0.28, '#F3E8D8');
    gradient.addColorStop(0.55, '#F6D5B5');
    gradient.addColorStop(0.78, '#F0BB95');
    gradient.addColorStop(1, '#E9A680');
    context.fillStyle = gradient;
    context.fillRect(0, 0, W, H);

    // 阳光薄雾
    gradient = context.createRadialGradient(1180, 230, 30, 1180, 230, 820);
    gradient.addColorStop(0, 'rgba(255, 246, 225, 0.8)');
    gradient.addColorStop(0.28, 'rgba(255, 230, 194, 0.3)');
    gradient.addColorStop(0.68, 'rgba(255, 211, 165, 0.06)');
    gradient.addColorStop(1, 'rgba(255, 200, 150, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, W, H);

    // 太阳光晕与太阳
    gradient = context.createRadialGradient(sunX, sunY, 10, sunX, sunY, 400);
    gradient.addColorStop(0, 'rgba(255, 250, 226, 0.96)');
    gradient.addColorStop(0.2, 'rgba(255, 238, 191, 0.58)');
    gradient.addColorStop(0.55, 'rgba(255, 212, 152, 0.17)');
    gradient.addColorStop(1, 'rgba(255, 190, 130, 0)');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(sunX, sunY, 400, 0, Math.PI * 2);
    context.fill();

    gradient = context.createRadialGradient(sunX - 24, sunY - 28, 8, sunX, sunY, 100);
    gradient.addColorStop(0, '#FFFDF0');
    gradient.addColorStop(0.62, '#FFF2CC');
    gradient.addColorStop(1, '#FFE2A4');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(sunX, sunY, 88, 0, Math.PI * 2);
    context.fill();

    context.strokeStyle = 'rgba(255, 247, 217, 0.34)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(sunX, sunY, 114, 0, Math.PI * 2);
    context.stroke();

    // 云
    context.save();
    context.filter = 'blur(26px)';
    context.fillStyle = 'rgba(255, 245, 233, 0.56)';
    function cloud(x, y, rx, ry, alpha) {
      context.globalAlpha = alpha;
      context.beginPath();
      context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      context.fill();
    }
    cloud(250, 223, 200, 28, 0.55);
    cloud(430, 252, 160, 22, 0.46);
    cloud(1440, 158, 250, 23, 0.42);
    cloud(980, 126, 130, 17, 0.4);
    cloud(730, 310, 180, 18, 0.23);
    context.restore();

    // 飞鸟
    context.save();
    context.strokeStyle = 'rgba(39, 81, 70, 0.58)';
    context.lineWidth = 2.5;
    context.lineCap = 'round';
    [
      [1070, 196, 17], [1132, 178, 13], [1044, 234, 11],
      [772, 168, 12], [714, 190, 9], [842, 136, 8],
      [1310, 250, 9]
    ].forEach(function (bird) {
      const x = bird[0];
      const y = bird[1];
      const size = bird[2];
      context.beginPath();
      context.moveTo(x - size, y);
      context.quadraticCurveTo(x - size * 0.45, y - size * 0.58, x, y);
      context.quadraticCurveTo(x + size * 0.45, y - size * 0.58, x + size, y);
      context.stroke();
    });
    context.restore();

    // 远山
    const farPoints = [
      [0, 562], [170, 506], [332, 548], [520, 478], [700, 540],
      [900, 494], [1080, 552], [1270, 490], [1450, 530], [1600, 512]
    ];
    const farMountain = context.createLinearGradient(0, 470, 0, 660);
    farMountain.addColorStop(0, '#93B6AA');
    farMountain.addColorStop(1, '#6D9A8E');
    fillRidge(context, farPoints, 700, farMountain);

    // 远山雾气
    gradient = context.createLinearGradient(0, 552, 0, 684);
    gradient.addColorStop(0, 'rgba(255, 238, 221, 0)');
    gradient.addColorStop(0.48, 'rgba(255, 233, 210, 0.42)');
    gradient.addColorStop(1, 'rgba(255, 232, 207, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 548, W, 142);

    // 中景山体
    const midPoints = [
      [0, 642], [180, 592], [350, 638], [540, 566], [735, 630],
      [930, 570], [1130, 634], [1320, 586], [1460, 614], [1600, 596]
    ];
    const midMountain = context.createLinearGradient(0, 560, 0, 675);
    midMountain.addColorStop(0, '#4B8276');
    midMountain.addColorStop(1, '#2B5B52');
    fillRidge(context, midPoints, 700, midMountain);

    // 湖面
    gradient = context.createLinearGradient(0, 650, 0, 900);
    gradient.addColorStop(0, '#EFD7BD');
    gradient.addColorStop(0.17, '#D6C0A7');
    gradient.addColorStop(0.42, '#85A79A');
    gradient.addColorStop(0.72, '#41796E');
    gradient.addColorStop(1, '#1E5148');
    context.fillStyle = gradient;
    context.fillRect(0, 650, W, 350);

    // 湖面雾气与地平线
    gradient = context.createLinearGradient(0, 638, 0, 680);
    gradient.addColorStop(0, 'rgba(255, 241, 224, 0.08)');
    gradient.addColorStop(0.4, 'rgba(255, 239, 221, 0.46)');
    gradient.addColorStop(1, 'rgba(255, 233, 210, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 634, W, 62);

    // 太阳在水面的光带
    gradient = context.createLinearGradient(0, 652, 0, 838);
    gradient.addColorStop(0, 'rgba(255, 237, 197, 0.6)');
    gradient.addColorStop(0.36, 'rgba(255, 221, 169, 0.26)');
    gradient.addColorStop(1, 'rgba(255, 205, 146, 0)');
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(sunX - 56, 652);
    context.lineTo(sunX + 56, 652);
    context.lineTo(sunX + 255, 842);
    context.lineTo(sunX - 255, 842);
    context.closePath();
    context.fill();

    // 水面波光
    for (let index = 0; index < 18; index += 1) {
      const y = 664 + index * 9;
      const halfWidth = 26 + index * 8.5 + (index % 3) * 12;
      context.fillStyle = 'rgba(255, 246, 220, ' + Math.max(0.08, 0.5 - index * 0.022) + ')';
      context.beginPath();
      context.ellipse(sunX + Math.sin(index * 1.7) * 17, y, halfWidth, 2.4, 0, 0, Math.PI * 2);
      context.fill();
    }
    for (let index = 0; index < 14; index += 1) {
      const y = 677 + index * 11;
      const x = 120 + random() * 1360;
      const width = 55 + random() * 155;
      context.fillStyle = index % 2 === 0
        ? 'rgba(255, 238, 208, 0.12)'
        : 'rgba(24, 65, 56, 0.15)';
      context.beginPath();
      context.ellipse(x, y, width, 2.6, 0, 0, Math.PI * 2);
      context.fill();
    }

    // 对岸与远处的暗色岸线
    context.save();
    context.fillStyle = 'rgba(29, 64, 54, 0.35)';
    context.beginPath();
    context.moveTo(0, 650);
    context.quadraticCurveTo(180, 642, 320, 654);
    context.quadraticCurveTo(460, 662, 570, 652);
    context.lineTo(570, 659);
    context.quadraticCurveTo(430, 673, 300, 664);
    context.quadraticCurveTo(160, 656, 0, 664);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(1600, 650);
    context.quadraticCurveTo(1460, 644, 1330, 655);
    context.quadraticCurveTo(1210, 663, 1110, 654);
    context.lineTo(1110, 660);
    context.quadraticCurveTo(1250, 673, 1410, 663);
    context.quadraticCurveTo(1480, 657, 1600, 663);
    context.closePath();
    context.fill();
    context.restore();

    // 近景山脊的树
    const foregroundPoints = [
      [0, 866], [190, 824], [410, 850], [650, 808], [880, 858],
      [1110, 824], [1350, 852], [1600, 826]
    ];
    for (let index = 0; index < 22; index += 1) {
      const x = 22 + random() * 1556;
      const height = 38 + random() * 82;
      const width = height * (0.38 + random() * 0.12);
      const base = ridgeYAt(foregroundPoints, x) + 18;
      const alpha = 0.66 + random() * 0.22;
      drawPine(context, x, base, height, width, 'rgba(14, 49, 41, ' + alpha.toFixed(2) + ')');
    }

    // 近景山坡
    gradient = context.createLinearGradient(0, 790, 0, 1000);
    gradient.addColorStop(0, '#2E5E51');
    gradient.addColorStop(0.44, '#1B4339');
    gradient.addColorStop(1, '#0E2B25');
    fillRidge(context, foregroundPoints, 1000, gradient);

    // 山坡边缘的薄光
    context.save();
    context.strokeStyle = 'rgba(118, 172, 137, 0.22)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(foregroundPoints[0][0], foregroundPoints[0][1]);
    for (let index = 1; index < foregroundPoints.length; index += 1) {
      const previous = foregroundPoints[index - 1];
      const current = foregroundPoints[index];
      const middle = (previous[0] + current[0]) / 2;
      context.bezierCurveTo(middle, previous[1], middle, current[1], current[0], current[1]);
    }
    context.stroke();
    context.restore();

    // 前景蕨类
    drawFern(context, -30, 1035, 324, 790, 370, 334, 108, '#234F42', '#3C6E59');
    drawFern(context, 20, 1000, 190, 842, 118, 512, 84, '#1C473B', '#356A55');
    drawFern(context, 260, 1040, 560, 950, 665, 706, 68, '#275344', '#3B6D58');
    drawFern(context, 1630, 1040, 1310, 790, 1268, 382, 112, '#214D40', '#3B6E59');
    drawFern(context, 1600, 1000, 1440, 850, 1500, 594, 80, '#1B463A', '#356A55');
    drawFern(context, 1370, 1040, 1110, 950, 1040, 700, 62, '#275344', '#3A6A56');

    // 草丛与暖色小花
    context.save();
    for (let index = 0; index < 95; index += 1) {
      const x = random() * W;
      const baseY = 1000 - random() * 45;
      const height = 14 + random() * 30;
      context.strokeStyle = 'rgba(80, 128, 96, ' + (0.18 + random() * 0.2).toFixed(2) + ')';
      context.lineWidth = 1.4;
      context.beginPath();
      context.moveTo(x, baseY);
      context.quadraticCurveTo(x + (random() - 0.5) * 10, baseY - height * 0.55, x + (random() - 0.5) * 22, baseY - height);
      context.stroke();
    }
    for (let index = 0; index < 20; index += 1) {
      const x = 120 + random() * 1360;
      const y = 906 + random() * 76;
      const radius = 1.4 + random() * 2;
      context.fillStyle = index % 3 === 0
        ? 'rgba(255, 224, 156, 0.7)'
        : 'rgba(255, 194, 132, 0.58)';
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();

    // 前景薄雾
    gradient = context.createLinearGradient(0, 888, 0, 968);
    gradient.addColorStop(0, 'rgba(205, 219, 194, 0)');
    gradient.addColorStop(0.5, 'rgba(196, 215, 191, 0.08)');
    gradient.addColorStop(1, 'rgba(205, 219, 194, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 880, W, 100);

    // 轻微暗角
    gradient = context.createRadialGradient(800, 440, 250, 800, 490, 980);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(0.7, 'rgba(8, 26, 17, 0.04)');
    gradient.addColorStop(1, 'rgba(8, 26, 17, 0.25)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, W, H);

    // 细颗粒质感
    context.save();
    for (let index = 0; index < 8200; index += 1) {
      const x = random() * W;
      const y = random() * H;
      const alpha = 0.012 + random() * 0.034;
      context.fillStyle = random() > 0.5
        ? 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')'
        : 'rgba(9, 31, 22, ' + alpha.toFixed(3) + ')';
      context.fillRect(x, y, 1, 1);
    }
    context.restore();
  }

  function createDemoBlob() {
    return new Promise(function (resolve, reject) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1600;
        canvas.height = 1000;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('浏览器不支持 Canvas');
        drawDemoScene(context);
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('示例图片生成失败'));
        }, 'image/png');
      } catch (error) {
        reject(error);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 启动
  // ---------------------------------------------------------------------------

  function setupNativeEnvironment() {
    if (!isNativeApp()) return;
    document.body.classList.add('native-android');
    dom.saveAllGalleryBtn.hidden = false;
    dom.previewCloseFooter.hidden = true;
    dom.downloadZipBtn.classList.remove('btn-primary');
    dom.downloadZipBtn.classList.add('btn-ghost');
    dom.quickDropTitle.textContent = '一键选择图片';
    dom.quickDropDesc.textContent = '点击从手机相册或文件中选择图片';
    dom.quickDropBtn.title = '从手机相册或文件中选择图片';
    if (dom.helpStep1) {
      dom.helpStep1.textContent = '点击「一键选择图片」从手机相册或文件中选择图片，也可以点顶部的「选择图片」。图片只会在本机处理。';
    }
    if (dom.helpStep3) {
      dom.helpStep3.textContent = '先选择尺寸和格式，再点「生成切图预览」。单张切图默认保存到手机相册，ZIP 保存到下载文件夹；点「全部存相册」可以一次保存所有切图。JPG 会把透明区域填充为白色。';
    }
    if (dom.helpExportTip) {
      dom.helpExportTip.textContent = '安卓版单张切图默认保存到系统相册的「图片分割」相册，ZIP 保存到「下载/图片分割」；同名文件会自动添加序号，不会覆盖。';
    }
  }

  function setupAndroidBackHandler() {
    window.__handleAndroidBack = function () {
      if (state.generating || state.previewBusy) return true;
      if (dom.helpDialog && dom.helpDialog.open) {
        closeHelpDialog();
        return true;
      }
      if (dom.previewDialog && dom.previewDialog.open) {
        attemptClosePreview();
        return true;
      }
      if (state.lineSettingsOpen) {
        setLineSettingsOpen(false);
        return true;
      }
      return false;
    };
  }

  function init() {
    setupNativeEnvironment();
    setupAndroidBackHandler();
    bindEvents();
    observeResize();
    refreshUI();
    loadDemoImage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
