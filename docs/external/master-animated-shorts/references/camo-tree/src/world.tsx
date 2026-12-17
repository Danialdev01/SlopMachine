// Picks the set the lens is in and wraps it in the palette's sky (raymarched cumulus by day, stars by night).
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { V3, palette, palKey, sunDir, Where } from './cues';
import { skyMaterial } from './nature';
import { starsTex } from './tex2';
import { Front } from './front';
import { Workshop, Cutaway } from './sets';
import { Story } from './story';
import { Actor } from './cast';

const SKY = new Map<string, THREE.ShaderMaterial>();
const Sky: React.FC<{ t: number; cam: V3 }> = ({ t, cam }) => {
  const pal = palette(t); const k = palKey(t);
  let m = SKY.get(k);
  if (!m) { m = skyMaterial({ zen: pal.zen, hor: pal.hor, sun: sunDir(t), sunCol: pal.sun, cover: pal.cover, belly: pal.belly, base: 1.0, thick: 1.1, scale: 1.0, off: [k.length * 0.7, 1.3] }); SKY.set(k, m); }
  const stars = useMemo(() => new THREE.MeshBasicMaterial({ map: starsTex(), side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false, toneMapped: false }), []);
  stars.opacity = pal.stars * 0.9;
  return (
    <group position={cam}>
      <mesh material={m} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[450, 48, 24]} /></mesh>
      {pal.stars > 0 && <mesh material={stars} renderOrder={-9} frustumCulled={false} rotation={[0.3, 0, 0]}><sphereGeometry args={[440, 48, 24]} /></mesh>}
    </group>
  );
};

export const World: React.FC<{ t: number; cam: V3; look: V3; where: Where; actors: Actor[] }> = ({ t, cam, where, actors }) => (
  <>
    <Sky t={t} cam={cam} />
    {where === 'front' && <Front t={t} />}
    {where === 'shop' && <Workshop t={t} />}
    {where === 'cut' && <Cutaway t={t} />}
    <Story t={t} cam={cam} actors={actors} />
  </>
);
