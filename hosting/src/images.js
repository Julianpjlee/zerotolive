// 客戶上傳的照片：檢查是不是真的圖片、讀出尺寸、把隱私資料拿掉。全部是單純的函式，不碰網路與資料庫。
//
// - 只收 JPEG、PNG、WebP。看的是檔案開頭的位元組與整個檔案的結構，不看檔名，也不看瀏覽器說它是什麼類型。
// - 結構不完整（被截斷）、圖片結束之後還接著別的資料（把別的檔案藏在圖片後面）一律不收。
// - 不解碼像素（免費方案的 CPU 時間很少）：只走過每一段的標頭，把要留的段落原樣抄到新的檔案。
//   所以輸出的像素和原檔完全一樣，只是少了附加資料。
// - 留下來的只有解碼需要的段落；拍攝地點（GPS）、手機型號、縮圖、XMP、IPTC、註解全部拿掉。
//   JPEG 的方向（直拍、橫拍）另外讀出來，再寫回一段「只有方向」的 EXIF，照片才不會倒過來。
// - 色彩描述檔（ICC）會影響顏色，所以留著，但它本身也能夾帶文字（描述、版權、製作軟體）：
//   所以這裡說的是「拿掉拍攝地點、裝置等隱藏資訊」，不是「所有附加資料」。描述檔只留看起來是真的、
//   而且不超過 ICC_MAX 的；不合的整份丟掉（照片照收，顏色用預設的 sRGB）。
//   PNG 描述檔的「名稱」欄位改成固定的字；用不到的調色盤（全彩 PNG 的 PLTE）、沒有宣告的 WebP 透明資料也丟掉。
//
// 回傳 { ok: true, type, width, height, bytes } 或 { ok: false, reason }：
//   type 不是認得的格式（或是不支援的變體，例如動畫 WebP、CMYK JPEG）
//   broken 結構壞掉或被截斷
//   trailing 圖片結束之後還有資料
//   dimensions 邊長太大或太小

export const SIDE_MAX = 6000;
export const SIDE_MIN = 200;
// 寬乘高的上限（2400 萬像素，6000×4000）。我們不解碼像素，這是替訪客的瀏覽器擋「檔案很小、解開很大」的圖。
export const PIXELS_MAX = 24_000_000;
// 色彩描述檔最大多少。常見的 sRGB、Display P3 都只有幾 KB；大的多半是印刷用的，網頁用不到。
export const ICC_MAX = 128 * 1024;

const fail = (reason) => ({ ok: false, reason });

const starts = (bytes, offset, text) => {
  if (offset + text.length > bytes.length) return false;
  for (let index = 0; index < text.length; index += 1) if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  return true;
};
const u16 = (bytes, offset) => (bytes[offset] << 8) | bytes[offset + 1];
const u32 = (bytes, offset) => ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
const u16le = (bytes, offset) => bytes[offset] | (bytes[offset + 1] << 8);
const u24le = (bytes, offset) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
const u32le = (bytes, offset) => (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;

// 把要留的片段接成一個新檔案。片段是 Uint8Array（通常是原檔的一段，不另外複製）。
function join(parts) {
  let size = 0;
  for (const part of parts) size += part.length;
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const sized = (type, width, height, parts) =>
  width < SIDE_MIN || height < SIDE_MIN || width > SIDE_MAX || height > SIDE_MAX || width * height > PIXELS_MAX
    ? fail("dimensions")
    : { ok: true, type, width, height, bytes: join(parts) };

// 色彩描述檔的開頭 128 個位元組是固定格式：前 4 個位元組是整份的長度，第 36 個位元組起是 "acsp"。
// bytes 從 start 開始是描述檔，size 是整份的長度（可以分散在好幾段，所以只要求開頭這一段至少有 128 個位元組）。
const validProfile = (bytes, start, available, size) =>
  available >= 128 && size >= 128 && size <= ICC_MAX && u32(bytes, start) === size && starts(bytes, start + 36, "acsp");

export function inspect(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 16) return fail("type");
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return jpeg(bytes);
  if (starts(bytes, 0, "\x89PNG\r\n\x1a\n")) return png(bytes);
  if (starts(bytes, 0, "RIFF") && starts(bytes, 8, "WEBP")) return webp(bytes);
  return fail("type");
}

// ---------- JPEG ----------

// 從 EXIF（TIFF 格式）讀出方向，1–8；讀不到就是 0。只看第一個目錄（IFD0），每一步都檢查範圍。
function exifOrientation(tiff) {
  if (tiff.length < 14) return 0;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return 0;
  const short = (offset) => (little ? u16le(tiff, offset) : u16(tiff, offset));
  const long = (offset) => (little ? u32le(tiff, offset) : u32(tiff, offset));
  if (short(2) !== 42) return 0;
  const ifd = long(4);
  if (ifd < 8 || ifd + 2 > tiff.length) return 0;
  const count = Math.min(short(ifd), 256);
  for (let index = 0; index < count; index += 1) {
    const entry = ifd + 2 + index * 12;
    if (entry + 12 > tiff.length) return 0;
    if (short(entry) !== 0x0112) continue;
    if (short(entry + 2) !== 3 || long(entry + 4) !== 1) return 0;
    const value = short(entry + 8);
    return value >= 1 && value <= 8 ? value : 0;
  }
  return 0;
}

// 只有「方向」一個欄位的 EXIF 段落（APP1）。
function orientationSegment(orientation) {
  // prettier-ignore
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22,
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // TIFF 標頭（big-endian），IFD0 在第 8 個位元組
    0x00, 0x01, // 一個欄位
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, // Orientation = n
    0x00, 0x00, 0x00, 0x00, // 沒有下一個目錄
  ]);
}

