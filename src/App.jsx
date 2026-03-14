import './index.css';
import React, { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Pro Billiard Sandbox - Stable Physics & Uncrashable
 * Features:
 * - CRASH FIXED: WebGL Buffer increased to 9,000 floats with safety clamps.
 * - FIXED: Pocket Jaws physics (balls sink flawlessly instead of bouncing at the hole).
 * - Impact Ghost Rings to visually explain where the bounce occurs.
 * - 100% Accurate Sub-Stepping Physics.
 * - Dynamic 3D Stick Animations & Orbit Camera.
 */

const BALL_RADIUS = 12;
const TABLE_WIDTH = 400;
const TABLE_HEIGHT = 700;
const FRICTION = 0.985;
const RAIL_WIDTH = 25;
const POCKET_RADIUS = 25;

const MIN_X = RAIL_WIDTH + BALL_RADIUS;
const MAX_X = TABLE_WIDTH - RAIL_WIDTH - BALL_RADIUS;
const MIN_Y = RAIL_WIDTH + BALL_RADIUS;
const MAX_Y = TABLE_HEIGHT - RAIL_WIDTH - BALL_RADIUS;

// Exact center coordinates of all 6 pockets
const POCKETS = [
  [RAIL_WIDTH, RAIL_WIDTH], [TABLE_WIDTH-RAIL_WIDTH, RAIL_WIDTH],
  [RAIL_WIDTH, TABLE_HEIGHT/2], [TABLE_WIDTH-RAIL_WIDTH, TABLE_HEIGHT/2],
  [RAIL_WIDTH, TABLE_HEIGHT-RAIL_WIDTH], [TABLE_WIDTH-RAIL_WIDTH, TABLE_HEIGHT-RAIL_WIDTH]
];

const App = () => {
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 3500);
    return () => clearTimeout(timer);
  }, []);
  const canvas2DRef = useRef(null);
  const canvas3DRef = useRef(null);
  
  const [viewMode, setViewMode] = useState('2d'); 
  const [controlTab, setControlTab] = useState('aim');
  const [threeLoaded, setThreeLoaded] = useState(false);
  const [power, setPower] = useState(40);
  const [spinVertical, setSpinVertical] = useState(0);
  const [spinSide, setSpinSide] = useState(0);
  const [status, setStatus] = useState('Crash fixed! WebGL buffers expanded. The simulation is safe.');
  const [aimAngleUI, setAimAngleUI] = useState(-Math.PI / 2);
  const [showProGuide, setShowProGuide] = useState(true);

  const physics = useRef({
    cue: { x: 200, y: 500, vx: 0, vy: 0 },
    target: { x: 120, y: 150, vx: 0, vy: 0 },
    aimAngle: -Math.PI / 2,
    isSimulating: false,
    draggingBall: null,
    orbitX: 0,
    orbitY: 0,
    cameraZoom: 180
  });

  const threeScene = useRef({});
  const pointersRef = useRef(new Map()); 
  const joystickRef = useRef(null);
  const [isDraggingJoystick, setIsDraggingJoystick] = useState(false);

  // --- 1. LOAD THREE.JS ---
  useEffect(() => {
    if (document.getElementById('three-js-script')) {
      if (window.THREE) setThreeLoaded(true);
      return;
    }
    const script = document.createElement('script');
    script.id = 'three-js-script';
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
    script.onload = () => setThreeLoaded(true);
    document.head.appendChild(script);
  }, []);

  // --- 2. INITIALIZE THREE.JS SCENE ---
  useEffect(() => {
    if (!threeLoaded || !canvas3DRef.current || threeScene.current.renderer) return;
    
    const THREE = window.THREE;
    const canvas = canvas3DRef.current;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(TABLE_WIDTH, TABLE_HEIGHT, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a10); 

    scene.add(new THREE.AmbientLight(0xffffff, 0.4));
    const spotLight = new THREE.SpotLight(0xffffff, 1.2);
    spotLight.position.set(TABLE_WIDTH/2, 400, TABLE_HEIGHT/2);
    spotLight.angle = Math.PI / 3;
    spotLight.penumbra = 0.5;
    spotLight.castShadow = true;
    spotLight.shadow.mapSize.width = 1024;
    spotLight.shadow.mapSize.height = 1024;
    scene.add(spotLight);

    const tableGroup = new THREE.Group();
    
    const floorGeo = new THREE.PlaneGeometry(2000, 2000);
    const floorMat = new THREE.MeshPhongMaterial({ color: 0x050508, depthWrite: false });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -100;
    floor.receiveShadow = true;
    scene.add(floor);

    const bedGeo = new THREE.BoxGeometry(TABLE_WIDTH, 5, TABLE_HEIGHT);
    const bedMat = new THREE.MeshPhongMaterial({ color: 0x1b5e20 }); 
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.position.set(TABLE_WIDTH/2, -2.5, TABLE_HEIGHT/2); 
    bed.receiveShadow = true;
    tableGroup.add(bed);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3e2011, roughness: 0.7 }); 
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x144517, roughness: 0.9 }); 
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x2a140a, roughness: 0.8 });
    
    const buildRail = (w, h, d, x, y, z) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
      rail.position.set(x, y, z);
      rail.castShadow = true; rail.receiveShadow = true;
      tableGroup.add(rail);
      const isHoriz = w > d;
      const cw = isHoriz ? w - 40 : 10;
      const cd = isHoriz ? 10 : d - 40;
      const cx = x + (isHoriz ? 0 : (x < TABLE_WIDTH/2 ? 10 : -10));
      const cz = z + (isHoriz ? (z < TABLE_HEIGHT/2 ? 10 : -10) : 0);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(cw, h-2, cd), cushionMat);
      cushion.position.set(cx, y-1, cz);
      tableGroup.add(cushion);
    };

    buildRail(TABLE_WIDTH, 14, RAIL_WIDTH, TABLE_WIDTH/2, 7, RAIL_WIDTH/2);
    buildRail(TABLE_WIDTH, 14, RAIL_WIDTH, TABLE_WIDTH/2, 7, TABLE_HEIGHT - RAIL_WIDTH/2);
    buildRail(RAIL_WIDTH, 14, TABLE_HEIGHT, RAIL_WIDTH/2, 7, TABLE_HEIGHT/2);
    buildRail(RAIL_WIDTH, 14, TABLE_HEIGHT, TABLE_WIDTH - RAIL_WIDTH/2, 7, TABLE_HEIGHT/2);

    const buildSkirt = (w, h, d, x, y, z) => {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), skirtMat);
      skirt.position.set(x, y, z);
      skirt.castShadow = true; skirt.receiveShadow = true;
      tableGroup.add(skirt);
    };
    buildSkirt(TABLE_WIDTH, 18, RAIL_WIDTH - 5, TABLE_WIDTH/2, -11, RAIL_WIDTH/2);
    buildSkirt(TABLE_WIDTH, 18, RAIL_WIDTH - 5, TABLE_WIDTH/2, -11, TABLE_HEIGHT - RAIL_WIDTH/2);
    buildSkirt(RAIL_WIDTH - 5, 18, TABLE_HEIGHT, RAIL_WIDTH/2, -11, TABLE_HEIGHT/2);
    buildSkirt(RAIL_WIDTH - 5, 18, TABLE_HEIGHT, TABLE_WIDTH - RAIL_WIDTH/2, -11, TABLE_HEIGHT/2);

    const pocketGeo = new THREE.CylinderGeometry(20, 20, 20, 32);
    const pocketMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    POCKETS.forEach(p => {
      const pocket = new THREE.Mesh(pocketGeo, pocketMat);
      pocket.position.set(p[0], -9.9, p[1]); 
      tableGroup.add(pocket);
      
      const trimGeo = new THREE.TorusGeometry(20, 1.5, 8, 24, Math.PI);
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.9, roughness: 0.1 });
      const trim = new THREE.Mesh(trimGeo, trimMat);
      trim.rotation.x = -Math.PI/2;
      trim.rotation.z = Math.atan2(TABLE_HEIGHT/2 - p[1], TABLE_WIDTH/2 - p[0]);
      trim.position.set(p[0], 0.2, p[1]); 
      tableGroup.add(trim);
    });

    const legGeo = new THREE.CylinderGeometry(15, 12, 100, 16);
    const legPositions = [[50, 50], [TABLE_WIDTH-50, 50], [50, TABLE_HEIGHT-50], [TABLE_WIDTH-50, TABLE_HEIGHT-50]];
    legPositions.forEach(p => {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(p[0], -55, p[1]); leg.castShadow = true; tableGroup.add(leg);
    });
    scene.add(tableGroup);

    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 32, 32);
    const cueMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.1 });
    const cueMesh = new THREE.Mesh(ballGeo, cueMat);
    cueMesh.castShadow = true; cueMesh.receiveShadow = true;
    scene.add(cueMesh);

    const targetMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1, metalness: 0.1 });
    const targetMesh = new THREE.Mesh(ballGeo, targetMat);
    targetMesh.castShadow = true; targetMesh.receiveShadow = true;
    const spotGeo = new THREE.CircleGeometry(BALL_RADIUS * 0.45, 16);
    const spotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const spot = new THREE.Mesh(spotGeo, spotMat);
    spot.position.set(0, BALL_RADIUS - 0.2, 0); spot.rotation.x = -Math.PI/2;
    targetMesh.add(spot);
    scene.add(targetMesh);

    // CRASH FIX: Massive memory allocation to prevent WebGL overflow on complex bounce shots.
    const createLine = (color, opacity) => {
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, linewidth: 2 });
      const geo = new THREE.BufferGeometry();
      // 3000 vertices * 3 coordinates (x,y,z) = 9000 floats
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9000), 3));
      return new THREE.Line(geo, mat);
    };

    const aimLine = createLine(0xffffff, 0.6); 
    const targetPathLine = createLine(0xfacc15, 0.9); 
    const deflectPathLine = createLine(0x06b6d4, 0.9); 
    scene.add(aimLine); scene.add(targetPathLine); scene.add(deflectPathLine);

    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.2, wireframe: true });
    const ghostMesh = new THREE.Mesh(ballGeo, ghostMat);
    scene.add(ghostMesh);

    const proGhostMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.6, wireframe: true });
    const proGhostMesh = new THREE.Mesh(ballGeo, proGhostMat);
    scene.add(proGhostMesh);
    const proLine = createLine(0x10b981, 0.8);
    scene.add(proLine);

    const bounceRings = [];
    const ringGeo = new THREE.TorusGeometry(BALL_RADIUS, 1.2, 8, 32);
    for(let i=0; i<15; i++) {
       const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
       const ring = new THREE.Mesh(ringGeo, ringMat);
       ring.rotation.x = -Math.PI / 2;
       ring.position.y = 0.5; 
       ring.visible = false;
       scene.add(ring);
       bounceRings.push(ring);
    }

    const contactGeo = new THREE.SphereGeometry(1.5, 8, 8);
    const contactMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const contactMesh = new THREE.Mesh(contactGeo, contactMat);
    scene.add(contactMesh);

    const spinHitGeo = new THREE.SphereGeometry(1.8, 8, 8);
    const spinHitMat = new THREE.MeshBasicMaterial({ color: 0xef4444 }); 
    const spinHitMesh = new THREE.Mesh(spinHitGeo, spinHitMat);
    scene.add(spinHitMesh);

    const stickGeo = new THREE.CylinderGeometry(0.8, 2.8, 300, 16);
    stickGeo.rotateX(Math.PI / 2); 
    stickGeo.translate(0, 0, -150); 
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xddb682, roughness: 0.6 });
    const stickMesh = new THREE.Mesh(stickGeo, stickMat);
    stickMesh.castShadow = true;
    scene.add(stickMesh);

    const camera = new THREE.PerspectiveCamera(45, TABLE_WIDTH/TABLE_HEIGHT, 1, 2000);

    threeScene.current = { 
      scene, camera, renderer, cueMesh, targetMesh, 
      aimLine, targetPathLine, deflectPathLine, 
      ghostMesh, contactMesh, spinHitMesh, stickMesh,
      proGhostMesh, proLine, bounceRings
    };
  }, [threeLoaded]);

  // --- 3. HIGH ACCURACY PHYSICS SUB-STEP ENGINE ---
  const simulatePath = useCallback((cueStart, targetStart, aimAngle, currentPower, spinV, spinS) => {
    let nc = { ...cueStart };
    let nt = { ...targetStart };
    const speed = (currentPower / 100) * 22;
    const defAngle = aimAngle - (spinS * 0.05);
    nc.vx = Math.cos(defAngle) * speed;
    nc.vy = Math.sin(defAngle) * speed;
    nt.vx = 0; nt.vy = 0;

    const pathC_pre = [{ x: nc.x, y: nc.y }];
    const pathC_post = [];
    const pathT = [];
    const bouncePoints = [];
    let hasCollided = false;
    let ghostPos = null;

    let cPocketed = false;
    let tPocketed = false;

    const SUBSTEPS = 8; 

    for (let i = 0; i < 600; i++) {
      let collidedThisFrame = false;
      let cBouncedThisFrame = false;
      let tBouncedThisFrame = false;

      for (let step = 0; step < SUBSTEPS; step++) {
        if (!cPocketed) { nc.x += nc.vx / SUBSTEPS; nc.y += nc.vy / SUBSTEPS; }
        if (!tPocketed) { nt.x += nt.vx / SUBSTEPS; nt.y += nt.vy / SUBSTEPS; }

        // CHECK POCKET JAWS INSTANTLY
        POCKETS.forEach(p => {
          if (!tPocketed && Math.hypot(nt.x - p[0], nt.y - p[1]) < 32) { tPocketed = true; nt.vx = 0; nt.vy = 0; nt.x = -100; }
          if (!cPocketed && Math.hypot(nc.x - p[0], nc.y - p[1]) < 32) { cPocketed = true; nc.vx = 0; nc.vy = 0; nc.x = -100; }
        });

        if (!cPocketed && !tPocketed) {
          const dist = Math.hypot(nt.x - nc.x, nt.y - nc.y);
          if (dist > 0 && dist < BALL_RADIUS * 2) {
            if (!hasCollided) {
              ghostPos = { x: nc.x, y: nc.y };
              hasCollided = true;
              pathC_pre.push({ x: nc.x, y: nc.y });
              pathT.push({ x: nt.x, y: nt.y });
            }
            
            const overlap = BALL_RADIUS * 2 - dist;
            const angle = Math.atan2(nt.y - nc.y, nt.x - nc.x);
            const sin = Math.sin(angle), cos = Math.cos(angle);
            
            nc.x -= (overlap / 2) * cos; nc.y -= (overlap / 2) * sin;
            nt.x += (overlap / 2) * cos; nt.y += (overlap / 2) * sin;

            const vx1 = nc.vx * cos + nc.vy * sin; const vy1 = nc.vy * cos - nc.vx * sin;
            const vx2 = nt.vx * cos + nt.vy * sin; const vy2 = nt.vy * cos - nt.vx * sin;

            const spinEffect = 0.3 * spinV; 
            nc.vx = (vx2 * spinEffect) * cos - vy1 * sin; nc.vy = vy1 * cos + (vx2 * spinEffect) * sin;
            nt.vx = vx1 * cos - vy2 * sin; nt.vy = vy2 * cos + vx1 * sin;
            
            collidedThisFrame = true;
          }
        }

        // POCKET JAW BOUNCE BYPASS FIX
        const bounceRails = (b, isCue) => {
          for (let p of POCKETS) {
            if (Math.hypot(b.x - p[0], b.y - p[1]) < 36) return false;
          }
          let bounced = false;
          const dampen = 0.7; 
          const spinModC = isCue ? spinS * 1.5 : 0; 
          if (b.x <= MIN_X + 0.05 && b.vx < 0) { b.x = MIN_X; b.vx *= -dampen; b.vy += spinModC; bounced = true; }
          else if (b.x >= MAX_X - 0.05 && b.vx > 0) { b.x = MAX_X; b.vx *= -dampen; b.vy -= spinModC; bounced = true; }
          if (b.y <= MIN_Y + 0.05 && b.vy < 0) { b.y = MIN_Y; b.vy *= -dampen; b.vx -= spinModC; bounced = true; }
          else if (b.y >= MAX_Y - 0.05 && b.vy > 0) { b.y = MAX_Y; b.vy *= -dampen; b.vx += spinModC; bounced = true; }
          return bounced;
        };

        if (!cPocketed && bounceRails(nc, true)) cBouncedThisFrame = true;
        if (!tPocketed && bounceRails(nt, false)) tBouncedThisFrame = true;
      }

      nc.vx *= FRICTION; nc.vy *= FRICTION;
      nt.vx *= FRICTION; nt.vy *= FRICTION;

      if (cBouncedThisFrame && !cPocketed) {
        if (bouncePoints.length === 0 || Math.hypot(bouncePoints[bouncePoints.length-1].x - nc.x, bouncePoints[bouncePoints.length-1].y - nc.y) > 2) {
          bouncePoints.push({ x: nc.x, y: nc.y, color: '#06b6d4' });
        }
      }
      if (tBouncedThisFrame && !tPocketed) {
        if (bouncePoints.length === 0 || Math.hypot(bouncePoints[bouncePoints.length-1].x - nt.x, bouncePoints[bouncePoints.length-1].y - nt.y) > 2) {
          bouncePoints.push({ x: nt.x, y: nt.y, color: '#facc15' });
        }
      }

      if (i % 6 === 0 || collidedThisFrame || cBouncedThisFrame || tBouncedThisFrame) {
        if (!cPocketed) {
          if (hasCollided) pathC_post.push({ x: nc.x, y: nc.y }); else pathC_pre.push({ x: nc.x, y: nc.y });
        }
        if (!tPocketed && hasCollided) pathT.push({ x: nt.x, y: nt.y });
      }

      if (Math.abs(nc.vx) < 0.05 && Math.abs(nc.vy) < 0.05 && Math.abs(nt.vx) < 0.05 && Math.abs(nt.vy) < 0.05) break;
      if (cPocketed && tPocketed) break;
    }
    
    return { pathC_pre, pathC_post, pathT, ghostPos, bouncePoints };
  }, []);

  // --- 4. REAL PHYSICS ENGINE (Execution) ---
  const updatePhysics = useCallback(() => {
    const state = physics.current;
    if (!state.isSimulating) return;

    let nc = state.cue; let nt = state.target;
    let cPocketed = false; let tPocketed = false;
    const SUBSTEPS = 8;

    for(let step = 0; step < SUBSTEPS; step++) {
      if (!cPocketed) { nc.x += nc.vx / SUBSTEPS; nc.y += nc.vy / SUBSTEPS; }
      if (!tPocketed) { nt.x += nt.vx / SUBSTEPS; nt.y += nt.vy / SUBSTEPS; }

      POCKETS.forEach(p => {
        if (!tPocketed && Math.hypot(nt.x - p[0], nt.y - p[1]) < 32) { tPocketed = true; setStatus("🎱 Potted! 8-Ball respawned."); nt.x = TABLE_WIDTH / 2; nt.y = TABLE_HEIGHT * 0.25; nt.vx = 0; nt.vy = 0; tPocketed = false; }
        if (!cPocketed && Math.hypot(nc.x - p[0], nc.y - p[1]) < 32) { cPocketed = true; setStatus("Scratch! Cue ball reset."); nc.x = TABLE_WIDTH/2; nc.y = TABLE_HEIGHT * 0.75; nc.vx = 0; nc.vy = 0; cPocketed = false; }
      });

      if (!cPocketed && !tPocketed) {
        const dist = Math.hypot(nt.x - nc.x, nt.y - nc.y);
        if (dist > 0 && dist < BALL_RADIUS * 2) {
          const overlap = BALL_RADIUS * 2 - dist;
          const angle = Math.atan2(nt.y - nc.y, nt.x - nc.x);
          const sin = Math.sin(angle), cos = Math.cos(angle);
          
          nc.x -= (overlap / 2) * cos; nc.y -= (overlap / 2) * sin;
          nt.x += (overlap / 2) * cos; nt.y += (overlap / 2) * sin;

          const vx1 = nc.vx * cos + nc.vy * sin; const vy1 = nc.vy * cos - nc.vx * sin;
          const vx2 = nt.vx * cos + nt.vy * sin; const vy2 = nt.vy * cos - nt.vx * sin;

          const spinEffect = 0.3 * spinVertical; 
          nc.vx = (vx2 * spinEffect) * cos - vy1 * sin; nc.vy = vy1 * cos + (vx2 * spinEffect) * sin;
          nt.vx = vx1 * cos - vy2 * sin; nt.vy = vy2 * cos + vx1 * sin;
        }
      }

      const bounceRails = (b, isCue) => {
        for (let p of POCKETS) {
          if (Math.hypot(b.x - p[0], b.y - p[1]) < 36) return; 
        }
        const dampen = 0.7; const spinMod = isCue ? spinSide * 1.5 : 0; 
        if (b.x < MIN_X && b.vx < 0) { b.x = MIN_X; b.vx *= -dampen; b.vy += spinMod; }
        else if (b.x > MAX_X && b.vx > 0) { b.x = MAX_X; b.vx *= -dampen; b.vy -= spinMod; }
        if (b.y < MIN_Y && b.vy < 0) { b.y = MIN_Y; b.vy *= -dampen; b.vx -= spinMod; }
        else if (b.y > MAX_Y && b.vy > 0) { b.y = MAX_Y; b.vy *= -dampen; b.vx += spinMod; }
      };
      
      if (!cPocketed) bounceRails(nc, true); 
      if (!tPocketed) bounceRails(nt, false);
    }

    nc.vx *= FRICTION; nc.vy *= FRICTION; nt.vx *= FRICTION; nt.vy *= FRICTION;

    if (Math.abs(nc.vx) < 0.05 && Math.abs(nc.vy) < 0.05 && Math.abs(nt.vx) < 0.05 && Math.abs(nt.vy) < 0.05) {
      nc.vx = 0; nc.vy = 0; nt.vx = 0; nt.vy = 0;
      state.isSimulating = false;
      setStatus("Adjust aim and strike again.");
    }
  }, [spinVertical, spinSide]);

  // --- 5. RENDER ENGINE ---
  const draw = useCallback(() => {
    try {
      const state = physics.current;
      
      if (!state.isSimulating) {
        const cueXInput = document.getElementById('cue-x-slider');
        if (cueXInput && document.activeElement !== cueXInput) cueXInput.value = state.cue.x;
        const cueYInput = document.getElementById('cue-y-slider');
        if (cueYInput && document.activeElement !== cueYInput) cueYInput.value = state.cue.y;
        const targetXInput = document.getElementById('target-x-slider');
        if (targetXInput && document.activeElement !== targetXInput) targetXInput.value = state.target.x;
        const targetYInput = document.getElementById('target-y-slider');
        if (targetYInput && document.activeElement !== targetYInput) targetYInput.value = state.target.y;
      }

      let simData = null;
      if (!state.isSimulating) {
        simData = simulatePath(state.cue, state.target, state.aimAngle, power, spinVertical, spinSide);
      }

      const getPerfectAimData = () => {
        let bestPocket = null; let bestGhost = null; let minDistance = Infinity;
        if (state.target.x > 0) {
          POCKETS.forEach(p => {
            const dx = p[0] - state.target.x, dy = p[1] - state.target.y;
            const distToPocket = Math.hypot(dx, dy);
            const pocketAngle = Math.atan2(dy, dx);
            const gx = state.target.x - Math.cos(pocketAngle) * (BALL_RADIUS * 2);
            const gy = state.target.y - Math.sin(pocketAngle) * (BALL_RADIUS * 2);

            const cueToGhostAngle = Math.atan2(gy - state.cue.y, gx - state.cue.x);
            let cutDiff = cueToGhostAngle - pocketAngle;
            while (cutDiff > Math.PI) cutDiff -= 2 * Math.PI;
            while (cutDiff < -Math.PI) cutDiff += 2 * Math.PI;
            
            if (Math.abs(cutDiff) < Math.PI / 2.05 && distToPocket < minDistance) {
              minDistance = distToPocket; bestPocket = p; bestGhost = { x: gx, y: gy };
            }
          });
        }
        return { bestPocket, bestGhost };
      };
      const { bestPocket, bestGhost } = getPerfectAimData();

      // --- 2D RENDERING ---
      if (viewMode === '2d' && canvas2DRef.current) {
        const ctx = canvas2DRef.current.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#1b5e20'; ctx.fillRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);
        ctx.fillStyle = '#3e2011'; 
        ctx.fillRect(0, 0, TABLE_WIDTH, RAIL_WIDTH); ctx.fillRect(0, TABLE_HEIGHT - RAIL_WIDTH, TABLE_WIDTH, RAIL_WIDTH);
        ctx.fillRect(0, 0, RAIL_WIDTH, TABLE_HEIGHT); ctx.fillRect(TABLE_WIDTH - RAIL_WIDTH, 0, RAIL_WIDTH, TABLE_HEIGHT);
        ctx.fillStyle = '#000000'; POCKETS.forEach(p => { ctx.beginPath(); ctx.arc(p[0], p[1], POCKET_RADIUS, 0, Math.PI * 2); ctx.fill(); });

        if (!state.isSimulating && simData) {
          if (showProGuide && bestGhost && bestPocket) {
            ctx.setLineDash([5, 5]); ctx.strokeStyle = '#10b981'; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.moveTo(state.cue.x, state.cue.y); ctx.lineTo(bestGhost.x, bestGhost.y); ctx.stroke();
            ctx.beginPath(); ctx.arc(bestGhost.x, bestGhost.y, BALL_RADIUS, 0, Math.PI * 2); ctx.fillStyle = 'rgba(16, 185, 129, 0.4)'; ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(state.target.x, state.target.y); ctx.lineTo(bestPocket[0], bestPocket[1]); ctx.stroke();
            ctx.setLineDash([]);
          }

          const drawPath = (path, color, isDashed = false) => {
            if (path.length < 2) return;
            ctx.strokeStyle = color; ctx.lineWidth = 2;
            if (isDashed) ctx.setLineDash([4, 4]); else ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(path[0].x, path[0].y);
            for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
            ctx.shadowBlur = 4; ctx.shadowColor = color;
            ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
          };

          drawPath(simData.pathC_pre, 'rgba(255, 255, 255, 0.8)', true); 
          drawPath(simData.pathC_post, '#06b6d4'); 
          drawPath(simData.pathT, '#facc15'); 

          // Impact Ghost Rings to fill the visual gap flawlessly
          simData.bouncePoints.forEach(bp => {
            ctx.beginPath(); ctx.arc(bp.x, bp.y, BALL_RADIUS, 0, Math.PI * 2);
            ctx.strokeStyle = bp.color; ctx.lineWidth = 2; ctx.stroke();
          });

          if (simData.ghostPos) {
            ctx.beginPath(); ctx.arc(simData.ghostPos.x, simData.ghostPos.y, BALL_RADIUS, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'; ctx.lineWidth = 2; ctx.stroke();
          }
        }

        if (state.target.x > 0) {
          ctx.beginPath(); ctx.arc(state.target.x, state.target.y, BALL_RADIUS, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill();
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(state.target.x, state.target.y, BALL_RADIUS*0.4, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#000'; ctx.font = 'bold 8px Arial'; ctx.textAlign = 'center'; ctx.textBaseline='middle'; ctx.fillText("8", state.target.x, state.target.y);
        }

        ctx.beginPath(); ctx.arc(state.cue.x, state.cue.y, BALL_RADIUS, 0, Math.PI * 2); ctx.fillStyle = '#f0f0f0'; ctx.fill();
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(state.cue.x + (spinSide * 6), state.cue.y - (spinVertical * 6), 2.5, 0, Math.PI * 2); ctx.fill();
      }

      // --- 3D RENDERING ---
      if (viewMode === '3d' && threeScene.current.renderer) {
        const { 
          scene, camera, renderer, cueMesh, targetMesh, 
          aimLine, targetPathLine, deflectPathLine, 
          ghostMesh, contactMesh, spinHitMesh, stickMesh,
          proGhostMesh, proLine, bounceRings
        } = threeScene.current;
        
        cueMesh.position.set(state.cue.x, BALL_RADIUS, state.cue.y);
        targetMesh.position.set(state.target.x, BALL_RADIUS, state.target.y);

        if (state.target.vx !== 0 || state.target.vy !== 0) {
          targetMesh.rotation.x += state.target.vy * 0.05;
          targetMesh.rotation.z -= state.target.vx * 0.05;
        }

        const aimCos = Math.cos(state.aimAngle);
        const aimSin = Math.sin(state.aimAngle);

        if (!state.isSimulating && simData) {
          const rawX = -aimCos * BALL_RADIUS - aimSin * (spinSide * 6);
          const rawY = spinVertical * 6;
          const rawZ = -aimSin * BALL_RADIUS + aimCos * (spinSide * 6);
          const mag = Math.hypot(rawX, rawY, rawZ) || 1;
          
          const normX = (rawX / mag) * BALL_RADIUS * 1.02; 
          const normY = (rawY / mag) * BALL_RADIUS * 1.02;
          const normZ = (rawZ / mag) * BALL_RADIUS * 1.02;
          
          const surfaceX = state.cue.x + normX;
          const surfaceY = BALL_RADIUS + normY;
          const surfaceZ = state.cue.y + normZ;

          spinHitMesh.position.set(surfaceX, surfaceY, surfaceZ);
          spinHitMesh.visible = true;

          const pullBack = 2 + (power / 100) * 30; 
          const stickX = surfaceX - aimCos * pullBack;
          const stickY = surfaceY + pullBack * 0.1; 
          const stickZ = surfaceZ - aimSin * pullBack;

          stickMesh.position.set(stickX, stickY, stickZ);
          stickMesh.lookAt(surfaceX, surfaceY, surfaceZ);
          stickMesh.visible = true;

          // CRASH SAFEGUARD: Cap drawing paths to absolute buffer limits (3000 vertices)
          const updateLineGeo = (lineObj, pathArray) => {
            if(!pathArray || pathArray.length < 2) { lineObj.visible = false; return; }
            const maxLen = Math.min(pathArray.length, 3000);
            const pos = lineObj.geometry.attributes.position.array;
            for(let i=0; i<maxLen; i++) {
              pos[i*3] = pathArray[i].x; pos[i*3+1] = BALL_RADIUS; pos[i*3+2] = pathArray[i].y;
            }
            lineObj.geometry.setDrawRange(0, maxLen);
            lineObj.geometry.attributes.position.needsUpdate = true;
            lineObj.visible = true;
          };

          updateLineGeo(aimLine, simData.pathC_pre);
          updateLineGeo(deflectPathLine, simData.pathC_post);
          updateLineGeo(targetPathLine, simData.pathT);

          bounceRings.forEach(r => r.visible = false);
          if (simData.bouncePoints) {
            simData.bouncePoints.forEach((bp, idx) => {
              if (idx < bounceRings.length) {
                bounceRings[idx].position.set(bp.x, 0.5, bp.y);
                bounceRings[idx].material.color.set(bp.color);
                bounceRings[idx].visible = true;
              }
            });
          }

          if (simData.ghostPos) {
            ghostMesh.position.set(simData.ghostPos.x, BALL_RADIUS, simData.ghostPos.y);
            contactMesh.position.set((simData.ghostPos.x + state.target.x)/2, BALL_RADIUS, (simData.ghostPos.y + state.target.y)/2);
            ghostMesh.visible = true; contactMesh.visible = true;
          } else {
            ghostMesh.visible = false; contactMesh.visible = false;
          }

          if (showProGuide && bestGhost) {
            proGhostMesh.position.set(bestGhost.x, BALL_RADIUS, bestGhost.y);
            proGhostMesh.visible = true;
            const pLinePos = proLine.geometry.attributes.position.array;
            pLinePos[0] = state.cue.x; pLinePos[1] = BALL_RADIUS; pLinePos[2] = state.cue.y;
            pLinePos[3] = bestGhost.x; pLinePos[4] = BALL_RADIUS; pLinePos[5] = bestGhost.y;
            proLine.geometry.setDrawRange(0, 2);
            proLine.geometry.attributes.position.needsUpdate = true;
            proLine.visible = true;
          } else {
            proGhostMesh.visible = false; proLine.visible = false;
          }

        } else {
          aimLine.visible = false; ghostMesh.visible = false; contactMesh.visible = false;
          targetPathLine.visible = false; deflectPathLine.visible = false;
          stickMesh.visible = false; spinHitMesh.visible = false;
          proGhostMesh.visible = false; proLine.visible = false;
          if (bounceRings) bounceRings.forEach(r => r.visible = false);
        }

        const camDist = state.cameraZoom;
        const finalCamAngleX = state.aimAngle + state.orbitX;
        const finalCamAngleY = Math.max(-0.1, Math.min(1.4, 0.3 + state.orbitY)); 
        
        const hDist = Math.cos(finalCamAngleY) * camDist;
        const vDist = Math.sin(finalCamAngleY) * camDist;

        camera.position.set(
          state.cue.x - Math.cos(finalCamAngleX) * hDist,
          BALL_RADIUS + vDist,
          state.cue.y - Math.sin(finalCamAngleX) * hDist
        );
        camera.lookAt(state.cue.x, BALL_RADIUS, state.cue.y);

        renderer.render(scene, camera);
      }
    } catch (e) {
      // Ultimate crash protection wrapper
      console.error("Render loop safely caught error:", e);
    }
  }, [viewMode, spinSide, spinVertical, showProGuide, power, simulatePath]);

  useEffect(() => {
    let animationFrameId;
    const loop = () => {
      updatePhysics(); draw();
      animationFrameId = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(animationFrameId);
  }, [updatePhysics, draw]);


  // --- 6. INTERACTION & INPUT ---

  const handleCanvasPointerDown = (e) => {
    if (viewMode !== '2d' || physics.current.isSimulating) return; 
    e.target.setPointerCapture(e.pointerId); 
    const rect = canvas2DRef.current.getBoundingClientRect();
    const pos = { x: (e.clientX - rect.left) * (TABLE_WIDTH / rect.width), y: (e.clientY - rect.top) * (TABLE_HEIGHT / rect.height) };

    if (Math.hypot(pos.x - physics.current.cue.x, pos.y - physics.current.cue.y) < BALL_RADIUS * 3.5) {
      physics.current.draggingBall = 'cue';
    } else if (Math.hypot(pos.x - physics.current.target.x, pos.y - physics.current.target.y) < BALL_RADIUS * 3.5) {
      physics.current.draggingBall = 'target';
    }
  };

  const handleCanvasPointerMove = (e) => {
    if (!physics.current.draggingBall || viewMode !== '2d') return;
    const rect = canvas2DRef.current.getBoundingClientRect();
    const pos = { x: (e.clientX - rect.left) * (TABLE_WIDTH / rect.width), y: (e.clientY - rect.top) * (TABLE_HEIGHT / rect.height) };
    const clampedX = Math.max(MIN_X, Math.min(pos.x, MAX_X));
    const clampedY = Math.max(MIN_Y, Math.min(pos.y, MAX_Y));
    physics.current[physics.current.draggingBall].x = clampedX;
    physics.current[physics.current.draggingBall].y = clampedY;
  };

  const handleCanvasPointerUp = (e) => {
    physics.current.draggingBall = null;
    try { e.target.releasePointerCapture(e.pointerId); } catch(err) {}
  };


  const handle3DPointerDown = (e) => {
    if (viewMode !== '3d' || physics.current.isSimulating) return;
    e.target.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const handle3DPointerMove = (e) => {
    if (viewMode !== '3d' || physics.current.isSimulating) return;
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;

    if (pointers.size === 2) { 
      const pts = Array.from(pointers.values());
      const prevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const newPts = Array.from(pointers.values());
      const newDist = Math.hypot(newPts[0].x - newPts[1].x, newPts[0].y - newPts[1].y);
      physics.current.cameraZoom = Math.max(50, Math.min(400, physics.current.cameraZoom + (prevDist - newDist) * 0.5));
    } 
    else if (pointers.size === 1) { 
      const prev = pointers.get(e.pointerId);
      physics.current.orbitX += (e.clientX - prev.x) * 0.01;
      physics.current.orbitY += (e.clientY - prev.y) * 0.01;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  };

  const handle3DPointerUp = (e) => {
    pointersRef.current.delete(e.pointerId);
    try { e.target.releasePointerCapture(e.pointerId); } catch(err) {}
  };

  const handle3DWheel = (e) => {
    if (viewMode !== '3d' || physics.current.isSimulating) return;
    physics.current.cameraZoom = Math.max(50, Math.min(400, physics.current.cameraZoom + e.deltaY * 0.2));
  };


  const handleJoystickPointerDown = (e) => {
    if (physics.current.isSimulating || !joystickRef.current) return;
    e.target.setPointerCapture(e.pointerId);
    setIsDraggingJoystick(true); updateJoystick(e);
  };
  const handleJoystickPointerMove = (e) => { if (isDraggingJoystick) updateJoystick(e); };
  const handleJoystickPointerUp = (e) => {
    setIsDraggingJoystick(false);
    try { e.target.releasePointerCapture(e.pointerId); } catch(err) {}
  };
  const updateJoystick = (e) => {
    if (!joystickRef.current) return;
    const rect = joystickRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const angle = Math.atan2(e.clientY - cy, e.clientX - cx);
    physics.current.aimAngle = angle; setAimAngleUI(angle);
    physics.current.orbitX = 0; physics.current.orbitY = 0;
  };

  const handleBallSliderChange = (ball, axis, value) => {
    physics.current[ball][axis] = Number(value);
  };

  const calculatePerfectAim = () => {
    if (physics.current.isSimulating) return;
    const state = physics.current;
    let bestPocket = null; let bestGhost = null; let minDistance = Infinity;

    POCKETS.forEach(p => {
      const dx = p[0] - state.target.x, dy = p[1] - state.target.y;
      const distToPocket = Math.hypot(dx, dy);
      const pocketAngle = Math.atan2(dy, dx);
      const gx = state.target.x - Math.cos(pocketAngle) * (BALL_RADIUS * 2);
      const gy = state.target.y - Math.sin(pocketAngle) * (BALL_RADIUS * 2);

      const cueToGhostAngle = Math.atan2(gy - state.cue.y, gx - state.cue.x);
      let cutDiff = cueToGhostAngle - pocketAngle;
      while (cutDiff > Math.PI) cutDiff -= 2 * Math.PI;
      while (cutDiff < -Math.PI) cutDiff += 2 * Math.PI;
      
      if (Math.abs(cutDiff) < Math.PI / 2.05 && distToPocket < minDistance) {
        minDistance = distToPocket; bestPocket = p; bestGhost = { x: gx, y: gy };
      }
    });

    if (bestGhost) {
      const perfectAngle = Math.atan2(bestGhost.y - state.cue.y, bestGhost.x - state.cue.x);
      const adjustedAngle = perfectAngle + (spinSide * 0.05); 
      physics.current.aimAngle = adjustedAngle; setAimAngleUI(adjustedAngle);
      physics.current.orbitX = 0; physics.current.orbitY = 0;

      const distToHit = Math.hypot(bestGhost.x - state.cue.x, bestGhost.y - state.cue.y);
      const calcPower = Math.min(100, Math.max(15, ((distToHit + minDistance) / 800) * 100 + 10));
      setPower(Math.round(calcPower));
      setStatus("🎯 100% Accurate Auto-Aim Locked!");
    } else {
      setStatus("No direct potting angle found. Move balls to clear the shot.");
    }
  };

  const strikeBall = () => {
    if (physics.current.isSimulating) return;
    const speed = (power / 100) * 22; 
    const deflectionAngle = physics.current.aimAngle - (spinSide * 0.05);
    physics.current.cue.vx = Math.cos(deflectionAngle) * speed;
    physics.current.cue.vy = Math.sin(deflectionAngle) * speed;
    physics.current.isSimulating = true;
    setStatus('Shot in motion...');
  };

  return (
    <div className={`relative w-full h-screen bg-black ${isLoading ? 'overflow-hidden' : 'overflow-auto'}`}>
      
      {/* --- START OF LOADING SCREEN --- */}
      {isLoading && (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#05050a] text-white">
          <div className="absolute inset-0 opacity-10 pointer-events-none">
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500 rounded-full blur-[120px]"></div>
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600 rounded-full blur-[120px]"></div>
          </div>
          <h1 className="text-4xl md:text-6xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-white to-emerald-400 mb-1">
            Billiards Tracker
          </h1>
          <p className="text-xs md:text-sm uppercase tracking-[0.3em] text-emerald-500/80 font-medium mb-10">
            by Ujjwal
          </p>
          <div className="relative w-48 h-1 bg-white/10 rounded-full overflow-hidden mb-4">
            <div className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-cyan-400 animate-loading"></div>
          </div>
          <div className="flex space-x-2">
            <span className="text-[10px] text-zinc-500 uppercase tracking-widest animate-pulse">Initializing Physics</span>
          </div>
        </div>
      )}
      {/* --- END OF LOADING SCREEN --- */}

      {/* --- START OF YOUR ORIGINAL GAME --- */}
      <div className={`transition-opacity duration-1000 ${isLoading ? 'opacity-0' : 'opacity-100'}`}>
    <div className="flex flex-col items-center justify-start p-2 sm:p-4 bg-zinc-950 min-h-screen text-zinc-100 font-sans select-none overflow-x-hidden">
      
      <div className="w-full max-w-5xl text-center mb-4">
        <h1 className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-cyan-400 mb-2">
          Pro 3D Simulator
        </h1>
        <p className="text-xs sm:text-sm font-medium text-zinc-400 p-2 bg-zinc-900 rounded-lg border border-zinc-800">
          {status}
        </p>
      </div>

      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-8">
        
        <div className="lg:col-span-7 flex flex-col items-center w-full">
          
          <div className="w-full flex flex-col gap-2 mb-3 bg-zinc-900 p-2 rounded-xl border border-zinc-800 shadow-lg">
            <div className="flex gap-2">
              <button onClick={() => setViewMode('2d')} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${viewMode === '2d' ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:text-white'}`}>
                2D Top-Down View
              </button>
              <button onClick={() => setViewMode('3d')} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${viewMode === '3d' ? 'bg-blue-600 text-white shadow-inner border border-blue-400/30' : 'bg-zinc-800 text-zinc-400 hover:text-white'}`}>
                3D Studio View
              </button>
            </div>
            
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => setShowProGuide(!showProGuide)} className={`col-span-1 text-[10px] font-bold py-2 rounded-lg active:scale-95 transition-all flex flex-col items-center justify-center ${showProGuide ? 'bg-emerald-900/50 border border-emerald-500 text-emerald-400 shadow-inner' : 'bg-zinc-800 border border-zinc-700 text-zinc-400'}`}>
                <span>Pro Guide</span><span>{showProGuide ? '(ON)' : '(OFF)'}</span>
              </button>
              <button onClick={calculatePerfectAim} className="col-span-1 bg-zinc-800 border border-emerald-500/50 text-emerald-400 text-xs font-bold py-2 rounded-lg active:scale-95 transition-all shadow-inner flex items-center justify-center">
                🎯 Auto Aim
              </button>
              <button onClick={strikeBall} className={`col-span-1 text-white text-sm font-black py-2 rounded-lg active:scale-95 transition-all shadow-[0_0_15px_rgba(0,0,0,0.5)] ${viewMode === '3d' ? 'bg-gradient-to-r from-blue-600 to-cyan-500' : 'bg-gradient-to-r from-emerald-600 to-emerald-400'}`}>
                STRIKE
              </button>
            </div>
          </div>

          <div className="relative border-4 border-zinc-800 rounded-xl overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.5)] bg-black w-full flex justify-center max-w-[400px]">
            <canvas
              ref={canvas2DRef}
              width={TABLE_WIDTH} height={TABLE_HEIGHT}
              onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove} onPointerUp={handleCanvasPointerUp} onPointerCancel={handleCanvasPointerUp}
              className={`w-full h-auto max-h-[50vh] lg:max-h-[65vh] object-contain ${viewMode === '2d' ? 'block' : 'hidden'} ${physics.current?.isSimulating ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
              style={{ touchAction: 'none' }}
            />
            
            <canvas
              ref={canvas3DRef}
              onPointerDown={handle3DPointerDown} onPointerMove={handle3DPointerMove} onPointerUp={handle3DPointerUp} onPointerCancel={handle3DPointerUp} onWheel={handle3DWheel}
              className={`w-full h-auto max-h-[50vh] lg:max-h-[65vh] object-contain cursor-move ${viewMode === '3d' ? 'block' : 'hidden'}`}
              style={{ touchAction: 'none' }}
            />

            {!physics.current?.isSimulating && viewMode === '2d' && (
              <div className="absolute top-2 left-0 w-full text-center pointer-events-none">
                <span className="bg-black/60 backdrop-blur-md px-3 py-1 rounded-full text-[9px] uppercase font-bold tracking-widest text-emerald-400 border border-emerald-500/30">
                  DRAG BALLS ANYWHERE
                </span>
              </div>
            )}
            {!physics.current?.isSimulating && viewMode === '3d' && (
              <div className="absolute top-2 left-0 w-full text-center pointer-events-none flex flex-col gap-1 items-center">
                <span className="bg-black/60 backdrop-blur-md px-3 py-1 rounded-full text-[9px] uppercase font-bold tracking-widest text-blue-400 border border-blue-500/30">
                  SWIPE TO ROTATE
                </span>
                <span className="bg-black/60 backdrop-blur-md px-3 py-1 rounded-full text-[9px] uppercase font-bold tracking-widest text-blue-400 border border-blue-500/30">
                  PINCH TO ZOOM
                </span>
              </div>
            )}
            {viewMode === '3d' && !threeLoaded && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/80 pointer-events-none">
                <span className="text-blue-400 animate-pulse font-bold">Loading 3D Studio...</span>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-4 w-full">

          <div className="flex bg-zinc-900 p-1 rounded-xl border border-zinc-800 shadow-inner">
            <button onClick={() => setControlTab('aim')} className={`flex-1 py-3 rounded-lg text-xs font-bold transition-all ${controlTab === 'aim' ? 'bg-zinc-700 text-white' : 'text-zinc-500 hover:text-white'}`}>
              Aim Controls
            </button>
            <button onClick={() => setControlTab('move')} className={`flex-1 py-3 rounded-lg text-xs font-bold transition-all ${controlTab === 'move' ? 'bg-emerald-700 text-white' : 'text-zinc-500 hover:text-emerald-400'}`}>
              Move Balls (Sliders)
            </button>
          </div>
          
          {controlTab === 'aim' && (
            <>
              <div className="bg-zinc-900 p-4 rounded-xl border border-zinc-800 shadow-inner flex flex-col items-center">
                <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-3">Manual Fine Aiming</span>
                <div 
                  ref={joystickRef}
                  onPointerDown={handleJoystickPointerDown} onPointerMove={handleJoystickPointerMove} onPointerUp={handleJoystickPointerUp} onPointerCancel={handleJoystickPointerUp}
                  className={`relative w-32 h-32 bg-zinc-800 rounded-full shadow-[inset_0_5px_15px_rgba(0,0,0,0.5)] border-4 border-zinc-700 flex justify-center items-center cursor-crosshair touch-none ${viewMode === '3d' ? 'border-blue-500/50' : 'border-emerald-500/50'}`}
                  style={{ touchAction: 'none' }}
                >
                  <div className="absolute w-full h-[1px] bg-zinc-700/50 pointer-events-none"></div>
                  <div className="absolute h-full w-[1px] bg-zinc-700/50 pointer-events-none"></div>
                  <div 
                    className={`absolute w-10 h-10 rounded-full shadow-lg border pointer-events-none ${viewMode === '3d' ? 'bg-gradient-to-br from-blue-400 to-blue-600 border-blue-300' : 'bg-gradient-to-br from-emerald-400 to-emerald-600 border-emerald-300'}`}
                    style={{ transform: `translate(${Math.cos(aimAngleUI) * 40}px, ${Math.sin(aimAngleUI) * 40}px)` }}
                  >
                    <div className="absolute inset-1 rounded-full border-2 border-white/30"></div>
                  </div>
                </div>
              </div>

              <div className="bg-zinc-900 p-4 rounded-xl border border-zinc-800 shadow-inner space-y-5">
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-bold text-zinc-400">
                    <span>Power (Moves stick back)</span><span className={viewMode === '3d' ? 'text-blue-400' : 'text-emerald-400'}>{power}%</span>
                  </div>
                  <input type="range" min="10" max="100" value={power} onChange={e => setPower(e.target.value)} className={`w-full h-2 rounded-lg appearance-none bg-zinc-800 ${viewMode === '3d' ? 'accent-blue-500' : 'accent-emerald-500'}`} />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-bold text-zinc-400">
                    <span>Follow / Draw (Moves stick up/down)</span><span className="text-zinc-300">{spinVertical > 0 ? 'Follow' : spinVertical < 0 ? 'Draw' : 'Center'}</span>
                  </div>
                  <input type="range" min="-1" max="1" step="0.1" value={spinVertical} onChange={e => setSpinVertical(parseFloat(e.target.value))} className="w-full h-2 rounded-lg appearance-none bg-zinc-800 accent-zinc-500" />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-bold text-zinc-400">
                    <span>English (Moves stick left/right)</span><span className="text-zinc-300">{spinSide < 0 ? 'Left' : spinSide > 0 ? 'Right' : 'Center'}</span>
                  </div>
                  <input type="range" min="-1" max="1" step="0.1" value={spinSide} onChange={e => setSpinSide(parseFloat(e.target.value))} className="w-full h-2 rounded-lg appearance-none bg-zinc-800 accent-zinc-500" />
                </div>
              </div>
            </>
          )}

          {controlTab === 'move' && (
            <div className="bg-zinc-900 p-4 rounded-xl border border-emerald-800 shadow-inner space-y-6">
              <p className="text-xs text-emerald-400 font-bold mb-4">Use sliders to perfectly position balls.</p>
              
              <div className="space-y-3">
                <span className="text-xs font-bold text-white uppercase tracking-wider">White Cue Ball</span>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-zinc-400"><span>Left / Right (X)</span></div>
                  <input id="cue-x-slider" type="range" min={MIN_X} max={MAX_X} defaultValue={physics.current.cue.x} onChange={e => handleBallSliderChange('cue', 'x', e.target.value)} className="w-full h-2 rounded-lg appearance-none bg-zinc-800 accent-white" />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-zinc-400"><span>Top / Bottom (Y)</span></div>
                  <input id="cue-y-slider" type="range" min={MIN_Y} max={MAX_Y} defaultValue={physics.current.cue.y} onChange={e => handleBallSliderChange('cue', 'y', e.target.value)} className="w-full h-2 rounded-lg appearance-none bg-zinc-800 accent-white" />
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-zinc-800">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Black 8-Ball</span>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-zinc-500"><span>Left / Right (X)</span></div>
                  <input id="target-x-slider" type="range" min={MIN_X} max={MAX_X} defaultValue={physics.current.target.x} onChange={e => handleBallSliderChange('target', 'x', e.target.value)} className="w-full h-2 rounded-lg appearance-none bg-zinc-800 accent-zinc-500" />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-zinc-500"><span>Top / Bottom (Y)</span></div>
                  <input id="target-y-slider" type="range" min={MIN_Y} max={MAX_Y} defaultValue={physics.current.target.y} onChange={e => handleBallSliderChange('target', 'y', e.target.value)} className="w-full h-2 rounded-lg appearance-none bg-zinc-800 accent-zinc-500" />
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
    </div>
    </div>
  );
};

export default App;