/**
 * zipShrink.js — makes a ZIP file smaller, LOCALLY, so it fits an upload limit.
 *
 * Nothing is uploaded. The ZIP is read in the browser (Blob slices, so even a 300 MB file is not
 * copied into memory at once) and a new ZIP is written in the browser.
 *
 * What it can do (a ZIP is already compressed, so "compress it again" alone rarely helps):
 *   1. Leave out folders that a project does not need and that can be made again:
 *      node_modules, .git, __MACOSX, __pycache__, venv, .next, .gradle, .idea ...  (the biggest win)
 *   2. Compress files that were STORED without compression (deflate, via CompressionStream).
 *   3. (Only when the user asks) make JPG / PNG photos inside smaller.
 * Untouched files are copied byte for byte.
 *
 * Supports ZIP64 when reading and writing. Password-protected ZIPs are not changed.
 *
 *   analyse(file)                    -> Promise<info>   (reads only the file list at the end of the ZIP)
 *   shrink(file, info, opt, progress) -> Promise<{ file, removed[], from, to, ms }>
 */
(function (root) {
  'use strict';
  const FG = (root.FormGuard = root.FormGuard || {});

  // Folders / files that are never needed to run or check a project, and can be made again.
  const JUNK_DIRS = ['node_modules', '.git', '__MACOSX', '__pycache__', '.venv', 'venv', '.next', '.nuxt', '.cache',
    '.parcel-cache', '.turbo', '.gradle', '.idea', '.pytest_cache', '.mypy_cache', '.svn', 'bower_components'];
  const JUNK_FILES = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$|\.pyc$/i;
  // Already compressed: deflating them again saves nothing.
  const PACKED = /\.(jpe?g|png|gif|webp|avif|heic|mp4|m4v|mov|avi|mkv|webm|mp3|m4a|aac|ogg|opus|flac|zip|rar|7z|gz|tgz|bz2|xz|zst|jar|apk|aab|docx|xlsx|pptx|odt|ods|woff2?)$/i;
  const PHOTO = /\.(jpe?g|png)$/i;

  const isZip = (file) => /\.zip$/i.test(file.name || '') || /^application\/(x-)?zip(-compressed)?$/i.test(file.type || '');

  // ---------------- small helpers ----------------------------------------------------------------
  const u16 = (v, o) => v.getUint16(o, true);
  const u32 = (v, o) => v.getUint32(o, true);
  const u64 = (v, o) => u32(v, o) + u32(v, o + 4) * 4294967296;
  const read = async (file, start, end) => new DataView(await file.slice(start, end).arrayBuffer());

  let CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /** Which junk group a path belongs to ('node_modules', '.DS_Store' ...) or null. */
  function junkOf(name) {
    const parts = name.split('/');
    for (let i = 0; i < parts.length - 1; i++) if (JUNK_DIRS.includes(parts[i])) return parts[i];
    const m = JUNK_FILES.exec(name);
    return m ? (m[2] || '.pyc files') : null;
  }

  // ---------------- 1. read the file list ---------------------------------------------------------
  async function analyse(file) {
    const size = file.size;
    if (size < 22) throw new Error('bad');
    const tailStart = Math.max(0, size - 65557);          // EOCD (22 bytes) + the longest comment
    const tail = await read(file, tailStart, size);
    let eocd = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('bad');
    let count = u16(tail, eocd + 10), cdSize = u32(tail, eocd + 12), cdOffset = u32(tail, eocd + 16);
    const eocdPos = tailStart + eocd;
    let cdEnd = eocdPos;
    if (count === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) {   // ZIP64
      const loc = await read(file, eocdPos - 20, eocdPos);
      if (u32(loc, 0) !== 0x07064b50) throw new Error('bad');
      const at = u64(loc, 8);
      const e64 = await read(file, at, at + 56);
      if (u32(e64, 0) !== 0x06064b50) throw new Error('bad');
      count = u64(e64, 32); cdSize = u64(e64, 40); cdOffset = u64(e64, 48);
      cdEnd = at;                                      // the central directory ends where the EOCD64 record starts
    }
    // A self-extracting ZIP or a ZIP with data in front: all offsets are shifted by the same amount.
    const shift = cdEnd - cdSize - cdOffset;
    const cd = await read(file, cdOffset + shift, cdOffset + shift + cdSize);
    const dec = new TextDecoder();
    const entries = [];
    let p = 0, encrypted = false;
    for (let n = 0; n < count; n++) {
      if (p + 46 > cd.byteLength || u32(cd, p) !== 0x02014b50) throw new Error('bad');
      const nlen = u16(cd, p + 28), xlen = u16(cd, p + 30), clen = u16(cd, p + 32);
      const e = {
        madeBy: u16(cd, p + 4), needed: u16(cd, p + 6), flags: u16(cd, p + 8), method: u16(cd, p + 10),
        time: u16(cd, p + 12), date: u16(cd, p + 14), crc: u32(cd, p + 16),
        csize: u32(cd, p + 20), usize: u32(cd, p + 24), intAttr: u16(cd, p + 36), extAttr: u32(cd, p + 38),
        offset: u32(cd, p + 42),
        nameBytes: new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nlen).slice(),
      };
      // ZIP64 extra field: the real values of the fields that are 0xFFFFFFFF, in this order
      for (let x = p + 46 + nlen, xEnd = x + xlen; x + 4 <= xEnd;) {
        const id = u16(cd, x), len = u16(cd, x + 2);
        if (id === 0x0001) {
          let q = x + 4;
          if (e.usize === 0xFFFFFFFF) { e.usize = u64(cd, q); q += 8; }
          if (e.csize === 0xFFFFFFFF) { e.csize = u64(cd, q); q += 8; }
          if (e.offset === 0xFFFFFFFF) { e.offset = u64(cd, q); }
        }
        x += 4 + len;
      }
      e.offset += shift;
      e.name = dec.decode(e.nameBytes);
      e.dir = e.name.endsWith('/');
      e.junk = junkOf(e.name);
      if (e.flags & 1) encrypted = true;
      entries.push(e);
      p += 46 + nlen + xlen + clen;
    }

    const groups = new Map();
    let storedBytes = 0, photoBytes = 0;
    for (const e of entries) {
      if (e.junk) { const g = groups.get(e.junk) || { name: e.junk, bytes: 0, count: 0 }; g.bytes += e.csize; g.count++; groups.set(e.junk, g); continue; }
      if (e.method === 0 && !e.dir && !PACKED.test(e.name)) storedBytes += e.csize;
      if (PHOTO.test(e.name)) photoBytes += e.csize;
    }
    const junk = [...groups.values()].sort((a, b) => b.bytes - a.bytes);
    const biggest = entries.filter((e) => !e.junk && !e.dir).sort((a, b) => b.csize - a.csize).slice(0, 3)
      .map((e) => ({ name: e.name.split('/').pop(), bytes: e.csize }));
    return {
      entries, encrypted, junk, biggest, storedBytes, photoBytes,
      junkBytes: junk.reduce((s, g) => s + g.bytes, 0),
    };
  }

  // ---------------- 2. write a smaller ZIP --------------------------------------------------------
  async function viaStream(blob, stream) { return new Response(blob.stream().pipeThrough(stream)).blob(); }

  /** Make one photo smaller with the image module; null if it does not help. */
  async function smallerPhoto(e, data) {
    const IR = FG.ImageResize;
    if (!IR || e.usize < 300 * 1024) return null;
    const raw = e.method === 8 ? await viaStream(data, new DecompressionStream('deflate-raw')) : e.method === 0 ? data : null;
    if (!raw) return null;
    const type = /\.png$/i.test(e.name) ? 'image/png' : 'image/jpeg';
    try {
      const r = await IR.compressToLimit(new File([raw], 'x', { type }), Math.floor(e.usize * 0.5), { accept: type });
      if (r.file.size > e.usize * 0.9) return null;
      const bytes = new Uint8Array(await r.file.arrayBuffer());
      return { data: new Blob([bytes]), crc: crc32(bytes), size: bytes.length };
    } catch (err) { return null; }   // a picture the browser cannot decode: keep it as it is
  }

  /**
   * @param {File} file
   * @param {object} info          from analyse()
   * @param {object} [opt]         { removeJunk = true, photos = false }
   * @param {function} [progress]  called with (done, total)
   */
  async function shrink(file, info, opt = {}, progress) {
    if (info.encrypted) throw new Error('locked');
    const t0 = (root.performance || Date).now();
    const removeJunk = opt.removeJunk !== false;
    const keep = info.entries.filter((e) => !(removeJunk && e.junk));
    const parts = [], central = [];
    let offset = 0, lastTick = 0;

    for (let i = 0; i < keep.length; i++) {
      const e = keep[i];
      const lh = await read(file, e.offset, e.offset + 30);
      if (u32(lh, 0) !== 0x04034b50) throw new Error('bad');
      const start = e.offset + 30 + u16(lh, 26) + u16(lh, 28);
      let data = file.slice(start, start + e.csize);
      let { method, crc, csize, usize } = e;

      if (opt.photos && PHOTO.test(e.name)) {
        const ph = await smallerPhoto(e, data);
        if (ph) { data = ph.data; method = 0; crc = ph.crc; csize = usize = ph.size; }
      }
      if (method === 0 && !e.dir && usize > 1024 && !PACKED.test(e.name)) {
        const packed = await viaStream(data, new CompressionStream('deflate-raw'));
        if (packed.size < csize * 0.95) { data = packed; method = 8; csize = packed.size; }
      }
      if (csize >= 0xFFFFFFFF || usize >= 0xFFFFFFFF) throw new Error('huge'); // one file over 4 GB: not in a browser

      const flags = e.flags & 0x0800;                    // keep "name is UTF-8"; sizes are now in the header
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, Math.max(20, e.needed & 0xFF), true);
      head.setUint16(6, flags, true); head.setUint16(8, method, true);
      head.setUint16(10, e.time, true); head.setUint16(12, e.date, true);
      head.setUint32(14, crc, true); head.setUint32(18, csize, true); head.setUint32(22, usize, true);
      head.setUint16(26, e.nameBytes.length, true); head.setUint16(28, 0, true);
      parts.push(head.buffer, e.nameBytes, data);
      central.push({ e, flags, method, crc, csize, usize, offset });
      offset += 30 + e.nameBytes.length + csize;

      if (progress && (i - lastTick >= 200 || i === keep.length - 1)) { lastTick = i; progress(i + 1, keep.length); }
    }

    // central directory
    const cdStart = offset;
    let cdSize = 0;
    for (const c of central) {
      const big = c.offset >= 0xFFFFFFFF;
      const rec = new DataView(new ArrayBuffer(46 + (big ? 12 : 0)));
      rec.setUint32(0, 0x02014b50, true); rec.setUint16(4, c.e.madeBy, true); rec.setUint16(6, big ? 45 : Math.max(20, c.e.needed & 0xFF), true);
      rec.setUint16(8, c.flags, true); rec.setUint16(10, c.method, true); rec.setUint16(12, c.e.time, true); rec.setUint16(14, c.e.date, true);
      rec.setUint32(16, c.crc, true); rec.setUint32(20, c.csize, true); rec.setUint32(24, c.usize, true);
      rec.setUint16(28, c.e.nameBytes.length, true); rec.setUint16(30, big ? 12 : 0, true); rec.setUint16(32, 0, true);
      rec.setUint16(34, 0, true); rec.setUint16(36, c.e.intAttr, true); rec.setUint32(38, c.e.extAttr, true);
      rec.setUint32(42, big ? 0xFFFFFFFF : c.offset, true);
      parts.push(rec.buffer.slice(0, 46), c.e.nameBytes);
      if (big) {
        const x = new DataView(new ArrayBuffer(12));
        x.setUint16(0, 0x0001, true); x.setUint16(2, 8, true); x.setUint32(4, c.offset % 4294967296, true); x.setUint32(8, Math.floor(c.offset / 4294967296), true);
        parts.push(x.buffer);
      }
      cdSize += 46 + c.e.nameBytes.length + (big ? 12 : 0);
    }

    const n = central.length;
    const need64 = n >= 0xFFFF || cdStart >= 0xFFFFFFFF || cdSize >= 0xFFFFFFFF;
    const set64 = (v, o, x) => { v.setUint32(o, x % 4294967296, true); v.setUint32(o + 4, Math.floor(x / 4294967296), true); };
    if (need64) {
      const e64 = new DataView(new ArrayBuffer(56));
      e64.setUint32(0, 0x06064b50, true); set64(e64, 4, 44); e64.setUint16(12, 45, true); e64.setUint16(14, 45, true);
      set64(e64, 24, n); set64(e64, 32, n); set64(e64, 40, cdSize); set64(e64, 48, cdStart);
      const loc = new DataView(new ArrayBuffer(20));
      loc.setUint32(0, 0x07064b50, true); set64(loc, 8, cdStart + cdSize); loc.setUint32(16, 1, true);
      parts.push(e64.buffer, loc.buffer);
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, need64 ? 0xFFFF : n, true); end.setUint16(10, need64 ? 0xFFFF : n, true);
    end.setUint32(12, need64 ? 0xFFFFFFFF : cdSize, true); end.setUint32(16, need64 ? 0xFFFFFFFF : cdStart, true);
    parts.push(end.buffer);

    const out = new File(parts, file.name, { type: file.type || 'application/zip', lastModified: Date.now() });
    return {
      file: out, from: file.size, to: out.size, ms: Math.round((root.performance || Date).now() - t0),
      removed: removeJunk ? info.junk.map((g) => g.name) : [],
    };
  }

  const api = { isZip, analyse, shrink, junkOf, crc32 };
  FG.ZipShrink = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
