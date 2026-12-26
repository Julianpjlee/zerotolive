import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { crc32 as crc, deflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { normalize } from "../src/content.js";
import { readBytes } from "../src/http.js";
import { ICC_MAX, inspect, PIXELS_MAX, SIDE_MAX, SIDE_MIN } from "../src/images.js";
import { GALLERY_MAX, PHOTO_BODY_MAX, PHOTO_MAX, PHOTOS_PER_SITE, PHOTOS_SITE_BYTES, PHOTOS_TOTAL_MAX } from "../src/limits.js";
import { donePage, noteFor, noteQuery, NOTES, readNote } from "../src/pages.js";
import { STOCK } from "../src/stock.js";
import { PHOTO_CACHE, PHOTO_ERRORS, photoSlots, placePhoto, removePhoto, UPLOAD_JS, uploadIds } from "../src/photos.js";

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
write("huge.png", saved(Image.new("L", (6001, 300)), "PNG", optimize=True))
write("edge6000.png", saved(Image.new("1", (6000, 200)), "PNG", optimize=True))
# 邊長都在範圍內，但總像素剛好在上限（6000×4000）與超過一點（6000×4001）。
write("pixels-max.png", saved(Image.new("1", (6000, 4000)), "PNG", optimize=True))
write("pixels-over.png", saved(Image.new("1", (6000, 4001)), "PNG", optimize=True))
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
  "edge6000.png": ["image/png", 6000, 200],
  "pixels-max.png": ["image/png", 6000, 4000],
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
  "pixels-over.png": "dimensions",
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

  it("邊長剛好在界線上可以，超過一點就不行；寬乘高最多 2400 萬像素", () => {
    assert.deepEqual([SIDE_MIN, SIDE_MAX, PIXELS_MAX], [200, 6000, 24_000_000]);
    assert.equal(inspect(file("edge200.jpg")).ok, true);
    assert.equal(inspect(file("edge6000.png")).ok, true);
    assert.equal(inspect(file("pixels-max.png")).ok, true);
    // 把 JPEG 影像標頭裡的寬改掉。
    const resize = (width, height) => {
      const bytes = file("plain.jpg");
      const at = Buffer.from(bytes).indexOf(Buffer.from([0xff, 0xc0]));
      bytes.set([height >> 8, height & 255, width >> 8, width & 255], at + 5);
      return inspect(bytes);
    };
    for (const [width, height] of [[200, 6000], [6000, 200], [6000, 4000], [4000, 6000], [4898, 4898]]) assert.equal(resize(width, height).ok, true, `${width}x${height}`);
    for (const [width, height] of [[199, 480], [640, 199], [6001, 480], [640, 6001], [8000, 200], [6000, 4001], [4001, 6000], [4899, 4899], [6000, 6000], [65535, 65535]]) {
      assert.deepEqual(resize(width, height), { ok: false, reason: "dimensions" }, `${width}x${height}`);
    }
    assert.deepEqual(resize(0, 480), { ok: false, reason: "broken" });
    // 說明文字跟著上限走。
    assert.ok(PHOTO_ERRORS.dimensions[1].includes("200 到 6000 像素") && PHOTO_ERRORS.dimensions[1].includes("2400 萬像素"));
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

describe("inspect()：色彩描述檔、用不到的調色盤、沒有宣告的透明資料", () => {
  const be32 = (value) => { const out = Buffer.alloc(4); out.writeUInt32BE(value); return out; };
  const le32 = (value) => { const out = Buffer.alloc(4); out.writeUInt32LE(value); return out; };
  // 一份「看起來是真的」的描述檔：開頭寫著長度，第 36 個位元組起是 acsp；後面塞滿記號。
  const profile = (size, mark = "ICC-BODY-MARKER") => {
    const out = Buffer.alloc(size, mark);
    out.writeUInt32BE(size, 0);
    out.fill(0, 4, 128);
    out.write("acsp", 36, "latin1");
    return out;
  };
  const app2 = (payload, index, total) => {
    const body = Buffer.concat([Buffer.from("ICC_PROFILE\0", "latin1"), Buffer.from([index, total]), payload]);
    const head = Buffer.from([0xff, 0xe2, 0, 0]);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, body]);
  };
  // 把色彩描述檔的段落插在 JFIF 標頭後面。
  const jpegWith = (...segments) => {
    const plain = Buffer.from(file("plain.jpg"));
    return new Uint8Array(Buffer.concat([plain.subarray(0, 20), ...segments, plain.subarray(20)]));
  };
  const same = (bytes, name) => Buffer.from(bytes).equals(Buffer.from(file(name)));

  it("JPEG：真的描述檔留著（可以分成好幾段、順序不限）", () => {
    const icc = profile(3000);
    for (const segments of [[app2(icc, 1, 1)], [app2(icc.subarray(0, 1000), 1, 3), app2(icc.subarray(1000, 2000), 2, 3), app2(icc.subarray(2000), 3, 3)], [app2(icc.subarray(1500), 2, 2), app2(icc.subarray(0, 1500), 1, 2)]]) {
      const input = jpegWith(...segments);
      const result = inspect(input);
      assert.equal(result.ok, true);
      assert.equal(Buffer.from(result.bytes).equals(Buffer.from(input)), true);
    }
    // 剛好在上限的留著。
    const most = profile(ICC_MAX);
    const kept = inspect(jpegWith(app2(most.subarray(0, 60000), 1, 3), app2(most.subarray(60000, 120000), 2, 3), app2(most.subarray(120000), 3, 3)));
    assert.equal(kept.ok && has(kept.bytes, "ICC_PROFILE"), true);
  });

  it("JPEG：不像描述檔的、太大的、段落編號對不上的：整份丟掉，照片照收", () => {
    assert.equal(ICC_MAX, 128 * 1024);
    const icc = profile(3000);
    const noSignature = Buffer.from(icc); noSignature.write("xxxx", 36, "latin1");
    const wrongSize = Buffer.from(icc); wrongSize.writeUInt32BE(2999, 0);
    const big = profile(ICC_MAX + 1);
    const halves = [icc.subarray(0, 1500), icc.subarray(1500)];
    const cases = {
      "不是描述檔": [app2(Buffer.alloc(3000, "ICC-BODY-MARKER"), 1, 1)],
      "沒有 acsp": [app2(noSignature, 1, 1)],
      "長度對不上": [app2(wrongSize, 1, 1)],
      "太短": [app2(icc.subarray(0, 100), 1, 1)],
      "太大": [app2(big.subarray(0, 60000), 1, 3), app2(big.subarray(60000, 120000), 2, 3), app2(big.subarray(120000), 3, 3)],
      "編號重複": [app2(halves[0], 1, 2), app2(halves[1], 1, 2)],
      "編號從 0 開始": [app2(halves[0], 0, 2), app2(halves[1], 1, 2)],
      "編號超過總數": [app2(halves[0], 1, 2), app2(halves[1], 3, 2)],
      "總數和實際不一樣": [app2(halves[0], 1, 3), app2(halves[1], 2, 3)],
      "每段說的總數不一樣": [app2(halves[0], 1, 2), app2(halves[1], 2, 1)],
      "少一段": [app2(halves[0], 1, 2)],
      "第一段太短": [app2(icc.subarray(0, 64), 1, 2), app2(icc.subarray(64), 2, 2)],
    };
    for (const [name, segments] of Object.entries(cases)) {
      const result = inspect(jpegWith(...segments));
      assert.equal(result.ok, true, name);
      // 結果和沒有描述檔的原檔一模一樣：一個位元組都沒留下。
      assert.equal(same(result.bytes, "plain.jpg"), true, name);
    }
  });

  it("PNG：描述檔的名稱改成固定的字；格式不對的整個丟掉；全彩圖的調色盤丟掉", () => {
    const png = Buffer.from(file("plain.png"));
    const chunk = (kind, data) => {
      const body = Buffer.concat([Buffer.from(kind, "latin1"), data]);
      return Buffer.concat([be32(data.length), body, be32(crc(body))]);
    };
    const withChunks = (...chunks) => new Uint8Array(Buffer.concat([png.subarray(0, 33), ...chunks, png.subarray(33)]));
    const packed = deflateSync(profile(3000, "\0"));
    const iccp = (name, method, data) => chunk("iCCP", Buffer.concat([Buffer.from(name, "latin1"), Buffer.from([0, method]), data]));
    const names = (bytes) => {
      const out = [];
      for (let offset = 8; offset < bytes.length; offset += 12 + Buffer.from(bytes).readUInt32BE(offset)) out.push(Buffer.from(bytes).toString("latin1", offset + 4, offset + 8));
      return out;
    };

    const renamed = inspect(withChunks(iccp("PNG-ICC-NAME-MARKER by Someone", 0, packed)));
    assert.equal(renamed.ok, true);
    assert.deepEqual(names(renamed.bytes), ["IHDR", "iCCP", "IDAT", "IEND"]);
    assert.equal(has(renamed.bytes, "PNG-ICC-NAME-MARKER"), false);
    // 新的區塊：名稱 icc、壓縮過的內容原樣、檢查碼重算過（再處理一次結果一樣，代表檢查碼是對的）。
    const out = Buffer.from(renamed.bytes);
    assert.equal(out.subarray(33 + 8, 33 + 8 + 5).toString("latin1"), "icc\0\0");
    assert.equal(out.subarray(33 + 13, 33 + 13 + packed.length).equals(packed), true);
    assert.equal(out.readUInt32BE(33), 5 + packed.length);
    const again = inspect(renamed.bytes);
    assert.equal(again.ok && Buffer.from(again.bytes).equals(out), true);
    // 處理過的 text.png（PIL 存的，名稱是 "ICC Profile"）也是 icc。
    const text = Buffer.from(inspect(file("text.png")).bytes);
    assert.equal(text.subarray(41, 46).toString("latin1"), "icc\0\0");
    assert.equal(has(text, "ICC Profile"), false);

    // 格式不對的：照片照收，描述檔不見，結果和原檔一樣。
    for (const [name, extra] of Object.entries({
      "壓縮方式不是 0": iccp("x", 1, packed),
      "不是 zlib": iccp("x", 0, Buffer.from("PNG-ICC-NAME-MARKER not zlib at all")),
      "沒有名稱": iccp("", 0, packed),
      "名稱太長": iccp("n".repeat(80), 0, packed),
      "名稱沒有結尾": chunk("iCCP", Buffer.alloc(200, "n")),
      "沒有內容": iccp("x", 0, Buffer.alloc(0)),
      "太大": iccp("x", 0, Buffer.concat([packed.subarray(0, 2), randomBytes(ICC_MAX)])),
    })) {
      const result = inspect(withChunks(extra));
      assert.equal(result.ok, true, name);
      assert.equal(same(result.bytes, "plain.png"), true, name);
    }
    // 檢查碼不對的描述檔還是算壞掉（和其他留下來的區塊一樣）。
    const broken = Buffer.from(withChunks(iccp("x", 0, packed)));
    broken[33 + 12] ^= 1;
    assert.deepEqual(inspect(new Uint8Array(broken)), { ok: false, reason: "broken" });

    // 全彩（色彩類型 2）的 PNG 帶著調色盤：那只是「建議用色」，可以藏 768 個位元組，丟掉。
    assert.equal(png[25], 2);
    const palette = inspect(withChunks(chunk("PLTE", Buffer.from("PLTE-MARKER-HIDDEN"))));
    assert.equal(palette.ok && same(palette.bytes, "plain.png"), true);
    // 檢查碼不對也無所謂，反正不留。
    const sloppy = Buffer.from(withChunks(chunk("PLTE", Buffer.from("PLTE-MARKER-HIDDEN"))));
    sloppy[33 + 8 + 18] ^= 1;
    assert.equal(same(inspect(new Uint8Array(sloppy)).bytes, "plain.png"), true);
    // 有透明的全彩圖（色彩類型 6）一樣；真的用調色盤的圖（色彩類型 3）當然留著。
    const rgba = Buffer.from(file("text.png"));
    assert.equal(rgba[25], 6);
    const hidden = inspect(new Uint8Array(Buffer.concat([rgba.subarray(0, 33), chunk("PLTE", Buffer.from("PLTE-MARKER-HIDDEN")), rgba.subarray(33)])));
    assert.equal(hidden.ok && !has(hidden.bytes, "PLTE"), true);
    assert.equal(Buffer.from(hidden.bytes).equals(text), true);
    assert.deepEqual(names(inspect(file("palette.png")).bytes), ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
  });

  it("WebP：沒有宣告的透明資料丟掉；不像描述檔的色彩描述檔丟掉", () => {
    const lossy = Buffer.from(file("lossy.webp"));
    const image = lossy.subarray(12);
    const piece = (kind, data) => Buffer.concat([Buffer.from(kind, "latin1"), le32(data.length), data, Buffer.alloc(data.length & 1)]);
    const build = (flags, ...chunks) => {
      const header = Buffer.alloc(10);
      header[0] = flags;
      header.writeUIntLE(640 - 1, 4, 3);
      header.writeUIntLE(480 - 1, 7, 3);
      const body = Buffer.concat([Buffer.from("WEBP", "latin1"), piece("VP8X", header), ...chunks, image]);
      return new Uint8Array(Buffer.concat([Buffer.from("RIFF", "latin1"), le32(body.length), body]));
    };
    const alph = piece("ALPH", Buffer.from("ALPH-MARKER-HIDDEN-DATA"));
    // 標頭沒說有透明：ALPH 丟掉，結果和「只有 VP8X 與影像」的檔案一樣。
    const bare = build(0);
    const hidden = inspect(build(0, alph));
    assert.equal(hidden.ok, true);
    assert.equal(has(hidden.bytes, "ALPH"), false);
    assert.equal(Buffer.from(hidden.bytes).equals(Buffer.from(bare)), true);
    // 標頭說有透明：留著（真的有透明的 alpha.webp 像素一模一樣，前面用 PIL 驗過）。
    const declared = inspect(build(0x10, alph));
    assert.equal(declared.ok && has(declared.bytes, "ALPH-MARKER-HIDDEN-DATA"), true);
    assert.equal(has(inspect(file("alpha.webp")).bytes, "ALPH"), true);

    // 色彩描述檔：真的留著，假的丟掉（記號也清掉）。
    const real = inspect(build(0x20, piece("ICCP", profile(3000))));
    assert.equal(real.ok && has(real.bytes, "ICCP") && real.bytes[20] === 0x20, true);
    for (const fake of [Buffer.alloc(3000, "ICC-BODY-MARKER"), profile(3000).subarray(0, 2999), profile(ICC_MAX + 2), Buffer.alloc(0)]) {
      const result = inspect(build(0x20, piece("ICCP", fake)));
      assert.equal(result.ok, true);
      assert.equal(Buffer.from(result.bytes).equals(Buffer.from(bare)), true);
    }
    // 兩個描述檔還是算壞掉，不管第一個像不像。
    assert.deepEqual(inspect(build(0x20, piece("ICCP", Buffer.alloc(300)), piece("ICCP", profile(3000)))), { ok: false, reason: "broken" });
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
    // 一個網站的照片合計 6 MB：比「12 張 × 1.5 MB」小得多，所以真正先碰到的是這一條。
    assert.equal(PHOTOS_SITE_BYTES, 6_000_000);
    assert.ok(PHOTOS_SITE_BYTES < PHOTOS_PER_SITE * PHOTO_MAX && PHOTOS_SITE_BYTES >= 4 * PHOTO_MAX);
    assert.ok(PHOTO_ERRORS.heavy[1].includes("6 MB"));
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
// 直接改掉公開那一版的內容（測試用：做出品項比較多的網站）。
function force(slug, content) {
  query(`UPDATE site_versions SET content = ${quote(JSON.stringify(content))} WHERE slug = ${quote(slug)} AND version = (SELECT live_version FROM sites WHERE slug = ${quote(slug)})`);
}
const refs = (content) => [content.photos.hero, content.photos.story, ...content.photos.gallery, ...content.items.list.map((item) => item.photo)].filter(Boolean);
const uploads = (content) => refs(content).filter((ref) => ref.startsWith("upload:")).map((ref) => ref.slice(7));
// 資料庫裡的照片剛好就是留著的那幾版（公開的那一版與上一版，最多兩版）用到的：沒有多的，也沒有少的。
const tidy = (now) => {
  assert.ok(now.versions.length <= 2, `留了 ${now.versions.length} 版`);
  assert.deepEqual(now.photos.map((photo) => photo.id).sort(), [...new Set(now.versions.flatMap((row) => uploads(row.content)))].sort());
};
const ownerPage = async (site, query = "") => (await send(BASE, `/done/${site.slug}${query}`, { headers: { cookie: site.cookie } })).text;
// 拿掉一張照片（一般表單）。
function remove(site, slot, { was, from = SAME, cookie = site.cookie, fields, type = "application/x-www-form-urlencoded", query = "" } = {}) {
  const body = new URLSearchParams(fields ?? { slot, ...(was === undefined ? {} : { was }) }).toString();
  return send(BASE, `/done/${site.slug}/photo/remove${query}`, { method: "POST", headers: { "content-type": type, "content-length": String(Buffer.byteLength(body)), ...(cookie ? { cookie } : {}), ...from }, body });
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
      for (const part of ["最大 1.5 MB", "存檔前會移除拍攝地點、裝置等隱藏資訊。", "最多留 12 張、合計 6 MB", "現在留著 0 張、0 MB", "還可以再放 12 張", "剛換掉或拿掉的照片會先留著、也算在裡面"]) assert.ok(owner.text.includes(part), part);
      // 說的是實際做到的事：不說「全部」「所有」附加資料都拿掉。
      assert.doesNotMatch(owner.text, /都會拿掉|所有(?:的)?(?:附加|隱藏)?資[料訊]/);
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
        ["hero", "progressive.jpg", { filename: "IMG_0001.HEIC", type: "image/heic" }],
        ["story", "text.png", { filename: "x.svg", type: "image/svg+xml" }],
        ["gallery", "meta.webp", { filename: `${UP}${UP}etc/passwd`, type: "text/html" }],
        ["gallery", "alpha.webp", {}],
        ["item-0", "orient6.jpg", { filename: "照片 (1).JPG", type: "application/octet-stream" }],
        ["item-1", "lossless.webp", {}],
        ["gallery", "near.jpg", {}],
        ["hero", "gps.jpg", {}],
      ]) {
        const response = await upload(site, slot, name, options);
        assert.equal(response.status, 303, `${slot} ${name}: ${alert(response)}`);
        assert.equal(response.headers.location, `/done/${site.slug}`);
        assert.equal(response.headers["cache-control"], "no-store");
        assert.equal(response.headers["set-cookie"], undefined);
        const now = state(site.slug);
        // 這一次新增的照片：上一步沒有的那一個代號。
        const known = new Set(steps.at(-1).photos.map((photo) => photo.id));
        const added = now.photos.filter((photo) => !known.has(photo.id));
        assert.equal(added.length, 1, `${slot} ${name}`);
        steps.push({ ...now, slot, name, id: added[0].id });
      }
    });

    it("每上傳一張就多一版，公開的指到最新那一版；只留公開的那一版與上一版，上一版的內容沒有被改", () => {
      steps.forEach((step, index) => {
        assert.equal(step.live, index + 1);
        assert.deepEqual(step.versions.map((row) => row.version), index ? [index, index + 1] : [1]);
        // 第 8 張換掉了封面：被換掉的那一張還在上一版裡，所以留著，一共 8 張。
        assert.equal(step.photos.length, index);
        tidy(step);
        if (index) assert.equal(step.versions[0].raw, steps[index - 1].versions.at(-1).raw);
      });
    });

    it("照片的代號放進選的那個位置，其他內容不變；存的內容通過 normalize()", () => {
      const ids = steps.slice(1).map((step) => step.id);
      assert.equal(new Set(ids).size, 8);
      for (const id of ids) assert.match(id, /^[0-9a-f]{32}$/);
      const ref = (index) => `upload:${ids[index]}`;
      const first = steps[0].content;
      assert.deepEqual(first.photos.gallery, []);
      const last = steps.at(-1).content;
      // 封面被第 8 張換掉。上一版的內容還寫著第 1 張的代號，那張照片也還留著（回到上一版用得到）。
      assert.equal(last.photos.hero, ref(7));
      assert.equal(steps[1].content.photos.hero, ref(0));
      assert.equal(steps.at(-1).versions[0].content.photos.hero, ref(0));
      assert.ok(steps.at(-1).photos.some((photo) => photo.id === ids[0]));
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
      for (const step of steps.slice(1)) {
        const photo = step.photos.find((row) => row.id === step.id);
        const expected = inspect(file(step.name));
        assert.deepEqual([photo.content_type, photo.width, photo.height, photo.size, photo.stored], [expected.type, expected.width, expected.height, expected.bytes.length, expected.bytes.length], step.name);
      }
    });

    it("在客戶的網域拿得到照片：內容就是處理過的檔案，沒有任何記號；標頭把它鎖成「只是一張圖」", async () => {
      const live = steps.slice(2);
      assert.equal(live.length, 7);
      for (const { id, name } of live) {
        const response = await send(site.host, `/_z/photo/${id}`);
        assert.equal(response.status, 200, name);
        const expected = inspect(file(name));
        assert.equal(response.bytes.equals(Buffer.from(expected.bytes)), true, name);
        assert.deepEqual(found(response.bytes), [], name);
        assert.equal(response.headers["content-type"], expected.type);
        assert.equal(response.headers["content-length"], String(expected.bytes.length));
        assert.equal(response.headers["x-content-type-options"], "nosniff");
        assert.equal(response.headers["content-security-policy"], "default-src 'none'");
        assert.equal(response.headers["cross-origin-resource-policy"], "same-origin");
        assert.equal(response.headers["content-disposition"], "inline");
        // 瀏覽器最多留一天，沒有 immutable，也沒有另外給節點的時間：拿掉的照片最多一天就從訪客的瀏覽器消失。
        assert.equal(response.headers["cache-control"], "public, max-age=86400");
        assert.equal(PHOTO_CACHE, "public, max-age=86400");
        assert.equal(response.headers["set-cookie"], undefined);
        assert.equal(response.headers["access-control-allow-origin"], undefined);
      }
      // 再拿一次、網址後面多帶參數，都一樣。
      const gps = steps.at(-1);
      assert.equal(gps.name, "gps.jpg");
      const again = await send(site.host, `/_z/photo/${gps.id}?x=1`);
      assert.equal(again.status, 200);
      assert.equal(again.headers["content-security-policy"], "default-src 'none'");
      assert.equal(again.bytes.equals(Buffer.from(inspect(file("gps.jpg")).bytes)), true);
      // 直拍的照片方向還在。
      assert.ok(again.bytes.includes(Buffer.from("Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0", "latin1")));
      const head = await send(site.host, `/_z/photo/${gps.id}`, { method: "HEAD" });
      assert.deepEqual([head.status, head.bytes.length], [200, 0]);
    });

    it("被換掉的照片馬上拿不到：檔案還留給上一版，但公開的網址是 404", async () => {
      const old = steps[1].id;
      assert.equal(query(`SELECT COUNT(*) AS count FROM photos WHERE id = ${quote(old)}`)[0].count, 1);
      for (const path of [`/_z/photo/${old}`, `/_z/photo/${old}?x=1`]) {
        const response = await send(site.host, path);
        assert.equal(response.status, 404, path);
        assert.ok(response.text.includes("找不到這個網站"));
      }
    });

    it("別的網站的照片代號：找不到。後台的網域也沒有照片", async () => {
      const { id } = steps.at(-1);
      assert.equal((await send(site.host, `/_z/photo/${id}`)).status, 200);
      for (const host of [other.host, BASE, `site-nothere1.${BASE}`, `x.${site.host}`, "evil.test"]) {
        const response = await send(host, `/_z/photo/${id}`, { headers: { cookie: site.cookie } });
        assert.equal(response.status, 404, host);
        assert.ok(response.text.includes("找不到這個網站"));
      }
    });

    it("照片的網址只有一種寫法；只能讀取", async () => {
      const { id } = steps.at(-1);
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
      // 留著的 8 張都算（包含剛被換掉、還在上一版裡的那一張）。
      assert.ok(page.includes("還可以再放 4 張"));
      const used = steps.at(-1).photos.reduce((sum, photo) => sum + photo.size, 0);
      assert.ok(page.includes(`現在留著 8 張、${Math.round(used / 100_000) / 10} MB`));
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
      // 在 1.44 MB 的照片裡塞一份會被留下來的色彩描述檔（80 KB，分成兩段）。
      const base = file("near.jpg");
      const profile = Buffer.alloc(80_000);
      profile.writeUInt32BE(profile.length, 0);
      profile.write("acsp", 36, "latin1");
      const part = (index) => Buffer.concat([Buffer.from([0xff, 0xe2, 0x9c, 0x50]), Buffer.from("ICC_PROFILE\0", "latin1"), Buffer.from([index, 2]), profile.subarray((index - 1) * 40_000, index * 40_000)]);
      const bytes = Buffer.concat([base.subarray(0, 20), part(1), part(2), base.subarray(20)]);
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

  describe("數量與容量的上限", () => {
    // 做一個有 6 個品項的網站：封面、關於、相簿 6 張、品項 6 張，一共 14 個位置，才放得到 12 張以上。
    async function roomy() {
      const site = await create();
      const content = state(site.slug).content;
      const [item] = content.items.list;
      const forced = normalize({ ...content, items: { ...content.items, list: Array.from({ length: 6 }, (_, index) => ({ ...item, name: `品項${index}` })) } });
      force(site.slug, forced);
      assert.equal(state(site.slug).content.items.list.length, 6);
      return site;
    }
    const SLOTS = ["hero", "story", ...Array.from({ length: 6 }, () => "gallery"), ...Array.from({ length: 6 }, (_, index) => `item-${index}`)];

    it("相簿最多 6 張；一個網站最多留 12 張：第 13 張不收（上一版用到的也算），拿掉一張才放得進去", async () => {
      const site = await roomy();
      for (let index = 0; index < GALLERY_MAX; index += 1) assert.equal((await upload(site, "gallery", "edge200.jpg")).status, 303);
      rejected(await upload(site, "gallery", "edge200.jpg"), "gallery");
      assert.equal(state(site.slug).photos.length, 6);
      for (const slot of ["hero", "story", "item-0", "item-1", "item-2", "item-3"]) assert.equal((await upload(site, slot, "edge200.jpg")).status, 303, slot);
      const full = state(site.slug);
      assert.deepEqual([full.photos.length, full.live, full.versions.length], [12, 13, 2]);
      tidy(full);
      // 還有空的位置（品項 4、5），但張數滿了。直接換掉現有的也不行：被換掉的那一張還要留給上一版，會變成 13 張。
      for (const slot of ["item-4", "item-5", "hero", "item-0"]) rejected(await upload(site, slot, "edge200.jpg"), "full");
      const still = state(site.slug);
      assert.deepEqual([still.photos.length, still.live, still.versions.length], [12, 13, 2]);
      assert.deepEqual(still.photos, full.photos);
      // 滿了之後表單還在，數字老實寫。
      const page = await ownerPage(site);
      assert.ok(page.includes("還可以再放 0 張"));
      assert.ok(page.includes("現在留著 12 張"));
      assert.ok(page.includes("data-photo-form"));
      // 拿掉一張：檔案還留著（上一版用得到），所以還是 12 張；但再來的那一次發布會把它擠掉，所以放得進一張新的。
      assert.equal((await remove(site, "gallery-0")).status, 303);
      assert.equal(state(site.slug).photos.length, 12);
      assert.equal((await upload(site, "item-4", "edge200.jpg")).status, 303);
      const swapped = state(site.slug);
      assert.deepEqual([swapped.photos.length, swapped.versions.length, uploads(swapped.content).length], [12, 2, 12]);
      tidy(swapped);
      rejected(await upload(site, "item-5", "edge200.jpg"), "full");
      // 別的網站不受影響。
      const other = await create();
      assert.equal((await upload(other, "hero", "edge200.jpg")).status, 303);
    });

    it("一個網站的照片合計最多 6 MB（上一版用到的也算）：超過的不收，拿掉之後空間就回來", async () => {
      const site = await create();
      const each = inspect(file("near.jpg")).bytes.length;
      const fit = Math.floor(PHOTOS_SITE_BYTES / each);
      assert.equal(fit, 4);
      for (const slot of ["hero", "story", "gallery", "gallery"]) assert.equal((await upload(site, slot, "near.jpg")).status, 303, slot);
      const before = state(site.slug);
      assert.equal(before.photos.reduce((sum, photo) => sum + photo.size, 0), each * 4);
      // 第 5 張大的放不下（不管放哪個位置，換掉現有的也一樣：被換掉的那一張還留著），說明寫得出原因。
      for (const slot of ["gallery", "item-0", "hero"]) {
        const response = await upload(site, slot, "near.jpg");
        rejected(response, "heavy");
        assert.equal(response.status, 409);
        assert.match(alert(response), /加起來最多 6 MB/);
      }
      assert.deepEqual(state(site.slug).photos, before.photos);
      // 小的還放得下。
      assert.equal((await upload(site, "item-0", "edge200.jpg")).status, 303);
      const added = state(site.slug);
      tidy(added);
      const used = added.photos.reduce((sum, photo) => sum + photo.size, 0);
      assert.ok(used <= PHOTOS_SITE_BYTES);
      const usage = await ownerPage(site);
      assert.ok(usage.includes("還可以再放 7 張。") && usage.includes(`最多留 12 張、合計 6 MB，現在留著 5 張、${Math.round(used / 100_000) / 10} MB。`));
      // 拿掉一張大的，就能再放一張大的。
      rejected(await upload(site, "gallery", "near.jpg"), "heavy");
      assert.equal((await remove(site, "story")).status, 303);
      assert.equal((await upload(site, "gallery", "near.jpg")).status, 303);
      const swapped = state(site.slug);
      tidy(swapped);
      assert.ok(swapped.photos.reduce((sum, photo) => sum + photo.size, 0) <= PHOTOS_SITE_BYTES);
      // 別的網站不受影響。
      const other = await create();
      assert.equal((await upload(other, "hero", "near.jpg")).status, 303);
    });

    it("同時送很多張：留著的只有公開的那一版與上一版用到的，沒有孤兒；成功幾張版號就加幾", async () => {
      const site = await create();
      const responses = await Promise.all(Array.from({ length: 20 }, (_, index) => upload(site, ["hero", "story", "item-0"][index % 3], "edge200.jpg")));
      const ok = responses.filter((response) => response.status === 303).length;
      for (const response of responses) assert.ok([303, 503].includes(response.status), String(response.status));
      const now = state(site.slug);
      assert.ok(ok >= 1, `成功 ${ok} 張`);
      assert.equal(now.live, ok + 1);
      assert.ok(now.photos.length >= 1 && now.photos.length <= 4);
      tidy(now);
      // 公開的那一版每一張都拿得到。
      for (const id of uploads(now.content)) assert.equal((await send(site.host, `/_z/photo/${id}`)).status, 200);
    });

    it("同時送很多張到不同的位置：張數與容量都不會超過上限", async () => {
      const many = await roomy();
      const burst = await Promise.all([...SLOTS, ...SLOTS].map((slot) => upload(many, slot, "edge200.jpg")));
      for (const response of burst) assert.ok([303, 409, 503].includes(response.status), String(response.status));
      const counted = state(many.slug);
      assert.ok(counted.photos.length >= 1 && counted.photos.length <= PHOTOS_PER_SITE, `存了 ${counted.photos.length} 張`);
      tidy(counted);
      // 補到滿，再一起送：還是 12 張。
      for (const slot of SLOTS) await upload(many, slot, "edge200.jpg");
      assert.equal(state(many.slug).photos.length, PHOTOS_PER_SITE);
      assert.equal(uploads(state(many.slug).content).length, PHOTOS_PER_SITE);
      await Promise.all(SLOTS.map((slot) => upload(many, slot, "edge200.jpg")));
      const capped = state(many.slug);
      assert.equal(capped.photos.length, PHOTOS_PER_SITE);
      tidy(capped);

      const heavy = await create();
      const each = inspect(file("near.jpg")).bytes.length;
      const big = await Promise.all(["hero", "story", "gallery", "gallery", "gallery", "gallery", "item-0", "item-1"].map((slot) => upload(heavy, slot, "near.jpg")));
      for (const response of big) assert.ok([303, 409, 503].includes(response.status), String(response.status));
      const weighed = state(heavy.slug);
      const sum = weighed.photos.reduce((total, photo) => total + photo.size, 0);
      assert.ok(sum >= each && sum <= PHOTOS_SITE_BYTES, `合計 ${sum}`);
      tidy(weighed);
    });
  });

  describe("拿掉照片", () => {
    it("removePhoto()、photoSlots()、uploadIds()：位置、代號、對不上的都不動", () => {
      const A = "a".repeat(32);
      const B = "b".repeat(32);
      const C = "c".repeat(32);
      const content = normalize({
        template: "food",
        name: "店",
        hero: { headline: ["標題"] },
        items: { list: [{ name: "一", photo: `upload:${C}` }, { name: "二" }] },
        photos: { hero: "stock:food-1", story: `upload:${A}`, gallery: [`upload:${B}`, `upload:${A}`] },
      });
      assert.deepEqual(photoSlots(content), [
        { slot: "hero", ref: "stock:food-1" },
        { slot: "story", ref: `upload:${A}` },
        { slot: "gallery-0", ref: `upload:${B}` },
        { slot: "gallery-1", ref: `upload:${A}` },
        { slot: "item-0", ref: `upload:${C}` },
      ]);
      // 同一張照片放在兩個位置只算一張；示意照片不算。
      assert.deepEqual(uploadIds(content), [A, B, C]);
      assert.equal(removePhoto(content, "hero").photos.hero, "");
      assert.equal(removePhoto(content, "story").photos.story, "");
      assert.deepEqual(removePhoto(content, "gallery-0").photos.gallery, [`upload:${A}`]);
      assert.deepEqual(removePhoto(content, "gallery-1").photos.gallery, [`upload:${B}`]);
      assert.equal(removePhoto(content, "item-0").items.list[0].photo, "");
      // 拿掉其中一個位置，另一個位置還在用同一張：那張照片還要留著。
      assert.deepEqual(uploadIds(removePhoto(content, "story")), [B, A, C]);
      assert.deepEqual(uploadIds(removePhoto(removePhoto(content, "story"), "gallery-1")), [B, C]);
      // was：表單送出時那個位置放的是哪一張。對得上才拿掉。
      assert.equal(removePhoto(content, "story", `upload:${A}`).photos.story, "");
      assert.equal(removePhoto(content, "story", `upload:${B}`), "remove");
      assert.equal(removePhoto(content, "gallery-0", `upload:${A}`), "remove");
      // 原本的內容不會被改到；結果通過 normalize()。
      assert.equal(content.photos.story, `upload:${A}`);
      assert.deepEqual(normalize(removePhoto(content, "hero")), removePhoto(content, "hero"));
      for (const slot of ["item-1", "item-2", "gallery-2", "gallery-9", "gallery", "gallery--1", "item-", "HERO", "photos", "__proto__", "constructor", "", undefined, null, 0, ["hero"]]) {
        assert.equal(removePhoto(content, slot), "remove", String(slot));
      }
      assert.equal(removePhoto(removePhoto(content, "hero"), "hero"), "remove");
      assert.equal(removePhoto(content, "hero", ["stock:food-1"]), "remove");
    });

    it("完成頁列出現在放著的每一張照片，各有一顆「拿掉」（一般表單，不用腳本）；別人看不到", async () => {
      const site = await create();
      assert.equal((await upload(site, "gallery", "edge200.jpg")).status, 303);
      assert.equal((await upload(site, "item-1", "edge200.jpg")).status, 303);
      const { content } = state(site.slug);
      const page = await ownerPage(site);
      const forms = [...page.matchAll(/<li><span>([^<]*)(<span class="muted small">（示意照片）<\/span>)?<\/span>\n<form method="post" action="([^"]*)"><input type="hidden" name="slot" value="([^"]*)"><input type="hidden" name="was" value="([^"]*)"><button type="submit">拿掉<\/button><\/form><\/li>/g)];
      // 示意照片只有網站上真的看得到的（清單裡 kind 是 "photo"）才列出來。
      const stock = [["封面照片", "hero"], ["關於區塊的照片", "story"]]
        .filter(([, slot]) => STOCK[content.photos[slot].slice(6)]?.kind === "photo")
        .map(([label, slot]) => [label, true, `/done/${site.slug}/photo/remove`, slot, content.photos[slot]]);
      assert.deepEqual(forms.map((match) => [match[1], Boolean(match[2]), match[3], match[4], match[5]]), [
        ...stock,
        ["相簿第 1 張", false, `/done/${site.slug}/photo/remove`, "gallery-0", content.photos.gallery[0]],
        [`品項「${content.items.list[1].name}」的照片`, false, `/done/${site.slug}/photo/remove`, "item-1", content.items.list[1].photo],
      ]);
      // 整頁只有一支腳本（縮圖用的），拿掉的表單不靠它，也沒有行內腳本或事件屬性。
      assert.deepEqual(page.match(/<script[^>]*>[^<]*<\/script>/g), ['<script src="/_z/upload.js" defer></script>']);
      assert.doesNotMatch(page, /\son[a-z]+=|javascript:/i);
      assert.equal(page.split("data-photo-form").length - 1, 1);
      // 試用版的說明跟著留在網址上。
      assert.ok((await ownerPage(site, "?demo=1")).includes(`action="/done/${site.slug}/photo/remove?demo=1"`));
      // 沒有照片的網站（個人作品不放示意照片）沒有這一段。
      const empty = await create(PROMPTS.portfolio);
      assert.doesNotMatch(await ownerPage(empty), /現在放著的照片|photo\/remove/);
      // 別人看不到。
      for (const cookie of ["", empty.cookie]) {
        const guest = await send(BASE, `/done/${site.slug}`, { headers: cookie ? { cookie } : {} });
        assert.doesNotMatch(guest.text, /拿掉|photo\/remove|<form|現在放著的照片/);
      }
    });

    it("拿掉上傳的照片：多一版、位置清空、網址馬上 404；檔案留給上一版，再下一次發布才刪", async () => {
      const site = await create();
      for (const slot of ["hero", "gallery", "gallery", "gallery", "item-0"]) assert.equal((await upload(site, slot, "gps.jpg")).status, 303);
      const before = state(site.slug);
      const [first, second, third] = before.content.photos.gallery;
      const hero = before.content.photos.hero.slice(7);
      assert.equal((await send(site.host, `/_z/photo/${hero}`)).status, 200);

      const response = await remove(site, "hero", { was: `upload:${hero}` });
      assert.deepEqual([response.status, response.headers.location, response.headers["cache-control"], response.headers["set-cookie"]], [303, `/done/${site.slug}`, "no-store", undefined]);
      const after = state(site.slug);
      assert.deepEqual([after.live, after.versions.length, after.photos.length], [before.live + 1, 2, before.photos.length]);
      assert.equal(after.content.photos.hero, "");
      assert.deepEqual({ ...after.content, photos: null }, { ...before.content, photos: null });
      assert.deepEqual(normalize(after.content), after.content);
      tidy(after);
      // 上一版一個字都沒變（還寫著那張照片的代號），檔案也還留著；但公開的網址已經拿不到了。
      assert.equal(after.versions[0].raw, before.versions.at(-1).raw);
      assert.equal(after.versions[0].content.photos.hero, `upload:${hero}`);
      assert.equal(query(`SELECT COUNT(*) AS count FROM photos WHERE id = ${quote(hero)}`)[0].count, 1);
      assert.equal((await send(site.host, `/_z/photo/${hero}`)).status, 404);
      // 網站上那個位置回到沒有照片的樣子，其他照片還在。
      const html = (await send(site.host)).text;
      assert.ok(!html.includes(hero));
      for (const ref of [first, second, third]) assert.ok(html.includes(`/_z/photo/${ref.slice(7)}`));
      // 完成頁：那一列不見了，選單也不再說「已經有照片」。
      const page = await ownerPage(site);
      assert.ok(page.includes('<option value="hero">封面照片</option>'));
      assert.doesNotMatch(page, /name="slot" value="hero"/);

      // 相簿拿掉中間那一張：後面的往前補。
      assert.equal((await remove(site, "gallery-1", { was: second })).status, 303);
      assert.deepEqual(state(site.slug).content.photos.gallery, [first, third]);
      assert.equal((await send(site.host, `/_z/photo/${second.slice(7)}`)).status, 404);
      assert.equal((await send(site.host, `/_z/photo/${third.slice(7)}`)).status, 200);
      // 這一次發布把更早的那一版擠掉了：最先拿掉的封面，檔案這時候才真的刪除。
      assert.equal(query(`SELECT COUNT(*) AS count FROM photos WHERE id = ${quote(hero)}`)[0].count, 0);
      // 在舊的分頁再按一次同一顆（位置現在放的是另一張）：不會拿錯。
      const stale = await remove(site, "gallery-1", { was: second });
      rejected(stale, "remove");
      assert.deepEqual(state(site.slug).content.photos.gallery, [first, third]);
      // 不帶 was 也可以（照位置拿）；品項的照片一樣。
      assert.equal((await remove(site, "gallery-1")).status, 303);
      assert.equal((await remove(site, "item-0")).status, 303);
      const last = state(site.slug);
      assert.deepEqual([last.content.photos.gallery, last.content.items.list[0].photo, last.photos.length], [[first], "", 2]);
      tidy(last);
      // 試用版的說明跟著留在網址上。
      assert.equal((await remove(site, "gallery-0", { query: "?demo=1" })).headers.location, `/done/${site.slug}?demo=1`);
      const end = state(site.slug);
      assert.deepEqual([uploads(end.content).length, end.photos.length], [0, 1]);
      tidy(end);
    });

    it("示意照片也可以拿掉，拿掉之後不會再自己放回來", async () => {
      const site = await create();
      const { hero, story } = state(site.slug).content.photos;
      assert.match(hero, /^stock:/);
      assert.match(story, /^stock:/);
      // 網站上有沒有這張圖，看清單裡它是不是真照片（暫時的色塊不放）；不管有沒有，都可以從內容裡拿掉。
      const shown = (ref) => STOCK[ref.slice(6)].kind === "photo";
      assert.equal((await send(site.host)).text.includes(`/_z/stock/${hero.slice(6)}.jpg`), shown(hero));
      assert.equal((await ownerPage(site)).includes(`name="was" value="${hero}"`), shown(hero));
      assert.equal((await remove(site, "hero", { was: hero })).status, 303);
      assert.deepEqual(state(site.slug).content.photos, { hero: "", story, gallery: [] });
      assert.ok(!(await send(site.host)).text.includes(`/_z/stock/${hero.slice(6)}.jpg`));
      // 之後再上傳、再拿掉別的照片，封面都還是空的。
      assert.equal((await upload(site, "gallery", "edge200.jpg")).status, 303);
      assert.equal(state(site.slug).content.photos.hero, "");
      assert.equal((await remove(site, "story")).status, 303);
      assert.equal((await remove(site, "gallery-0")).status, 303);
      const now = state(site.slug);
      assert.deepEqual(now.content.photos, { hero: "", story: "", gallery: [] });
      assert.deepEqual([now.live, now.versions.length, now.photos.length], [5, 2, 1]);
      const html = (await send(site.host)).text;
      assert.doesNotMatch(html, /\/_z\/stock\/|\/_z\/photo\/|示意圖/);
      // 已經沒有照片的位置：再拿一次是 400，不會多一版。
      rejected(await remove(site, "hero"), "remove");
      assert.equal(state(site.slug).live, 5);
      assert.doesNotMatch(await ownerPage(site), /現在放著的照片/);
    });

    it("只送公開那一版用到的照片：公開的版本不指著它，就算檔案還在也是 404", async () => {
      const site = await create();
      assert.equal((await upload(site, "hero", "plain.jpg")).status, 303);
      const { content, live } = state(site.slug);
      const id = content.photos.hero.slice(7);
      assert.equal((await send(site.host, `/_z/photo/${id}`)).status, 200);
      // 把公開的版本指回第 1 版（還沒有這張照片的那一版）：檔案還在資料庫裡，但網址是 404。
      query(`UPDATE sites SET live_version = 1, prev_version = ${live} WHERE slug = ${quote(site.slug)}`);
      assert.equal(query(`SELECT COUNT(*) AS count FROM photos WHERE id = ${quote(id)}`)[0].count, 1);
      assert.equal((await send(site.host, `/_z/photo/${id}`)).status, 404);
      assert.ok(!(await send(site.host)).text.includes(id));
      // 完成頁的張數算的是留著的檔案，所以這一張還算。
      assert.ok((await ownerPage(site)).includes("還可以再放 11 張"));
      query(`UPDATE sites SET live_version = ${live}, prev_version = 1 WHERE slug = ${quote(site.slug)}`);
      assert.equal((await send(site.host, `/_z/photo/${id}`)).status, 200);
      // 內容裡只是「寫著」那串代號的文字不算：要放在照片的位置上才算。
      force(site.slug, normalize({ ...content, photos: { ...content.photos, hero: "" }, tagline: `upload:${id}`, story: { ...content.story, text: `upload:${id}` } }));
      assert.equal((await send(site.host, `/_z/photo/${id}`)).status, 404);
      // 這時候再上傳一張：那張沒人用的照片跟著被清掉。
      assert.equal((await upload(site, "gallery", "edge200.jpg")).status, 303);
      assert.equal(query(`SELECT COUNT(*) AS count FROM photos WHERE id = ${quote(id)}`)[0].count, 0);
      tidy(state(site.slug));
    });

    it("不是建立者、不是從後台送出、格式不對：都不會動到網站", async () => {
      const site = await create();
      const other = await create();
      assert.equal((await upload(site, "hero", "plain.jpg")).status, 303);
      const start = state(site.slug);
      const unchanged = () => {
        const now = state(site.slug);
        assert.deepEqual([now.live, now.versions.length, now.photos], [start.live, start.versions.length, start.photos]);
      };
      const secret = site.cookie.split("=")[1];
      for (const cookie of ["", `__Host-claim-${site.slug}=${"0".repeat(64)}`, other.cookie, `__Host-claim-${site.slug}=${other.cookie.split("=")[1]}`, `claim-${site.slug}=${secret}`]) {
        const response = await remove(site, "hero", { cookie });
        rejected(response, "owner");
        assert.doesNotMatch(response.text, /<form|<script|拿掉/);
      }
      rejected(await remove(other, "hero", { cookie: site.cookie }), "owner");
      for (const from of [
        {},
        { "sec-fetch-site": "cross-site", origin: "http://evil.test" },
        { "sec-fetch-site": "same-site", origin: `http://${site.host}` },
        { "sec-fetch-site": "same-site", origin: HOME },
        { "sec-fetch-site": "none" },
        { origin: "null" },
        { origin: `http://${site.host}` },
      ]) {
        const response = await remove(site, "hero", { from });
        assert.deepEqual([response.status, response.text], [403, ""], JSON.stringify(from));
      }
      // 位置不對、照片代號的寫法不對、對不上。
      for (const slot of ["", "cover", "HERO", "gallery", "gallery-6", "gallery-00", "item-", "item-100", "item-9", "hero\n", "__proto__"]) rejected(await remove(site, slot), "remove");
      for (const was of ["stock:food-1", `upload:${"0".repeat(32)}`, "upload:xyz", "https://evil.test/a.jpg", "<script>"]) rejected(await remove(site, "hero", { was }), "remove");
      rejected(await remove(site, "", { fields: {} }), "remove");
      // 不是一般表單、太長：不收。
      rejected(await remove(site, "hero", { type: "multipart/form-data; boundary=x" }), "form");
      rejected(await remove(site, "hero", { type: "application/json" }), "form");
      rejected(await remove(site, "hero", { fields: { slot: "hero", junk: "x".repeat(20_000) } }), "form");
      // 只收 POST、只在後台的網域。
      assert.equal((await send(BASE, `/done/${site.slug}/photo/remove`, { headers: { cookie: site.cookie } })).status, 404);
      assert.equal((await send(site.host, `/done/${site.slug}/photo/remove`, { method: "POST", headers: { cookie: site.cookie, ...SAME } })).status, 404);
      assert.equal((await remove({ slug: "site-nothere1", cookie: site.cookie }, "hero")).status, 404);
      for (const path of [`/done/${site.slug}/photo/remove/`, `/done/${site.slug}/photo/remove/x`, `/done/${site.slug}/remove`]) {
        assert.equal((await send(BASE, path, { method: "POST", headers: { cookie: site.cookie, ...SAME, "content-type": "application/x-www-form-urlencoded", "content-length": "9" }, body: "slot=hero" })).status, 404, path);
      }
      unchanged();
      // 錯誤頁還是完成頁，安全標頭一樣。
      const failed = await remove(site, "story", { was: "upload:xyz" });
      assert.ok(failed.text.includes("<h1>網站上線了</h1>") && failed.text.includes("data-photo-form"));
      assert.match(failed.headers["content-security-policy"], /^default-src 'none'; .*; script-src 'self'$/);
      // 最後確認真的可以拿掉。
      assert.equal((await remove(site, "hero")).status, 303);
    });

    it("同時按很多次「拿掉」：只會拿掉一次", async () => {
      const site = await create();
      for (let index = 0; index < 4; index += 1) assert.equal((await upload(site, "gallery", "edge200.jpg")).status, 303);
      const before = state(site.slug);
      const was = before.content.photos.gallery[1];
      const responses = await Promise.all(Array.from({ length: 8 }, () => remove(site, "gallery-1", { was })));
      assert.equal(responses.filter((response) => response.status === 303).length, 1);
      for (const response of responses) assert.ok([303, 400, 503].includes(response.status), String(response.status));
      const after = state(site.slug);
      assert.deepEqual(after.content.photos.gallery, before.content.photos.gallery.filter((ref) => ref !== was));
      assert.deepEqual([after.live, after.versions.length, after.photos.length], [before.live + 1, 2, 4]);
      tidy(after);
    });
  });

  describe("標題下面的說明", () => {
    it("範例、只用客戶的字、AI 忙不過來，各說各的；代號是固定的", () => {
      assert.deepEqual([noteFor("ai"), noteFor("sample"), noteFor("fallback"), noteFor("fallback", "quota"), noteFor("fallback", "busy"), noteFor("fallback", "invalid"), noteFor("fallback", "error"), noteFor("x"), noteFor()], ["", "sample", "own", "busy", "busy", "own", "own", "", ""]);
      assert.deepEqual(["sample", "own", "busy", "", "x", "__proto__", undefined].map(noteQuery), ["?demo=1", "?demo=own", "?demo=busy", "", "", "", ""]);
      assert.deepEqual(["1", "own", "busy", "", "2", "sample", "true", null, undefined, "__proto__", "constructor"].map(readNote), ["sample", "own", "busy", "", "", "", "", "", "", "", ""]);
      assert.match(NOTES.sample, /^試用版：AI 還沒接上。.*範例/);
      // 另外兩句不提「範例」，也不說 AI 還沒接上。
      for (const key of ["own", "busy"]) {
        assert.doesNotMatch(NOTES[key], /範例|試用版|還沒接上/);
        assert.match(NOTES[key], /你自己寫的/);
      }
      assert.match(NOTES.busy, /AI 現在忙不過來/);
      assert.doesNotMatch(NOTES.own, /AI/);
    });

    it("donePage()：只認得固定的代號", async () => {
      const content = normalize({ name: "店", hero: { headline: ["標題"] } });
      const text = async (options) => (await donePage({ content, url: "http://x.sites.test/", ...options })).text();
      for (const key of ["sample", "own", "busy"]) assert.ok((await text({ note: key })).includes(`<h1>網站上線了</h1>\n<p class="note small">${NOTES[key]}</p>`), key);
      for (const note of ["", "x", "<script>alert(1)</script>", "__proto__", "toString"]) assert.doesNotMatch(await text({ note }), /class="note|<script>alert|toString/);
      // 舊的寫法（simulated）等於範例那一句。
      assert.ok((await text({ simulated: true })).includes(NOTES.sample));
      assert.doesNotMatch(await text({ simulated: false }), /class="note/);
    });

    it("生成後的網址帶著對的代號；網址上寫別的字不會出現在頁面上", async () => {
      const sample = await create(PROMPTS.food);
      const own = await create(PROMPTS.none);
      const where = async (prompt) => (await send(BASE, "/", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...SAME }, body: new URLSearchParams({ prompt }).toString() })).headers.location;
      assert.match(await where(PROMPTS.food), /^\/done\/site-[a-z2-9]{8}\?demo=1$/);
      assert.match(await where(PROMPTS.none), /^\/done\/site-[a-z2-9]{8}\?demo=own$/);
      const sampled = await ownerPage(sample, "?demo=1");
      assert.ok(sampled.includes(NOTES.sample));
      // 只用客戶自己寫的字做的網站：不說「範例」。
      const mine = await ownerPage(own, "?demo=own");
      assert.ok(mine.includes(`<p class="note small">${NOTES.own}</p>`));
      assert.doesNotMatch(mine, /範例|試用版/);
      assert.ok(mine.includes(`action="/done/${own.slug}/photo?demo=own"`));
      assert.ok((await ownerPage(own, "?demo=busy")).includes(NOTES.busy));
      // 上傳成功、失敗，代號都跟著。
      const form = multipart([["slot", "hero"], ["photo", { bytes: file("plain.jpg") }]]);
      const headers = { "content-type": form.type, "content-length": String(form.body.length), cookie: own.cookie, ...SAME };
      assert.equal((await send(BASE, `/done/${own.slug}/photo?demo=own`, { method: "POST", headers, body: form.body })).headers.location, `/done/${own.slug}?demo=own`);
      assert.ok((await ownerPage(own, "?demo=own")).includes(`action="/done/${own.slug}/photo/remove?demo=own"`));
      assert.ok((await send(BASE, `/done/${own.slug}/photo?demo=busy`, { method: "POST", headers: { ...headers, "content-length": "0" } })).text.includes(NOTES.busy));
      // 不認得的值：沒有說明，網址上的字一個都不會出現在頁面或轉址裡。
      for (const value of ["", "2", "sample", "true", "%3Cscript%3Ealert(1)%3C/script%3E", "EVIL-MARKER", "own&demo=1", "1%0d%0aSet-Cookie:x=1"]) {
        const page = await send(BASE, `/done/${own.slug}?demo=${value}`, { headers: { cookie: own.cookie } });
        assert.equal(page.status, 200, value);
        if (value !== "own&demo=1") assert.doesNotMatch(page.text, /class="note/, value);
        assert.doesNotMatch(page.text, /EVIL-MARKER|alert\(1\)|Set-Cookie|demo=(?!own"|1"|busy")/, value);
        const moved = await send(BASE, `/done/${own.slug}/photo?demo=${value}`, { method: "POST", headers, body: form.body });
        assert.equal(moved.status, 303, value);
        assert.match(moved.headers.location, new RegExp(`^/done/${own.slug}(\\?demo=own)?$`), value);
        assert.equal(moved.headers["set-cookie"], undefined);
      }
    });
  });
});
