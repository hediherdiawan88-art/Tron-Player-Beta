import type { VideoAnalysisStats, VideoShaderSettings } from '../types/media';

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord = a_texCoord;
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_image;
uniform vec2 u_texelSize;
uniform float u_enabled;
uniform float u_sharpness;
uniform float u_contrast;
uniform float u_brightness;
uniform float u_saturation;
uniform float u_gamma;
uniform float u_denoise;
uniform float u_hdrToneMap;
uniform float u_splitCompare;
uniform float u_splitPos;

in vec2 v_texCoord;
out vec4 fragColor;

float getLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 applyEnhancements(vec3 base, vec2 uv) {
  vec2 tx = u_texelSize;
  vec3 cN = texture(u_image, uv + vec2(0.0, -tx.y)).rgb;
  vec3 cS = texture(u_image, uv + vec2(0.0,  tx.y)).rgb;
  vec3 cE = texture(u_image, uv + vec2( tx.x, 0.0)).rgb;
  vec3 cW = texture(u_image, uv + vec2(-tx.x, 0.0)).rgb;

  // Edge-aware gentle denoise (spatial bilateral approximation)
  vec3 color = base;
  if (u_denoise > 0.01) {
    vec3 sum = base * 2.0;
    float wSum = 2.0;
    float thresh = 0.08 + u_denoise * 0.14;

    float wN = exp(-dot(cN - base, cN - base) / (thresh * thresh));
    float wS = exp(-dot(cS - base, cS - base) / (thresh * thresh));
    float wE = exp(-dot(cE - base, cE - base) / (thresh * thresh));
    float wW = exp(-dot(cW - base, cW - base) / (thresh * thresh));

    sum += cN * wN + cS * wS + cE * wE + cW * wW;
    wSum += wN + wS + wE + wW;
    vec3 smoothCol = sum / wSum;
    color = mix(base, smoothCol, clamp(u_denoise * 0.85, 0.0, 0.85));
  }

  // Adaptive unsharp-mask clarity (CAS-inspired)
  if (u_sharpness > 0.01) {
    vec3 blur = (cN + cS + cE + cW) * 0.25;
    vec3 detail = color - blur;
    float lumaDiff = abs(getLuma(detail));
    float haloGuard = 1.0 - smoothstep(0.12, 0.38, lumaDiff);
    color = clamp(color + detail * (u_sharpness * 1.45 * (0.4 + 0.6 * haloGuard)), 0.0, 1.0);
  }

  // Filmic shadow lift & highlight roll-off (HDR Tone Mapping simulation)
  if (u_hdrToneMap > 0.01) {
    float l = getLuma(color);
    float shadowLift = pow(max(l, 0.0001), 0.78) - l;
    vec3 mapped = color + vec3(shadowLift * 0.38 * u_hdrToneMap);
    vec3 reinhard = mapped / (mapped + vec3(0.85));
    color = mix(color, clamp(reinhard * 1.55, 0.0, 1.0), u_hdrToneMap * 0.45);
  }

  // Brightness & Contrast
  color = (color - 0.5) * u_contrast + 0.5 + u_brightness;
  color = clamp(color, 0.0, 1.0);

  // Gamma
  float invGamma = 1.0 / max(0.25, u_gamma);
  color = pow(max(color, vec3(0.0001)), vec3(invGamma));

  // Vibrance-weighted saturation
  float luma = getLuma(color);
  float satMask = 1.0 - (max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b))) * 0.35;
  float effSat = mix(1.0, u_saturation, clamp(satMask, 0.4, 1.0));
  color = mix(vec3(luma), color, effSat);

  return clamp(color, 0.0, 1.0);
}

