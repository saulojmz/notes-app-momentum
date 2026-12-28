import * as THREE from 'three';
import type { Ambience, Ctx, QualityTier, Room } from '../core/contracts';
import { Dust } from './dust';
import { Outside } from './outside';
import { Steam } from './steam';

export function createAmbience(ctx: Ctx): Ambience {
  const outside = new Outside(ctx), dust = new Dust(ctx), steam = new Steam(ctx);
  ctx.roomScene.add(outside.mesh, dust.points, steam.mesh);
  return {
    attach(room: Room) {
      // The room ships a still backdrop and frosted pane for when it stands alone; `outside` replaces both.
      ctx.roomScene.getObjectByName('window')?.traverse((o) => { if (o.name === 'backdrop' || o.name === 'glass') o.visible = false; });
      const tea = room.teaPosition;
      // The oil lamp is whichever flame stands next to the cup.
      let lamp: THREE.Vector3 | null = null;
      for (const w of room.candleWicks) if (!lamp || w.distanceToSquared(tea) < lamp.distanceToSquared(tea)) lamp = w;
      const at = lamp && lamp.distanceTo(tea) < 0.8 ? lamp : new THREE.Vector3(tea.x + 0.26, tea.y + 0.22, tea.z - 0.26);
      steam.place(tea, at); dust.setLamp(at);
    },
    update(dt: number) { outside.update(dt); dust.update(dt); steam.update(dt); },
    setQuality(q: QualityTier) { outside.setQuality(q); dust.setQuality(q); },
    dispose() { outside.dispose(); dust.dispose(); steam.dispose(); },
  };
}
