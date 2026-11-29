/* eslint-disable react-hooks/immutability */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";

const vertexShader = /* glsl */ `
  uniform float uProgress; // 0.0 = small rectangle on left, 1.0 = 80vw rectangle in center
  uniform float uVelocity; // Scroll speed for reactive jelly flex
  varying vec2 vUv;

  #define PI 3.141592653589793

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Peaks at 1.0 mid-transition (uProgress = 0.5), equals 0.0 at rest (0.0 and 1.0)
    float transitionWave = sin(uProgress * PI);

    // Combine transition progress + active scroll velocity so it stays rectangular at rest
    float warpStrength = transitionWave * 0.14 + uVelocity * 0.08;

    // 1. Paper arch along top and bottom edges
    float archY = sin(uv.x * PI) * warpStrength;
    pos.y += archY;

    // 2. Slight inward pinch along left/right edges while moving
    float pinchX = sin(uv.y * PI) * abs(warpStrength) * 0.5;
    pos.x += pinchX * (0.5 - uv.x) * 2.0;

    // 3. Subtle diagonal perspective skew during movement
    pos.y += (uv.x - 0.5) * transitionWave * 0.15;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uTexture;
  uniform vec2 uSize;
  uniform float uRadius;
  uniform float uHasTexture;
  varying vec2 vUv;

  float roundedBoxSDF(vec2 centerPos, vec2 size, float radius) {
    return length(max(abs(centerPos) - size + radius, 0.0)) - radius;
  }

  void main() {
    vec4 fallbackColor = vec4(0.35, 0.32, 0.85, 1.0);
    vec4 texColor = uHasTexture > 0.5 ? texture2D(uTexture, vUv) : fallbackColor;

    vec2 pixelPos = (vUv - 0.5) * uSize;
    float dist = roundedBoxSDF(pixelPos, uSize * 0.5, uRadius);
    float alpha = 1.0 - smoothstep(0.0, 1.5, dist);

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(texColor.rgb, alpha);
  }
`;

interface VideoPlaneProps {
  videoEl: HTMLVideoElement | null;
  isReady: boolean;
  progressRef: React.MutableRefObject<number>;
  velocityRef: React.MutableRefObject<number>;
}

function WarpedVideoPlane({
  videoEl,
  isReady,
  progressRef,
  velocityRef,
}: VideoPlaneProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const textureRef = useRef<THREE.VideoTexture | null>(null);
  const smoothProgress = useRef(0);
  const { viewport, size } = useThree();

  useEffect(() => {
    if (!videoEl) return;

    const tex = new THREE.VideoTexture(videoEl);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    textureRef.current = tex;

    return () => {
      tex.dispose();
      textureRef.current = null;
    };
  }, [videoEl]);

  const uniforms = useMemo(
    () => ({
      uTexture: { value: null as THREE.Texture | null },
      uHasTexture: { value: 0.0 },
      uProgress: { value: 0 },
      uVelocity: { value: 0 },
      uSize: { value: new THREE.Vector2(300, 200) },
      uRadius: { value: 20.0 },
    }),
    [],
  );

  useFrame(() => {
    const mesh = meshRef.current;
    const mat = materialRef.current;
    const tex = textureRef.current;
    if (!mesh || !mat) return;

    if (tex && isReady) {
      mat.uniforms.uTexture.value = tex;
      mat.uniforms.uHasTexture.value = 1.0;
    }

    smoothProgress.current = THREE.MathUtils.lerp(
      smoothProgress.current,
      progressRef.current,
      0.1,
    );
    const p = smoothProgress.current;

    // 1. Width: 26vw (small rectangle on left) -> 80vw (centered)
    const startWidthPx = size.width * 0.26;
    const endWidthPx = size.width * 0.8;
    const currentWidthPx = THREE.MathUtils.lerp(startWidthPx, endWidthPx, p);

    // 2. Height: keeps a clean 16:9 rectangle at both start and end
    const startHeightPx = startWidthPx * 0.5625;
    const endHeightPx = Math.min(size.height * 0.72, endWidthPx * 0.5625);
    const currentHeightPx = THREE.MathUtils.lerp(startHeightPx, endHeightPx, p);

    const scaleX = (currentWidthPx / size.width) * viewport.width;
    const scaleY = (currentHeightPx / size.height) * viewport.height;
    mesh.scale.set(scaleX, scaleY, 1);

    // 3. Position X: Small rectangle on left (6vw margin) -> Centered (0)
    const leftMarginPx = size.width * 0.06;
    const startCenterXPx = leftMarginPx + startWidthPx / 2;
    const endCenterXPx = size.width / 2;
    const currentCenterXPx = THREE.MathUtils.lerp(
      startCenterXPx,
      endCenterXPx,
      p,
    );

    const posX = (currentCenterXPx / size.width - 0.5) * viewport.width;
    mesh.position.set(posX, 0, 0);

    // 4. Update uniforms
    mat.uniforms.uProgress.value = p;
    mat.uniforms.uVelocity.value = THREE.MathUtils.lerp(
      mat.uniforms.uVelocity.value,
      velocityRef.current,
      0.12,
    );
    mat.uniforms.uSize.value.set(currentWidthPx, currentHeightPx);
  });

  return (
    <mesh ref={meshRef}>
      <planeGeometry args={[1, 1, 48, 48]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
      />
    </mesh>
  );
}

export function HeroWarpVideo({ videoSrc }: { videoSrc: string }) {
  const sectionRef = useRef<HTMLElement>(null);
  const progressRef = useRef(0);
  const velocityRef = useRef(0);
  const lastScrollY = useRef(0);

  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const vid = document.createElement("video");
    vid.src = videoSrc;
    vid.crossOrigin = "anonymous";
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.autoplay = true;

    const handleCanPlay = () => {
      setIsReady(true);
      vid.play().catch((err) => console.warn("Autoplay blocked:", err));
    };

    vid.addEventListener("loadeddata", handleCanPlay);
    vid.load();
    setVideoEl(vid);

    return () => {
      vid.removeEventListener("loadeddata", handleCanPlay);
      vid.pause();
      vid.src = "";
    };
  }, [videoSrc]);

  useEffect(() => {
    const handleScroll = () => {
      if (!sectionRef.current) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const scrollableDistance = rect.height - window.innerHeight;
      if (scrollableDistance <= 0) return;

      const rawProgress = -rect.top / scrollableDistance;
      progressRef.current = Math.max(0, Math.min(1, rawProgress));

      const currentY = window.scrollY;
      velocityRef.current = (currentY - lastScrollY.current) * 0.015;
      lastScrollY.current = currentY;
    };

    let rafId: number;
    const decayVelocity = () => {
      velocityRef.current *= 0.9;
      rafId = requestAnimationFrame(decayVelocity);
    };
    rafId = requestAnimationFrame(decayVelocity);

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative h-[220vh] w-full bg-[#f4f4fa]"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        <div className="pointer-events-none absolute inset-0 z-0 flex items-center px-[6vw]">
          <div className="max-w-md translate-y-44">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
              Showreel 2026
            </p>
            <h1 className="mt-2 text-4xl font-medium tracking-tight text-neutral-900">
              We craft digital experiences beyond the flat screen.
            </h1>
          </div>
        </div>

        <div className="pointer-events-none absolute inset-0 z-10">
          <Canvas camera={{ position: [0, 0, 5], fov: 50 }} dpr={[1, 2]}>
            <WarpedVideoPlane
              videoEl={videoEl}
              isReady={isReady}
              progressRef={progressRef}
              velocityRef={velocityRef}
            />
          </Canvas>
        </div>
      </div>
    </section>
  );
}
