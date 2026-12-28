import * as THREE from 'three'; import { mockCtx } from '../src/core/mockctx';
const c = mockCtx(); c.roomScene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial())); c.renderer.render(c.roomScene, c.camera); (window as any).__ready = true;
