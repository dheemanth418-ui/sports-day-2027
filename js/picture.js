// Reads a photo the player or admin chooses, whatever its format, as something a canvas can draw.
// Any picture the phone or laptop can give us: JPEG, PNG, WebP, GIF, BMP, AVIF, and iPhone HEIC/HEIF
// (which Chrome, Edge and Firefox cannot read, so it is converted here first).
const HEIC_LIB = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
let heicLib;
const loadHeicLib = () => (heicLib ||= new Promise((resolve, reject) => {
  const s = Object.assign(document.createElement('script'), { src: HEIC_LIB, async: true });
  s.onload = () => (window.heic2any ? resolve(window.heic2any) : reject(new Error('converter missing')));
  s.onerror = () => { heicLib = null; reject(new Error('converter not loaded')); };
  document.head.append(s);
}));
async function isHeic(file) {
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) return true;
  const head = new TextDecoder('latin1').decode(await file.slice(4, 12).arrayBuffer()); // ISO box: "ftyp" + brand
  return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(head);
}
const viaImgTag = (blob) => new Promise((resolve, reject) => { // older Safari, and formats only <img> can read
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not readable')); };
  img.src = url;
});
const decode = async (blob) => {
  try { return await createImageBitmap(blob); } catch { return viaImgTag(blob); }
};
export async function readPicture(file) {
  try { return await decode(file); } catch { /* try converting below */ }
  if (await isHeic(file).catch(() => false)) {
    let heic2any;
    try { heic2any = await loadHeicLib(); } catch { throw new Error('Could not convert this iPhone (HEIC) photo: please check your internet and try again, or take a screenshot of the photo and choose that.'); }
    try {
      const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
      return await decode(Array.isArray(out) ? out[0] : out);
    } catch { throw new Error('Could not read this iPhone (HEIC) photo. Please take a screenshot of it and choose the screenshot instead.'); }
  }
  throw new Error('This picture could not be read. Please choose a photo (JPEG, PNG, WebP or iPhone HEIC), or take a screenshot of it and choose that.');
}
