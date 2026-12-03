export const VERT = `#version 300 es
in vec2 p;
out vec2 v;
void main(){ v = p; gl_Position = vec4(p, 0., 1.); }`;

/**
 * Нефрит глобус: теңізі жасыл тас, құрлығы піл сүйегі, меридиандары жұқа алтын.
 * Картадан әр нүктенің жағалауға дейінгі қашықтығы оқылады, сондықтан жиегі кез келген өлшемде анық.
 */
export const FRAG = `#version 300 es
precision highp float;
in vec2 v;
out vec4 o;
uniform sampler2D map;
uniform vec2 view;     // ортадағы бойлық, ендік (радиан)
uniform float px;      // бір пиксельдің сфера бірлігіндегі өлшемі
uniform float pad;     // жиектегі сәуле мен көлеңкеге қалдырылған орын
uniform vec4 pin;      // бойлық, ендік, күші, толқын фазасы
uniform float mark;    // нүктенің үлкендігі: кішкентай глобуста да көрінсін
uniform float night;   // 1 — қараңғы фонда

const float PI = 3.14159265;

// smoothstep-тің керісі. Шеттерін ауыстырып беруге стандарт рұқсат етпейді.
float down(float a, float b, float x){ return 1. - smoothstep(a, b, x); }
float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }

vec2 uvOf(vec3 d){ return vec2(atan(d.x, d.z) / (2. * PI) + .5, .5 - asin(clamp(d.y, -1., 1.)) / PI); }
float coast(vec3 d){ return (texture(map, uvOf(d)).r - .50196) * 2.; }

void main(){
  vec2 p = v * pad;
  float r = length(p);
  vec3 L = normalize(vec3(-.55, .62, .62));

  float cover = down(1. - px, 1. + px, r);
  vec3 col = vec3(0.);
  vec3 glow = vec3(0.);
  float alpha = 0.;

  // Сфераның сыртындағы жұмсақ сәуле (тек қараңғы фонда)
  if (night > .5) {
    float lit = .35 + .65 * smoothstep(-.9, .9, dot(normalize(vec3(p, .0001)), L));
    float halo = exp(-max(0., r - 1.) * 22.) * lit * .5 * down(1., pad - .005, r);
    glow = vec3(.36, .78, .6) * halo;
    alpha = halo * .6;
  }

  if (r < 1. + px) {
    vec3 n = vec3(p, sqrt(max(0., 1. - r * r)));
    if (r >= 1.) n = normalize(vec3(p, 0.));
    float cl = cos(view.y), sl = sin(view.y), co = cos(view.x), so = sin(view.x);
    // Көру жүйесінен жер жүйесіне
    vec3 a = vec3(n.x, n.y * cl + n.z * sl, -n.y * sl + n.z * cl);
    vec3 g = vec3(a.x * co + a.z * so, a.y, -a.x * so + a.z * co);

    float s = coast(g);
    float aa = max(fwidth(s), .004);
    if (aa > .5) aa = .02;
    float land = smoothstep(-aa, aa, s);

    // Құрлықтың жиегі сәл көтеріңкі: жарыққа қараған жағы ақшыл, қарсы жағы көлеңке
    vec3 t = normalize(cross(vec3(0., 1., 0.), n) + vec3(1e-4, 0., 0.));
    vec3 b = cross(n, t);
    float e = .012;
    vec3 gt = n + t * e, gb = n + b * e, sh = normalize(n + (L - n * dot(L, n)) * .03);
    #define EARTH(q) vec3((q).x * co + (-(q).y * sl + (q).z * cl) * so, (q).y * cl + (q).z * sl, -(q).x * so + (-(q).y * sl + (q).z * cl) * co)
    float sx = coast(normalize(EARTH(gt))), sy = coast(normalize(EARTH(gb)));
    float rim = down(.0, .34, abs(s));
    vec3 nb = normalize(n - (t * (sx - s) + b * (sy - s)) * (2.4 * rim));
    float shade = smoothstep(-.02, .22, coast(normalize(EARTH(sh)))) * (1. - land);

    float diff = max(0., dot(n, L));
    float diffB = max(0., dot(nb, L));
    float wrap = .5 + .5 * dot(n, L);
    vec3 V = vec3(0., 0., 1.);
    vec3 H = normalize(L + V);
    float fres = pow(1. - max(0., n.z), 3.);

    // Нефрит: тастың ішкі тамыры
    float vein = fbm(g * 3.2 + fbm(g * 5.) * 1.6);
    vec3 deep = mix(vec3(.022, .135, .098), vec3(.04, .225, .165), vein);
    vec3 sea = mix(deep, vec3(.075, .385, .28), pow(wrap, 1.7) * (.62 + .5 * vein));
    sea = mix(sea, vec3(.15, .52, .39), smoothstep(-.55, 0., s) * .34 * wrap);
    sea *= 1. - shade * .5;
    float spec = pow(max(0., dot(n, H)), 90.) * .62 + pow(max(0., dot(n, H)), 14.) * .16;
    sea += vec3(.86, 1., .93) * spec;

    // Алтын меридиан мен параллельдер
    vec2 ll = uvOf(g) * vec2(24., 12.);
    vec2 lw = fwidth(ll);
    if (lw.x > 1.) lw.x = .02;
    vec2 q = abs(fract(ll - .5) - .5) / max(lw, vec2(1e-4));
    float polar = down(.93, .985, abs(g.y));
    float grid = (1. - smoothstep(.2, 1.1, min(q.x + (1. - polar) * 9., q.y))) * smoothstep(.04, .4, n.z);
    sea += vec3(.82, .68, .36) * grid * .17 * (.4 + wrap);

    // Піл сүйегі
    float grain = fbm(g * 22.) * .5 + fbm(g * 7.) * .5;
    vec3 ivory = mix(vec3(.78, .70, .55), vec3(.98, .945, .865), .38 + .62 * grain);
    float li = pow(.5 + .5 * dot(nb, L), 1.25);
    ivory *= mix(vec3(.50, .47, .36), vec3(1.04, 1.02, .98), li);
    ivory += vec3(1., .96, .86) * pow(max(0., dot(nb, H)), 26.) * .14;
    ivory = mix(ivory, ivory * vec3(.80, .72, .56), down(.0, .2, s) * .45);

    vec3 c = mix(sea, ivory, land);
    // Шеті бүгілген жері күңгірттенеді, жарық жағында жұқа жиек жанады
    c *= mix(1., .62, smoothstep(.6, 1., r) * (1. - diff * .75));
    c += vec3(.55, .95, .78) * fres * smoothstep(-.35, .9, dot(n, L)) * mix(.16, .5, night);

    // Тақырып өткен жер
    if (pin.z > .001) {
      vec3 P = vec3(cos(pin.y) * sin(pin.x), sin(pin.y), cos(pin.y) * cos(pin.x));
      float d = acos(clamp(dot(g, P), -1., 1.)) / mark;
      float k = max(px, .0035) / mark;
      float dot_ = down(.034 - k, .034 + k, d);
      float ring = down(.058 - k, .058 + k, d) - down(.044 - k, .044 + k, d);
      float w = pin.w;
      float wave = down(.0, .02, abs(d - (.05 + w * .17))) * (1. - w) * .9;
      vec3 gold = vec3(1., .78, .28);
      c = mix(c, c * .55, down(.02, .1, d) * .5 * pin.z);
      c = mix(c, gold, clamp(dot_ + wave, 0., 1.) * pin.z);
      c = mix(c, vec3(1., .97, .9), ring * pin.z);
    }
    col = min(c, vec3(1.));
    alpha = mix(alpha, 1., cover);
  }
  // Мөлдірлігі көбейтілген түс: жарқыл фонға қосылады, шардың шеті тегіс бітеді
  o = vec4(cover > 0. ? mix(glow * (1. - cover), col, cover) : glow, alpha);
}`;
