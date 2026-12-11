"use client";

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "./ui";

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 m = vec2(u_mouse.x, 1.0 - u_mouse.y);
  vec2 par = (m - 0.5) * 0.22;
  float t = u_time * 0.22;

  vec3 deep = vec3(0.01, 0.04, 0.18);
  vec3 navy = vec3(0.04, 0.14, 0.48);
  vec3 mid = vec3(0.08, 0.38, 0.92);
  vec3 cyan = vec3(0.35, 0.72, 1.0);
  vec3 ice = vec3(0.78, 0.93, 1.0);

  vec2 hi = vec2(0.78 + sin(t) * 0.18, 0.78 + cos(t * 0.85) * 0.14) + par * 0.7;
  vec2 hi2 = vec2(0.28 + cos(t * 0.7 + 1.4) * 0.16, 0.62 + sin(t * 0.9 + 0.6) * 0.12) + par * 0.4;
  vec2 left = vec2(0.18 + sin(t * 0.55) * 0.12, 0.68 + cos(t * 0.5) * 0.10) + par * 0.25;
  float bandShift = sin(t * 0.65) * 0.16 + par.x * 0.15;
  float bandRot = 0.68 + sin(t * 0.4) * 0.12;

  float dHi = length((uv - hi) * vec2(0.8, 1.05));
  float dHi2 = length((uv - hi2) * vec2(1.05, 0.85));
  float dLeft = length((uv - left) * vec2(1.1, 0.85));
  float dBand = abs(uv.x * bandRot - uv.y + 0.1 + bandShift);
  float dBot = 1.0 - uv.y + sin(t * 0.5) * 0.04;
  float dMouse = length((uv - m) * vec2(0.9, 1.05));

  vec3 col = mix(navy, mid, smoothstep(1.05, 0.15, dLeft));
  col = mix(col, deep, smoothstep(0.28, 0.92, dBot) * 0.88);
  col = mix(col, navy, smoothstep(0.28, 0.0, dBand) * 0.72);
  col = mix(col, cyan, exp(-dHi2 * 2.6) * 0.55);
  col = mix(col, cyan, exp(-dHi * 2.8) * 0.9);
  col = mix(col, ice, exp(-dHi * 5.8) * 0.62);
  col = mix(col, ice, exp(-dMouse * 4.2) * 0.28);

  gl_FragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export function Background() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, premultipliedAlpha: true });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");

    let raf = 0;
    let running = true;
    let mx = 0.5;
    let my = 0.5;
    let tx = 0.5;
    let ty = 0.5;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const onMove = (e: PointerEvent) => {
      tx = e.clientX / Math.max(window.innerWidth, 1);
      ty = e.clientY / Math.max(window.innerHeight, 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const start = performance.now();
    const frame = (now: number) => {
      if (!running) return;
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      const t = reduced ? 0.0 : (now - start) / 1000;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform2f(uMouse, mx, my);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [reduced]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0" />;
}
