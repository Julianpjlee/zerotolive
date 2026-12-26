import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { normalize } from "../src/content.js";
import { readBytes } from "../src/http.js";
import { inspect, SIDE_MAX, SIDE_MIN } from "../src/images.js";
import { GALLERY_MAX, PHOTO_BODY_MAX, PHOTO_MAX, PHOTOS_PER_SITE, PHOTOS_TOTAL_MAX } from "../src/limits.js";
import { donePage } from "../src/pages.js";
import { PHOTO_ERRORS, placePhoto, UPLOAD_JS } from "../src/photos.js";

// 客戶上傳照片。圖片檔是測試開始時用 Python 的 PIL 現做的真檔案（放在暫存資料夾），
// 處理後的檔案再交給 PIL 打開，證明「還是同一張圖，只是附加資料不見了」。
// 需要 python3 與 Pillow（含 WebP）；沒有的話整份測試會失敗並說明原因，不會默默跳過。
const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const BASE = "sites.test";
const HOME = `http://${BASE}`;
const PORT = 8798;
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
const work = mkdtempSync(join(tmpdir(), "hosting-photos-"));
const FIXTURES = join(work, "fixtures");
const CLEANED = join(work, "cleaned");

// 產生圖片的 Python 程式。檔案裡埋了幾個找得到的字串（GPS、相機廠牌、縮圖、XMP……），處理後一個都不能剩。
const MAKE = String.raw`
# 產生測試用的真實圖片檔。用法：python3 make.py <輸出資料夾>
import io, json, os, struct, sys, zlib
from PIL import Image, ImageCms, PngImagePlugin

out = sys.argv[1]
GPS = b"GPS-MARKER-25.0330N-121.5654E"
MAKE = b"ZTL-CAMERA-MAKE-MARKER"
THUMB = b"THUMB-MARKER-INSIDE-EXIF"
XMP = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmp:CreatorTool="XMP-MARKER-TOOL"/></rdf:RDF></x:xmpmeta>'
ICC = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()

def picture(width, height, mode="RGB", noise=False):
    if noise:
        return Image.frombytes(mode, (width, height), os.urandom(width * height * len(mode)))
    image = Image.new("RGB", (width, height))
    pixels = image.load()
    for y in range(height):
        for x in range(width):
            pixels[x, y] = (x * 255 // width, y * 255 // height, (x * 7 + y * 3) % 256)
    return image.convert(mode)

def exif(orientation, order="<"):
    """手寫一份 EXIF：IFD0（廠牌、方向、GPS 指標）、GPS 目錄（經緯度）、IFD1（內嵌縮圖）。"""
    buffer = io.BytesIO()
    picture(64, 48).save(buffer, "JPEG", comment=THUMB)
    thumb = buffer.getvalue()
    def entry(tag, kind, count, value):
        return struct.pack(order + "HHI", tag, kind, count) + value
    def short(value):
        return struct.pack(order + "HH", value, 0)
    def long(value):
        return struct.pack(order + "I", value)
    def rationals(values):
        return b"".join(struct.pack(order + "II", n, d) for n, d in values)
    make = MAKE + b"\0"
    ifd0_at = 8
    ifd0_size = 2 + 3 * 12 + 4
    make_at = ifd0_at + ifd0_size
    gps_at = make_at + len(make)
    gps_size = 2 + 5 * 12 + 4
    lat_at = gps_at + gps_size
    lon_at = lat_at + 24
    method = b"ASCII\0\0\0" + GPS
    method_at = lon_at + 24
    ifd1_at = method_at + len(method)
    ifd1_size = 2 + 3 * 12 + 4
    thumb_at = ifd1_at + ifd1_size
    ifd0 = struct.pack(order + "H", 3) + entry(0x010F, 2, len(make), long(make_at)) + entry(0x0112, 3, 1, short(orientation)) + entry(0x8825, 4, 1, long(gps_at)) + long(ifd1_at)
    gps = (struct.pack(order + "H", 5) + entry(1, 2, 2, b"N\0\0\0") + entry(2, 5, 3, long(lat_at)) + entry(3, 2, 2, b"E\0\0\0") + entry(4, 5, 3, long(lon_at))
           + entry(0x1B, 7, len(method), long(method_at)) + long(0))
    ifd1 = struct.pack(order + "H", 3) + entry(0x0103, 3, 1, short(6)) + entry(0x0201, 4, 1, long(thumb_at)) + entry(0x0202, 4, 1, long(len(thumb))) + long(0)
    head = (b"II" if order == "<" else b"MM") + struct.pack(order + "HI", 42, 8)
    return head + ifd0 + make + gps + rationals([(25, 1), (1, 1), (5880, 100)]) + rationals([(121, 1), (33, 1), (5544, 100)]) + method + ifd1 + thumb

def segment(marker, payload):
    return bytes([0xFF, marker]) + struct.pack(">H", len(payload) + 2) + payload

def jpeg(image, extra=b"", **options):
    """存成 JPEG，再把 extra（自己組的段落）插在 JFIF 標頭後面。"""
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", **options)
    data = buffer.getvalue()
    assert data[2:4] == b"\xff\xe0"
    cut = 4 + struct.unpack(">H", data[4:6])[0]
    return data[:cut] + extra + data[cut:]

def write(name, data):
    with open(os.path.join(out, name), "wb") as handle:
        handle.write(data)

def saved(image, kind, **options):
    buffer = io.BytesIO()
    image.save(buffer, kind, **options)
    return buffer.getvalue()

photo = picture(640, 480)
everything = (segment(0xE1, b"Exif\0\0" + exif(6)) + segment(0xE1, b"http://ns.adobe.com/xap/1.0/\0" + XMP)
              + segment(0xE2, b"MPF\0MM\0*MPF-MARKER-SECOND-IMAGE") + segment(0xED, b"Photoshop 3.0\x008BIM\x04\x04\0\0\0\0\0\x14IPTC-MARKER-BYLINE")
              + segment(0xE0, b"JFXX\0\x10JFXX-MARKER-THUMB") + segment(0xEC, b"Ducky-MARKER") + segment(0xFE, b"COM-MARKER-COMMENT"))
# 手機照片的樣子：EXIF（GPS、廠牌、縮圖、方向 6）、XMP、MPF、IPTC、註解、ICC。
write("gps.jpg", jpeg(photo, everything, quality=85, icc_profile=ICC))
# 方向 1 到 8，位元組順序兩種都有。
for value in range(1, 9):
    write("orient%d.jpg" % value, jpeg(photo, segment(0xE1, b"Exif\0\0" + exif(value, ">" if value % 2 else "<")), quality=80))
write("plain.jpg", jpeg(photo, quality=85))
write("progressive.jpg", jpeg(photo, segment(0xFE, b"COM-MARKER-COMMENT"), quality=85, progressive=True))
write("gray.jpg", jpeg(photo.convert("L"), quality=85))
write("restart.jpg", jpeg(photo, quality=85, restart_marker_rows=2))
# JFIF 標頭自帶縮圖（2×2，12 個位元組的像素）。
plain = jpeg(photo, quality=85)
write("jfifthumb.jpg", plain[:4] + struct.pack(">H", 16 + 12) + plain[6:18] + b"\x02\x02" + b"JFIFTHUMB!!!" + plain[20:])
# 沒有 JFIF 標頭、EXIF 排第一（相機直出的樣子）。
write("exifonly.jpg", plain[:2] + segment(0xE1, b"Exif\0\0" + exif(8)) + plain[20:])
write("cmyk.jpg", saved(photo.convert("CMYK"), "JPEG"))
write("small.jpg", jpeg(picture(199, 300)))
write("edge200.jpg", jpeg(picture(200, 200)))
# 接近上限（約 1.4 MB）與超過上限的照片：用雜訊，壓不小。
for name, target in (("near.jpg", 1_450_000), ("over.jpg", 1_600_000)):
    side = 1500
    noisy = picture(side, side // 2, noise=True)
    quality = 60
    data = jpeg(noisy, quality=quality)
    while len(data) < target and quality < 100:
        quality += 1
        data = jpeg(noisy, quality=quality)
    low = jpeg(noisy, quality=quality - 1)
    write(name, low if name == "near.jpg" else data)
# 被截斷、後面接東西、開頭像 JPEG 其實是網頁。
write("truncated.jpg", plain[: len(plain) // 2])
write("noeoi.jpg", plain[:-2])
write("trailing.jpg", plain + b"<html><script>alert(1)</script></html>")
write("polyglot.jpg", b"\xff\xd8\xff\xe0<html><body><script>alert(document.domain)</script></body></html>" + b" " * 64)
write("polyglot2.jpg", b"\xff\xd8\xff\xe0\x00\x10JFIF\0\x01\x01\0\0\x01\0\x01\0\0" + b"<html><script>alert(1)</script>" + b" " * 64)

# PNG：文字（tEXt、zTXt、iTXt）、EXIF、時間、ICC、解析度、不認得的區塊。
info = PngImagePlugin.PngInfo()
info.add_text("Comment", "PNG-TEXT-MARKER")
info.add_text("Location", "PNG-ZTXT-MARKER " * 20, zip=True)
info.add_itxt("XML:com.adobe.xmp", XMP.decode(), zip=False)
info.add(b"tIME", struct.pack(">HBBBBB", 2026, 12, 26, 1, 2, 3))
info.add(b"prVt", b"PNG-PRIVATE-MARKER")
rgba = picture(320, 240, "RGBA")
rgba.putalpha(Image.linear_gradient("L").resize((320, 240)))
write("text.png", saved(rgba, "PNG", pnginfo=info, exif=exif(6), icc_profile=ICC, dpi=(144, 144)))
write("plain.png", saved(picture(320, 240), "PNG"))
palette = picture(320, 240).convert("P", palette=Image.ADAPTIVE, colors=16)
write("palette.png", saved(palette, "PNG", transparency=3, pnginfo=info))
write("gray16.png", saved(picture(320, 240).convert("I;16"), "PNG"))
# 多個 IDAT（一塊 4 KB）。
write("chunks.png", saved(picture(640, 480, noise=True), "PNG"))
# 很小的檔案、很大的尺寸（解壓縮炸彈的樣子）。
write("huge.png", saved(Image.new("L", (8001, 300)), "PNG", optimize=True))
write("edge8000.png", saved(Image.new("1", (8000, 200)), "PNG", optimize=True))
png = saved(picture(320, 240), "PNG")
write("truncated.png", png[: len(png) // 2])
write("trailing.png", png + b"<script>alert(1)</script>")
bad = bytearray(png); bad[20] ^= 1
write("badcrc.png", bytes(bad))
def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
# 影像資料後面才出現的文字、以及動畫（APNG）的區塊：都要被拿掉。
end = png[-12:]
write("late.png", png[:-12] + chunk(b"tEXt", b"Comment\0PNG-LATE-MARKER") + end)
write("noidat.png", png[:33] + end)

# WebP：有失真（VP8）、無失真（VP8L）、延伸格式（VP8X：EXIF、XMP、ICC、透明）。
write("lossy.webp", saved(photo, "WEBP", quality=80))
write("lossless.webp", saved(picture(320, 240, "RGBA"), "WEBP", lossless=True))
write("meta.webp", saved(photo, "WEBP", quality=80, exif=exif(6), xmp=XMP, icc_profile=ICC))
write("alpha.webp", saved(rgba, "WEBP", quality=80, exif=exif(3), xmp=XMP))
write("metalossless.webp", saved(rgba, "WEBP", lossless=True, exif=exif(1), xmp=XMP, icc_profile=ICC))
frames = [picture(240, 240), picture(240, 240).rotate(90)]
write("animated.webp", saved(frames[0], "WEBP", save_all=True, append_images=frames[1:], duration=100))
webp = saved(photo, "WEBP", quality=80)
write("truncated.webp", webp[: len(webp) // 2])
write("trailing.webp", webp + b"<script>alert(1)</script>")
write("small.webp", saved(picture(100, 100), "WEBP"))

# 不收的格式。
write("photo.gif", saved(picture(320, 240).convert("P"), "GIF"))
write("photo.bmp", saved(picture(320, 240), "BMP"))
write("photo.tiff", saved(picture(320, 240), "TIFF"))
write("photo.svg", b'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><script>alert(1)</script></svg>')
write("photo.heic", b"\0\0\0\x18ftypheic\0\0\0\0mif1heic" + b"\0" * 64)
write("page.html", b"<!doctype html><html><script>alert(1)</script></html>" + b" " * 32)
write("empty.bin", b"")
print(json.dumps(sorted(os.listdir(out))))
`;

