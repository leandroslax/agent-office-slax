/**
 * Lighting: warm late-afternoon sun through the left-wall windows (soft PCF shadows),
 * hemisphere + ambient fill, a cool front fill light, a couple of warm practical lights and a
 * Lightformer-based environment (no presets / no network).
 */
import { useEffect, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { PLACES } from './layout.ts';
import { useOfficeStore } from '../state/store.ts';
import type { QualityConfig } from './runtime.ts';

export function Lights({ config }: { config: QualityConfig }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const theme = useOfficeStore((s) => s.settings.theme);

  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    cam.left = -22;
    cam.right = 22;
    cam.top = 18;
    cam.bottom = -18;
    cam.near = 1;
    cam.far = 70;
    cam.updateProjectionMatrix();
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.03;
    l.shadow.radius = config.quality === 'high' ? 5 : 3;
    l.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
    l.shadow.map?.dispose();
    l.shadow.map = null;
    l.shadow.needsUpdate = true;
  }, [config]);

  const lamp = PLACES.floorLamp;
  const island = PLACES.island;

  return (
    <>
      <ambientLight intensity={theme === 'dark' ? 0.34 : 0.58} color="#fff6eb" />
      <hemisphereLight args={['#dbeafe', '#6b5845', theme === 'dark' ? 0.9 : 1.45]} />
      <directionalLight ref={sun} position={[-15, 13, 6]} intensity={theme === 'dark' ? 1.45 : 3.3} color="#ffe2c2" castShadow={config.shadows} />
      <directionalLight position={[14, 10, 16]} intensity={theme === 'dark' ? 0.28 : 0.55} color="#d6e4ff" />
      {config.pointLights && (
        <>
          <pointLight position={[lamp.x, 1.5, lamp.z]} intensity={2.6} distance={5.5} decay={2} color="#ffc98a" />
          <pointLight position={[island.x, 2.0, island.z]} intensity={2.2} distance={5} decay={2} color="#ffd9a0" />
        </>
      )}
      <Environment resolution={64} frames={1} environmentIntensity={theme === 'dark' ? 0.42 : 0.8}>
        <color attach="background" args={[theme === 'dark' ? '#0b1220' : '#eaf2fb']} />
        <Lightformer form="rect" intensity={2.2} color="#fff1dc" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[20, 14, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#ffd9b0" position={[-10, 3, 0]} rotation-y={Math.PI / 2} scale={[14, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#cfe0ff" position={[10, 4, 6]} rotation-y={-Math.PI / 2} scale={[12, 5, 1]} />
        <Lightformer form="ring" intensity={1.2} color="#38bdf8" position={[0, 4, -10]} scale={3} />
      </Environment>
    </>
  );
}
