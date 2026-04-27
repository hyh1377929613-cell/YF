const viewer = document.getElementById('viewer');
const vctx = viewer.getContext('2d');
const minimap = document.getElementById('minimap');
const mctx = minimap.getContext('2d');
const styleSelect = document.getElementById('styleSelect');
const roomJump = document.getElementById('roomJump');
const hotspotsWrap = document.getElementById('hotspots');

const styles = {
  french: {
    name: '法式风',
    wall: '#f8f4ee',
    floor: '#dfd6ca',
    accent: '#cebca1',
    line: '#b89f7e',
  },
  modern: {
    name: '现代风',
    wall: '#eceff2',
    floor: '#c9d0d6',
    accent: '#8f9dab',
    line: '#6a7888',
  },
  wood: {
    name: '原木风',
    wall: '#f5efe6',
    floor: '#d7b693',
    accent: '#b38157',
    line: '#8a5e3f',
  },
  nature: {
    name: '自然风',
    wall: '#eff3ec',
    floor: '#cad5c2',
    accent: '#9ab38f',
    line: '#6f8f66',
  },
};

// 基于同一户型的空间关系（单位：mm）
const floorPlan = {
  bounds: { w: 2000, h: 2000 },
  walls: [
    [0, 0, 2000, 0], [2000, 0, 2000, 2000], [2000, 2000, 0, 2000],
    [0, 2000, 0, 1550], [0, 1200, 0, 0],
    [950, 0, 950, 760], [950, 760, 1500, 760], [1500, 760, 1500, 1000],
    [1500, 1000, 2000, 1000], [1500, 1000, 1500, 2000],
  ],
};

const scenes = {
  entrance: {
    id: 'entrance',
    name: '入门区',
    center: { x: 1250, y: 1500 },
    startYaw: -20,
    labels: ['入门区', '门洞', '过道'],
    links: [
      { to: 'toilet', yaw: -145, label: '去马桶区' },
      { to: 'shower', yaw: -35, label: '去淋浴区' },
    ],
  },
  toilet: {
    id: 'toilet',
    name: '马桶区',
    center: { x: 500, y: 520 },
    startYaw: 95,
    labels: ['马桶区', '左侧墙体', '顶部梁位'],
    links: [
      { to: 'entrance', yaw: -65, label: '返回入门区' },
      { to: 'shower', yaw: 22, label: '去淋浴区' },
    ],
  },
  shower: {
    id: 'shower',
    name: '淋浴区',
    center: { x: 1470, y: 450 },
    startYaw: 165,
    labels: ['淋浴区', '花洒墙', '隔断'],
    links: [
      { to: 'toilet', yaw: 160, label: '去马桶区' },
      { to: 'entrance', yaw: 70, label: '去入门区' },
    ],
  },
};

const state = {
  currentSceneId: 'entrance',
  style: 'french',
  yaw: 0,
  pitch: 0,
  fov: 95,
  textures: {},
  dragging: false,
  lastX: 0,
  lastY: 0,
};

function resizeViewer() {
  const dpr = window.devicePixelRatio || 1;
  const rect = viewer.getBoundingClientRect();
  viewer.width = Math.round(rect.width * dpr);
  viewer.height = Math.round(rect.height * dpr);
  vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function normalizeDeg(v) {
  let n = v % 360;
  if (n > 180) n -= 360;
  if (n < -180) n += 360;
  return n;
}

function makePanorama(scene, styleKey) {
  const palette = styles[styleKey];
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 1024;
  const ctx = c.getContext('2d');

  ctx.fillStyle = palette.wall;
  ctx.fillRect(0, 0, c.width, c.height * 0.55);
  ctx.fillStyle = palette.floor;
  ctx.fillRect(0, c.height * 0.55, c.width, c.height * 0.45);

  for (let x = 0; x < c.width; x += 256) {
    ctx.strokeStyle = `${palette.line}55`;
    ctx.lineWidth = x % 512 === 0 ? 3 : 1;
    ctx.beginPath();
    ctx.moveTo(x, c.height * 0.15);
    ctx.lineTo(c.width / 2, c.height * 0.9);
    ctx.stroke();
  }

  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 5;
  for (let x = 0; x <= c.width; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, c.height);
    ctx.stroke();
  }

  ctx.fillStyle = palette.accent;
  ctx.font = 'bold 62px sans-serif';
  ctx.fillText(`${styles[styleKey].name} | ${scene.name}`, 120, 120);

  scene.labels.forEach((label, idx) => {
    const px = 420 + idx * 1200;
    const py = 440 + (idx % 2) * 170;
    ctx.fillStyle = `${palette.line}aa`;
    ctx.fillRect(px - 110, py - 62, 300, 95);
    ctx.fillStyle = '#fff';
    ctx.font = '42px sans-serif';
    ctx.fillText(label, px - 90, py);
  });

  return c;
}

function ensureTextures() {
  state.textures = {};
  Object.values(scenes).forEach((scene) => {
    state.textures[scene.id] = makePanorama(scene, state.style);
  });
}

