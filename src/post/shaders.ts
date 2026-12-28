/**
 * FASE 5 — shaders dos passes de pós-processamento (MotionBlur e Grade).
 */

/** Motion blur radial (zoom) aplicado no espaço linear, antes do OutputPass. */
export const MotionBlurShader = {
  name: 'MotionBlurShader',
  uniforms: {
    tDiffuse: { value: null as unknown },
    uStrength: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uStrength < 0.002) {
        gl_FragColor = base;
        return;
      }
      // Puxa amostras em direção ao centro (radial = sensação de velocidade/FOV).
      vec2 dir = (vec2(0.5) - vUv) * uStrength * 0.07;
      vec3 acc = vec3(0.0);
      float wsum = 0.0;
      for (int i = 0; i < 7; i++) {
        float t = float(i) / 6.0 - 0.5;
        float w = 1.0 - abs(t) * 0.85;
        acc += texture2D(tDiffuse, vUv + dir * t).rgb * w;
        wsum += w;
      }
      gl_FragColor = vec4(acc / wsum, base.a);
    }
  `,
};

/** Sharpening adaptativo estilo CAS (contrast-adaptive sharpening), em sRGB. */
export const CasShader = {
  name: 'CasShader',
  uniforms: {
    tDiffuse: { value: null as unknown },
    uSharpness: { value: 0.35 },
    uTexel: { value: null as unknown },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSharpness;
    uniform vec2 uTexel;
    varying vec2 vUv;

    vec3 tap(float dx, float dy) {
      return texture2D(tDiffuse, vUv + vec2(dx, dy) * uTexel).rgb;
    }

    void main() {
      vec3 e = tap(0.0, 0.0);
      if (uSharpness < 0.01) {
        gl_FragColor = vec4(e, 1.0);
        return;
      }
      vec3 a = tap(-1.0, -1.0);
      vec3 b = tap(0.0, -1.0);
      vec3 c = tap(1.0, -1.0);
      vec3 d = tap(-1.0, 0.0);
      vec3 f = tap(1.0, 0.0);
      vec3 g = tap(-1.0, 1.0);
      vec3 h = tap(0.0, 1.0);
      vec3 i = tap(1.0, 1.0);

      // Blur de cruz (1,2,1) para a diferença de alta frequência.
      vec3 blur = (b + d + f + h) * 0.2 + e * 0.2;
      // Amplifica só o contraste local; o clamp no min/max 3x3 (princípio do
      // CAS) evita halos/overshoot nas bordas.
      vec3 sharp = e + (e - blur) * (uSharpness * 2.4);
      vec3 mn = min(min(min(a, b), min(c, d)), min(min(e, f), min(min(g, h), i)));
      vec3 mx = max(max(max(a, b), max(c, d)), max(max(e, f), max(max(g, h), i)));
      gl_FragColor = vec4(clamp(sharp, mn, mx), 1.0);
    }
  `,
};

/** Color grading + vinheta + grão, aplicado depois do OutputPass (sRGB). */
export const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null as unknown },
    uContrast: { value: 1.03 },
    uSaturation: { value: 1.06 },
    uTemp: { value: 0 },
    uVignette: { value: 0.35 },
    uGrain: { value: 0.35 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uTemp;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;

      // Contraste em torno do cinza médio (sRGB).
      c = (c - 0.5) * uContrast + 0.5;

      // Saturação por luminância Rec.709.
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);

      // Balanço tonal: negativo esfria (ciano/azul), positivo puxa magenta.
      c.r += uTemp * 0.045;
      c.g -= uTemp * 0.02;
      c.b -= uTemp * 0.012;

      // Vinheta radial suave.
      vec2 q = vUv - 0.5;
      float vig = 1.0 - uVignette * smoothstep(0.28, 0.85, length(q) * 1.3);
      c *= vig;

      // Grão de filme (anima a cada frame).
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime * 0.37) * 37.0) - 0.5;
      c += g * uGrain * 0.045;

      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};