// 用 PIL 檢查處理後的檔案。
const VERIFY = String.raw`
# 用 PIL 打開「原檔」與「處理後」的檔案，回報處理後還剩下什麼。用法：python3 verify.py <原檔資料夾> <處理後資料夾>
import json, os, sys, warnings
from PIL import Image, ImageOps

before, after = sys.argv[1], sys.argv[2]
report = {}
for name in sorted(os.listdir(after)):
    # 原檔是故意塞滿附加資料的，PIL 會抱怨；處理後的檔案連一個警告都不能有。
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        original = Image.open(os.path.join(before, name))
        original.load()
        before_exif = original.getexif()
        before_gps = sorted(before_exif.get_ifd(0x8825).keys())
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        warnings.simplefilter("ignore", ResourceWarning)
        cleaned = Image.open(os.path.join(after, name))
        cleaned.load()
        exif = cleaned.getexif()
        exif.get_ifd(0x8825)
    report[name] = {
        "format": cleaned.format,
        "size": list(cleaned.size),
        "mode": cleaned.mode,
        "same_mode": cleaned.mode == original.mode,
        # 沒有解碼再編碼，所以像素必須一模一樣，不是「差不多」。
        "same_pixels": cleaned.size == original.size and cleaned.tobytes() == original.tobytes(),
        "same_upright": ImageOps.exif_transpose(cleaned).tobytes() == ImageOps.exif_transpose(original).tobytes(),
        "upright_size": list(ImageOps.exif_transpose(cleaned).size),
        "orientation_before": before_exif.get(0x0112),
        "orientation": exif.get(0x0112),
        "exif_tags": sorted(exif.keys()),
        "gps": sorted(exif.get_ifd(0x8825).keys()),
        "gps_before": before_gps,
        "info": sorted(str(key) for key in cleaned.info.keys()),
        "info_before": sorted(str(key) for key in original.info.keys()),
        "text": sorted(getattr(cleaned, "text", {}).keys()),
        "icc_same": cleaned.info.get("icc_profile") == original.info.get("icc_profile"),
        "frames": getattr(cleaned, "n_frames", 1),
    }
print(json.dumps(report))
`;

// 埋在原檔裡的記號。
const MARKERS = [
  "GPS-MARKER", "25.0330N", "ZTL-CAMERA-MAKE-MARKER", "THUMB-MARKER", "XMP-MARKER", "ns.adobe.com", "xmpmeta", "MPF-MARKER", "IPTC-MARKER", "Photoshop", "8BIM",
  "JFXX", "Ducky", "COM-MARKER", "JFIFTHUMB", "PNG-TEXT-MARKER", "PNG-ZTXT-MARKER", "PNG-PRIVATE-MARKER", "PNG-LATE-MARKER", "tEXt", "zTXt", "iTXt", "eXIf", "tIME", "prVt", "EXIF", "XMP ",
];
const has = (bytes, text) => Buffer.from(bytes).includes(Buffer.from(text, "latin1"));
const found = (bytes) => MARKERS.filter((marker) => has(bytes, marker));