function renderPanorama() {
  const rect = viewer.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  vctx.clearRect(0, 0, w, h);

  const tex = state.textures[state.currentSceneId];
  const visibleW = tex.width * (state.fov / 360);
  const offsetX = ((state.yaw + 180) / 360) * tex.width - visibleW / 2;
  const pitchShift = (state.pitch / 90) * (tex.height * 0.2);
  const srcY = Math.max(0, Math.min(tex.height - tex.height * 0.75, tex.height * 0.12 + pitchShift));
  const srcH = tex.height * 0.75;

  if (offsetX < 0) {
    const first = -offsetX;
    vctx.drawImage(tex, tex.width - first, srcY, first, srcH, 0, 0, (first / visibleW) * w, h);
    vctx.drawImage(tex, 0, srcY, visibleW - first, srcH, (first / visibleW) * w, 0, ((visibleW - first) / visibleW) * w, h);
  } else if (offsetX + visibleW > tex.width) {
    const right = tex.width - offsetX;
    const remain = visibleW - right;
    vctx.drawImage(tex, offsetX, srcY, right, srcH, 0, 0, (right / visibleW) * w, h);
    vctx.drawImage(tex, 0, srcY, remain, srcH, (right / visibleW) * w, 0, (remain / visibleW) * w, h);
  } else {
    vctx.drawImage(tex, offsetX, srcY, visibleW, srcH, 0, 0, w, h);
  }
}

function renderHotspots() {
  hotspotsWrap.innerHTML = '';
  const rect = viewer.getBoundingClientRect();
  const current = scenes[state.currentSceneId];
  current.links.forEach((link) => {
    const diff = normalizeDeg(link.yaw - state.yaw);
    if (Math.abs(diff) > state.fov / 2) return;
    const x = ((diff / state.fov) + 0.5) * rect.width;
    const y = rect.height * 0.62;
    const btn = document.createElement('button');
    btn.className = 'hotspot';
    btn.textContent = link.label;
    btn.style.left = `${x}px`;
    btn.style.top = `${y}px`;
    btn.onclick = () => enterScene(link.to);
    hotspotsWrap.appendChild(btn);
  });
}

function drawRoomButtons() {
  roomJump.innerHTML = '';
  Object.values(scenes).forEach((scene) => {
    const b = document.createElement('button');
    b.textContent = scene.name;
    b.classList.toggle('active', scene.id === state.currentSceneId);
    b.onclick = () => enterScene(scene.id);
    roomJump.appendChild(b);
  });
}

function renderMinimap() {
  const w = minimap.width;
  const h = minimap.height;
  mctx.clearRect(0, 0, w, h);
  mctx.fillStyle = '#0f151b';
  mctx.fillRect(0, 0, w, h);

  const pad = 20;
  const scale = Math.min((w - pad * 2) / floorPlan.bounds.w, (h - pad * 2) / floorPlan.bounds.h);
  const ox = (w - floorPlan.bounds.w * scale) / 2;
  const oy = (h - floorPlan.bounds.h * scale) / 2;

  mctx.strokeStyle = '#8da5b3';
  mctx.lineWidth = 2;
  floorPlan.walls.forEach(([x1, y1, x2, y2]) => {
    mctx.beginPath();
    mctx.moveTo(ox + x1 * scale, oy + y1 * scale);
    mctx.lineTo(ox + x2 * scale, oy + y2 * scale);
    mctx.stroke();
  });

  const scene = scenes[state.currentSceneId];
  const px = ox + scene.center.x * scale;
  const py = oy + scene.center.y * scale;

  mctx.fillStyle = '#4dd0e1';
  mctx.beginPath();
  mctx.arc(px, py, 7, 0, Math.PI * 2);
  mctx.fill();

  const rad = (state.yaw * Math.PI) / 180;
  const len = 24;
  mctx.strokeStyle = '#4dd0e1';
  mctx.lineWidth = 3;
  mctx.beginPath();
  mctx.moveTo(px, py);
  mctx.lineTo(px + Math.sin(rad) * len, py - Math.cos(rad) * len);
  mctx.stroke();

  mctx.fillStyle = '#d7e6ee';
  mctx.font = '14px sans-serif';
  mctx.fillText(`当前：${scene.name} | 朝向：${Math.round(state.yaw)}° | 风格：${styles[state.style].name}`, 14, 18);
}

function renderAll() {
  renderPanorama();
  renderHotspots();
  drawRoomButtons();
  renderMinimap();
}

function enterScene(id) {
  state.currentSceneId = id;
  state.yaw = scenes[id].startYaw;
  state.pitch = 0;
  renderAll();
}

function setupInteraction() {
  viewer.addEventListener('mousedown', (e) => {
    state.dragging = true;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
  });
  window.addEventListener('mouseup', () => { state.dragging = false; });
  window.addEventListener('mousemove', (e) => {
    if (!state.dragging) return;
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.yaw = normalizeDeg(state.yaw + dx * 0.18);
    state.pitch = Math.max(-60, Math.min(60, state.pitch + dy * 0.12));
    renderAll();
  });

  viewer.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.fov = Math.max(55, Math.min(125, state.fov + e.deltaY * 0.02));
    renderAll();
  }, { passive: false });
}

styleSelect.addEventListener('change', () => {
  state.style = styleSelect.value;
  ensureTextures();
  renderAll();
});

window.addEventListener('resize', () => {
  resizeViewer();
  renderAll();
});

resizeViewer();
ensureTextures();
setupInteraction();
enterScene(state.currentSceneId);
