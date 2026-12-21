/** 读取待裁切的照片：接受 File，也接受已有图片的 data URL（重新裁切时用）。 */
export const MAX_FILE = 12 * 1024 * 1024;
/** PostgREST 单行体积上限之内留一点余量，超过就降质、再降分辨率。 */
export const MAX_DATA = 295000;

export function loadImage(file: File | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = typeof file === "string" ? file : URL.createObjectURL(file);
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (typeof file !== "string") URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      if (typeof file !== "string") URL.revokeObjectURL(url);
      reject(new Error("这张图片打不开，换一张试试。"));
    };
    image.src = url;
  });
}
