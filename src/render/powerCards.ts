import * as THREE from "three";
import { POWERS, type PowerKind } from "../game/combat";
import { settings } from "../game/settings";

// The power-up cards: a glowing, see-through rounded card in the power-up's color with a bold white symbol
// and its name. Drawn once per kind on a canvas (no image files), then used both as the 3D pickup in the
// world (cardTexture) and in the HUD slots (cardImage). Our own symbols, one per power-up.
const W = 256;
const H = 320;

const canvases = new Map<PowerKind, HTMLCanvasElement>();
const textures = new Map<PowerKind, THREE.CanvasTexture>();
const urls = new Map<PowerKind, string>();

const css = (c: number, a = 1) => `rgba(${(c >> 16) & 255}, ${(c >> 8) & 255}, ${c & 255}, ${a})`;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// The symbol for each power-up, drawn around (0, 0) in a box about 150 px wide, as white strokes/fills
function symbol(ctx: CanvasRenderingContext2D, kind: PowerKind) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 16;
  switch (kind) {
    case "surge": {
      // A forward arrow with speed streaks behind it
      ctx.beginPath();
      ctx.moveTo(-10, -48);
      ctx.lineTo(48, 0);
      ctx.lineTo(-10, 48);
      ctx.stroke();
      ctx.lineWidth = 12;
      for (const [y, len] of [[-30, 46], [0, 70], [30, 46]] as const) {
        ctx.beginPath();
        ctx.moveTo(-20, y);
        ctx.lineTo(-20 - len, y);
        ctx.stroke();
      }
      break;
    }
    case "seeker": {
      // A target reticle: ring, cross ticks and a center dot
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.stroke();
      for (const a of [0, 1, 2, 3]) {
        ctx.save();
        ctx.rotate((a * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(0, -30);
        ctx.lineTo(0, -66);
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "pulse": {
      // A burst: a solid core with two rings radiating out
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(0, 0, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 9;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(0, 0, 62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case "darts": {
      // Three bolts flying forward, one behind the other
      for (const [x, y] of [[-34, -40], [10, 0], [-34, 40]] as const) {
        ctx.beginPath();
        ctx.moveTo(x - 26, y);
        ctx.lineTo(x + 30, y);
        ctx.lineWidth = 11;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 46, y);
        ctx.lineTo(x + 24, y - 13);
        ctx.lineTo(x + 24, y + 13);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case "trap": {
      // A spiked mine
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 11;
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        ctx.beginPath();
        ctx.moveTo(0, -34);
        ctx.lineTo(0, -58);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.arc(-9, -9, 9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "storm": {
      // A lightning bolt
      ctx.beginPath();
      ctx.moveTo(14, -70);
      ctx.lineTo(-34, 6);
      ctx.lineTo(-2, 6);
      ctx.lineTo(-16, 70);
      ctx.lineTo(36, -12);
      ctx.lineTo(4, -12);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "barrier": {
      // A hexagon shield with an inner hexagon
      const hex = (r: number) => {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 - Math.PI / 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
      };
      hex(62);
      ctx.stroke();
      ctx.globalAlpha = 0.55;
      hex(36);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case "patch": {
      // A rounded repair cross
      roundRect(ctx, -18, -58, 36, 116, 10);
      ctx.fill();
      roundRect(ctx, -58, -18, 116, 36, 10);
      ctx.fill();
      break;
    }
  }
}

function draw(kind: PowerKind) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const col = POWERS[kind].color;
  const pad = 22;
  const x = pad, y = pad, w = W - pad * 2, h = H - pad * 2, r = 34;

  // Outer glow + body: a dark, see-through fill tinted with the color, brighter toward the top
  ctx.save();
  ctx.shadowColor = css(col, 0.9);
  ctx.shadowBlur = 26;
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, css(col, 0.55));
  body.addColorStop(0.55, css(col, 0.22));
  body.addColorStop(1, css(col, 0.4));
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = "rgba(10, 6, 28, 0.55)";
  ctx.fill();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.restore();

  // Bright border, then a thin white inner line
  ctx.lineWidth = 7;
  ctx.strokeStyle = css(col, 1);
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  roundRect(ctx, x + 9, y + 9, w - 18, h - 18, r - 9);
  ctx.stroke();

  // Glass shine across the top-left corner
  ctx.save();
  roundRect(ctx, x + 9, y + 9, w - 18, h - 18, r - 9);
  ctx.clip();
  const shine = ctx.createLinearGradient(x, y, x + w * 0.6, y + h * 0.45);
  shine.addColorStop(0, "rgba(255,255,255,0.35)");
  shine.addColorStop(0.5, "rgba(255,255,255,0.06)");
  shine.addColorStop(0.51, "rgba(255,255,255,0)");
  ctx.fillStyle = shine;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // The symbol: white with a glow in the card's color
  ctx.save();
  ctx.translate(W / 2, y + h * 0.44);
  ctx.shadowColor = css(col, 1);
  ctx.shadowBlur = 22;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  symbol(ctx, kind);
  ctx.restore();

  // Name along the bottom
  ctx.save();
  ctx.font = "800 30px system-ui, 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = css(col, 1);
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(POWERS[kind].name.toUpperCase(), W / 2, y + h - 38);
  ctx.restore();
  return c;
}

function canvasOf(kind: PowerKind) {
  let c = canvases.get(kind);
  if (!c) {
    c = draw(kind);
    canvases.set(kind, c);
  }
  return c;
}

// Dev server only: local reference images instead of our cards, to compare looks (Settings, Power-ups,
// "Pickup card art"). They live in dev-art/powerups/ (git-ignored) and are never in a build: in the release
// and production builds import.meta.env.DEV is false, so this is always off there.
export const testArt = () => import.meta.env.DEV && settings.blurCardArt === "test images";
const TEST_ASPECT = 150 / 113;
const testUrl = (kind: PowerKind) => `${import.meta.env.BASE_URL}dev-art/powerups/${kind}.webp`;
const testTextures = new Map<PowerKind, THREE.Texture>();

// The card as a texture for the 3D pickup
export function cardTexture(kind: PowerKind) {
  if (testArt()) {
    let t = testTextures.get(kind);
    if (!t) {
      t = new THREE.TextureLoader().load(testUrl(kind));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      testTextures.set(kind, t);
    }
    return t;
  }
  let t = textures.get(kind);
  if (!t) {
    t = new THREE.CanvasTexture(canvasOf(kind));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    textures.set(kind, t);
  }
  return t;
}

// The card as an image URL for the HUD
export function cardImage(kind: PowerKind) {
  if (testArt()) return testUrl(kind);
  let u = urls.get(kind);
  if (!u) {
    u = canvasOf(kind).toDataURL();
    urls.set(kind, u);
  }
  return u;
}

// The color of the card as it looks: the average of its colored pixels (the white symbol, grey and see-through
// parts are left out). Read from the card art in use, so effects match whatever art the card has.
// Until a test image has loaded, the power-up's own color is used.
const artColors = new Map<string, number>();
export function cardColor(kind: PowerKind): number {
  const key = `${kind}|${testArt()}`;
  const known = artColors.get(key);
  if (known !== undefined) return known;
  const img = testArt() ? (cardTexture(kind).image as HTMLImageElement | undefined) : canvasOf(kind);
  if (!img || !(img instanceof HTMLCanvasElement || (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0))) {
    return POWERS[kind].color;
  }
  const c = averageColor(img) ?? POWERS[kind].color;
  artColors.set(key, c);
  return c;
}

function averageColor(img: HTMLCanvasElement | HTMLImageElement): number | null {
  const S = 64;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S).data;
  let r = 0, gr = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]);
    const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    const sat = mx > 0 ? (mx - mn) / mx : 0; // 0 = white/grey, 1 = pure color
    const weight = a * sat * sat;
    r += d[i] * weight;
    gr += d[i + 1] * weight;
    b += d[i + 2] * weight;
    w += weight;
  }
  if (w < 1) return null; // no colored pixels at all
  return (Math.round(r / w) << 16) | (Math.round(gr / w) << 8) | Math.round(b / w);
}

// Width / height of a card
export const CARD_ASPECT = W / H;
// Width / height of the card art in use right now
export const cardAspect = () => (testArt() ? TEST_ASPECT : CARD_ASPECT);