// JFIF 標頭可以自帶一張縮圖；只留前 14 個位元組（版本與解析度），縮圖尺寸改成 0。
function jfifSegment(bytes, start) {
  const out = new Uint8Array(18);
  out.set(bytes.subarray(start, start + 16));
  out[2] = 0x00;
  out[3] = 0x10;
  out[16] = 0;
  out[17] = 0;
  return out;
}

// 量化表：每張表 1 個位元組的標頭加上 64 個（或 16 位元時 128 個）數值。
function validQuantization(bytes, start, end) {
  let offset = start;
  while (offset < end) {
    const precision = bytes[offset] >> 4;
    if (precision > 1 || (bytes[offset] & 15) > 3) return false;
    offset += 1 + (precision ? 128 : 64);
  }
  return offset === end && end > start;
}

// 霍夫曼表：1 個位元組的標頭、16 個長度計數、接著是「計數加總」個符號。
function validHuffman(bytes, start, end) {
  let offset = start;
  while (offset < end) {
    if (offset + 17 > end || bytes[offset] >> 4 > 1 || (bytes[offset] & 15) > 3) return false;
    let symbols = 0;
    for (let index = 1; index <= 16; index += 1) symbols += bytes[offset + index];
    if (symbols > 256) return false;
    offset += 17 + symbols;
  }
  return offset === end && end > start;
}

const SCANS_MAX = 128;
// 一張正常的照片只有幾十段。段落多到不合理的（用幾十萬個空段落拖慢檢查）直接不收。
const SEGMENTS_MAX = 1024;

