import { FRAG, VERT } from "./shader";

export interface GlobeView {
  /** Градус. */
  lon: number;
  lat: number;
  pin?: { lon: number; lat: number; power: number; phase: number } | null;
  night?: boolean;
}

/** Шар канваның осындай бөлігін алады, қалғаны сәуле мен көлеңкеге. */
export const GLOBE_PAD = 1.1;
const RAD = Math.PI / 180;

interface Gl {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  u: Record<string, WebGLUniformLocation | null>;
}
let shared: Promise<Gl | null> | null = null;
let live: Gl | null = null;

async function boot(): Promise<Gl | null> {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  canvas.addEventListener("webglcontextlost", () => {
    live = null;
    shared = boot().then((g) => (live = g));
  });
  const img = new Image();
  img.src = "/globe.png";
  try {
    await img.decode();
  } catch {
    return null;
  }
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    if (process.env.NODE_ENV !== "production") console.warn(gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const u = Object.fromEntries(["view", "px", "pad", "pin", "mark", "night"].map((n) => [n, gl.getUniformLocation(prog, n)]));
  return { canvas, gl, u };
}

/**
 * Бетте қанша глобус болса да, видеокартаның бір ғана контексті жұмыс істейді.
 * Телефон оны фонда өшіріп тастаса, қайта ашылады.
 */
export async function painter(): Promise<((target: HTMLCanvasElement, view: GlobeView) => void) | null> {
  shared ??= boot().then((g) => (live = g));
  if (!(await shared)) return null;
  return (t, v) => {
    if (live) paint(live, t, v);
  };
}

function paint({ canvas, gl, u }: Gl, target: HTMLCanvasElement, view: GlobeView) {
  const size = target.width;
  if (!size || gl.isContextLost()) return;
  if (canvas.width < size) canvas.width = canvas.height = size;
  gl.viewport(0, 0, size, size);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(u.view!, view.lon * RAD, view.lat * RAD);
  gl.uniform1f(u.px!, (2 * GLOBE_PAD) / size);
  gl.uniform1f(u.pad!, GLOBE_PAD);
  gl.uniform1f(u.mark!, size < 300 ? 2.3 : 1);
  gl.uniform1f(u.night!, view.night ? 1 : 0);
  const p = view.pin;
  gl.uniform4f(u.pin!, (p?.lon ?? 0) * RAD, (p?.lat ?? 0) * RAD, p?.power ?? 0, p?.phase ?? 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const ctx = target.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, size, size);
  // Экрандағы 2D канва жоғарыдан, WebGL төменнен басталады.
  ctx.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, size, size);
}
