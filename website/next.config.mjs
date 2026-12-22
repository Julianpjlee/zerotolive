/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  // Tailwind CSS 4 需要這段設定，請勿刪除。
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
