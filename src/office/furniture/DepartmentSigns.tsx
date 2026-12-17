import { useMemo } from 'react';
import * as THREE from 'three';
import type { DeskCluster } from '../layout.ts';
import { DESK_CLUSTERS } from '../layout.ts';
import { canvasTexture } from '../textures.ts';

/**
 * Floor plaques under the five department benches. They make the physical organization
 * readable in the isometric office without adding walls around every desk group.
 */
const CLUSTER_DEPTS: Record<DeskCluster['id'], { title: string; colors: string[]; kicker: string }> = {
  A: { title: 'Engenharia de software', colors: ['#60a5fa'], kicker: 'Engenharia' },
  B: { title: 'Qualidade e segurança', colors: ['#34d399'], kicker: 'Qualidade' },
  C: { title: 'Produto e design', colors: ['#f472b6'], kicker: 'Produto' },
  D: { title: 'Diretoria · Projetos · Engenharia', colors: ['#f6c177', '#7dd3fc', '#60a5fa'], kicker: 'Liderança' },
  E: { title: 'Infraestrutura e operações', colors: ['#a78bfa'], kicker: 'Infraestrutura' },
};

const SIGN_W = 4.1;
const SIGN_H = 0.78;
const TEX_W = 1024;
const TEX_H = 200;

function signTexture(id: DeskCluster['id'], title: string, colors: string[], kicker: string): THREE.CanvasTexture {
  return canvasTexture(`sh-sign-${id}`, TEX_W, TEX_H, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(17, 20, 18, 0.92)';
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, 26);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = colors[0];
    ctx.stroke();
    // Small color chips for mixed-department clusters.
    colors.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(34 + i * 34, 30, 24, 24);
    });
    ctx.fillStyle = '#9aa39b';
    ctx.font = "600 26px 'Space Grotesk Variable', system-ui, sans-serif";
    ctx.textBaseline = 'middle';
    ctx.fillText(`AI SOFTWARE HOUSE  ·  ${kicker.toUpperCase()}`, 36, 82);
    ctx.fillStyle = '#f2f4f1';
    ctx.font = "700 58px 'Space Grotesk Variable', system-ui, sans-serif";
    ctx.fillText(title, 36, 142);
  }, { text: true, anisotropy: 8 });
}

export function DepartmentSigns() {
  const signs = useMemo(
    () => DESK_CLUSTERS.map((cluster) => {
      const dept = CLUSTER_DEPTS[cluster.id];
      return {
        id: cluster.id,
        cluster,
        text: dept,
        texture: signTexture(cluster.id, dept.title, dept.colors, dept.kicker),
      };
    }),
    [],
  );
  return (
    <group name="department-signs">
      {signs.map(({ id, cluster, texture }) => (
        <mesh key={id} position={[cluster.cx, 0.022, cluster.cz + 1.95]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <planeGeometry args={[SIGN_W, SIGN_H]} />
          <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-3} />
        </mesh>
      ))}
    </group>
  );
}