function python(source, ...args) {
  const file = join(work, `${source === MAKE ? "make" : "verify"}.py`);
  writeFileSync(file, source);
  const run = spawnSync("python3", ["-I", file, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
  assert.equal(run.status, 0, `需要 python3 與 Pillow 才能產生測試用的圖片：${run.stderr || run.error}`);
  return JSON.parse(run.stdout);
}

mkdirSync(FIXTURES);
mkdirSync(CLEANED);
python(MAKE, FIXTURES);
const file = (name) => new Uint8Array(readFileSync(join(FIXTURES, name)));
const NAMES = readdirSync(FIXTURES).sort();

// 應該收下的檔案：類型與尺寸。
const GOOD = {
  "gps.jpg": ["image/jpeg", 640, 480],
  "plain.jpg": ["image/jpeg", 640, 480],
  "progressive.jpg": ["image/jpeg", 640, 480],
  "gray.jpg": ["image/jpeg", 640, 480],
  "restart.jpg": ["image/jpeg", 640, 480],
  "jfifthumb.jpg": ["image/jpeg", 640, 480],
  "exifonly.jpg": ["image/jpeg", 640, 480],
  "edge200.jpg": ["image/jpeg", 200, 200],
  "near.jpg": ["image/jpeg", 1500, 750],
  "over.jpg": ["image/jpeg", 1500, 750],
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((value) => [`orient${value}.jpg`, ["image/jpeg", 640, 480]])),
  "text.png": ["image/png", 320, 240],
  "plain.png": ["image/png", 320, 240],
  "palette.png": ["image/png", 320, 240],
  "gray16.png": ["image/png", 320, 240],
  "chunks.png": ["image/png", 640, 480],
  "late.png": ["image/png", 320, 240],
  "edge8000.png": ["image/png", 8000, 200],
  "lossy.webp": ["image/webp", 640, 480],
  "lossless.webp": ["image/webp", 320, 240],
  "meta.webp": ["image/webp", 640, 480],
  "alpha.webp": ["image/webp", 320, 240],
  "metalossless.webp": ["image/webp", 320, 240],
};
// 不收的檔案與原因。
const BAD = {
  "photo.gif": "type",
  "photo.bmp": "type",
  "photo.tiff": "type",
  "photo.svg": "type",
  "photo.heic": "type",
  "page.html": "type",
  "empty.bin": "type",
  "cmyk.jpg": "type",
  "animated.webp": "type",
  "polyglot.jpg": "broken",
  "polyglot2.jpg": "broken",
  "truncated.jpg": "broken",
  "noeoi.jpg": "broken",
  "truncated.png": "broken",
  "badcrc.png": "broken",
  "noidat.png": "broken",
  "truncated.webp": "broken",
  "trailing.jpg": "trailing",
  "trailing.png": "trailing",
  "trailing.webp": "trailing",
  "small.jpg": "dimensions",
  "small.webp": "dimensions",
  "huge.png": "dimensions",
};

describe("inspect()：只收真的 JPEG、PNG、WebP", () => {
  it("每一個測試檔不是在「收」就是在「不收」的清單裡", () => {
    assert.deepEqual([...Object.keys(GOOD), ...Object.keys(BAD)].sort(), NAMES);
  });

  it("收下的檔案：類型與尺寸是從檔案本身讀出來的", () => {
    for (const [name, [type, width, height]] of Object.entries(GOOD)) {
      const result = inspect(file(name));
      assert.equal(result.ok, true, `${name} ${result.reason}`);
      assert.deepEqual([result.type, result.width, result.height], [type, width, height], name);
    }
  });

  it("不收：GIF、BMP、TIFF、SVG、HEIC、網頁、動畫、CMYK、壞掉的、被截斷的、後面接東西的、尺寸不對的", () => {
    for (const [name, reason] of Object.entries(BAD)) assert.deepEqual(inspect(file(name)), { ok: false, reason }, name);
  });

  it("不是位元組、太短、開頭像圖片但其實不是：不收，也不會出錯", () => {
    for (const value of [undefined, null, "", "\xff\xd8\xff", [0xff, 0xd8, 0xff], new ArrayBuffer(64), new Uint8Array(0), new Uint8Array(15)]) {
      assert.deepEqual(inspect(value), { ok: false, reason: "type" });
    }
    const starts = [
      [0xff, 0xd8, 0xff, 0xe0],
      [0xff, 0xd8, 0xff, 0xd9],
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      [...Buffer.from("RIFF\x10\0\0\0WEBPVP8 "), 4, 0, 0, 0],
      [...Buffer.from("RIFF\xff\xff\xff\xffWEBPVP8X")],
    ];
    for (const start of starts) {
      for (const fill of [0, 0xff, 0x41]) {
        const bytes = new Uint8Array(4096).fill(fill);
        bytes.set(start);
        assert.equal(inspect(bytes).ok, false, `${start} ${fill}`);
      }
    }
  });

  it("檔名與瀏覽器說的類型根本不會傳進來：判斷只靠內容", () => {
    assert.equal(inspect.length, 1);
  });

  it("邊長剛好在界線上可以，超過一點就不行", () => {
    assert.deepEqual([SIDE_MIN, SIDE_MAX], [200, 8000]);
    assert.equal(inspect(file("edge200.jpg")).ok, true);
    assert.equal(inspect(file("edge8000.png")).ok, true);
    // 把 JPEG 影像標頭裡的寬改掉。
    const resize = (width, height) => {
      const bytes = file("plain.jpg");
      const at = Buffer.from(bytes).indexOf(Buffer.from([0xff, 0xc0]));
      bytes.set([height >> 8, height & 255, width >> 8, width & 255], at + 5);
      return inspect(bytes);
    };
    assert.equal(resize(200, 8000).ok, true);
    for (const [width, height] of [[199, 480], [640, 199], [8001, 480], [640, 8001], [65535, 65535]]) {
      assert.deepEqual(resize(width, height), { ok: false, reason: "dimensions" }, `${width}x${height}`);
    }
    assert.deepEqual(resize(0, 480), { ok: false, reason: "broken" });
  });

  it("從任何地方截斷都不收；隨便改壞位元組也不會出錯或跑很久", () => {
    for (const name of ["gps.jpg", "progressive.jpg", "text.png", "palette.png", "meta.webp", "alpha.webp", "lossless.webp"]) {
      const bytes = file(name);
      const step = Math.max(1, Math.floor(bytes.length / 400));
      for (let length = 0; length < bytes.length; length += step) {
        assert.equal(inspect(bytes.subarray(0, length)).ok, false, `${name} 截到 ${length}`);
      }
      // 尾巴多一個位元組也不收。
      const longer = new Uint8Array(bytes.length + 1);
      longer.set(bytes);
      assert.equal(inspect(longer).ok, false, name);
      for (let round = 0; round < 300; round += 1) {
        const broken = bytes.slice();
        for (let flips = 0; flips < 1 + (round % 4); flips += 1) broken[Math.floor(Math.random() * Math.min(broken.length, 2048))] = Math.floor(Math.random() * 256);
        const result = inspect(broken);
        // 還是被收下的話，輸出一樣不可以帶著任何記號。
        if (result.ok) assert.deepEqual(found(result.bytes), [], name);
      }
    }
  });

  it("1.4 MB 的照片處理起來只要幾毫秒（免費方案的 CPU 時間很少）", () => {
    const bytes = file("near.jpg");
    inspect(bytes);
    const started = performance.now();
    for (let round = 0; round < 10; round += 1) inspect(bytes);
    const each = (performance.now() - started) / 10;
    assert.ok(each < 8, `每次 ${each.toFixed(2)} 毫秒`);
  });

  it("用幾十萬個空段落、一長串填充拖慢檢查的檔案：直接不收", () => {
    const plain = Buffer.from(file("plain.jpg"));
    const inside = (extra) => new Uint8Array(Buffer.concat([plain.subarray(0, 20), extra, plain.subarray(20)]));
    // 少量的註解與填充是正常的，照樣收下並拿掉。
    assert.equal(inspect(inside(Buffer.from("fffe0002".repeat(100), "hex"))).ok, true);
    assert.equal(inspect(inside(Buffer.alloc(32, 0xff))).ok, true);
    assert.deepEqual(inspect(inside(Buffer.from("fffe0002".repeat(300000), "hex"))), { ok: false, reason: "broken" });
    assert.deepEqual(inspect(inside(Buffer.alloc(1_000_000, 0xff))), { ok: false, reason: "broken" });
    const png = Buffer.from(file("plain.png"));
    const empty = (kind) => Buffer.concat([Buffer.from([0, 0, 0, 0]), Buffer.from(kind), Buffer.alloc(4)]);
    const chunks = (kind, count) => new Uint8Array(Buffer.concat([png.subarray(0, 33), ...Array.from({ length: count }, () => empty(kind)), png.subarray(33)]));
    // 要丟掉的區塊不驗檢查碼，少量的照樣收下；多到不合理就不收。
    assert.equal(inspect(chunks("tEXt", 100)).ok, true);
    assert.deepEqual(inspect(chunks("tEXt", 100000)), { ok: false, reason: "broken" });
    const webp = Buffer.from(file("meta.webp"));
    const junk = (count) => {
      const bytes = Buffer.concat([webp, Buffer.from("JUNK\0\0\0\0".repeat(count), "latin1")]);
      bytes.writeUInt32LE(bytes.length - 8, 4);
      return new Uint8Array(bytes);
    };
    assert.equal(inspect(junk(10)).ok, true);
    assert.deepEqual(inspect(junk(100000)), { ok: false, reason: "broken" });
    for (const hostile of [inside(Buffer.from("fffe0002".repeat(300000), "hex")), chunks("tEXt", 100000), junk(100000)]) {
      const started = performance.now();
      inspect(hostile);
      assert.ok(performance.now() - started < 20);
    }
  });
});

describe("inspect()：附加資料全部拿掉，圖還是同一張", () => {
  const cleaned = {};
  let report;
  before(() => {
    for (const name of Object.keys(GOOD)) {
      cleaned[name] = inspect(file(name)).bytes;
      writeFileSync(join(CLEANED, name), cleaned[name]);
    }
    report = python(VERIFY, FIXTURES, CLEANED);
    assert.deepEqual(Object.keys(report).sort(), Object.keys(GOOD).sort());
  });

  it("測試檔是真的有料：原檔找得到 GPS、廠牌、縮圖、XMP、IPTC、註解、文字區塊", () => {
    assert.deepEqual(found(file("gps.jpg")), ["GPS-MARKER", "25.0330N", "ZTL-CAMERA-MAKE-MARKER", "THUMB-MARKER", "XMP-MARKER", "ns.adobe.com", "xmpmeta", "MPF-MARKER", "IPTC-MARKER", "Photoshop", "8BIM", "JFXX", "Ducky", "COM-MARKER", "EXIF"]);
    assert.ok(found(file("text.png")).includes("PNG-TEXT-MARKER") && found(file("text.png")).includes("eXIf") && found(file("text.png")).includes("GPS-MARKER"));
    for (const marker of ["tEXt", "zTXt", "iTXt", "tIME", "prVt", "PNG-PRIVATE-MARKER", "xmpmeta"]) assert.ok(has(file("text.png"), marker), marker);
    for (const marker of ["EXIF", "XMP ", "GPS-MARKER", "ZTL-CAMERA-MAKE-MARKER", "THUMB-MARKER", "XMP-MARKER"]) assert.ok(has(file("meta.webp"), marker), marker);
    assert.ok(has(file("jfifthumb.jpg"), "JFIFTHUMB"));
    assert.ok(has(file("late.png"), "PNG-LATE-MARKER"));
    // PIL 也讀得到原檔的 GPS（經緯度）。
    for (const name of ["gps.jpg", "orient6.jpg", "text.png", "meta.webp", "alpha.webp"]) assert.deepEqual(report[name].gps_before, [1, 2, 3, 4, 27], name);
    for (const key of ["comment", "xmp", "photoshop", "mp", "icc_profile", "exif"]) assert.ok(report["gps.jpg"].info_before.includes(key), key);
  });

  it("處理後一個記號都不剩", () => {
    for (const [name, bytes] of Object.entries(cleaned)) assert.deepEqual(found(bytes), [], name);
  });

  it("PIL 打得開（沒有任何警告）、格式沒變、像素一模一樣", () => {
    for (const [name, [type, width, height]] of Object.entries(GOOD)) {
      const entry = report[name];
      assert.equal(entry.format, { "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP" }[type], name);
      assert.deepEqual(entry.size, [width, height], name);
      assert.equal(entry.same_mode, true, name);
      assert.equal(entry.same_pixels, true, name);
      assert.equal(entry.frames, 1, name);
    }
  });

  it("PIL 再也讀不到 GPS、XMP、註解、IPTC、MPF、文字；色彩描述檔還在", () => {
    for (const [name, entry] of Object.entries(report)) {
      assert.deepEqual(entry.gps, [], name);
      assert.deepEqual(entry.text, [], name);
      for (const key of entry.info) assert.ok(["jfif", "jfif_density", "jfif_unit", "jfif_version", "dpi", "exif", "icc_profile", "progression", "progressive", "transparency", "background", "duration", "loop", "timestamp"].includes(key), `${name} ${key}`);
      assert.equal(entry.icc_same, true, name);
      // EXIF 只可能剩下「方向」一個欄位。
      assert.ok(entry.exif_tags.length === 0 || (entry.exif_tags.length === 1 && entry.exif_tags[0] === 0x0112), name);
      assert.equal(entry.info.includes("exif"), entry.exif_tags.length === 1, name);
    }
    for (const name of ["gps.jpg", "text.png", "meta.webp", "metalossless.webp"]) assert.ok(report[name].info.includes("icc_profile"), name);
    assert.ok(report["palette.png"].info.includes("transparency"));
    assert.ok(report["text.png"].info.includes("dpi"));
  });

  it("JPEG 的方向留著（2 到 8），照片不會倒；方向是 1 就不寫 EXIF", () => {
    for (let value = 1; value <= 8; value += 1) {
      const entry = report[`orient${value}.jpg`];
      assert.equal(entry.orientation_before, value);
      assert.equal(entry.orientation, value === 1 ? null : value);
      assert.equal(entry.same_upright, true);
      assert.deepEqual(entry.upright_size, value >= 5 ? [480, 640] : [640, 480]);
      assert.equal(has(cleaned[`orient${value}.jpg`], "Exif"), value !== 1);
    }
    for (const [name, value] of [["gps.jpg", 6], ["exifonly.jpg", 8]]) {
      assert.equal(report[name].orientation, value);
      assert.equal(report[name].same_upright, true);
    }
    // 寫回去的 EXIF 固定是 36 個位元組，放在 JFIF 標頭後面；沒有 JFIF 標頭的檔案就緊接在檔頭後面。
    const at = (bytes) => Buffer.from(bytes).indexOf("Exif\0\0");
    assert.equal(at(cleaned["gps.jpg"]), 2 + 18 + 4);
    assert.equal(at(cleaned["exifonly.jpg"]), 2 + 4);
    assert.equal(cleaned["orient6.jpg"].length, cleaned["orient1.jpg"].length + 36);
  });

  it("PNG 與 WebP 的 EXIF、XMP 整個拿掉（包含方向）；WebP 標頭裡的記號與長度跟著改", () => {
    for (const name of ["text.png", "meta.webp", "alpha.webp", "metalossless.webp"]) assert.equal(report[name].orientation, null, name);
    for (const [name, flags] of [["meta.webp", 0x20], ["alpha.webp", 0x10], ["metalossless.webp", 0x30]]) {
      const bytes = Buffer.from(cleaned[name]);
      assert.equal(bytes.toString("latin1", 12, 16), "VP8X", name);
      assert.equal(bytes[20], flags, name);
      assert.equal(bytes.readUInt32LE(4), bytes.length - 8, name);
      assert.ok(file(name)[20] & 0x0c, name);
    }
  });

  it("PNG 只剩下影像與顏色、解析度的區塊", () => {
    const chunks = (bytes) => {
      const names = [];
      for (let offset = 8; offset < bytes.length; offset += 12 + Buffer.from(bytes).readUInt32BE(offset)) names.push(Buffer.from(bytes).toString("latin1", offset + 4, offset + 8));
      return names;
    };
    assert.deepEqual(chunks(cleaned["text.png"]), ["IHDR", "iCCP", "pHYs", "IDAT", "IEND"]);
    assert.deepEqual(chunks(cleaned["palette.png"]), ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
    assert.deepEqual(chunks(cleaned["late.png"]), ["IHDR", "IDAT", "IEND"]);
    assert.ok(chunks(file("text.png")).length > 9);
  });

  it("JPEG 只剩下解碼需要的段落", () => {
    const segments = (bytes) => {
      const names = [];
      let offset = 2;
      while (bytes[offset + 1] !== 0xda) {
        names.push(bytes[offset + 1].toString(16));
        offset += 2 + Buffer.from(bytes).readUInt16BE(offset + 2);
      }
      return names;
    };
    assert.deepEqual(segments(cleaned["gps.jpg"]), ["e0", "e1", "e2", "db", "db", "c0", "c4", "c4", "c4", "c4"]);
    assert.deepEqual(segments(cleaned["jfifthumb.jpg"]), ["e0", "db", "db", "c0", "c4", "c4", "c4", "c4"]);
    assert.deepEqual([...cleaned["jfifthumb.jpg"].subarray(2, 6), ...cleaned["jfifthumb.jpg"].subarray(18, 20)], [0xff, 0xe0, 0, 16, 0, 0]);
    assert.equal(Buffer.from(cleaned["jfifthumb.jpg"]).equals(Buffer.from(file("plain.jpg"))), true);
  });

  it("本來就乾淨的檔案原封不動；處理過的再處理一次結果一樣", () => {
    for (const name of ["plain.jpg", "gray.jpg", "restart.jpg", "near.jpg", "plain.png", "gray16.png", "chunks.png", "lossy.webp", "lossless.webp"]) {
      assert.equal(Buffer.from(cleaned[name]).equals(Buffer.from(file(name))), true, name);
    }
    for (const [name, bytes] of Object.entries(cleaned)) {
      const again = inspect(bytes);
      assert.equal(again.ok && Buffer.from(again.bytes).equals(Buffer.from(bytes)), true, name);
    }
  });
});

describe("placePhoto()：把照片放進內容", () => {
  const A = "a".repeat(32);
  const B = "b".repeat(32);
  const content = normalize({ name: "店", hero: { headline: ["標題"] }, items: { list: [{ name: "一" }, { name: "二" }] } });

  it("封面、關於、相簿、品項", () => {
    assert.equal(placePhoto(content, "hero", A).photos.hero, `upload:${A}`);
    assert.equal(placePhoto(content, "story", A).photos.story, `upload:${A}`);
    assert.deepEqual(placePhoto(placePhoto(content, "gallery", A), "gallery", B).photos.gallery, [`upload:${A}`, `upload:${B}`]);
    assert.deepEqual(placePhoto(content, "item-1", A).items.list.map((item) => item.photo), ["", `upload:${A}`]);
    // 換掉封面：新的蓋過舊的。原本的內容不會被改到。
    assert.equal(placePhoto(placePhoto(content, "hero", A), "hero", B).photos.hero, `upload:${B}`);
    assert.equal(content.photos.hero, "");
    assert.deepEqual(content.photos.gallery, []);
  });

  it("相簿滿了、位置不存在、代號不對：不放", () => {
    let full = content;
    for (let index = 0; index < GALLERY_MAX; index += 1) full = placePhoto(full, "gallery", String(index).repeat(32));
    assert.equal(full.photos.gallery.length, 6);
    assert.equal(placePhoto(full, "gallery", A), "gallery");
    for (const slot of ["item-2", "item-99", "item--1", "item-", "item-1x", "item-001", "items", "", "HERO", "photos", "__proto__", "constructor", undefined, null, 1, ["hero"]]) {
      assert.equal(placePhoto(content, slot, A), "slot", String(slot));
    }
    for (const id of ["", "a".repeat(31), "A".repeat(32), `upload:${A}`, "../".repeat(11), undefined]) assert.equal(placePhoto(content, "hero", id), "slot", String(id));
  });
});

describe("readBytes()：上傳的大小自己數", () => {
  function fake(headers, chunks) {
    const state = { pulled: 0, cancelled: false };
    const body = new ReadableStream(
      {
        pull(controller) {
          if (state.pulled < chunks.length) controller.enqueue(chunks[state.pulled++]);
          else controller.close();
        },
        cancel() {
          state.cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    return { request: { headers: new Headers(headers), body }, state };
  }
  const chunk = new Uint8Array(64 * 1024).fill(1);

  it("沒有長度、長度不是整數、長度超過上限：不讀內容", async () => {
    for (const length of [undefined, "", "abc", "-1", "1.5", String(PHOTO_BODY_MAX + 1), "99999999999"]) {
      const { request, state } = fake(length === undefined ? {} : { "content-length": length }, [chunk]);
      assert.equal(await readBytes(request, PHOTO_BODY_MAX), null, String(length));
      assert.equal(state.pulled, 0);
    }
  });

  it("長度寫得小、實際一直送：超過上限就中斷", async () => {
    const { request, state } = fake({ "content-length": "100" }, Array.from({ length: 10_000 }, () => chunk));
    assert.equal(await readBytes(request, PHOTO_BODY_MAX), null);
    assert.equal(state.cancelled, true);
    assert.ok(state.pulled <= PHOTO_BODY_MAX / chunk.length + 2, `讀了 ${state.pulled} 塊`);
    const exact = fake({ "content-length": String(PHOTO_BODY_MAX) }, [new Uint8Array(PHOTO_BODY_MAX)]);
    assert.equal((await readBytes(exact.request, PHOTO_BODY_MAX)).length, PHOTO_BODY_MAX);
  });
});

describe("上限", () => {
  it("一張 1.5 MB、一個網站 12 張、相簿 6 張；D1 一筆最大 2,000,000 位元組、免費資料庫 500 MB", () => {
    assert.equal(PHOTO_MAX, 1_500_000);
    assert.equal(PHOTOS_PER_SITE, 12);
    assert.equal(GALLERY_MAX, 6);
    assert.ok(PHOTO_BODY_MAX > PHOTO_MAX && PHOTO_BODY_MAX < 2_000_000);
    assert.ok(PHOTOS_TOTAL_MAX <= 400_000_000);
    assert.match(readFileSync(join(root, "migrations", "0002_photos.sql"), "utf8"), /size <= 1500000/);
  });
});

describe("完成頁的小腳本", () => {
  it("只做縮圖這一件事：不連外、不碰 Cookie、不用 eval 或 innerHTML", () => {
    assert.doesNotMatch(UPLOAD_JS, /fetch|XMLHttpRequest|cookie|eval|innerHTML|outerHTML|document\.write|location|https?:|import|localStorage|postMessage|new Function/);
    assert.match(UPLOAD_JS, /imageOrientation: "from-image"/);
    assert.match(UPLOAD_JS, /"image\/jpeg", quality/);
    assert.match(UPLOAD_JS, /var OVER = 1000000;\n  var SIDE = 2000;/);
    assert.match(UPLOAD_JS, /\.catch\(function \(\) \{\}\)\n      \.then\(send\)/);
    // 語法正確（不執行）。
    new Function(UPLOAD_JS);
  });
});

// ---------- 以下用真正的本機 Workers 執行環境與 D1 ----------

let server;
const data = join(work, "state");

// 測試用 Host 標頭假裝成不同網域，所以不用 fetch（它不允許改 Host）。body 可以是 Buffer，或一個陣列（分段送出，沒有 Content-Length）。
function send(host, path = "/", { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = request({ host: "127.0.0.1", port: PORT, path, method, headers: { host, ...headers } }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const bytes = Buffer.concat(chunks);
        resolve({ status: response.statusCode, headers: response.headers, bytes, text: bytes.toString("utf8") });
      });
    });
    call.on("error", reject);
    if (Array.isArray(body)) {
      for (const part of body) call.write(part);
      call.end();
    } else call.end(body);
  });
}

const SAME = { origin: HOME, "sec-fetch-site": "same-origin" };
// 「回上一層」的路徑片段（兩個點加斜線）。拆開寫，scripts/check-boundaries.mjs 才不會把測試資料當成引用上層資料夾。
const UP = `${".".repeat(2)}/`;
const PROMPTS = { food: "小巷咖啡，在台南巷子裡賣手沖咖啡和自己烤的司康、肉桂捲，週一公休。", portfolio: "我是林予安，接案插畫師", none: "阿明的店，賣很多東西" };

async function create(prompt = PROMPTS.food) {
  const response = await send(BASE, "/", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...SAME }, body: new URLSearchParams({ prompt }).toString() });
  assert.equal(response.status, 303, response.text);
  const slug = new URL(response.headers.location, HOME).pathname.split("/").pop();
  const cookie = response.headers["set-cookie"].map((value) => value.split(";")[0]).join("; ");
  return { slug, cookie, host: `${slug}.${BASE}` };
}

