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
uniform float u_radius;
uniform float u_inset;

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void main() {
  vec2 p = gl_FragCoord.xy - 0.5 * u_res;
  vec2 halfSize = 0.5 * u_res - vec2(u_inset);
  float rad = min(u_radius, min(halfSize.x, halfSize.y));
  float d = sdRoundedBox(p, halfSize, rad) - 0.6;

  float ang = atan(p.y, p.x) / 6.28318530718;
  float flow = fract(ang + u_time * 0.06);
  // Muted steel / cool blue — contrast on light, not neon.
  vec3 a = vec3(0.42, 0.52, 0.64);
  vec3 b = vec3(0.32, 0.50, 0.72);
  vec3 c = vec3(0.50, 0.58, 0.62);
  vec3 col = mix(a, b, smoothstep(0.0, 0.5, flow));
  col = mix(col, c, smoothstep(0.5, 1.0, flow));

  float ring = smoothstep(1.7, 0.0, abs(d));
  float alpha = ring * 0.9;
  gl_FragColor = vec4(col * alpha, alpha);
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

const INSET = 8;

export function ComposerAura({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true });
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
    const uRadius = gl.getUniformLocation(prog, "u_radius");
    const uInset = gl.getUniformLocation(prog, "u_inset");

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    let raf = 0;
    let running = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const parent = wrap.parentElement;
      if (!parent) return;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      canvas.style.width = `${w + INSET * 2}px`;
      canvas.style.height = `${h + INSET * 2}px`;
      canvas.width = Math.max(1, Math.round((w + INSET * 2) * dpr));
      canvas.height = Math.max(1, Math.round((h + INSET * 2) * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const ro = new ResizeObserver(resize);
    if (wrap.parentElement) ro.observe(wrap.parentElement);
    resize();

    const start = performance.now();
    const frame = (now: number) => {
      if (!running) return;
      const t = reduced || !active ? 0.2 : (now - start) / 1000;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uRadius, canvas.height / 2 - INSET * dpr);
      gl.uniform1f(uInset, INSET * dpr);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (active && !reduced) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [active, reduced]);

  return (
    <div
      ref={wrapRef}
      aria-hidden
      className={`pointer-events-none absolute -inset-[8px] z-0 transition-opacity duration-200 ${active ? "opacity-100" : "opacity-0"}`}
    >
      <canvas ref={canvasRef} className="absolute left-0 top-0" />
    </div>
  );
}