function jpeg(bytes) {
  const end = bytes.length;
  const parts = [bytes.subarray(0, 2)];
  // 方向的 EXIF 要放在 JFIF 標頭後面（沒有 JFIF 就緊接在檔頭後面），先記住位置。
  let exifAt = 1;
  let orientation = 0;
  let jfif = false;
  let adobe = false;
  let width = 0;
  let height = 0;
  let components = 0;
  let scans = 0;
  // 色彩描述檔的每一段：{ part（在 parts 裡的物件）, start, end（內容在原檔的位置）, index, total }。最後一起檢查。
  const icc = [];
  let segments = 0;
  let offset = 2;

  for (;;) {
    segments += 1;
    if (segments > SEGMENTS_MAX) return fail("broken");
    // 每一段都是 FF 加一個代號；中間可以有多的 FF 當填充。
    if (offset + 2 > end || bytes[offset] !== 0xff) return fail("broken");
    const fill = offset + 64;
    while (offset < end && offset <= fill && bytes[offset] === 0xff) offset += 1;
    if (offset >= end || offset > fill) return fail("broken");
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xd9) {
      // 圖片結束。至少要有一段影像資料；後面不可以再有任何東西。
      if (!scans) return fail("broken");
      if (offset !== end) return fail("trailing");
      parts.push(bytes.subarray(offset - 2, offset));
      break;
    }

    if (offset + 2 > end) return fail("broken");
    const length = u16(bytes, offset);
    const start = offset + 2;
    const next = offset + length;
    if (length < 2 || next > end) return fail("broken");
    const whole = bytes.subarray(offset - 2, next);
    offset = next;

    if (marker === 0xe0) {
      // APP0：只留 JFIF 標頭本身（而且只在最前面、只留一個）；JFXX 是縮圖，丟掉。
      if (!jfif && !scans && parts.length === 1 && length >= 16 && starts(bytes, start, "JFIF\0")) {
        jfif = true;
        parts.push(jfifSegment(bytes, start - 4));
        exifAt = 2;
      }
    } else if (marker === 0xe1) {
      // APP1：EXIF（位置、手機型號、縮圖）與 XMP 都丟掉，只先讀出方向。
      if (!orientation && starts(bytes, start, "Exif\0\0")) orientation = exifOrientation(bytes.subarray(start + 6, next));
    } else if (marker === 0xe2) {
      // APP2：色彩描述檔（ICC）留著，顏色才會對；MPF（附加的第二張圖）等其他的丟掉。
      // 一份描述檔最多拆成 255 段，每段開頭是「第幾段／共幾段」。
      if (!scans && length >= 16 && starts(bytes, start, "ICC_PROFILE\0")) {
        if (icc.length >= 255) return fail("broken");
        icc.push({ part: whole, start: start + 14, end: next, index: bytes[start + 12], total: bytes[start + 13] });
        parts.push(whole);
      }
    } else if (marker === 0xee) {
      // APP14：Adobe 的色彩轉換標記，解碼需要。
      if (!adobe && !scans && length === 14 && starts(bytes, start, "Adobe")) {
        adobe = true;
        parts.push(whole);
      }
    } else if ((marker >= 0xe3 && marker <= 0xef) || marker === 0xfe) {
      // 其他 APPn（IPTC／Photoshop 在 APP13）與註解：丟掉。
    } else if (marker === 0xdb) {
      if (!validQuantization(bytes, start, next)) return fail("broken");
      parts.push(whole);
    } else if (marker === 0xc4) {
      if (!validHuffman(bytes, start, next)) return fail("broken");
      parts.push(whole);
    } else if (marker === 0xdd) {
      if (length !== 4) return fail("broken");
      parts.push(whole);
    } else if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      // 影像標頭：只收瀏覽器都能顯示的三種（一般、延伸、漸進式），8 位元，灰階或三個色版。
      if (width || scans || length < 11) return fail("broken");
      components = bytes[start + 5];
      if (bytes[start] !== 8 || (components !== 1 && components !== 3)) return fail("type");
      if (length !== 8 + components * 3) return fail("broken");
      height = u16(bytes, start + 1);
      width = u16(bytes, start + 3);
      if (!width || !height) return fail("broken");
      parts.push(whole);
    } else if (marker === 0xda) {
      // 一段影像資料：標頭之後是壓縮過的資料，一直到下一個真正的代號為止。
      // 資料裡的 FF 後面一定是 00（原本就是 FF）或 D0–D7（重新開始的記號），其他的才是下一段。
      if (!width) return fail("broken");
      const count = bytes[start];
      if (length !== 6 + count * 2 || count < 1 || count > components) return fail("broken");
      scans += 1;
      if (scans > SCANS_MAX) return fail("broken");
      let cursor = next;
      for (;;) {
        // 找下一個 FF。先自己往後看幾個位元組，沒有才用內建的搜尋：FF 很密集的檔案不會變成幾十萬次搜尋。
        const near = Math.min(cursor + 16, end);
        while (cursor < near && bytes[cursor] !== 0xff) cursor += 1;
        if (cursor === near) cursor = bytes.indexOf(0xff, cursor);
        if (cursor < 0 || cursor + 1 >= end) return fail("broken");
        const after = bytes[cursor + 1];
        if (after === 0x00 || (after >= 0xd0 && after <= 0xd7)) cursor += 2;
        else if (after === 0xff) cursor += 1;
        else break;
      }
      parts.push(bytes.subarray(next - length - 2, cursor));
      offset = cursor;
    } else {
      // 其餘的（無失真、算術編碼、階層式……）瀏覽器不支援，也不是手機會拍出來的。
      return fail(marker >= 0xc3 && marker <= 0xcf ? "type" : "broken");
    }
  }

  // 色彩描述檔：段數要和每一段自己寫的「共幾段」一樣、編號 1 到 n 各出現一次、總長度和開頭寫的一樣。
  // 不合就整份丟掉，照片照收。
  if (icc.length) {
    const order = new Array(icc.length + 1);
    let size = 0;
    let fine = true;
    for (const chunk of icc) {
      if (chunk.total !== icc.length || chunk.index < 1 || chunk.index > icc.length || order[chunk.index]) fine = false;
      else order[chunk.index] = chunk;
      size += chunk.end - chunk.start;
    }
    fine = fine && validProfile(bytes, order[1].start, order[1].end - order[1].start, size);
    if (!fine) {
      const drop = new Set(icc.map((chunk) => chunk.part));
      for (let index = parts.length - 1; index > 0; index -= 1) if (drop.has(parts[index])) parts.splice(index, 1);
    }
  }
  if (orientation > 1) parts.splice(exifAt, 0, orientationSegment(orientation));
  return sized("image/jpeg", width, height, parts);
}

