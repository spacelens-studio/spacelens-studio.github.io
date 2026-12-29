/**
 * SpaceLens Public Website — Interactive 360° Photorealistic Preview & WebXR Engine
 * Works directly over HTTPS on Desktop, Mobile, and Meta Quest 3S Browser.
 */
import * as THREE from 'three';

const wrap = document.getElementById('landing-360-canvas');
const roomPill = document.getElementById('demo-room-pill');
const roomChips = document.getElementById('demo-room-chips');
const variantChips = document.getElementById('demo-variant-chips');
const enterVrBtn = document.getElementById('landing-vr-btn');

const ASSET_BASE = window.__SPACELENS_DEMO_BASE__ || './demo360';

const ROOMS = [
  {
    id: 'living',
    name: 'Living Lounge',
    variants: [
      { id: 'daylight', label: '☀ Morning Daylight', url: `${ASSET_BASE}/living_day.jpg` },
      { id: 'evening', label: '🌙 Warm Evening Cove', url: `${ASSET_BASE}/living_evening.jpg` },
    ],
  },
  {
    id: 'kitchen',
    name: 'Kitchen & Dining',
    variants: [{ id: 'daylight', label: '☀ Natural Daylight', url: `${ASSET_BASE}/kitchen.jpg` }],
  },
  {
    id: 'bedroom',
    name: 'Master Suite',
    variants: [{ id: 'daylight', label: '🌇 Golden Afternoon', url: `${ASSET_BASE}/bedroom.jpg` }],
  },
  {
    id: 'balcony',
    name: 'Sunset Balcony',
    variants: [{ id: 'daylight', label: '🌅 Sunset Horizon', url: `${ASSET_BASE}/balcony.jpg` }],
  },
];

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, wrap.clientWidth / wrap.clientHeight, 0.1, 100);
camera.position.set(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(wrap.clientWidth, wrap.clientHeight);
renderer.toneMapping = THREE.NoToneMapping;
renderer.xr.enabled = true;
wrap.appendChild(renderer.domElement);

function makeSphere(radius) {
  const geo = new THREE.SphereGeometry(radius, 64, 40);
  geo.scale(-1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false });
  return new THREE.Mesh(geo, mat);
}

const baseSphere = makeSphere(26);
const fadeSphere = makeSphere(25.2);
fadeSphere.visible = false;
fadeSphere.material.opacity = 0;
scene.add(baseSphere, fadeSphere);

const loader = new THREE.TextureLoader();
const cache = new Map();
const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);

let activeRoom = ROOMS[0];
let activeVariantId = 'daylight';
let isFading = false;
let fadeT = 0;
let xrSession = null;

function loadTex(url, cb) {
  if (cache.has(url)) {
    cb(cache.get(url));
    return;
  }
  loader.load(url, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    cache.set(url, tex);
    cb(tex);
  });
}

function showTexture(tex, instant = false) {
  if (instant || !baseSphere.material.map) {
    baseSphere.material.map = tex;
    baseSphere.material.opacity = 1;
    baseSphere.material.needsUpdate = true;
    fadeSphere.visible = false;
    isFading = false;
    return;
  }
  fadeSphere.material.map = tex;
  fadeSphere.material.opacity = 0;
  fadeSphere.material.needsUpdate = true;
  fadeSphere.visible = true;
  fadeT = 0;
  isFading = true;
}

function selectRoom(roomId, variantId = null, instant = false) {
  const room = ROOMS.find((r) => r.id === roomId) || ROOMS[0];
  activeRoom = room;
  const v = room.variants.find((x) => x.id === variantId) || room.variants[0];
  activeVariantId = v.id;

  roomPill.textContent = `${room.name} · ${v.label.replace(/^[^ ]+ /, '')}`;
  renderControls();

  loadTex(v.url, (tex) => showTexture(tex, instant));
  // Preload alternate variants
  room.variants.forEach((other) => {
    if (other.url !== v.url) loadTex(other.url, () => {});
  });
}