void main() {
  vec4 raw = texture(u_image, v_texCoord);
  if (u_enabled < 0.5) {
    fragColor = raw;
    return;
  }

  if (u_splitCompare > 0.5) {
    if (v_texCoord.x < u_splitPos) {
      fragColor = raw;
      return;
    }
    vec3 enhanced = applyEnhancements(raw.rgb, v_texCoord);
    fragColor = vec4(enhanced, raw.a);
    return;
  }

  vec3 enhanced = applyEnhancements(raw.rgb, v_texCoord);
  fragColor = vec4(enhanced, raw.a);
}
`;

export class WebGLVideoEnhancer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  public isReady = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.init();
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private init() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      return;
    }

    gl.useProgram(program);

    // Full-screen quad (flip Y for video textures)
    const positions = new Float32Array([
      -1, -1, 0, 1,
       1, -1, 1, 1,
      -1,  1, 0, 0,
       1,  1, 1, 0,
    ]);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(program, 'a_position');
    const texLoc = gl.getAttribLocation(program, 'a_texCoord');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(texLoc);
    gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 16, 8);

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const names = [
      'u_image',
      'u_texelSize',
      'u_enabled',
      'u_sharpness',
      'u_contrast',
      'u_brightness',
      'u_saturation',
      'u_gamma',
      'u_denoise',
      'u_hdrToneMap',
      'u_splitCompare',
      'u_splitPos',
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(program, n);
    }

    this.gl = gl;
    this.program = program;
    this.texture = texture;
    this.isReady = true;
  }

  public render(
    source: HTMLVideoElement | HTMLCanvasElement,
    width: number,
    height: number,
    settings: VideoShaderSettings
  ): boolean {
    if (!this.isReady || !this.gl || !this.program || !this.texture) return false;
    const gl = this.gl;
    if(gl.isContextLost())return false;

    if (width <= 0 || height <= 0) return false;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch {
      return false;
    }

    gl.uniform1i(this.uniforms.u_image, 0);
    const tw=source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const th=source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    gl.uniform2f(this.uniforms.u_texelSize, 1 / (tw||width), 1 / (th||height));
    gl.uniform1f(this.uniforms.u_enabled, settings.enabled ? 1 : 0);
    gl.uniform1f(this.uniforms.u_sharpness, settings.sharpness);
    gl.uniform1f(this.uniforms.u_contrast, settings.contrast);
    gl.uniform1f(this.uniforms.u_brightness, settings.brightness);
    gl.uniform1f(this.uniforms.u_saturation, settings.saturation);
    gl.uniform1f(this.uniforms.u_gamma, settings.gamma);
    gl.uniform1f(this.uniforms.u_denoise, settings.denoise);
    gl.uniform1f(this.uniforms.u_hdrToneMap, settings.hdrToneMap);
    gl.uniform1f(this.uniforms.u_splitCompare, settings.splitCompare ? 1 : 0);
    gl.uniform1f(this.uniforms.u_splitPos, settings.splitPosition);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  public dispose() {
    if (this.gl) {
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.program) this.gl.deleteProgram(this.program);
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      this.gl = null;
      this.isReady = false;
    }
  }
}

export function sampleVideoFrameStats(source: HTMLVideoElement | HTMLCanvasElement | null): VideoAnalysisStats | null {
  if (!source) return null;
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!w || !h) return null;

  try {
    const tmp = document.createElement('canvas');
    const sw = 64;
    const sh = Math.max(36, Math.round((h / w) * 64));
    tmp.width = sw;
    tmp.height = sh;
    const ctx = tmp.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;

    let lumaSum = 0;
    let lumaSq = 0;
    let satSum = 0;
    let shadows = 0;
    let highlights = 0;
    const count = sw * sh;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

      lumaSum += luma;
      lumaSq += luma * luma;
      satSum += sat;
      if (luma < 0.2) shadows++;
      if (luma > 0.82) highlights++;
    }

    const avgLuma = lumaSum / count;
    const variance = Math.max(0, lumaSq / count - avgLuma * avgLuma);
    const round = (n: number) => Math.round(n * 100) / 100;

    return {
      avgLuma: round(avgLuma),
      contrastSpread: round(Math.sqrt(variance) * 2),
      avgSaturation: round(satSum / count),
      shadowRatio: round(shadows / count),
      highlightRatio: round(highlights / count),
    };
  } catch {
    return null;
  }
}

export function buildCssVideoFilter(settings: VideoShaderSettings): string {
  if (!settings.enabled) return 'none';
  const b = Math.max(0.5, Math.min(1.6, 1 + settings.brightness * 1.1));
  const c = Math.max(0.6, Math.min(1.7, settings.contrast + settings.hdrToneMap * 0.12));
  const s = Math.max(0, Math.min(2.0, settings.saturation));
  return `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)})`;
}
