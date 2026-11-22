import { defineConfig } from "vite";

// 原生渲染入口独立构建：输出单文件 IIFE，供 JavaScriptCore 直接加载。
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "public",
    emptyOutDir: false,
    target: "safari17",
    minify: true,
    lib: {
      entry: "typst/compiler-entry.ts",
      name: "MNITTypstCompiler",
      formats: ["iife"],
      fileName: () => "TypstCompiler.js",
    },
  },
});
