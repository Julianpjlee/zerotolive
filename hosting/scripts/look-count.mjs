// 數每個版型有幾種合規的樣子（要跑一兩分鐘，所以不放在測試裡）。
//   node scripts/look-count.mjs
import { TEMPLATES } from "../src/content.js";
import { countValid } from "../src/look.js";

for (const template of Object.keys(TEMPLATES)) console.log(`${template}：${countValid(template).toLocaleString("en-US")} 種`);
