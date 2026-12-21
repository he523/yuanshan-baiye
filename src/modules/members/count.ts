import { loadMemberStore } from "./store";

/**
 * 首屏只需要「社众」一个数字：单发轻量 GET（只取 id），
 * 不 import 名册模块、也不构建 200 张卡面。
 * 名册稍后进场时会复用同一个 store 实例，config 与连接都不会重来。
 */
export async function initMemberCount(): Promise<() => void> {
  const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-member-count]"));
  if (targets.length === 0) return () => undefined;
  /* 名册屏自己会取整册并广播人数，这里再发一条就是重复请求。
     六屏同在一个文档里，必须看「当前激活的屏」，不能只看 [data-roster] 是否存在。 */
  if (document.querySelector("[data-screen].is-active [data-roster], [data-screen].is-active [data-gallery]")) return () => undefined;
  try {
    const store = await loadMemberStore();
    const total = await store.count();
    for (const el of targets) {
      /* 名册已经广播过真实人数时以它为准，晚到的计数不覆盖。 */
      if (el.dataset.count && el.dataset.count !== "0") continue;
      el.dataset.count = String(total);
      el.textContent = String(total);
    }
  } catch {
    /* 取不到就保留「—」；进名册后 announceRoster 会再写一次。 */
  }
  return () => undefined;
}