function renderControls() {
  roomChips.innerHTML = ROOMS.map(
    (r) => `<button type="button" class="chip ${r.id === activeRoom.id ? 'active' : ''}" data-room="${r.id}">${r.name}</button>`
  ).join('');
  roomChips.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => selectRoom(b.dataset.room));
  });

  if (activeRoom.variants.length > 1) {
    variantChips.innerHTML = activeRoom.variants
      .map(
        (v) =>
          `<button type="button" class="chip ${v.id === activeVariantId ? 'active' : ''}" data-var="${v.id}">${v.label}</button>`
      )
      .join('');
    variantChips.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => selectRoom(activeRoom.id, b.dataset.var));
    });
  } else {
    variantChips.innerHTML = '';
  }
}

// Smooth drag-to-look + gentle ambient auto-pan until user interacts
let dragging = false;
let userInteracted = false;
let prevX = 0;
let prevY = 0;
let yaw = 0;
let pitch = 0;

renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true;
  userInteracted = true;
  prevX = e.clientX;
  prevY = e.clientY;
});
window.addEventListener('pointerup', () => (dragging = false));
window.addEventListener('pointermove', (e) => {
  if (!dragging || xrSession) return;
  yaw -= (e.clientX - prevX) * 0.004;
  pitch = Math.max(-1.05, Math.min(1.05, pitch - (e.clientY - prevY) * 0.004));
  prevX = e.clientX;
  prevY = e.clientY;
});

// Native Meta Quest 3S WebXR button right on the public website
if ('xr' in navigator) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    if (ok && enterVrBtn) {
      enterVrBtn.style.display = 'inline-flex';
    }
  });
}

if (enterVrBtn) {
  enterVrBtn.addEventListener('click', async () => {
    if (xrSession) {
      await xrSession.end();
      return;
    }
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      xrSession = s;
      if (typeof renderer.xr.setFramebufferScaleFactor === 'function') {
        renderer.xr.setFramebufferScaleFactor(1.25);
      }
      renderer.xr.setSession(s);
      enterVrBtn.textContent = 'Exit VR';
      s.addEventListener('end', () => {
        xrSession = null;
        enterVrBtn.textContent = 'Enter Quest 3S VR';
      });
    } catch {
      // ignore cancelled XR session
    }
  });
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (!userInteracted && !xrSession) {
    yaw += dt * 0.075;
  }
  if (!xrSession) {
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
  }
  if (isFading) {
    fadeT = Math.min(1, fadeT + dt / 0.45);
    const ease = fadeT < 0.5 ? 2 * fadeT * fadeT : 1 - Math.pow(-2 * fadeT + 2, 2) / 2;
    fadeSphere.material.opacity = ease;
    if (fadeT >= 1) {
      baseSphere.material.map = fadeSphere.material.map;
      baseSphere.material.needsUpdate = true;
      fadeSphere.visible = false;
      isFading = false;
    }
  }
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  if (!wrap.clientWidth || !wrap.clientHeight) return;
  camera.aspect = wrap.clientWidth / wrap.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
});

// Pilot Inquiry Form -> Opens pre-filled Email / Confirmation cleanly
const form = document.getElementById('pilot-inquiry-form');
const formFeedback = document.getElementById('pilot-form-feedback');
if (form) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const studio = fd.get('studio');
    const city = fd.get('city');
    const tier = fd.get('tier');
    const phone = fd.get('phone');
    const notes = fd.get('notes');

    const subject = encodeURIComponent(`SpaceLens VR Pilot Request — ${studio} (${city})`);
    const body = encodeURIComponent(
      `Hi SpaceLens VR Studio,\n\nWe'd like to schedule a VR walkthrough pilot.\n\nStudio / Company: ${studio}\nCity: ${city}\nInterested Package: ${tier}\nPhone / WhatsApp: ${phone}\nNotes: ${notes || 'N/A'}\n`
    );

    formFeedback.innerHTML = `
      <div style="padding:12px 14px; border-radius:10px; background:rgba(52,211,153,0.12); border:1px solid rgba(52,211,153,0.35); color:#a7f3d0; font-size:13px;">
        <strong>Pilot details prepared for ${studio}!</strong>
        <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">
          <a href="mailto:rijulsingh04@gmail.com?subject=${subject}&body=${body}" class="btn btn-gold btn-sm">Send via Email ↗</a>
          <a href="https://wa.me/?text=${body}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Send via WhatsApp ↗</a>
        </div>
      </div>`;
  });
}

selectRoom('living', 'daylight', true);
