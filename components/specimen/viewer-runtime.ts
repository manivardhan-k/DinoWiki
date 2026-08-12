import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { fitDistanceForSphere } from "../../lib/specimen/camera";
import type { ViewerRuntime, ViewerRuntimeOptions } from "../../lib/specimen/types";

function disposeMaterial(material: THREE.Material) {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) value.dispose();
  }
  material.dispose();
}

function disposeObject(object: THREE.Object3D | null) {
  if (!object) return;
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach(disposeMaterial);
  });
}

export function createViewerRuntime(
  canvas: HTMLCanvasElement,
  options: ViewerRuntimeOptions,
): ViewerRuntime {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 1_000);
  const homePosition = new THREE.Vector3(4.8, 2.1, 7.4);
  camera.position.copy(homePosition);

  scene.add(new THREE.HemisphereLight(0xeee9dd, 0x252821, 2.1));
  const keyLight = new THREE.DirectionalLight(0xfff1d5, 3.5);
  keyLight.position.set(4, 7, 5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xb88742, 1.6);
  rimLight.position.set(-5, 2, -4);
  scene.add(rimLight);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 2.5;
  controls.maxDistance = 16;
  controls.autoRotate = !options.reducedMotion;
  controls.autoRotateSpeed = 0.45;

  const loader = new GLTFLoader();
  const textureLoader = new THREE.TextureLoader();
  let exterior: THREE.Object3D | null = null;
  let skeleton: THREE.Object3D | null = null;
  let disposed = false;
  let loadGeneration = 0;
  let activeVariantTexture: THREE.Texture | null = null;

  function resize() {
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  async function loadScene(url: string): Promise<THREE.Object3D> {
    const generation = ++loadGeneration;
    const gltf = await loader.loadAsync(url);
    if (disposed || generation !== loadGeneration) {
      disposeObject(gltf.scene);
      throw new Error("Stale model load ignored");
    }
    return gltf.scene;
  }

  function frameObject(object: THREE.Object3D) {
    const bounds = new THREE.Box3().setFromObject(object);
    const center = bounds.getCenter(new THREE.Vector3());
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    object.position.sub(center);

    const distance = fitDistanceForSphere(
      sphere.radius,
      camera.fov,
      Math.max(canvas.clientWidth, 1) / Math.max(canvas.clientHeight, 1),
    );
    const viewDirection = new THREE.Vector3(0.55, 0.22, 0.85).normalize();
    camera.position.copy(viewDirection.multiplyScalar(distance));
    homePosition.copy(camera.position);
    camera.near = Math.max(sphere.radius / 100, 0.01);
    camera.far = Math.max(distance + sphere.radius * 20, 100);
    camera.updateProjectionMatrix();
    controls.target.set(0, 0, 0);
    controls.minDistance = Math.max(sphere.radius * 0.4, 0.1);
    controls.maxDistance = distance * 4;
    controls.update();
  }

  return {
    async loadExterior(url) {
      const nextExterior = await loadScene(url);
      if (exterior) {
        scene.remove(exterior);
        disposeObject(exterior);
      }
      exterior = nextExterior;
      scene.add(exterior);

      frameObject(exterior);
    },
    async loadEvidenceSkeleton(url) {
      const nextSkeleton = await loadScene(url);
      if (skeleton) {
        scene.remove(skeleton);
        disposeObject(skeleton);
      }
      skeleton = nextSkeleton;
      scene.add(skeleton);

      frameObject(skeleton);
    },
    setAutoRotate(enabled) {
      controls.autoRotate = enabled && !options.reducedMotion;
    },
    async setVariant(variantId) {
      if (!exterior) return;
      const textureUrl = options.variants[variantId];
      activeVariantTexture?.dispose();
      activeVariantTexture = null;

      if (!textureUrl) return;
      const texture = await textureLoader.loadAsync(textureUrl);
      if (disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      activeVariantTexture = texture;
      exterior.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.map = texture;
            material.needsUpdate = true;
          }
        }
      });
    },
    async setSkeletonVisible(visible) {
      if (!options.skeletonUrl) return;
      if (!skeleton && visible) {
        skeleton = await loadScene(options.skeletonUrl);
        scene.add(skeleton);
      }
      if (skeleton) skeleton.visible = visible;
    },
    resetCamera() {
      camera.position.copy(homePosition);
      controls.target.set(0, 0, 0);
      controls.update();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      loadGeneration += 1;
      resizeObserver.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      scene.remove(exterior ?? new THREE.Object3D());
      scene.remove(skeleton ?? new THREE.Object3D());
      disposeObject(exterior);
      disposeObject(skeleton);
      activeVariantTexture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
