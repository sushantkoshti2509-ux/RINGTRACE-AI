import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotateCw, Pause, Play, ZoomIn, ZoomOut, RefreshCw } from 'lucide-react';

const BANK_META = {
  BANK_A: { label: 'Bank A', sub: 'Retail', colorHex: 0x06b6d4, pillClass: 'border-cyan-400 text-cyan-900 bg-white/95', dotClass: 'bg-cyan-500' },
  BANK_B: { label: 'Bank B', sub: 'Business', colorHex: 0x10b981, pillClass: 'border-emerald-400 text-emerald-900 bg-white/95', dotClass: 'bg-emerald-500' },
  BANK_C: { label: 'Bank C', sub: 'Co-op', colorHex: 0x8b5cf6, pillClass: 'border-purple-400 text-purple-900 bg-white/95', dotClass: 'bg-purple-500' },
  BANK_D: { label: 'Bank D', sub: 'Remittance', colorHex: 0xf59e0b, pillClass: 'border-amber-400 text-amber-900 bg-white/95', dotClass: 'bg-amber-500' },
};

function getBankKey(node) {
  const raw = (node.bank || node.id || '').toUpperCase();
  if (raw.includes('_B') || raw.includes(':B') || raw.includes('BANK B')) return 'BANK_B';
  if (raw.includes('_C') || raw.includes(':C') || raw.includes('BANK C')) return 'BANK_C';
  if (raw.includes('_D') || raw.includes(':D') || raw.includes('BANK D')) return 'BANK_D';
  return 'BANK_A';
}

function get3DCoordinates(nodes) {
  const buckets = { BANK_A: [], BANK_B: [], BANK_C: [], BANK_D: [] };
  nodes.forEach((n) => buckets[getBankKey(n)].push(n));

  const anchors = {
    BANK_A: { cx: -11, cz: -8 },
    BANK_B: { cx: 11, cz: -8 },
    BANK_C: { cx: 11, cz: 8 },
    BANK_D: { cx: -11, cz: 8 },
  };

  const posMap = {};
  Object.entries(buckets).forEach(([bKey, list]) => {
    const base = anchors[bKey];
    list.forEach((n, idx) => {
      const offset = (idx - (list.length - 1) / 2) * 5.2;
      posMap[n.id] = new THREE.Vector3(
        base.cx + (bKey === 'BANK_A' || bKey === 'BANK_D' ? -offset * 0.35 : offset * 0.35),
        1.6 + (idx % 2 === 0 ? 1.2 : -0.2),
        base.cz + offset * 0.85
      );
    });
  });

  return posMap;
}