function multipart(fields) {
  const boundary = `----test${randomBytes(12).toString("hex")}`;
  const parts = [];
  for (const [name, value] of fields) {
    if (typeof value === "string") parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
    else {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${value.filename ?? "photo.jpg"}"\r\nContent-Type: ${value.type ?? "image/jpeg"}\r\n\r\n`));
      parts.push(Buffer.from(value.bytes), Buffer.from("\r\n"));
    }
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { type: `multipart/form-data; boundary=${boundary}`, body: Buffer.concat(parts) };
}

// 上傳一張照片。photo 是檔名（測試檔）或位元組；from 是代表來源的標頭；cookie 預設用這個網站自己的。
function upload(site, slot, photo, { from = SAME, cookie = site.cookie, filename, type, chunked = false, fields } = {}) {
  const bytes = typeof photo === "string" ? file(photo) : photo;
  const form = multipart(fields ?? [["slot", slot], ["photo", { bytes, filename, type }]]);
  return send(BASE, `/done/${site.slug}/photo`, {
    method: "POST",
    headers: { "content-type": form.type, ...(chunked ? {} : { "content-length": String(form.body.length) }), ...(cookie ? { cookie } : {}), ...from },
    body: chunked ? [form.body.subarray(0, 1000), form.body.subarray(1000)] : form.body,
  });
}

// 直接查本機的 D1。
function query(sql) {
  const run = spawnSync(wrangler, ["d1", "execute", "zerotolive-hosting", "--local", "--persist-to", data, "--json", "--command", sql], { cwd: root, env, encoding: "utf8", maxBuffer: 1 << 26 });
  assert.equal(run.status, 0, run.stderr + run.stdout);
  return JSON.parse(run.stdout.slice(run.stdout.indexOf("[")))[0].results;
}
const quote = (value) => `'${value.replace(/'/g, "''")}'`;
// 一個網站的狀態：公開的是第幾版、每一版的內容、照片（不含檔案本身）。
function state(slug) {
  const [{ live_version: live }] = query(`SELECT live_version FROM sites WHERE slug = ${quote(slug)}`);
  const versions = query(`SELECT version, content FROM site_versions WHERE slug = ${quote(slug)} ORDER BY version`).map((row) => ({ version: row.version, raw: row.content, content: JSON.parse(row.content) }));
  const photos = query(`SELECT id, content_type, size, width, height, length(bytes) AS stored FROM photos WHERE slug = ${quote(slug)} ORDER BY created_at, id`);
  return { live, versions, photos, content: versions.find((row) => row.version === live).content };
}
const message = (key) => PHOTO_ERRORS[key][1].replace(/&/g, "&amp;");
const alert = (response) => /<p class="error" role="alert">([^<]*)<\/p>/.exec(response.text)?.[1];
const rejected = (response, key) => {
  assert.equal(response.status, PHOTO_ERRORS[key][0], `${key}: ${response.status} ${alert(response)}`);
  assert.equal(alert(response), message(key));
  assert.equal(response.headers["set-cookie"], undefined);
};

describe("上傳照片（本機 Workers 與 D1）", () => {
  before(async () => {
    const migrate = spawnSync(wrangler, ["d1", "migrations", "apply", "zerotolive-hosting", "--local", "--persist-to", data], { cwd: root, env });
    assert.equal(migrate.status, 0, String(migrate.stderr));
    server = spawn(wrangler, ["dev", "--port", String(PORT), "--persist-to", data, "--var", `BASE_DOMAIN:${BASE}`], { cwd: root, env, stdio: "ignore" });
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (await send(BASE).then((response) => response.status === 200, () => false)) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("本機伺服器沒有啟動");
  });

  after(() => {
    server?.kill();
    rmSync(work, { recursive: true, force: true });
  });

  describe("完成頁的表單", () => {
    let site;
    let owner;
    let guest;
    before(async () => {
      site = await create();
      owner = await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } });
      guest = await send(BASE, `/done/${site.slug}`);
    });

    it("建立的人看得到「放上自己的照片」：位置的選單、選檔案、說明", () => {
      assert.ok(owner.text.includes("<h2>放上自己的照片</h2>"));
      assert.ok(owner.text.includes(`<form method="post" action="/done/${site.slug}/photo" enctype="multipart/form-data" data-photo-form>`));
      assert.ok(owner.text.includes('<input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required>'));
      const options = [...owner.text.matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map((match) => [match[1], match[2]]);
      assert.deepEqual(options.slice(0, 3), [["hero", "封面照片"], ["story", "關於區塊的照片"], ["gallery", "相簿（作品或店內照片）（0／6）"]]);
      const items = state(site.slug).content.items.list;
      assert.ok(items.length >= 2);
      assert.deepEqual(options.slice(3), items.map((item, index) => [`item-${index}`, `品項「${item.name}」的照片`]));
      for (const part of ["最大 1.5 MB", "拍攝地點", "存檔前都會拿掉", "最多 12 張", "還可以再放 12 張"]) assert.ok(owner.text.includes(part), part);
    });

    it("別人（沒有 Cookie、Cookie 不對）看不到表單，也沒有腳本", async () => {
      const wrong = await send(BASE, `/done/${site.slug}`, { headers: { cookie: `__Host-claim-${site.slug}=${"0".repeat(64)}` } });
      for (const response of [guest, wrong]) {
        assert.equal(response.status, 200);
        assert.doesNotMatch(response.text, /放上自己的照片|<form|<script|<select|type="file"/);
        assert.doesNotMatch(response.headers["content-security-policy"], /script-src/);
      }
    });

    it("腳本只有建立者的完成頁有，而且只能是後台自己網域下的檔案；沒有行內腳本", async () => {
      assert.equal(owner.headers["content-security-policy"], `${guest.headers["content-security-policy"]}; script-src 'self'`);
      assert.doesNotMatch(owner.headers["content-security-policy"], /unsafe|\*|data:|blob:|connect-src|img-src/);
      assert.deepEqual(owner.text.match(/<script[^>]*>[^<]*<\/script>/g), ['<script src="/_z/upload.js" defer></script>']);
      assert.doesNotMatch(owner.text, /\son[a-z]+=|javascript:|<style|\sstyle=/i);
      for (const response of [await send(BASE), await send(site.host), await send(BASE, "/nothing")]) {
        assert.doesNotMatch(response.headers["content-security-policy"], /script-src/);
        assert.doesNotMatch(response.text, /<script/);
      }
    });

    it("/_z/upload.js 只有後台的網域有", async () => {
      const response = await send(BASE, "/_z/upload.js");
      assert.equal(response.status, 200);
      assert.equal(response.text, UPLOAD_JS);
      assert.equal(response.headers["content-type"], "text/javascript; charset=utf-8");
      assert.equal(response.headers["x-content-type-options"], "nosniff");
      assert.equal(response.headers["cross-origin-resource-policy"], "same-origin");
      assert.equal((await send(site.host, "/_z/upload.js")).status, 404);
      assert.equal((await send(BASE, "/_z/upload.js", { method: "POST", headers: SAME })).status, 404);
    });

    it("沒有傳 slug 給 donePage() 就沒有表單（舊的呼叫方式不受影響）", async () => {
      const content = normalize({ name: "店", hero: { headline: ["標題"] } });
      const page = donePage({ content, url: "http://x.sites.test/", simulated: false, owner: true });
      assert.doesNotMatch(await page.text(), /<form|<script/);
      assert.doesNotMatch(page.headers.get("content-security-policy"), /script-src/);
    });
  });

  describe("成功上傳", () => {
    let site;
    let other;
    const steps = [];
    before(async () => {
      site = await create();
      other = await create(PROMPTS.portfolio);
      steps.push(state(site.slug));
      // 每個位置、每種格式各一次。檔名與類型故意亂寫：伺服器不看。
      for (const [slot, name, options] of [
        ["hero", "gps.jpg", { filename: "IMG_0001.HEIC", type: "image/heic" }],
        ["story", "text.png", { filename: "x.svg", type: "image/svg+xml" }],
        ["gallery", "meta.webp", { filename: `${UP}${UP}etc/passwd`, type: "text/html" }],
        ["gallery", "alpha.webp", {}],
        ["item-0", "orient6.jpg", { filename: "照片 (1).JPG", type: "application/octet-stream" }],
        ["item-1", "lossless.webp", {}],
        ["gallery", "near.jpg", {}],
        ["hero", "progressive.jpg", {}],
      ]) {
        const response = await upload(site, slot, name, options);
        assert.equal(response.status, 303, `${slot} ${name}: ${alert(response)}`);
        assert.equal(response.headers.location, `/done/${site.slug}`);
        assert.equal(response.headers["cache-control"], "no-store");
        assert.equal(response.headers["set-cookie"], undefined);
        steps.push({ ...state(site.slug), slot, name });
      }
    });

    it("每上傳一張就多一版，公開的指到最新那一版；舊的版本都留著、內容沒有被改", () => {
      steps.forEach((step, index) => {
        assert.equal(step.live, index + 1);
        assert.deepEqual(step.versions.map((row) => row.version), Array.from({ length: index + 1 }, (_, at) => at + 1));
        assert.equal(step.photos.length, index);
        if (index) assert.deepEqual(step.versions.slice(0, index).map((row) => row.raw), steps[index - 1].versions.map((row) => row.raw));
      });
    });

    it("照片的代號放進選的那個位置，其他內容不變；存的內容通過 normalize()", () => {
      const ids = steps.at(-1).photos.map((photo) => photo.id);
      assert.equal(new Set(ids).size, 8);
      for (const id of ids) assert.match(id, /^[0-9a-f]{32}$/);
      const ref = (index) => `upload:${ids[index]}`;
      const first = steps[0].content;
      assert.deepEqual(first.photos.gallery, []);
      const last = steps.at(-1).content;
      // 封面被第 8 張換掉；第 1 張還留在資料庫與第 2 版的內容裡。
      assert.equal(last.photos.hero, ref(7));
      assert.equal(steps[1].content.photos.hero, ref(0));
      assert.equal(last.photos.story, ref(1));
      assert.deepEqual(last.photos.gallery, [ref(2), ref(3), ref(6)]);
      assert.equal(last.items.list[0].photo, ref(4));
      assert.equal(last.items.list[1].photo, ref(5));
      for (const item of last.items.list.slice(2)) assert.equal(item.photo, "");
      const strip = (content) => ({ ...content, photos: null, items: { ...content.items, list: content.items.list.map((item) => ({ ...item, photo: "" })) } });
      for (const step of steps) {
        assert.deepEqual(strip(step.content), strip(first));
        assert.deepEqual(normalize(step.content), step.content);
      }
    });

    it("資料庫裡存的是處理過的檔案：類型、尺寸、大小都是自己判斷的", () => {
      const names = steps.slice(1).map((step) => step.name);
      steps.at(-1).photos.forEach((photo, index) => {
        const expected = inspect(file(names[index]));
        assert.deepEqual([photo.content_type, photo.width, photo.height, photo.size, photo.stored], [expected.type, expected.width, expected.height, expected.bytes.length, expected.bytes.length], names[index]);
      });
    });

    it("在客戶的網域拿得到照片：內容就是處理過的檔案，沒有任何記號；標頭把它鎖成「只是一張圖」", async () => {
      const names = steps.slice(1).map((step) => step.name);
      const photos = steps.at(-1).photos;
      for (const [index, photo] of photos.entries()) {
        const response = await send(site.host, `/_z/photo/${photo.id}`);
        assert.equal(response.status, 200, names[index]);
        const expected = inspect(file(names[index]));
        assert.equal(response.bytes.equals(Buffer.from(expected.bytes)), true, names[index]);
        assert.deepEqual(found(response.bytes), [], names[index]);
        assert.equal(response.headers["content-type"], expected.type);
        assert.equal(response.headers["content-length"], String(expected.bytes.length));
        assert.equal(response.headers["x-content-type-options"], "nosniff");
        assert.equal(response.headers["content-security-policy"], "default-src 'none'");
        assert.equal(response.headers["cross-origin-resource-policy"], "same-origin");
        assert.equal(response.headers["content-disposition"], "inline");
        assert.match(response.headers["cache-control"], /^public, max-age=31536000, .*immutable$/);
        assert.equal(response.headers["set-cookie"], undefined);
        assert.equal(response.headers["access-control-allow-origin"], undefined);
      }
      // 第二次（可能來自快取）也一樣。
      const again = await send(site.host, `/_z/photo/${photos[0].id}?x=1`);
      assert.equal(again.status, 200);
      assert.equal(again.headers["content-security-policy"], "default-src 'none'");
      assert.equal(again.bytes.equals(Buffer.from(inspect(file("gps.jpg")).bytes)), true);
      // 直拍的照片方向還在。
      assert.ok(again.bytes.includes(Buffer.from("Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0", "latin1")));
      const head = await send(site.host, `/_z/photo/${photos[0].id}`, { method: "HEAD" });
      assert.deepEqual([head.status, head.bytes.length], [200, 0]);
    });

    it("別的網站的照片代號：找不到。後台的網域也沒有照片", async () => {
      const [{ id }] = steps.at(-1).photos;
      assert.equal((await send(site.host, `/_z/photo/${id}`)).status, 200);
      for (const host of [other.host, BASE, `site-nothere1.${BASE}`, `x.${site.host}`, "evil.test"]) {
        const response = await send(host, `/_z/photo/${id}`, { headers: { cookie: site.cookie } });
        assert.equal(response.status, 404, host);
        assert.ok(response.text.includes("找不到這個網站"));
      }
    });

    it("照片的網址只有一種寫法；只能讀取", async () => {
      const [{ id }] = steps.at(-1).photos;
      for (const path of [`/_z/photo/${id.toUpperCase()}`, `/_z/photo/${id.slice(1)}`, `/_z/photo/${id}0`, `/_z/photo/${id}/`, `/_z/photo/${id}.jpg`, `/_z/photo/`, `/_z/photo`, `/_z/photo/${"0".repeat(32)}`, `/_z/photo/..%2f${id}`, `/_z/photos/${id}`, `/photo/${id}`]) {
        assert.equal((await send(site.host, path)).status, 404, path);
      }
      for (const method of ["POST", "PUT", "DELETE"]) assert.equal((await send(site.host, `/_z/photo/${id}`, { method, headers: SAME })).status, 405, method);
      // 客戶的網域不收上傳。
      const form = multipart([["slot", "hero"], ["photo", { bytes: file("plain.jpg") }]]);
      const response = await send(site.host, `/done/${site.slug}/photo`, { method: "POST", headers: { "content-type": form.type, cookie: site.cookie, origin: `http://${site.host}`, "sec-fetch-site": "same-origin" }, body: form.body });
      assert.equal(response.status, 404);
      assert.equal((await send(BASE, `/done/${site.slug}/photo`)).status, 404);
    });

    it("完成頁跟著更新：已經有照片的位置、相簿張數、還能放幾張", async () => {
      const page = (await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } })).text;
      assert.ok(page.includes('<option value="hero">封面照片（已經有照片，會換成新的）</option>'));
      assert.ok(page.includes("相簿（作品或店內照片）（3／6）"));
      assert.ok(page.includes("還可以再放 4 張"));
    });

    it("試用版的說明（?demo=1）在上傳前後都留著", async () => {
      const page = await send(BASE, `/done/${site.slug}?demo=1`, { headers: { cookie: site.cookie } });
      assert.ok(page.text.includes("試用版"));
      assert.ok(page.text.includes(`action="/done/${site.slug}/photo?demo=1"`));
      const form = multipart([["slot", "story"], ["photo", { bytes: file("plain.jpg") }]]);
      const headers = { "content-type": form.type, "content-length": String(form.body.length), cookie: site.cookie, ...SAME };
      const response = await send(BASE, `/done/${site.slug}/photo?demo=1`, { method: "POST", headers, body: form.body });
      assert.deepEqual([response.status, response.headers.location], [303, `/done/${site.slug}?demo=1`]);
      const failed = await send(BASE, `/done/${site.slug}/photo?demo=1`, { method: "POST", headers: { ...headers, "content-length": "0" } });
      assert.equal(failed.status, 400);
      assert.ok(failed.text.includes("試用版") && failed.text.includes(`action="/done/${site.slug}/photo?demo=1"`));
    });
  });

  describe("不收的上傳", () => {
    let site;
    let other;
    let start;
    before(async () => {
      site = await create();
      other = await create(PROMPTS.none);
      assert.equal((await upload(site, "hero", "plain.jpg")).status, 303);
      start = state(site.slug);
    });
    // 每一個測試結束後：沒有多出照片，也沒有多出版本。
    const unchanged = () => {
      const now = state(site.slug);
      assert.deepEqual([now.live, now.versions.length, now.photos.length], [start.live, start.versions.length, start.photos.length]);
      assert.deepEqual(now.photos, start.photos);
      const theirs = state(other.slug);
      assert.deepEqual([theirs.live, theirs.versions.length, theirs.photos.length], [1, 1, 0]);
    };

    it("不是 JPEG／PNG／WebP：GIF、SVG、HEIC、BMP、網頁，檔名與類型寫成 JPEG 也沒用", async () => {
      for (const name of ["photo.gif", "photo.svg", "photo.heic", "photo.bmp", "photo.tiff", "page.html", "animated.webp", "cmyk.jpg"]) {
        rejected(await upload(site, "hero", name, { filename: "photo.jpg", type: "image/jpeg" }), "type");
      }
      rejected(await upload(site, "hero", randomBytes(5000)), "type");
      unchanged();
    });

    it("開頭是 JPEG、裡面是網頁；被截斷；圖片後面接著別的資料", async () => {
      for (const name of ["polyglot.jpg", "polyglot2.jpg", "truncated.jpg", "noeoi.jpg", "truncated.png", "badcrc.png", "truncated.webp"]) rejected(await upload(site, "gallery", name), "broken");
      for (const name of ["trailing.jpg", "trailing.png", "trailing.webp"]) rejected(await upload(site, "gallery", name), "trailing");
      unchanged();
    });

    it("尺寸太小或太大", async () => {
      for (const name of ["small.jpg", "small.webp", "huge.png"]) rejected(await upload(site, "hero", name), "dimensions");
      unchanged();
    });

    it("太大：Content-Length 超過上限就不讀；沒有 Content-Length（分段上傳）不收", async () => {
      assert.ok(file("over.jpg").length > PHOTO_BODY_MAX);
      rejected(await upload(site, "hero", "over.jpg"), "big");
      rejected(await upload(site, "hero", new Uint8Array(8_000_000)), "big");
      // 沒寫長度：大的小的都不收。
      rejected(await upload(site, "hero", "over.jpg", { chunked: true }), "form");
      rejected(await upload(site, "hero", "plain.jpg", { chunked: true }), "form");
      unchanged();
    });

    it("整個請求在上限以內，但處理後的照片還是超過 1.5 MB", async () => {
      // 在 1.44 MB 的照片裡塞兩段會被留下來的色彩描述檔。
      const base = file("near.jpg");
      const icc = Buffer.concat([Buffer.from([0xff, 0xe2, 0x9c, 0x40]), Buffer.from("ICC_PROFILE\0\x01\x02"), Buffer.alloc(40_000 - 16)]);
      const bytes = Buffer.concat([base.subarray(0, 20), icc, icc, base.subarray(20)]);
      const result = inspect(new Uint8Array(bytes));
      assert.ok(result.ok && result.bytes.length > PHOTO_MAX && bytes.length < PHOTO_BODY_MAX - 1000);
      rejected(await upload(site, "hero", bytes), "big");
      unchanged();
    });

    it("位置不對、品項不存在、沒有檔案、空的檔案、不是上傳表單", async () => {
      const items = start.content.items.list.length;
      for (const slot of ["", "cover", "HERO", "item-", `item-${items}`, "item-99", "item--1", "item-0;", "hero\n", "__proto__", "gallery[]"]) {
        rejected(await upload(site, slot, "plain.jpg"), "slot");
      }
      const photo = { bytes: file("plain.jpg") };
      rejected(await upload(site, "", photo.bytes, { fields: [["photo", photo]] }), "slot");
      rejected(await upload(site, "", photo.bytes, { fields: [["slot", "hero"]] }), "form");
      rejected(await upload(site, "", photo.bytes, { fields: [["slot", "hero"], ["photo", "not a file"]] }), "form");
      // 沒選檔案就送出（瀏覽器送一個空的欄位，或檔名與內容都是空的）。
      rejected(await upload(site, "", photo.bytes, { fields: [["slot", "hero"], ["photo", ""]] }), "empty");
      rejected(await upload(site, "hero", new Uint8Array(0), { filename: "", type: "application/octet-stream" }), "empty");
      rejected(await upload(site, "hero", new Uint8Array(0)), "empty");
      for (const type of ["application/x-www-form-urlencoded", "text/plain", "multipart/form-data", "multipart/form-data; boundary=wrong", "application/json"]) {
        const form = multipart([["slot", "hero"], ["photo", photo]]);
        const response = await send(BASE, `/done/${site.slug}/photo`, { method: "POST", headers: { "content-type": type, "content-length": String(form.body.length), cookie: site.cookie, ...SAME }, body: form.body });
        rejected(response, "form");
      }
      unchanged();
    });

    it("錯誤頁還是完成頁：有說明、有表單可以再試，安全標頭一樣", async () => {
      const response = await upload(site, "hero", "photo.gif");
      assert.ok(response.text.includes("<h1>網站上線了</h1>"));
      assert.ok(response.text.includes("data-photo-form"));
      assert.match(response.headers["content-security-policy"], /^default-src 'none'; .*; script-src 'self'$/);
      assert.equal(response.headers["cache-control"], "no-store");
      assert.equal(response.headers["referrer-policy"], "same-origin");
      assert.equal(response.headers["x-content-type-options"], "nosniff");
    });

    it("不是你的網站：沒有 Cookie、Cookie 不對、拿別的網站的 Cookie，一律 403，而且不讀內容", async () => {
      const secret = (cookie) => cookie.split("=")[1];
      for (const cookie of [
        "",
        `__Host-claim-${site.slug}=${"0".repeat(64)}`,
        `__Host-claim-${site.slug}=`,
        `__Host-claim-${site.slug}=${secret(site.cookie).toUpperCase()}`,
        `__Host-claim-${site.slug}=${secret(site.cookie).slice(1)}`,
        // 別的網站的 Cookie：原樣帶著，或改名成這個網站的。
        other.cookie,
        `__Host-claim-${site.slug}=${secret(other.cookie)}`,
        `claim-${site.slug}=${secret(site.cookie)}`,
      ]) {
        const response = await upload(site, "hero", "plain.jpg", { cookie });
        rejected(response, "owner");
        // 不是建立者：看不到表單，也沒有腳本。
        assert.doesNotMatch(response.text, /<form|<script|放上自己的照片/);
        assert.doesNotMatch(response.headers["content-security-policy"], /script-src/);
      }
      // 自己的 Cookie 不能拿去別人的網站用。
      rejected(await upload(other, "hero", "plain.jpg", { cookie: site.cookie }), "owner");
      // 連格式都不對的請求，沒有 Cookie 一樣先被擋（不會先去讀內容）。
      rejected(await upload(site, "hero", "over.jpg", { cookie: "" }), "owner");
      assert.equal((await upload({ slug: "site-nothere1", cookie: site.cookie }, "hero", "plain.jpg")).status, 404);
      unchanged();
    });

    it("不是從後台自己的頁面送出：別的網站、客戶的子網域、沒有來源，一律 403", async () => {
      for (const from of [
        {},
        { "sec-fetch-site": "cross-site", origin: "http://evil.test" },
        { "sec-fetch-site": "cross-site", origin: HOME },
        { "sec-fetch-site": "same-site", origin: `http://${other.host}` },
        { "sec-fetch-site": "same-site", origin: `http://${site.host}` },
        { "sec-fetch-site": "same-site", origin: HOME },
        { "sec-fetch-site": "none" },
        { origin: "null" },
        { origin: "http://evil.test" },
        { origin: `http://${site.host}` },
        { "sec-fetch-site": "same-origin", origin: "http://evil.test" },
      ]) {
        const response = await upload(site, "hero", "plain.jpg", { from });
        assert.equal(response.status, 403, JSON.stringify(from));
        assert.equal(response.text, "");
      }
      unchanged();
    });
  });

  describe("數量上限", () => {
    it("相簿最多 6 張；一個網站最多 12 張，第 13 張不收", async () => {
      const site = await create();
      for (let index = 0; index < GALLERY_MAX; index += 1) assert.equal((await upload(site, "gallery", "edge200.jpg")).status, 303);
      rejected(await upload(site, "gallery", "edge200.jpg"), "gallery");
      assert.equal(state(site.slug).photos.length, 6);
      for (let index = 0; index < PHOTOS_PER_SITE - GALLERY_MAX; index += 1) assert.equal((await upload(site, index % 2 ? "hero" : "story", "edge200.jpg")).status, 303);
      const full = state(site.slug);
      assert.deepEqual([full.photos.length, full.live, full.versions.length], [12, 13, 13]);
      for (const slot of ["hero", "story", "item-0"]) rejected(await upload(site, slot, "edge200.jpg"), "full");
      const still = state(site.slug);
      assert.deepEqual([still.photos.length, still.live, still.versions.length], [12, 13, 13]);
      // 滿了之後完成頁不再有表單。
      const page = (await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } })).text;
      assert.ok(page.includes("還可以再放 0 張"));
      assert.doesNotMatch(page, /<form/);
      // 別的網站不受影響。
      const other = await create();
      assert.equal((await upload(other, "hero", "edge200.jpg")).status, 303);
    });

    it("同時送很多張也不會超過上限；成功幾張就多幾版，沒有對不上的", async () => {
      const site = await create();
      const responses = await Promise.all(Array.from({ length: 20 }, (_, index) => upload(site, ["hero", "story", "item-0"][index % 3], "edge200.jpg")));
      const ok = responses.filter((response) => response.status === 303).length;
      for (const response of responses) assert.ok([303, 409, 503].includes(response.status), String(response.status));
      const now = state(site.slug);
      assert.ok(ok >= 1 && ok <= PHOTOS_PER_SITE, `成功 ${ok} 張`);
      assert.equal(now.photos.length, ok);
      assert.equal(now.versions.length, ok + 1);
      assert.equal(now.live, ok + 1);
      // 每一版都比前一版多出剛好一張新照片，而且每張存下來的照片都有一版用到（沒有孤兒）。
      const refs = (content) => [content.photos.hero, content.photos.story, ...content.photos.gallery, ...content.items.list.map((item) => item.photo)].filter(Boolean);
      const used = new Set(now.versions.flatMap((row) => refs(row.content)).filter((ref) => ref.startsWith("upload:")));
      assert.deepEqual([...used].sort(), now.photos.map((photo) => `upload:${photo.id}`).sort());
      // 再補到滿，確認上限還是守得住。
      for (let index = ok; index < PHOTOS_PER_SITE; index += 1) assert.equal((await upload(site, "hero", "edge200.jpg")).status, 303);
      const burst = await Promise.all(Array.from({ length: 6 }, () => upload(site, "hero", "edge200.jpg")));
      for (const response of burst) rejected(response, "full");
      assert.equal(state(site.slug).photos.length, PHOTOS_PER_SITE);
    });
  });
});