// ---------- PNG ----------

let crcTable;
function crc32(bytes, start, end) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      crcTable[index] = value >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let index = start; index < end; index += 1) crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// 留下來的區塊：影像本身，以及只影響顏色與解析度的幾種。文字、EXIF、時間與其他不認得的全部丟掉。
// 值是「只能出現在影像資料之前」的那些；每一種最多一個。
const PNG_KEEP = new Set(["PLTE", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "pHYs"]);
// 色彩類型 → 允許的位元深度。
const PNG_DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
// 1.5 MB 的照片切成 2 KB 一塊也不到一千塊；多到不合理的不收。
const PNG_CHUNKS_MAX = 4096;

// PNG 的色彩描述檔區塊：名稱（1–79 個字）、0、壓縮方式（只有 0）、zlib 壓縮過的描述檔。
// 名稱是寫檔的軟體自己填的字（可以是任何文字），改成固定的 "icc"；內容是壓縮過的，這裡不解開，
// 只檢查格式與大小。不合就回傳 null（整個區塊丟掉，照片照收）。
const PNG_PROFILE_NAME = [0x69, 0x63, 0x63];
function pngProfile(bytes, start, length) {
  const end = start + length;
  let zero = start;
  while (zero < end && zero - start < 80 && bytes[zero] !== 0) zero += 1;
  const packed = end - zero - 2;
  if (zero === start || zero - start > 79 || zero + 2 >= end || bytes[zero] !== 0 || bytes[zero + 1] !== 0) return null;
  if (packed < 8 || packed > ICC_MAX) return null;
  if ((bytes[zero + 2] & 15) !== 8 || ((bytes[zero + 2] << 8) | bytes[zero + 3]) % 31 !== 0) return null;
  const body = PNG_PROFILE_NAME.length + 2 + packed;
  const out = new Uint8Array(12 + body);
  out.set([body >>> 24, (body >>> 16) & 255, (body >>> 8) & 255, body & 255, 0x69, 0x43, 0x43, 0x50]);
  out.set(PNG_PROFILE_NAME, 8);
  out.set(bytes.subarray(zero + 2, end), 8 + PNG_PROFILE_NAME.length + 2);
  const crc = crc32(out, 4, 8 + body);
  out.set([crc >>> 24, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255], 8 + body);
  return out;
}

