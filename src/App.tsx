import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createTextureLibrary, TextureLibrary } from './sim/textures';
import {
  BUS_STRIP_AD_FILES,
  POSTER_AD_FILES,
  TAXI_ROOF_AD_FILES,
  buildBusShelterMesh,
  buildMetroPosterFrame,
  buildSharedVehicleGeometries,
  buildTrafficVehicleMesh,
  createTrafficTailHaloMat,
  setAdSignsNightFactor,
} from './sim/trafficSystem';

type ViewPresetId = 'all' | 'taxi' | 'bus' | 'shelter' | 'metro';

interface CameraPreset {
  id: ViewPresetId;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'all',
    label: 'All (White Room)',
    pos: [1.8, 5.2, 19.6],
    target: [1.8, 1.45, 0.2],
  },
  {
    id: 'taxi',
    label: 'Taxi + Roof Sign',
    pos: [-4.6, 1.95, 6.2],
    target: [-7.2, 1.05, 2.2],
  },
  {
    id: 'bus',
    label: 'Bus + Side Banner',
    pos: [-2.95, 2.55, 5.78],
    target: [-0.4, 1.55, -2.4],
  },
  {
    id: 'shelter',
    label: 'Bus Shelter + Poster',
    pos: [9.8, 2.05, 4.3],
    target: [7.1, 1.45, -0.5],
  },
  {
    id: 'metro',
    label: 'Metro Poster Frame',
    pos: [10.1, 1.55, 6.6],
    target: [11.4, 1.4, 2.4],
  },
];

