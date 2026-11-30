import {
  BackSide,
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type WebGLRenderer,
  type Texture,
} from 'three';

/**
 * A product-photography studio, generated instead of loaded: tall strip softboxes for the
 * long highlights that sell glass, a big overhead, rim strips behind, and a low ember-coloured
 * kicker for brand warmth. Prefiltered with PMREM so roughness reads correctly.
 */
export function buildStudioEnv(renderer: WebGLRenderer): Texture {
  const scene = new Scene();
  scene.background = new Color(0x000000);

  const room = new Mesh(
    new SphereGeometry(12, 32, 16),
    new MeshBasicMaterial({ color: new Color(0.012, 0.011, 0.011), side: BackSide }),
  );
  scene.add(room);

  // Floor bounce, warm and dim.
  const floor = new Mesh(new PlaneGeometry(30, 30), new MeshBasicMaterial({ color: new Color(0.05, 0.042, 0.036) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3;
  scene.add(floor);

  const panel = (w: number, h: number, rgb: [number, number, number], pos: [number, number, number]) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(...rgb), side: 2 }));
    m.position.set(...pos);
    m.lookAt(0, 0.6, 0);
    scene.add(m);
    return m;
  };

  // Key: tall strip, front left. This is the long vertical highlight on the glass.
  panel(0.8, 6, [10, 9.6, 9.1], [-3.4, 1.2, 3.2]);
  // Secondary strip front right, thinner and dimmer, gives the second highlight line.
  panel(0.3, 5, [4, 4, 4.1], [3.6, 1.0, 2.6]);
  // Rim strips behind for glass edges.
  panel(0.5, 7, [2.6, 2.6, 2.7], [-3.2, 1, -3.4]);
  panel(0.5, 7, [2.2, 2.2, 2.3], [3.3, 1, -3.2]);
  // Overhead soft box.
  const top = panel(3, 2, [2.2, 2.15, 2.1], [0, 6, 0.5]);
  top.lookAt(0, 0, 0);
  // Ember kicker, low right. Gives warm glints on wax and foil.
  panel(1.6, 1.0, [3.2, 1.0, 0.32], [3.8, -1.4, 1.2]);
  // Cool fill, low left, very dim.
  panel(3, 1.4, [0.5, 0.55, 0.7], [-3.6, -1.8, 0.8]);

  // A soft card directly behind the camera so front faces never go black.
  const card = new Mesh(new BoxGeometry(6, 4, 0.1), new MeshBasicMaterial({ color: new Color(0.1, 0.095, 0.09) }));
  card.position.set(0, 0.8, 7);
  scene.add(card);

  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.035);
  pmrem.dispose();
  scene.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as MeshBasicMaterial).dispose();
    }
  });
  return rt.texture;
}