export default function BankNetwork3D({
  nodes = [],
  edges = [],
  bankFilter = 'ALL',
  selectedNodeId,
  onSelectNode = () => {},
}) {
  const mountRef = useRef(null);
  const labelRefs = useRef({});
  const stateRef = useRef({
    bankFilter,
    selectedNodeId,
    isRotating: true,
    zoomDist: 34,
    rotY: -0.45,
    rotX: 0.42,
  });

  const [isRotating, setIsRotating] = useState(true);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    stateRef.current.bankFilter = bankFilter;
  }, [bankFilter]);

  useEffect(() => {
    stateRef.current.selectedNodeId = selectedNodeId;
  }, [selectedNodeId]);

  useEffect(() => {
    stateRef.current.isRotating = isRotating;
  }, [isRotating]);

  const handleZoom = (delta) => {
    stateRef.current.zoomDist = Math.min(54, Math.max(18, stateRef.current.zoomDist + delta));
  };

  const handleResetView = () => {
    stateRef.current.zoomDist = 34;
    stateRef.current.rotY = -0.45;
    stateRef.current.rotX = 0.42;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (err) {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 580;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    // Bright studio lighting
    const ambient = new THREE.AmbientLight(0xffffff, 1.45);
    scene.add(ambient);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.3);
    dirLight1.position.set(18, 30, 20);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0xbfdbfe, 0.85);
    dirLight2.position.set(-20, 15, -18);
    scene.add(dirLight2);

    // Subtle light architectural grid floor
    const gridHelper = new THREE.GridHelper(44, 22, 0xcbd5e1, 0xe2e8f0);
    gridHelper.position.y = -0.8;
    scene.add(gridHelper);

    // Central clearing hub pedestal
    const hubGroup = new THREE.Group();
    const hubBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 3.1, 0.7, 36),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.25, roughness: 0.35 })
    );
    hubBase.position.y = -0.4;
    hubGroup.add(hubBase);

    const hubCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.4, roughness: 0.2 })
    );
    hubCore.position.y = 1.1;
    hubGroup.add(hubCore);

    const hubRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.1, 0.08, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.45 })
    );
    hubRing.rotation.x = Math.PI / 2;
    hubRing.position.y = 0.05;
    hubGroup.add(hubRing);
    scene.add(hubGroup);

    // Build 4 bank zone floor plates
    const zonePlates = [
      { key: 'BANK_A', x: -11, z: -8, color: 0x06b6d4 },
      { key: 'BANK_B', x: 11, z: -8, color: 0x10b981 },
      { key: 'BANK_C', x: 11, z: 8, color: 0x8b5cf6 },
      { key: 'BANK_D', x: -11, z: 8, color: 0xf59e0b },
    ];
    zonePlates.forEach((zp) => {
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(5.8, 6.0, 0.16, 40),
        new THREE.MeshStandardMaterial({
          color: zp.color,
          transparent: true,
          opacity: 0.12,
          roughness: 0.6,
        })
      );
      plate.position.set(zp.x, -0.7, zp.z);
      scene.add(plate);

      const borderRing = new THREE.Mesh(
        new THREE.TorusGeometry(5.9, 0.06, 8, 48),
        new THREE.MeshBasicMaterial({ color: zp.color, transparent: true, opacity: 0.42 })
      );
      borderRing.rotation.x = Math.PI / 2;
      borderRing.position.set(zp.x, -0.6, zp.z);
      scene.add(borderRing);
    });

    // Build 3D account nodes
    const posMap = get3DCoordinates(nodes);
    const nodeObjects = [];

    nodes.forEach((node, idx) => {
      const bKey = getBankKey(node);
      const meta = BANK_META[bKey];
      const vec = posMap[node.id] || new THREE.Vector3(0, 1.5, 0);

      const group = new THREE.Group();
      group.position.copy(vec);

      // Pedestal shadow disc on floor
      const shadowDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.5, 24),
        new THREE.MeshBasicMaterial({ color: meta.colorHex, transparent: true, opacity: 0.18 })
      );
      shadowDisc.rotation.x = -Math.PI / 2;
      shadowDisc.position.set(vec.x, -0.55, vec.z);
      scene.add(shadowDisc);

      // Vertical connector stem to floor
      const stemH = vec.y + 0.55;
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, stemH, 10),
        new THREE.MeshBasicMaterial({ color: meta.colorHex, transparent: true, opacity: 0.35 })
      );
      stem.position.set(vec.x, -0.55 + stemH / 2, vec.z);
      scene.add(stem);

      // Glossy 3D Node Gem / Sphere
      const orbMat = new THREE.MeshStandardMaterial({
        color: meta.colorHex,
        metalness: 0.25,
        roughness: 0.2,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(1.05, 28, 28), orbMat);
      group.add(orb);

      // Outer 3D Halo Ring
      const haloMat = new THREE.MeshBasicMaterial({
        color: meta.colorHex,
        transparent: true,
        opacity: 0.55,
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.07, 10, 36), haloMat);
      halo.rotation.x = Math.PI / 2.4;
      group.add(halo);

      scene.add(group);
      nodeObjects.push({ node, bKey, group, orb, orbMat, halo, haloMat, basePos: vec.clone(), idx });
    });

    // Build 3D curved transfer bridges + animated packets
    const edgeObjects = [];
    edges.forEach((e) => {
      const start = posMap[e.source];
      const end = posMap[e.target];
      if (!start || !end) return;

      const isCirc = (e.pattern_type || '').includes('CIRCULAR');
      const isFanIn = (e.pattern_type || '').includes('FAN_IN');
      const isFanOut = (e.pattern_type || '').includes('FAN_OUT');
      const isSuspicious = e.is_suspicious === 1 || isCirc || isFanIn || isFanOut;

      let colorHex = 0x10b981;
      if (isCirc) colorHex = 0xf43f5e;
      else if (isFanIn) colorHex = 0x8b5cf6;
      else if (isFanOut) colorHex = 0xf59e0b;

      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
      const dist = start.distanceTo(end);
      mid.y += Math.max(2.8, dist * 0.28);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const tubeGeo = new THREE.TubeGeometry(curve, 36, isSuspicious ? 0.14 : 0.09, 10, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        roughness: 0.35,
      });
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      scene.add(tubeMesh);

      // Animated moving packet
      const packetMat = new THREE.MeshBasicMaterial({ color: colorHex });
      const packetMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), packetMat);
      scene.add(packetMesh);

      edgeObjects.push({
        edge: e,
        curve,
        tubeMat,
        packetMesh,
        packetMat,
        progress: Math.random(),
        speed: isSuspicious ? 0.36 : 0.22,
      });
    });

    // Drag to Orbit + Wheel Zoom
    let isDragging = false;
    let prev = { x: 0, y: 0 };

    const onPointerDown = (ev) => {
      isDragging = true;
      prev = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerMove = (ev) => {
      if (!isDragging) return;
      const dx = ev.clientX - prev.x;
      const dy = ev.clientY - prev.y;
      stateRef.current.rotY -= dx * 0.007;
      stateRef.current.rotX = Math.max(0.14, Math.min(1.18, stateRef.current.rotX + dy * 0.006));
      prev = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    const onWheel = (ev) => {
      ev.preventDefault();
      stateRef.current.zoomDist = Math.min(54, Math.max(18, stateRef.current.zoomDist + ev.deltaY * 0.02));
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    // Animation loop
    let animId;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      if (!isDragging && stateRef.current.isRotating) {
        stateRef.current.rotY += delta * 0.16;
      }

      // Position camera in spherical orbit
      const { zoomDist, rotX, rotY, bankFilter: activeFilter, selectedNodeId: activeSel } = stateRef.current;
      camera.position.x = zoomDist * Math.cos(rotX) * Math.sin(rotY);
      camera.position.y = zoomDist * Math.sin(rotX);
      camera.position.z = zoomDist * Math.cos(rotX) * Math.cos(rotY);
      camera.lookAt(0, 1.0, 0);

      // Rotate central hub gem
      hubCore.rotation.y = elapsed * 0.9;
      hubCore.position.y = 1.15 + Math.sin(elapsed * 2.2) * 0.15;

      const curW = container.clientWidth || width;
      const curH = container.clientHeight || height;

      // Update nodes & project floating 3D HTML badges
      nodeObjects.forEach((item) => {
        const floatY = Math.sin(elapsed * 2.0 + item.idx * 0.9) * 0.18;
        item.group.position.y = item.basePos.y + floatY;
        item.halo.rotation.z = elapsed * 0.8 + item.idx;

        const isSel = item.node.id === activeSel;
        const matches = activeFilter === 'ALL' || item.bKey === activeFilter;

        item.orb.scale.setScalar(isSel ? 1.25 : 1.0);
        item.orbMat.emissive = new THREE.Color(isSel ? 0x2563eb : 0x000000);
        item.orbMat.emissiveIntensity = isSel ? 0.35 : 0;
        item.haloMat.opacity = matches ? (isSel ? 0.9 : 0.55) : 0.15;

        // Project 3D position to 2D screen coords for crisp label
        const labelEl = labelRefs.current[item.node.id];
        if (labelEl) {
          projVec.copy(item.group.position);
          projVec.y += 1.65;
          projVec.project(camera);

          if (projVec.z < 1) {
            const sx = (projVec.x * 0.5 + 0.5) * curW;
            const sy = (-projVec.y * 0.5 + 0.5) * curH;
            labelEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
            labelEl.style.opacity = matches ? '1' : '0.25';
            labelEl.style.display = 'flex';
          } else {
            labelEl.style.display = 'none';
          }
        }
      });

      // Animate packets along 3D tubes
      edgeObjects.forEach((eo) => {
        eo.progress = (eo.progress + delta * eo.speed) % 1;
        const pt = eo.curve.getPointAt(eo.progress);
        eo.packetMesh.position.copy(pt);

        const sBank = (eo.edge.sender_bank || '').toUpperCase();
        const rBank = (eo.edge.receiver_bank || '').toUpperCase();
        const matches = activeFilter === 'ALL' || sBank.includes(activeFilter) || rBank.includes(activeFilter);
        eo.tubeMat.opacity = matches ? 0.78 : 0.12;
        eo.packetMesh.visible = matches;
      });

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      if (container.contains(domEl)) container.removeChild(domEl);
      renderer.dispose();
    };
  }, [nodes, edges]);

  if (webglError) {
    return (
      <div className="h-[580px] flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        3D view requires WebGL support in your browser.
      </div>
    );
  }

  return (
    <div className="relative w-full h-[580px] bg-gradient-to-br from-[#f8fbff] via-[#eef4ff] to-[#f1f5f9] overflow-hidden select-none">
      {/* Three.js Canvas Mount */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Projected 3D Account Labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {nodes.map((node) => {
          const bKey = getBankKey(node);
          const meta = BANK_META[bKey];
          const isSel = node.id === selectedNodeId;
          return (
            <button
              key={node.id}
              ref={(el) => { labelRefs.current[node.id] = el; }}
              onClick={() => onSelectNode(node.id)}
              style={{ top: 0, left: 0 }}
              className={`pointer-events-auto absolute items-center gap-2 px-2.5 py-1.5 rounded-xl border-2 text-xs font-bold shadow-md backdrop-blur-md transition-shadow cursor-pointer ${
                isSel
                  ? 'border-blue-600 bg-white text-slate-900 ring-4 ring-blue-500/20 shadow-lg z-20'
                  : `${meta.pillClass} hover:shadow-lg z-10`
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
              <span className="font-mono font-extrabold">{node.account_code || node.id}</span>
              <span className="text-[10px] font-semibold text-slate-500">
                ₹{Math.round((node.outbound_volume || 0) / 1000)}k
              </span>
            </button>
          );
        })}
      </div>

      {/* Top-Left Hint Badge */}
      <div className="absolute top-3.5 left-4 z-10 px-3 py-1.5 rounded-xl bg-white/90 backdrop-blur-md border border-slate-200 text-[11px] font-semibold text-slate-600 shadow-sm pointer-events-none flex items-center gap-2">
        <RotateCw className="w-3.5 h-3.5 text-blue-600" />
        <span>Drag to rotate · Scroll to zoom · Click any account badge</span>
      </div>

      {/* Top-Right 3D Camera Controls */}
      <div className="absolute top-3.5 right-4 z-10 flex items-center gap-1.5 bg-white/90 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 shadow-sm">
        <button
          onClick={() => setIsRotating(!isRotating)}
          className="px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          title={isRotating ? 'Pause rotation' : 'Resume rotation'}
        >
          {isRotating ? <Pause className="w-3.5 h-3.5 text-blue-600" /> : <Play className="w-3.5 h-3.5 text-blue-600" />}
          <span>{isRotating ? 'Pause' : 'Orbit'}</span>
        </button>
        <button
          onClick={() => handleZoom(-5)}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          title="Zoom in"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => handleZoom(5)}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          title="Zoom out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleResetView}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          title="Reset camera"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