function png(bytes) {
  const end = bytes.length;
  const parts = [bytes.subarray(0, 8)];
  const seen = new Set();
  let offset = 8;
  let width = 0;
  let height = 0;
  let color = 0;
  // 影像資料（IDAT）：0 還沒開始、1 正在連續出現、2 已經結束。
  let data = 0;
  let chunks = 0;

  for (;;) {
    chunks += 1;
    if (chunks > PNG_CHUNKS_MAX) return fail("broken");
    if (offset + 12 > end) return fail("broken");
    const length = u32(bytes, offset);
    const start = offset + 8;
    const next = start + length + 4;
    if (length > 0x7fffffff || next > end) return fail("broken");
    const name = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const whole = bytes.subarray(offset, next);
    // 檢查碼只驗「會留下來、而且不是影像資料」的區塊（IHDR、IEND、調色盤、色彩描述檔……）。
    // 影像資料佔了檔案的絕大部分，不算它是為了省 CPU（壞掉的話瀏覽器自己會顯示不出來，不影響安全）；
    // 要丟掉的區塊反正不會出現在輸出裡，也不用算。
    // 全彩的 PNG（色彩類型 2、6）不需要調色盤，那只是「建議用色」，丟掉（也就不必驗）。
    const palette = name === "PLTE" && (color === 2 || color === 6) && offset !== 8;
    const kept = offset === 8 || name === "IEND" || (PNG_KEEP.has(name) && !palette);
    if (kept && crc32(bytes, offset + 4, start + length) !== u32(bytes, start + length)) return fail("broken");

    if (offset === 8) {
      if (name !== "IHDR" || length !== 13) return fail("broken");
      width = u32(bytes, start);
      height = u32(bytes, start + 4);
      color = bytes[start + 9];
      if (!PNG_DEPTHS[color]?.includes(bytes[start + 8])) return fail("broken");
      if (bytes[start + 10] !== 0 || bytes[start + 11] !== 0 || bytes[start + 12] > 1) return fail("broken");
      if (!width || !height || width > 0x7fffffff || height > 0x7fffffff) return fail("broken");
      parts.push(whole);
    } else if (name === "IHDR") {
      return fail("broken");
    } else if (name === "IDAT") {
      if (data === 2) return fail("broken");
      if (!data) {
        if (color === 3 && !seen.has("PLTE")) return fail("broken");
        // 影像資料是 zlib 格式，開頭兩個位元組有固定的規則。
        if (length < 2 || (bytes[start] & 15) !== 8 || ((bytes[start] << 8) | bytes[start + 1]) % 31 !== 0) return fail("broken");
        data = 1;
      }
      parts.push(whole);
    } else if (name === "IEND") {
      if (length !== 0 || !data) return fail("broken");
      if (next !== end) return fail("trailing");
      parts.push(whole);
      break;
    } else {
      if (data === 1) data = 2;
      if (palette) {
        // 丟掉。
      } else if (PNG_KEEP.has(name)) {
        // 這幾種都必須在影像資料之前，而且不能重複。
        if (data || seen.has(name)) return fail("broken");
        if (name === "PLTE" && (length % 3 !== 0 || length > 768 || !length || color === 0 || color === 4)) return fail("broken");
        if (name === "tRNS" && ((color === 3 && !seen.has("PLTE")) || color === 4 || color === 6)) return fail("broken");
        if ((name === "gAMA" && length !== 4) || (name === "cHRM" && length !== 32) || (name === "sRGB" && length !== 1) || (name === "pHYs" && length !== 9)) return fail("broken");
        seen.add(name);
        if (name === "iCCP") {
          const profile = pngProfile(bytes, start, length);
          if (profile) parts.push(profile);
        } else parts.push(whole);
      }
      // 其他的（tEXt、zTXt、iTXt、eXIf、tIME、動畫、不認得的）：丟掉。
    }
    offset = next;
  }
  return sized("image/png", width, height, parts);
}

// ---------- WebP ----------

// 有失真（VP8）：3 個位元組的畫格標頭（必須是關鍵畫格）、起始碼 9D 01 2A、寬與高各 14 位元。
function vp8Size(bytes, start, length) {
  if (length < 10 || bytes[start] & 1) return null;
  if (bytes[start + 3] !== 0x9d || bytes[start + 4] !== 0x01 || bytes[start + 5] !== 0x2a) return null;
  return { width: u16le(bytes, start + 6) & 0x3fff, height: u16le(bytes, start + 8) & 0x3fff };
}

