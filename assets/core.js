/*!
 * 图片分割 · 核心计算
 * 不依赖任何第三方库，可同时在浏览器和 Node.js 中运行。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SplitCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CUT_EDGE = 0.002;
  const CUT_GAP = 0.004;
  const MAX_FILE_NAME_BASE = 72;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** 把 n 等份的切线（不含首尾）转换成内部切线数组。 */
  function equalCuts(parts) {
    const count = Math.max(1, Math.floor(Number(parts) || 1));
    const cuts = [];
    for (let i = 1; i < count; i += 1) cuts.push(i / count);
    return cuts;
  }

  function normalizeCuts(cuts) {
    const list = Array.isArray(cuts) ? cuts : [];
    return list
      .map(function (value) { return Number(value); })
      .filter(function (value) { return Number.isFinite(value) && value > 0 && value < 1; })
      .sort(function (a, b) { return a - b; });
  }

  /** 在相邻切线中最大的一段里找一个位置，用于“添加切线”。 */
  function largestGapCut(cuts) {
    const edges = [0].concat(normalizeCuts(cuts), [1]);
    let bestGap = -1;
    let bestPosition = 0.5;
    for (let i = 0; i < edges.length - 1; i += 1) {
      const gap = edges[i + 1] - edges[i];
      if (gap > bestGap) {
        bestGap = gap;
        bestPosition = (edges[i] + edges[i + 1]) / 2;
      }
    }
    return clamp(bestPosition, CUT_EDGE, 1 - CUT_EDGE);
  }

  /** 限制切线位于相邻两条切线之间，同时保留最小边距。 */
  function clampCut(cuts, index, value, gap) {
    const spacing = gap || CUT_GAP;
    const previous = index > 0 ? cuts[index - 1] + spacing : CUT_EDGE;
    const next = index < cuts.length - 1 ? cuts[index + 1] - spacing : 1 - CUT_EDGE;
    const low = Math.min(previous, next);
    const high = Math.max(previous, next);
    return clamp(Number(value) || 0, low, high);
  }

  /**
   * 把归一化切线换算成互不重复的整数像素边界。
   * 返回的边界包含 0 和 total，可直接用于切图。
   */
  function pixelEdges(cuts, total) {
    const size = Math.max(1, Math.round(Number(total) || 1));
    const result = [0, size];
    normalizeCuts(cuts).forEach(function (cut) {
      const pixel = Math.round(cut * size);
      if (pixel > 0 && pixel < size && result.indexOf(pixel) === -1) result.push(pixel);
    });
    result.sort(function (a, b) { return a - b; });
    return result;
  }

  function edgeLayout(cuts, total) {
    const edges = pixelEdges(cuts, total);
    return {
      edges: edges,
      parts: Math.max(1, edges.length - 1)
    };
  }

  /**
   * 根据两个方向的切线生成行优先排列的切图区域。
   * xCuts / yCuts 为 0~1 之间的内部切线。
   */
  function buildRegions(options) {
    const width = Math.max(1, Math.round(Number(options.width) || 1));
    const height = Math.max(1, Math.round(Number(options.height) || 1));
    const x = edgeLayout(options.xCuts, width);
    const y = edgeLayout(options.yCuts, height);
    const regions = [];

    for (let row = 0; row < y.parts; row += 1) {
      for (let col = 0; col < x.parts; col += 1) {
        regions.push({
          row: row,
          col: col,
          x0: x.edges[col],
          y0: y.edges[row],
          x1: x.edges[col + 1],
          y1: y.edges[row + 1],
          width: x.edges[col + 1] - x.edges[col],
          height: y.edges[row + 1] - y.edges[row]
        });
      }
    }

    return {
      width: width,
      height: height,
      xEdges: x.edges,
      yEdges: y.edges,
      cols: x.parts,
      rows: y.parts,
      regions: regions
    };
  }

  /** 关闭“保持原始尺寸”后，长边限制为指定像素。 */
  function outputScale(width, height, keepOriginal, maxEdge) {
    if (keepOriginal) return 1;
    const limit = Math.max(1, Number(maxEdge) || 1600);
    const scale = limit / Math.max(width, height);
    return scale >= 1 ? 1 : scale;
  }

  function formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value <= 0) return '';
    if (value < 1024) return value + ' B';
    if (value < 1024 * 1024) return (value / 1024).toFixed(1).replace(/\.0$/, '') + ' KB';
    if (value < 1024 * 1024 * 1024) {
      return (value / 1024 / 1024).toFixed(1).replace(/\.0$/, '') + ' MB';
    }
    return (value / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  /** 去掉扩展名且替换 Windows 文件名中不允许出现的字符。 */
  function safeBaseName(fileName) {
    let name = String(fileName || '').replace(/^.*[\\/]/, '');
    name = name.replace(/\.[^.]+$/, '');
    name = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
    name = name.replace(/^\.+|\.+$/g, '');
    if (!name) name = '图片';
    if (name.length > MAX_FILE_NAME_BASE) name = name.slice(0, MAX_FILE_NAME_BASE).trim();
    return name || '图片';
  }

  function extensionFor(format) {
    if (format === 'jpeg' || format === 'jpg') return 'jpg';
    if (format === 'webp') return 'webp';
    return 'png';
  }

  function padNumber(value, width) {
    return String(value).padStart(width, '0');
  }

  function outputFileName(baseName, index, total, format) {
    const digits = Math.max(2, String(total || 0).length);
    return safeBaseName(baseName) + '_切图' + padNumber(index, digits) + '.' + extensionFor(format);
  }

  function zipFileName(baseName, total) {
    return safeBaseName(baseName) + '_切图_' + total + '张.zip';
  }

  // ---------------------------------------------------------------------------
  // 轻量 ZIP（仅存储、不压缩）：PNG/JPG 本身已压缩，存储模式速度快且兼容性好。
  // ---------------------------------------------------------------------------

  let crcTable = null;

  function getCrcTable() {
    if (crcTable) return crcTable;
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    crcTable = table;
    return table;
  }

  function crc32(data) {
    const table = getCrcTable();
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i += 1) {
      crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(date) {
    const d = date instanceof Date ? date : new Date();
    const year = clamp(d.getFullYear(), 1980, 2107);
    const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
    const day = ((year - 1980) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
    return { time: time >>> 0, day: day >>> 0 };
  }

  /**
   * 生成无压缩 ZIP。
   * @param {{name:string, data:Uint8Array}[]} files
   * @param {Date} [date]
   * @returns {Uint8Array}
   */
  function buildZip(files, date) {
    const list = Array.isArray(files) ? files : [];
    if (list.length > 65535) throw new Error('文件数量超过 ZIP 上限');
    const encoder = new TextEncoder();
    const stamp = dosDateTime(date);
    const parts = [];
    const entries = [];
    let offset = 0;

    list.forEach(function (file) {
      const nameBytes = encoder.encode(String(file.name || '未命名'));
      const data = file.data instanceof Uint8Array
        ? file.data
        : new Uint8Array(file.data || []);
      if (data.length > 0xffffffff) throw new Error('单个文件过大，无法打包');
      const checksum = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);          // version needed
      lv.setUint16(6, 0x0800, true);      // UTF-8 文件名
      lv.setUint16(8, 0, true);           // 存储方式
      lv.setUint16(10, stamp.time, true);
      lv.setUint16(12, stamp.day, true);
      lv.setUint32(14, checksum, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      parts.push(local, data);
      entries.push({
        nameBytes: nameBytes,
        checksum: checksum,
        size: data.length,
        offset: offset
      });
      offset += local.length + data.length;
      if (offset > 0xffffffff) throw new Error('打包内容超过 ZIP 4GB 上限');
    });

    const centralParts = [];
    let centralSize = 0;
    entries.forEach(function (entry) {
      const central = new Uint8Array(46 + entry.nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);          // version made by
      cv.setUint16(6, 20, true);          // version needed
      cv.setUint16(8, 0x0800, true);      // UTF-8
      cv.setUint16(10, 0, true);          // 存储
      cv.setUint16(12, stamp.time, true);
      cv.setUint16(14, stamp.day, true);
      cv.setUint32(16, entry.checksum, true);
      cv.setUint32(20, entry.size, true);
      cv.setUint32(24, entry.size, true);
      cv.setUint16(28, entry.nameBytes.length, true);
      cv.setUint16(30, 0, true);          // extra
      cv.setUint16(32, 0, true);          // comment
      cv.setUint16(34, 0, true);          // disk
      cv.setUint16(36, 0, true);          // internal attrs
      cv.setUint32(38, 0, true);          // external attrs
      cv.setUint32(42, entry.offset, true);
      central.set(entry.nameBytes, 46);
      centralParts.push(central);
      centralSize += central.length;
    });

    if (offset + centralSize > 0xffffffff) throw new Error('打包内容超过 ZIP 4GB 上限');

    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const all = parts.concat(centralParts, [end]);
    const total = offset + centralSize + end.length;
    const result = new Uint8Array(total);
    let cursor = 0;
    all.forEach(function (part) {
      result.set(part, cursor);
      cursor += part.length;
    });
    return result;
  }

  return {
    CUT_EDGE: CUT_EDGE,
    CUT_GAP: CUT_GAP,
    clamp: clamp,
    equalCuts: equalCuts,
    normalizeCuts: normalizeCuts,
    largestGapCut: largestGapCut,
    clampCut: clampCut,
    pixelEdges: pixelEdges,
    edgeLayout: edgeLayout,
    buildRegions: buildRegions,
    outputScale: outputScale,
    formatBytes: formatBytes,
    safeBaseName: safeBaseName,
    extensionFor: extensionFor,
    outputFileName: outputFileName,
    zipFileName: zipFileName,
    crc32: crc32,
    buildZip: buildZip
  };
});
