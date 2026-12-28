import * as THREE from 'three';
import type { Ctx } from './contracts';

/** Minimal Ctx for dev harness pages. */
export function mockCtx(canvas?: HTMLCanvasElement): Ctx {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (!canvas) { document.body.style.margin = '0'; document.body.appendChild(renderer.domElement); }
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 30);
  camera.position.set(0.35, 1.38, 4.35);
  camera.lookAt(0.05, 1.12, 0);
  return {
    renderer, camera,
    roomScene: new THREE.Scene(), overlayScene: new THREE.Scene(),
    fire: { intensity: 1, color: new THREE.Color(1.0, 0.95, 0.9), position: new THREE.Vector3(-0.75, 0.42, 0.2), stoke: 1 },
    envMap: null, quality: 'high', reducedMotion: false, time: 0,
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
  };
}
