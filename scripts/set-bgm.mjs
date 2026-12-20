// 把一首歌转成站点用的背景音乐：node scripts/set-bgm.mjs <源文件>
// 输出 public/media/bgm.mp3（44.1kHz / 立体声 / 128kbps / 响度 -16 LUFS）
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const OUT = "public/media/bgm.mp3";
const src = process.argv[2];

if (!src) {
  const dir = "_raw/music";
  const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(mp3|m4a|flac|wav|ogg)$/i.test(f)) : [];
  console.log("用法: node scripts/set-bgm.mjs <音频文件>\n");
  console.log(list.length ? "可用的源文件（_raw/music）:\n  " + list.join("\n  ") : "_raw/music 里没有音频文件");
  process.exit(1);
}
if (!fs.existsSync(src)) {
  console.error("找不到文件:", src);
  process.exit(1);
}

const args = [
  "-y", "-hide_banner", "-loglevel", "error",
  "-i", src,
  "-vn", "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k",
  "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
  "-map_metadata", "-1",
  OUT,
];
const r = spawnSync("ffmpeg", args, { stdio: "inherit" });
if (r.status !== 0) {
  console.error("ffmpeg 失败：确认已安装 ffmpeg");
  process.exit(r.status ?? 1);
}
const size = (fs.statSync(OUT).size / 1048576).toFixed(2);
console.log(`已写入 ${OUT}（${size} MB）`);
