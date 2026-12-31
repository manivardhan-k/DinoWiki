import * as THREE from "three";
import { DRACO_GLTF_CONFIG, DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { fitDistanceForBox, fitDistanceForSphere } from "../../lib/specimen/camera";
import type { ViewAxis, ViewerRuntime, ViewerRuntimeOptions } from "../../lib/specimen/types";

// The exhibit uses a Z-up gizmo in the model's authoring coordinates.
const viewDirections: Record<ViewAxis, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  "-x": new THREE.Vector3(-1, 0, 0),
  y: new THREE.Vector3(0, 0, -1),
  "-y": new THREE.Vector3(0, 0, 1),
  z: new THREE.Vector3(0, 1, 0),
  "-z": new THREE.Vector3(0, -1, 0),
};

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

export async function fetchReviewedModel(url: string, expectedSha256: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Reviewed model unavailable");
  const bytes = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const actual = Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (actual !== expectedSha256) throw new Error("Reviewed model SHA-256 mismatch");
  return bytes;
}

export function createViewerRuntime(
  canvas: HTMLCanvasElement,
  options: ViewerRuntimeOptions,
): ViewerRuntime {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(options.fitToShape ? 24 : 35, 1, 0.01, 1_000);
  const displayCamera = camera.clone();
  const homePosition = new THREE.Vector3(4.8, 2.1, 7.4);
  const homeDirection = new THREE.Vector3(...(options.initialDirection ?? [0.55, 0.22, 0.85]));
  camera.position.copy(homePosition);

  scene.add(new THREE.HemisphereLight(0xeee9dd, 0x252821, 2.1));
  const keyLight = new THREE.DirectionalLight(0xfff1d5, 3.5);
  keyLight.position.set(4, 7, 5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xb88742, 1.6);
  rimLight.position.set(-5, 2, -4);
  scene.add(rimLight);

  const controls = new OrbitControls(camera, canvas);
  controls.rotateSpeed = 1.15;
  controls.minDistance = 2.5;
  controls.maxDistance = 16;
  controls.autoRotate = !options.reducedMotion;
  controls.autoRotateSpeed = 0.45;

  function pauseAutoRotation() {
    if (!controls.autoRotate) return;
    controls.autoRotate = false;
    options.onAutoRotateChange(false);
  }

  controls.addEventListener("start", pauseAutoRotation);

  const markers = Array.from(options.orientationGizmo?.querySelectorAll<HTMLElement>("[data-view-axis]") ?? [], (element) => ({
    element,
    direction: viewDirections[element.dataset.viewAxis as ViewAxis],
    button: element.querySelector("button"),
  }));
  const viewRotation = new THREE.Quaternion();
  const rollRotation = new THREE.Quaternion();
  const screenNormal = new THREE.Vector3(0, 0, 1);
  const rollRing = options.orientationGizmo?.querySelector<HTMLElement>("[role=slider]");
  const projected = new THREE.Vector3();
  const cameraOffset = new THREE.Vector3();
  let viewRoll = 0;

  function updateOrientationGizmo() {
    viewRotation.copy(camera.quaternion).multiply(rollRotation).invert();
    for (const { element, direction, button } of markers) {
      projected.copy(direction).applyQuaternion(viewRotation);
      const x = projected.x * 32;
      const y = projected.y * -32;
      element.style.setProperty("--axis-x", `${x.toFixed(2)}px`);
      element.style.setProperty("--axis-y", `${y.toFixed(2)}px`);
      element.style.setProperty("--axis-length", `${Math.hypot(x, y).toFixed(2)}px`);
      element.style.setProperty("--axis-angle", `${Math.atan2(y, x).toFixed(4)}rad`);
      element.style.setProperty("--axis-layer", `${Math.round((projected.z + 1) * 4) + 1}`);
      element.toggleAttribute("data-rear", projected.z < -0.04);
      const facing = String(projected.z > 0.99999);
      if (button?.getAttribute("aria-pressed") !== facing) button?.setAttribute("aria-pressed", facing);
    }
  }

  function setViewRoll(angle: number) {
    viewRoll = THREE.MathUtils.euclideanModulo(angle, 2 * Math.PI);
    rollRotation.setFromAxisAngle(screenNormal, viewRoll);
    rollRing?.style.setProperty("--view-roll", `${viewRoll}rad`);
    const degrees = Math.round(THREE.MathUtils.radToDeg(viewRoll)) % 360;
    rollRing?.setAttribute("aria-valuenow", String(degrees));
    rollRing?.setAttribute("aria-valuetext", `${degrees} degrees clockwise`);
    updateOrientationGizmo();
  }

  controls.addEventListener("change", updateOrientationGizmo);
  updateOrientationGizmo();

  const textureLoader = new THREE.TextureLoader();
  let framedRadius: number | null = null;
  const halfSize = new THREE.Vector3();
  function fitDistance(radius: number, direction = homeDirection, aspect = camera.aspect) {
    return options.fitToShape
      ? fitDistanceForBox(halfSize, direction, camera.fov, aspect)
      : fitDistanceForSphere(radius, camera.fov, aspect);
  }
  let exterior: THREE.Object3D | null = null;
  let dots: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  let plotting = false;

  function clearPoints() {
    if (!dots) return;
    scene.remove(dots);
    dots.geometry.dispose();
    dots.material.dispose();
    dots = null;
  }

  function setPointCloud(enabled: boolean) {
    plotting = enabled;
    if (!exterior) return;
    if (enabled && !dots) {
      // Sample the current model in the same centered coordinate system as the camera.
      exterior.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = [];
      let total = 0;
      exterior.traverse(node => {
        if (node instanceof THREE.Mesh && node.geometry.attributes.position) {
          meshes.push(node);
          total += node.geometry.attributes.position.count;
        }
      });
      const stride = Math.max(1, Math.ceil(total / 28000));
      const points: number[] = [];
      const v = new THREE.Vector3();
      for (const mesh of meshes) {
        const position = mesh.geometry.attributes.position;
        for (let i = 0; i < position.count; i += stride) {
          v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          points.push(v.x, v.y, v.z);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      const material = new THREE.ShaderMaterial({
        uniforms: {
          size: { value: 1.95 * renderer.getPixelRatio() },
          radius: { value: framedRadius ?? 1 },
        },
        vertexShader: `
          uniform float size, radius;
          varying float depth;
          void main() {
            vec4 pos = modelViewMatrix * vec4(position, 1.);
            depth = smoothstep(-.32, .32, (pos.z - modelViewMatrix[3].z) / radius);
            gl_PointSize = size * mix(.82, 1.18, depth);
            gl_Position = projectionMatrix * pos;
          }`,
        fragmentShader: `
          varying float depth;
          void main() {
            if (length(gl_PointCoord - .5) > .5) discard;
            gl_FragColor = vec4(mix(vec3(.11,.55,.62), vec3(.005,.04,.11), depth), .86);
            #include <colorspace_fragment>
          }`,
        transparent: true,
      });
      dots = new THREE.Points(geometry, material);
      scene.add(dots);
    }
    exterior.visible = !enabled;
    if (dots) dots.visible = enabled;
  }
  let skeleton: THREE.Object3D | null = null;
  let disposed = false;
  let loadGeneration = 0;
  let activeVariantTexture: THREE.Texture | null = null;

  function resize() {
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    renderer.setSize(width, height, false);
    const previousAspect = camera.aspect;
    camera.aspect = width / height;
    if (framedRadius !== null) {
      const distance = fitDistance(framedRadius);
      const direction = camera.position.clone().sub(controls.target).normalize();
      const scale = fitDistance(framedRadius, direction) / fitDistance(framedRadius, direction, previousAspect);
      homePosition.setLength(distance);
      camera.position.sub(controls.target).multiplyScalar(scale).add(controls.target);
      controls.maxDistance = distance * 4;
      camera.far = Math.max(distance + framedRadius * 20, 100);
    }
    camera.updateProjectionMatrix();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  function render() {
    controls.update();
    // OrbitControls rebuilds an upright camera. Apply roll only to the rendered orientation.
    displayCamera.copy(camera, false).quaternion.multiply(rollRotation);
    renderer.render(scene, displayCamera);
  }

  const visibility = new IntersectionObserver(([entry]) => {
    if (!disposed) renderer.setAnimationLoop(entry.isIntersecting ? render : null);
  });
  visibility.observe(canvas);

  async function loadScene(url: string, expectedSha256?: string): Promise<THREE.Object3D> {
    const generation = ++loadGeneration;
    const dracoLoader = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG);
    const ktx2Loader = new KTX2Loader().detectSupport(renderer);
    try {
      const loader = new GLTFLoader()
        .setDRACOLoader(dracoLoader)
        .setKTX2Loader(ktx2Loader)
        .setMeshoptDecoder(MeshoptDecoder);
      const gltf = expectedSha256
        ? await loader.parseAsync(await fetchReviewedModel(url, expectedSha256), "")
        : await loader.loadAsync(url);
      if (disposed || generation !== loadGeneration) {
        disposeObject(gltf.scene);
        throw new Error("Stale model load ignored");
      }
      return gltf.scene;
    } finally {
      dracoLoader.dispose();
      if (ktx2Loader.transcoderPending) ktx2Loader.dispose();
    }
  }

  function frameObject(object: THREE.Object3D, preserveView = false) {
    const direction = camera.position.clone().sub(controls.target);
    const previousFit = preserveView && framedRadius !== null ? fitDistance(framedRadius, direction) : null;
    const bounds = new THREE.Box3().setFromObject(object);
    const center = bounds.getCenter(new THREE.Vector3());
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    object.position.sub(center);
    framedRadius = sphere.radius;

    bounds.getSize(halfSize).multiplyScalar(0.5);
    const distance = fitDistance(sphere.radius);
    homePosition.copy(homeDirection).setLength(distance);
    if (previousFit !== null) {
      // The two source files can use different units. Scale pan and zoom together.
      const scale = fitDistance(sphere.radius, direction) / previousFit;
      camera.position.multiplyScalar(scale);
      controls.target.multiplyScalar(scale);
    } else {
      camera.position.copy(homePosition);
      controls.target.set(0, 0, 0);
    }
    camera.near = Math.max(sphere.radius / 100, 0.01);
    camera.far = Math.max(distance + sphere.radius * 20, 100);
    camera.updateProjectionMatrix();
    controls.minDistance = Math.max(sphere.radius * 0.4, 0.1);
    controls.maxDistance = distance * 4;
    controls.update();
  }

  return {
    async loadExterior(url, view) {
      const nextExterior = await loadScene(url, view?.expectedSha256);
      const keepAngle = exterior !== null && camera.position.distanceTo(homePosition) > homePosition.length() * 0.0001;
      if (view?.initialDirection) homeDirection.fromArray(view.initialDirection);
      if (view?.rotation) nextExterior.quaternion.fromArray(view.rotation).normalize();
      if (view?.exposure !== undefined) renderer.toneMappingExposure = view.exposure;
      if (exterior) {
        scene.remove(exterior);
        disposeObject(exterior);
      }
      exterior = nextExterior;
      scene.add(exterior);

      frameObject(exterior, keepAngle);
      clearPoints();
      setPointCloud(plotting);
    },
    setPointCloud,
    orbitBy(horizontal, vertical) {
      pauseAutoRotation();
      if (horizontal) controls.rotateLeft(horizontal);
      if (vertical) controls.rotateUp(vertical);
    },
    rollBy(angle) {
      pauseAutoRotation();
      setViewRoll(viewRoll + angle);
    },
    snapView(axis, toggleOpposite = true) {
      pauseAutoRotation();
      const direction = viewDirections[axis];
      cameraOffset.subVectors(camera.position, controls.target);
      const previousDistance = cameraOffset.length();
      const facingAxis = cameraOffset.dot(direction) / previousDistance > 0.99999;
      const distance = options.fitToShape && framedRadius !== null ? fitDistance(framedRadius, direction) : previousDistance;
      camera.position.copy(controls.target).addScaledVector(direction, toggleOpposite && facingAxis ? -distance : distance);
      controls.update();
    },
    setAutoRotate(enabled) {
      controls.autoRotate = enabled;
      options.onAutoRotateChange(enabled);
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
      setViewRoll(0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      loadGeneration += 1;
      clearPoints();
      resizeObserver.disconnect();
      visibility.disconnect();
      renderer.setAnimationLoop(null);
      controls.removeEventListener("start", pauseAutoRotation);
      controls.removeEventListener("change", updateOrientationGizmo);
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
