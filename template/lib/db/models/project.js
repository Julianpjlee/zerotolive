import { defineModel } from "../guard.js";

// 範例 model：換成你的業務資料即可。ownerId 由 defineModel 自動加上。
export const Project = defineModel("Project", {
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
});
