import { FONT_CHUNKS } from "./font-chunks";

const loaded = new Set<string>();

/** 非首屏字体按进入的屏幕加载；index 字体由 fonts.css 直接提供。 */
export function loadScreenFonts(screen: string): void {
  if (screen === "index" || loaded.has(screen)) return;
  const chunks = FONT_CHUNKS[screen];
  if (!chunks?.length) return;
  loaded.add(screen);
  for (const chunk of chunks) {
    try {
      const face = new FontFace("Noto Serif SC", `url("${chunk.url}") format("woff2")`, {
        weight: "200 900",
        style: "normal",
        unicodeRange: chunk.range,
        display: "swap",
      });
      document.fonts.add(face);
      void face.load().catch(() => {});
    } catch {
      // 浏览器不支持 FontFace 时保留系统/已加载字体。
    }
  }
}
