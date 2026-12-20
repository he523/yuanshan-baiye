/** 把会员选的照片压成竖幅 WebP data URL；不依赖任何第三方库。 */
const MAX_FILE = 12 * 1024 * 1024;
const MAX_DATA = 295000;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("这张图片打不开，换一张试试。"));
    };
    image.src = url;
  });
}

function encode(image: HTMLImageElement, maxSide: number, quality: number): string {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("这台设备的浏览器无法处理图片。");
  ctx.fillStyle = "#1a130d";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp")) return webp;
  return canvas.toDataURL("image/jpeg", Math.min(0.9, quality + 0.06));
}

export async function fileToPortrait(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("请选一张图片。");
  if (file.size > MAX_FILE) throw new Error("图片超过 12MB，先压一压再传。");
  const image = await loadImage(file);
  let data = encode(image, 900, 0.72);
  if (data.length > MAX_DATA) data = encode(image, 680, 0.6);
  if (data.length > MAX_DATA) throw new Error("这张图压完还是太大，换一张简单些的。");
  return data;
}

export const portraitBytes = (data: string): number =>
  Math.round((data.length - data.indexOf(",") - 1) * 0.75);