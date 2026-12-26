// 系統內建的示意照片。只能放「授權允許商用、不必標示出處、可以存放在自己空間」的照片，
// 而且畫面裡不可以有認得出來的人、商標或別家店的招牌。每一張都要記下來源，之後查得到。
// 檔案放在 public/_z/stock/<id>.jpg。清單由人維護，AI 與客戶都只能從這裡選。
// kind: "placeholder" 是還沒換成真照片的暫時色塊，上線前必須全部換掉。
//
// 加一張真照片只要動兩個地方，不必改版面：
// 1. 把 JPEG 放到 public/_z/stock/<id>.jpg：橫式，長邊 1600px 左右，壓到 250 KB 以內（盡量 200 KB 以下），拿掉 EXIF。
//    主體放中間——同一張照片會被裁成直的（第一個畫面、故事）和橫的（手機），四邊都可能被切掉。
// 2. 在這裡加一列（或改掉 placeholder 那一列）：templates（哪些版型可以用，不可以有 portfolio）、
//    alt（照片裡是什麼，一句話）、width／height（檔案實際的像素）、kind: "photo"、source／author／license。
// 瀏覽器會把這些檔案留一個星期（public/_headers），所以換照片時用新的 id 比覆蓋舊檔好。
// 網站上每一張示意照片都會自動帶「示意圖」標籤（src/site-html.js），這裡不用處理。
// 下面六張在 2026-12-26 從 Unsplash 下載（照片頁標明 Free to use under the Unsplash License），
// 縮到 1600px、重新存檔並拿掉附加資料。換照片時 downloaded 也要更新。
export const STOCK = {
  "food-1": { templates: ["food"], alt: "咖啡、可頌和咖啡豆放在木桌上（示意照片）", width: 1600, height: 1069, kind: "photo", source: "https://unsplash.com/photos/croissant-and-coffee-on-a-wooden-table-EbBIpXr8ru0", author: "Inc inductgroup", license: "Unsplash License", downloaded: "2026-12-26" },
  "food-2": { templates: ["food"], alt: "陽光照進來的店內桌椅（示意照片）", width: 1280, height: 1600, kind: "photo", source: "https://unsplash.com/photos/empty-cafe-tables-and-chairs-bathed-in-warm-light-TEg6yy3cw_o", author: "Sou Jest", license: "Unsplash License", downloaded: "2026-12-26" },
  "food-3": { templates: ["food"], alt: "木頭餐桌上擺著碗盤（示意照片）", width: 1280, height: 1600, kind: "photo", source: "https://unsplash.com/photos/a-wooden-table-topped-with-white-plates-and-bowls-orI7hd1tNY0", author: "Mélyna Côté", license: "Unsplash License", downloaded: "2026-12-26" },
  "service-1": { templates: ["service"], alt: "明亮整齊的客廳（示意照片）", width: 1600, height: 1280, kind: "photo", source: "https://unsplash.com/photos/modern-living-room-with-minimalist-furniture-and-decor-e0oJLc5FYsg", author: "GoodLifeConstruction", license: "Unsplash License", downloaded: "2026-12-26" },
  "service-2": { templates: ["service"], alt: "清潔噴霧和紙巾（示意照片）", width: 1280, height: 1600, kind: "photo", source: "https://unsplash.com/photos/clear-spray-bottle-9gzU1mtTzWM", author: "Crystal Chabot", license: "Unsplash License", downloaded: "2026-12-26" },
  "service-3": { templates: ["service"], alt: "桌上的筆記本、鉛筆和盆栽（示意照片）", width: 1600, height: 1067, kind: "photo", source: "https://unsplash.com/photos/a-notepad-with-a-pen-and-a-potted-plant-vJ8c4BKaqWE", author: "Jen Theodore", license: "Unsplash License", downloaded: "2026-12-26" },
};
