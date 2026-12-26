// 系統內建的示意照片。只能放「授權允許商用、不必標示出處、可以存放在自己空間」的照片，
// 而且畫面裡不可以有認得出來的人、商標或別家店的招牌。每一張都要記下來源，之後查得到。
// 檔案放在 public/_z/stock/<id>.jpg。清單由人維護，AI 與客戶都只能從這裡選。
// kind: "placeholder" 是還沒換成真照片的暫時色塊，上線前必須全部換掉。
//
// 加一張真照片只要動兩個地方，不必改版面：
// 1. 把 JPEG 放到 public/_z/stock/<id>.jpg：橫式，長邊 1600px 左右，壓到 200 KB 以下，拿掉 EXIF。
//    主體放中間——同一張照片會被裁成直的（第一個畫面、故事）和橫的（手機），四邊都可能被切掉。
// 2. 在這裡加一列（或改掉 placeholder 那一列）：templates（哪些版型可以用，不可以有 portfolio）、
//    alt（照片裡是什麼，一句話）、width／height（檔案實際的像素）、kind: "photo"、source／author／license。
// 瀏覽器會把這些檔案留一個星期（public/_headers），所以換照片時用新的 id 比覆蓋舊檔好。
// 網站上每一張示意照片都會自動帶「示意圖」標籤（src/site-html.js），這裡不用處理。
export const STOCK = {
  "food-1": { templates: ["food"], alt: "咖啡與點心的示意照片", width: 1600, height: 1067, kind: "placeholder", source: "", author: "", license: "" },
  "food-2": { templates: ["food"], alt: "店內一角的示意照片", width: 1600, height: 1067, kind: "placeholder", source: "", author: "", license: "" },
  "service-1": { templates: ["service"], alt: "整潔居家空間的示意照片", width: 1600, height: 1067, kind: "placeholder", source: "", author: "", license: "" },
  "service-2": { templates: ["service"], alt: "工作情境的示意照片", width: 1600, height: 1067, kind: "placeholder", source: "", author: "", license: "" },
};