function detectSoftwareWebGL(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activeView, setActiveView] = useState<ViewPresetId>('all');
  const [isNight, setIsNight] = useState(false);
  const [sponsorTick, setSponsorTick] = useState(0);
  const [dockOpen, setDockOpen] = useState(true);
  const [perfStats, setPerfStats] = useState<{ frameMs: number; calls: number; tris: number }>({
    frameMs: 0,
    calls: 0,
    tris: 0,
  });

  const sceneActionsRef = useRef<{
    setPreset: (preset: CameraPreset) => void;
    setNightMode: (night: boolean) => void;
    rebuildSubjects: (tick: number) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const dayBgColor = new THREE.Color('#f3f4f6');
    const nightBgColor = new THREE.Color('#0c1118');
    scene.background = dayBgColor.clone();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnvTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = roomEnvTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / container.clientHeight,
      0.1,
      150
    );
    camera.position.set(...CAMERA_PRESETS[0].pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.2;
    controls.maxDistance = 38;
    controls.target.set(...CAMERA_PRESETS[0].target);
    controls.update();

    // =========================================================================
    // BLANK WHITE ROOM (White floor, white enclosing walls, plain neutral studio light)
    // =========================================================================
    const roomGroup = new THREE.Group();
    const whiteFloorMat = new THREE.MeshStandardMaterial({
      color: '#f7f8fa',
      roughness: 0.9,
      metalness: 0.0,
    });
    const whiteWallMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.FrontSide,
    });

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(54, 42), whiteFloorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    roomGroup.add(floor);

    const wallBack = new THREE.Mesh(new THREE.PlaneGeometry(54, 18), whiteWallMat);
    wallBack.position.set(0, 9, -18);
    roomGroup.add(wallBack);

    const wallFront = new THREE.Mesh(new THREE.PlaneGeometry(54, 18), whiteWallMat);
    wallFront.position.set(0, 9, 24);
    wallFront.rotation.y = Math.PI;
    roomGroup.add(wallFront);

    const wallLeft = new THREE.Mesh(new THREE.PlaneGeometry(42, 18), whiteWallMat);
    wallLeft.position.set(-25, 9, 3);
    wallLeft.rotation.y = Math.PI * 0.5;
    roomGroup.add(wallLeft);

    const wallRight = new THREE.Mesh(new THREE.PlaneGeometry(42, 18), whiteWallMat);
    wallRight.position.set(27, 9, 3);
    wallRight.rotation.y = -Math.PI * 0.5;
    roomGroup.add(wallRight);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(54, 42), whiteWallMat);
    ceiling.position.set(0, 18, 3);
    ceiling.rotation.x = Math.PI * 0.5;
    roomGroup.add(ceiling);
    scene.add(roomGroup);

    // Plain neutral white-room studio lighting rig
    const hemiLight = new THREE.HemisphereLight('#ffffff', '#dce1e8', 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fffdf9', 1.45);
    keyLight.position.set(10, 16, 12);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 48;
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 14;
      keyLight.shadow.camera.bottom = -14;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#f0f5ff', 0.65);
    fillLight.position.set(-14, 10, 8);
    scene.add(fillLight);

    // =========================================================================
    // SUBJECTS FROM src/sim/trafficSystem.ts & src/sim/textures.ts
    // =========================================================================
    const textures: TextureLibrary = createTextureLibrary(renderer);
    const sharedGeo = buildSharedVehicleGeometries();
    const tailHaloMat = createTrafficTailHaloMat();

    const subjectsRoot = new THREE.Group();
    scene.add(subjectsRoot);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const addContactShadow = (x: number, z: number, rotY: number, w: number, l: number) => {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, l), shadowMat);
      plane.rotation.order = 'YXZ';
      plane.rotation.set(-Math.PI * 0.5, rotY, 0);
      plane.position.set(x, 0.006, z);
      subjectsRoot.add(plane);
    };

    let activeTaxi: ReturnType<typeof buildTrafficVehicleMesh> | null = null;
    let activeBus: ReturnType<typeof buildTrafficVehicleMesh> | null = null;
    let activeShelter: ReturnType<typeof buildBusShelterMesh> | null = null;
    let activeMetro: ReturnType<typeof buildMetroPosterFrame> | null = null;

    let targetNight = 0;
    let currentNight = 0;

    const applyLightingState = (nf: number) => {
      scene.background = dayBgColor.clone().lerp(nightBgColor, nf);
      whiteFloorMat.color.set('#f7f8fa').lerp(new THREE.Color('#141922'), nf);
      whiteWallMat.color.set('#ffffff').lerp(new THREE.Color('#0f141c'), nf);
      hemiLight.intensity = THREE.MathUtils.lerp(1.15, 0.22, nf);
      keyLight.intensity = THREE.MathUtils.lerp(1.45, 0.28, nf);
      fillLight.intensity = THREE.MathUtils.lerp(0.65, 0.14, nf);
      scene.environmentIntensity = THREE.MathUtils.lerp(0.85, 0.25, nf);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(1.04, 1.12, nf);

      setAdSignsNightFactor(nf);

      if (activeTaxi) {
        activeTaxi.headMat.emissiveIntensity = THREE.MathUtils.lerp(0.45, 2.2, nf);
        activeTaxi.brakeMat.emissiveIntensity = THREE.MathUtils.lerp(0.35, 1.8, nf);
        if (activeTaxi.taxiTrimMat) {
          activeTaxi.taxiTrimMat.emissiveIntensity = THREE.MathUtils.lerp(0.45, 1.45, nf);
        }
      }
      if (activeBus) {
        activeBus.headMat.emissiveIntensity = THREE.MathUtils.lerp(0.45, 2.2, nf);
        activeBus.brakeMat.emissiveIntensity = THREE.MathUtils.lerp(0.35, 1.8, nf);
      }
      if (activeShelter) {
        activeShelter.roofLightMat.emissiveIntensity = THREE.MathUtils.lerp(0.4, 1.75, nf);
        activeShelter.stopSignMat.emissiveIntensity = THREE.MathUtils.lerp(0.35, 1.15, nf);
      }
      if (activeMetro) {
        activeMetro.lightStripMat.emissiveIntensity = THREE.MathUtils.lerp(0.4, 1.65, nf);
      }
    };

    const buildSubjects = (tick: number) => {
      while (subjectsRoot.children.length > 0) {
        subjectsRoot.remove(subjectsRoot.children[0]);
      }

      // 1. One Taxi (left) — wide billboard rotated per sponsor tick
      const taxi = buildTrafficVehicleMesh(
        'taxi',
        '#d4a11c',
        '',
        sharedGeo,
        textures,
        tailHaloMat,
        false,
        tick
      );
      taxi.group.position.set(-7.2, 0.01, 2.2);
      taxi.group.rotation.y = 0.45;
      taxi.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !isSoftwareGl) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      subjectsRoot.add(taxi.group);
      addContactShadow(-7.2, 2.2, 0.45, 2.7, 5.4);
      activeTaxi = taxi;

      // 2. One Bus (center) — 4:1 side strip rotated per sponsor tick, destination board keeps route job
      const bus = buildTrafficVehicleMesh(
        'bus',
        '#22568a',
        'М1 ЦЕНТР',
        sharedGeo,
        textures,
        tailHaloMat,
        false,
        tick
      );
      bus.group.position.set(-0.4, 0.01, -2.4);
      bus.group.rotation.y = 0.68;
      bus.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !isSoftwareGl) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      subjectsRoot.add(bus.group);
      addContactShadow(-0.4, -2.4, 0.68, 3.6, 11.4);
      activeBus = bus;

      // 3. One Bus Shelter (right-center) — vertical poster rotated per sponsor tick
      const shelter = buildBusShelterMesh(
        {
          cyrillic: 'ПЛОЩАДЬ КРОНСКА',
          routes: 'М1 · 12 · 47',
          name: 'KRONSK SQUARE',
        },
        tick,
        false
      );
      shelter.group.position.set(6.4, 0, -0.6);
      shelter.group.rotation.y = -0.52;
      shelter.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !isSoftwareGl) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      subjectsRoot.add(shelter.group);
      addContactShadow(6.4, -0.6, -0.52, 6.4, 3.0);
      activeShelter = shelter;

      // 4. One Metro Poster Frame (far-right) — offset sponsor index so shelter & metro show distinct posters
      const metro = buildMetroPosterFrame(tick + 1);
      metro.group.position.set(11.4, 0, 2.4);
      metro.group.rotation.y = -0.3;
      metro.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !isSoftwareGl) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      subjectsRoot.add(metro.group);
      addContactShadow(11.4, 2.4, -0.3, 2.0, 1.2);
      activeMetro = metro;

      applyLightingState(currentNight);
    };

    buildSubjects(0);

    // =========================================================================
    // CAMERA TRANSITION + ON-DEMAND / SOFTWARE-WEBGL RENDER SCHEDULER
    // =========================================================================
    const desiredCamPos = new THREE.Vector3(...CAMERA_PRESETS[0].pos);
    const desiredTarget = new THREE.Vector3(...CAMERA_PRESETS[0].target);
    let cameraTransitioning = false;
    let lastTime = performance.now();
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let statsTimer = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let needsMoreFrames = false;

        if (cameraTransitioning) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, 6.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, 6.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, 6.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.x, 6.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.y, 6.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.z, 6.5, dt);
          if (
            camera.position.distanceTo(desiredCamPos) < 0.02 &&
            controls.target.distanceTo(desiredTarget) < 0.02
          ) {
            camera.position.copy(desiredCamPos);
            controls.target.copy(desiredTarget);
            cameraTransitioning = false;
          } else {
            needsMoreFrames = true;
          }
        }

        if (Math.abs(currentNight - targetNight) > 0.003) {
          currentNight = THREE.MathUtils.damp(currentNight, targetNight, 6.0, dt);
          applyLightingState(currentNight);
          needsMoreFrames = true;
        } else if (currentNight !== targetNight) {
          currentNight = targetNight;
          applyLightingState(currentNight);
        }

        const ctrlChanged = controls.update();
        if (ctrlChanged && controls.enableDamping) {
          needsMoreFrames = true;
        }

        const t0 = performance.now();
        renderer.render(scene, camera);
        const frameMs = performance.now() - t0;

        statsTimer += dt;
        if (statsTimer > 0.25 || !needsMoreFrames) {
          statsTimer = 0;
          setPerfStats({
            frameMs: Number(frameMs.toFixed(2)),
            calls: renderer.info.render.calls,
            tris: renderer.info.render.triangles,
          });
        }

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    // Re-render when async webp textures finish loading
    const prevOnLoad = THREE.DefaultLoadingManager.onLoad;
    THREE.DefaultLoadingManager.onLoad = () => {
      prevOnLoad?.();
      requestRender();
    };

    const onControlStart = () => {
      cameraTransitioning = false;
      requestRender();
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    sceneActionsRef.current = {
      setPreset: (preset: CameraPreset) => {
        desiredCamPos.set(...preset.pos);
        desiredTarget.set(...preset.target);
        cameraTransitioning = true;
        requestRender();
      },
      setNightMode: (night: boolean) => {
        targetNight = night ? 1 : 0;
        requestRender();
      },
      rebuildSubjects: (tick: number) => {
        buildSubjects(tick);
        requestRender();
      },
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      roomEnvTex.dispose();
      textures.dispose();
      tailHaloMat.dispose();
      shadowMat.dispose();
      whiteFloorMat.dispose();
      whiteWallMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      THREE.DefaultLoadingManager.onLoad = prevOnLoad;
    };
  }, []);

  const handleSelectPreset = (preset: CameraPreset) => {
    setActiveView(preset.id);
    sceneActionsRef.current?.setPreset(preset);
  };

  const handleToggleNight = () => {
    const next = !isNight;
    setIsNight(next);
    sceneActionsRef.current?.setNightMode(next);
  };

  const handleRotateSponsors = () => {
    const next = sponsorTick + 1;
    setSponsorTick(next);
    sceneActionsRef.current?.rebuildSubjects(next);
  };

  const currentTaxiAd = TAXI_ROOF_AD_FILES[sponsorTick % TAXI_ROOF_AD_FILES.length];
  const currentBusAd = BUS_STRIP_AD_FILES[sponsorTick % BUS_STRIP_AD_FILES.length];
  const currentShelterAd = POSTER_AD_FILES[sponsorTick % POSTER_AD_FILES.length];
  const currentMetroAd = POSTER_AD_FILES[(sponsorTick + 1) % POSTER_AD_FILES.length];

  return (
    <div className="relative w-screen h-screen overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal top-left title badge */}
      <div
        className={`pointer-events-none absolute top-4 left-4 px-3 py-2 rounded-lg border text-xs tracking-wide transition-colors ${
          isNight
            ? 'bg-slate-950/85 border-slate-700 text-slate-200'
            : 'bg-white/90 border-slate-300 text-slate-800'
        }`}
      >
        <div className="font-semibold uppercase tracking-wider text-[11px]">
          Car Lab — White Room Sign Rig
        </div>
        <div className="font-mono text-[10px] opacity-75 mt-0.5">
          {perfStats.frameMs} ms/frame · {perfStats.calls} draw calls ·{' '}
          {(perfStats.tris / 1000).toFixed(1)}k tris
        </div>
      </div>

      {/* Collapsible bottom dock */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center z-20 max-w-[95vw]">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className={`px-3 py-1 rounded-t-lg border border-b-0 text-[11px] font-medium cursor-pointer transition-colors ${
            isNight
              ? 'bg-slate-900/90 border-slate-700 text-slate-200 hover:bg-slate-800'
              : 'bg-white/95 border-slate-300 text-slate-800 hover:bg-slate-100'
          }`}
        >
          {dockOpen ? '▾ Hide Controls' : '▴ Show Controls'}
        </button>

        {dockOpen && (
          <div
            className={`px-3 py-2.5 rounded-xl border shadow-lg flex flex-wrap items-center justify-center gap-2 transition-colors ${
              isNight
                ? 'bg-slate-950/92 border-slate-700 text-slate-100'
                : 'bg-white/95 border-slate-300 text-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1">
              {CAMERA_PRESETS.map((preset) => {
                const active = activeView === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-slate-900 text-white'
                        : isNight
                        ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className={`h-5 w-px ${isNight ? 'bg-slate-700' : 'bg-slate-300'}`} />

            <button
              type="button"
              onClick={handleRotateSponsors}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                isNight
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
              }`}
            >
              Rotate Sponsors #{sponsorTick + 1}
            </button>

            <button
              type="button"
              onClick={handleToggleNight}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                isNight
                  ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                  : 'bg-slate-800 text-white hover:bg-slate-700'
              }`}
            >
              {isNight ? 'Night Glow: ON' : 'Daylight (White Room)'}
            </button>

            <div className="w-full text-center font-mono text-[10px] opacity-75 pt-0.5">
              Taxi: {currentTaxiAd} · Bus: {currentBusAd} · Shelter: {currentShelterAd} · Metro:{' '}
              {currentMetroAd}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