// 無失真（VP8L）：記號 2F，接著寬減一、高減一各 14 位元，再來 1 位元透明、3 位元版本（必須是 0）。
function vp8lSize(bytes, start, length) {
  if (length < 5 || bytes[start] !== 0x2f) return null;
  const bits = u32le(bytes, start + 1);
  if (bits >>> 29) return null;
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

const WEBP_ICC = 0x20;
const WEBP_ALPHA = 0x10;
const WEBP_ANIMATION = 0x02;
// 一張靜態的 WebP 最多就是標頭、色彩描述檔、透明、影像、EXIF、XMP 幾塊。
const WEBP_CHUNKS_MAX = 64;

function webp(bytes) {
  const end = bytes.length;
  // RIFF 標頭寫的長度要和檔案完全一樣：少了是被截斷，多了是後面還接著別的東西。
  const riff = u32le(bytes, 4);
  if (riff % 2 || riff + 8 > end) return fail("broken");
  if (riff + 8 < end) return fail("trailing");

  let offset = 12;
  let extended = null;
  let icc = null;
  let iccSeen = false;
  let alpha = null;
  let image = null;
  let size = null;
  let first = true;
  let chunks = 0;

  while (offset < end) {
    chunks += 1;
    if (chunks > WEBP_CHUNKS_MAX) return fail("broken");
    if (offset + 8 > end) return fail("broken");
    const name = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const length = u32le(bytes, offset + 4);
    const start = offset + 8;
    // 長度是奇數時後面補一個位元組。
    const next = start + length + (length & 1);
    if (next > end) return fail("broken");
    const whole = bytes.subarray(offset, next);

    if (name === "VP8X") {
      if (!first || length !== 10) return fail("broken");
      // 動畫不收：一張照片的位置不需要，檢查起來也複雜得多。
      if (bytes[start] & WEBP_ANIMATION) return fail("type");
      extended = { flags: bytes[start], width: u24le(bytes, start + 4) + 1, height: u24le(bytes, start + 7) + 1 };
    } else if (name === "VP8 " || name === "VP8L") {
      if (image) return fail("broken");
      size = name === "VP8 " ? vp8Size(bytes, start, length) : vp8lSize(bytes, start, length);
      if (!size) return fail("broken");
      if (name === "VP8L") alpha = null;
      image = whole;
    } else if (name === "ANIM" || name === "ANMF") {
      return fail("type");
    } else if (!extended) {
      // 簡單格式只有一個影像區塊，前面不會有別的。
      if (first) return fail("broken");
    } else if (name === "ICCP") {
      if (iccSeen || image) return fail("broken");
      iccSeen = true;
      // 不像真的描述檔就丟掉，照片照收。
      if (validProfile(bytes, start, length, length)) icc = whole;
    } else if (name === "ALPH") {
      if (alpha || image) return fail("broken");
      alpha = whole;
    }
    // 其他的（EXIF、XMP、不認得的）：丟掉。
    first = false;
    offset = next;
  }
  if (!image) return fail("broken");

  const parts = [null];
  if (extended) {
    // 延伸格式：畫布要和影像一樣大。標頭重寫：只留「有色彩描述檔」「有透明」兩個記號，EXIF、XMP 的記號清掉。
    if (extended.width !== size.width || extended.height !== size.height) return fail("broken");
    // 透明資料只有在標頭說「有透明」時才留；沒有宣告的不會被拿來顯示，只是一塊沒人看的資料。
    if (!(extended.flags & WEBP_ALPHA)) alpha = null;
    const header = new Uint8Array(18);
    header.set(bytes.subarray(12, 20));
    header[8] = (icc ? WEBP_ICC : 0) | (extended.flags & WEBP_ALPHA);
    header.set(bytes.subarray(24, 30), 12);
    parts.push(header);
    if (icc) parts.push(icc);
    if (alpha) parts.push(alpha);
  }
  parts.push(image);
  let total = 4;
  for (let index = 1; index < parts.length; index += 1) total += parts[index].length;
  const head = new Uint8Array(12);
  head.set(bytes.subarray(0, 12));
  head[4] = total & 255;
  head[5] = (total >>> 8) & 255;
  head[6] = (total >>> 16) & 255;
  head[7] = (total >>> 24) & 255;
  parts[0] = head;
  return sized("image/webp", size.width, size.height, parts);
}
