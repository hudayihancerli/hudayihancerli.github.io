const startBtn = document.getElementById('clickableCircle');
const home = document.getElementById('home');
const mapWrap = document.getElementById('mapWrap');
const hudScore = document.getElementById('score');
const hudLevel = document.getElementById('level');
const hudProgress = document.getElementById('levelProgress');
const hudInventory = document.getElementById('inventory');
const hudCollection = document.getElementById('collection');
const hudNearest = document.getElementById('nearestItem');
const hudMessage = document.getElementById('gameMessage');

const STORAGE_KEY = 'gameState';
const STATE_VERSION = 2;
const PICKUP_RADIUS_METERS = 20;
const DELIVERY_RADIUS_METERS = 35;
const BASE_MOVE_SPEED = 90;
const MAX_MOVE_SPEED = 150;
const BASE_INVENTORY_CAPACITY = 3;
const MAX_INVENTORY_CAPACITY = 8;
const LEVEL_SCORE = 100;
const ITEM_VALUE = 10;
const SPAWN_RADIUS_METERS = 500;
const HUB = { lat: 41.015137, lng: 28.979530 };

let map;
let playerMarker;
let hubMarker;
let arrowLine = null;
let geoData = [];
let worldInitialized = false;
let inventory = [];
let inventoryMarkers = [];
let depositedItems = [];
let collection = {};
let score = 0;
let player = { ...HUB };
let keys = { w: false, s: false, a: false, d: false };
let lastFrameTime = null;
let lastSaveTime = 0;
let messageTimeout;
let gameStarted = false;

const saved = localStorage.getItem(STORAGE_KEY);
if (saved) {
  try {
    const parsed = JSON.parse(saved);
    if (parsed.version === STATE_VERSION) {
      if (parsed.player) player = parsed.player;
      if (Array.isArray(parsed.geoData)) geoData = parsed.geoData;
      worldInitialized = parsed.worldInitialized === true;
      if (Array.isArray(parsed.inventory)) inventory = parsed.inventory;
      if (Array.isArray(parsed.depositedItems)) depositedItems = parsed.depositedItems;
      if (parsed.collection && typeof parsed.collection === 'object') collection = parsed.collection;
      if (Number.isFinite(parsed.score)) score = parsed.score;
    }
  } catch (error) {
    console.warn('LocalStorage yükleme hatası', error);
  }
}

startBtn.addEventListener('click', async () => {
  if (gameStarted) return;
  gameStarted = true;
  home.style.display = 'none';
  mapWrap.style.display = 'block';
  try {
    await loadObjects();
    initMap();
    renderHud();
    showMessage('Eşyaları topla, havuz alanına bırak ve puan kazan.');
  } catch (error) {
    console.error('Oyun verileri yüklenemedi.', error);
    gameStarted = false;
    home.style.display = 'flex';
    mapWrap.style.display = 'none';
    document.getElementById('statusText').textContent = 'Oyun verileri yüklenemedi. Sayfayı yenileyip tekrar deneyin.';
  }
});

startBtn.addEventListener('keydown', event => {
  if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    startBtn.click();
  }
});

async function loadObjects() {
  if (worldInitialized) return;

  const response = await fetch('objects.json');
  if (!response.ok) throw new Error(`objects.json yüklenemedi (${response.status})`);
  const templates = await response.json();
  if (!Array.isArray(templates) || templates.length === 0) {
    throw new Error('objects.json boş veya geçersiz.');
  }

  geoData = templates.map((item, index) => {
    const coords = offsetCoordinates(HUB, Math.random() * SPAWN_RADIUS_METERS, Math.random() * Math.PI * 2);
    return {
      id: item.id || `item-${index}`,
      type: item.type,
      color: item.color,
      coords: [coords.lat, coords.lng]
    };
  });
  worldInitialized = true;
  saveData();
}

function initMap() {
  map = L.map('map', {
    zoom: 16,
    minZoom: 14,
    maxZoom: 18,
    zoomControl: false,
    dragging: false,
    scrollWheelZoom: false,
    doubleClickZoom: false,
    boxZoom: false,
    touchZoom: false,
    keyboard: false,
    tap: false
  }).setView([player.lat, player.lng], 16);
  map.dragging.disable();
  map.scrollWheelZoom.disable();
  map.doubleClickZoom.disable();
  map.boxZoom.disable();
  map.touchZoom.disable();
  map.keyboard.disable();

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  hubMarker = L.marker([HUB.lat, HUB.lng], {
    icon: L.divIcon({
      className: 'depot-icon',
      html: '<div class="depot-pool"></div>',
      iconSize: [144, 96],
      iconAnchor: [72, 48]
    }),
    keyboard: false
  }).addTo(map);

  playerMarker = L.circleMarker([player.lat, player.lng], {
    radius: 10,
    color: '#ffffff',
    weight: 2,
    fillColor: '#ef4444',
    fillOpacity: 1
  }).addTo(map).bindTooltip('Sen');

  geoData.forEach(item => {
    item.marker = L.circleMarker(item.coords, {
      radius: 8,
      color: item.color,
      fillColor: item.color,
      fillOpacity: 0.9
    }).addTo(map).bindTooltip(item.type);
  });

  depositedItems.forEach(item => {
    item.marker = L.circleMarker(item.coords, {
      radius: 8,
      color: item.color,
      fillColor: item.color,
      fillOpacity: 1,
      weight: 2
    }).addTo(map).bindTooltip(`Bırakılan: ${item.type}`);
  });
  renderInventoryMarkers();

  requestAnimationFrame(gameLoop);
}

document.body.addEventListener('keydown', event => {
  if (event.code.startsWith('Arrow')) event.preventDefault();
  if (event.repeat) return;

  switch (event.code) {
    case 'KeyW':
    case 'ArrowUp':
      keys.w = true;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.s = true;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      keys.a = true;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.d = true;
      break;
    case 'KeyQ':
      collectNearestItem();
      break;
    case 'KeyE':
      deliverInventory();
      break;
  }
});

document.body.addEventListener('keyup', event => {
  switch (event.code) {
    case 'KeyW':
    case 'ArrowUp':
      keys.w = false;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.s = false;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      keys.a = false;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.d = false;
      break;
  }
});

window.addEventListener('blur', () => {
  keys = { w: false, s: false, a: false, d: false };
});

function collectNearestItem() {
  if (inventory.length >= inventoryCapacity()) {
    showMessage(`Envanter dolu (${inventory.length}/${inventoryCapacity()}).`);
    return;
  }

  const nearest = getNearestItem();
  if (!nearest || distanceMeters(player, nearest.coords) > PICKUP_RADIUS_METERS) {
    showMessage('Yakınında alınabilecek eşya yok.');
    return;
  }

  inventory.push({ id: nearest.id, type: nearest.type, color: nearest.color });
  map.removeLayer(nearest.marker);
  geoData = geoData.filter(item => item !== nearest);
  renderInventoryMarkers();
  showMessage(`${nearest.type} envantere eklendi.`);
  renderHud();
  saveData();
}

function deliverInventory() {
  if (distanceMeters(player, [HUB.lat, HUB.lng]) > DELIVERY_RADIUS_METERS) {
    showMessage('Eşyaları bırakmak için havuz alanına yaklaş.');
    return;
  }
  if (inventory.length === 0) {
    showMessage('Teslim edilecek eşya yok.');
    return;
  }

  const deliveredCount = inventory.length;
  inventory.forEach(item => {
    collection[item.type] = (collection[item.type] || 0) + 1;
    const coords = offsetCoordinates(HUB, Math.random() * 25, Math.random() * Math.PI * 2);
    const depositedItem = {
      id: item.id,
      type: item.type,
      color: item.color,
      coords: [coords.lat, coords.lng]
    };
    depositedItem.marker = L.circleMarker(depositedItem.coords, {
      radius: 8,
      color: depositedItem.color,
      fillColor: depositedItem.color,
      fillOpacity: 1,
      weight: 2
    }).addTo(map).bindTooltip(`Bırakılan: ${depositedItem.type}`);
    depositedItems.push(depositedItem);
  });
  score += deliveredCount * ITEM_VALUE;
  inventory = [];
  renderInventoryMarkers();

  const oldLevel = levelForScore(score - deliveredCount * ITEM_VALUE);
  const newLevel = levelForScore(score);
  if (newLevel > oldLevel) {
    showMessage(`Seviye ${newLevel}! Kapasite ve hareket hızın arttı.`);
  } else {
    showMessage(`${deliveredCount} eşya teslim edildi. +${deliveredCount * ITEM_VALUE} puan!`);
  }

  renderHud();
  saveData();
}

function getNearestItem() {
  let nearest = null;
  let minimumDistance = Infinity;
  geoData.forEach(item => {
    const distance = distanceMeters(player, item.coords);
    if (distance < minimumDistance) {
      minimumDistance = distance;
      nearest = item;
    }
  });
  return nearest;
}

function updateNearestIndicator() {
  const nearest = getNearestItem();
  if (!nearest) {
    hudNearest.textContent = 'Yakındaki eşya: Yok';
    if (arrowLine) {
      map.removeLayer(arrowLine);
      arrowLine = null;
    }
    return;
  }

  const distance = Math.round(distanceMeters(player, nearest.coords));
  hudNearest.textContent = `En yakın: ${nearest.type} (${distance} m)`;
  if (!arrowLine) {
    arrowLine = L.polyline([[player.lat, player.lng], nearest.coords], {
      color: '#16a34a',
      weight: 2,
      dashArray: '5,5'
    }).addTo(map);
  } else {
    arrowLine.setLatLngs([[player.lat, player.lng], nearest.coords]);
  }
}

function gameLoop(timestamp) {
  const deltaTime = lastFrameTime === null ? 0 : Math.min((timestamp - lastFrameTime) / 1000, 0.1);
  lastFrameTime = timestamp;

  let dx = Number(keys.d) - Number(keys.a);
  let dy = Number(keys.w) - Number(keys.s);
  const magnitude = Math.hypot(dx, dy);
  if (magnitude > 0) {
    dx /= magnitude;
    dy /= magnitude;
    const distance = movementSpeed() * deltaTime;
    const latitudeRadians = player.lat * Math.PI / 180;
    player.lat += dy * distance / 111320;
    player.lng += dx * distance / (111320 * Math.cos(latitudeRadians));
    playerMarker.setLatLng([player.lat, player.lng]);
    map.setView([player.lat, player.lng], map.getZoom(), { animate: false });
  }

  updateInventoryMarkers();
  updateNearestIndicator();
  if (timestamp - lastSaveTime > 1000) {
    saveData();
    lastSaveTime = timestamp;
  }
  requestAnimationFrame(gameLoop);
}

function renderInventoryMarkers() {
  inventoryMarkers.forEach(marker => map.removeLayer(marker));
  inventoryMarkers = inventory.map(item => L.circleMarker([player.lat, player.lng], {
    radius: 6,
    color: '#fff',
    weight: 1,
    fillColor: item.color,
    fillOpacity: 1
  }).addTo(map).bindTooltip(`Taşınıyor: ${item.type}`));
  updateInventoryMarkers();
}

function updateInventoryMarkers() {
  inventoryMarkers.forEach((marker, index) => {
    const angle = (Math.PI * 2 * index) / Math.max(inventoryMarkers.length, 1);
    marker.setLatLng(offsetCoordinates(player, 22, angle));
  });
}

function renderHud() {
  const level = levelForScore(score);
  const progress = score % LEVEL_SCORE;
  hudScore.textContent = `${score} puan`;
  hudLevel.textContent = `Seviye ${level}`;
  hudProgress.firstElementChild.style.width = `${progress}%`;
  hudProgress.setAttribute('aria-valuenow', String(progress));
  hudInventory.textContent = `${inventory.length}/${inventoryCapacity()} · ${
    inventory.length ? inventory.map(item => item.type).join(', ') : 'Boş'
  }`;

  const collectedTypes = Object.entries(collection).filter(([, count]) => count > 0);
  hudCollection.textContent = collectedTypes.length
    ? collectedTypes.map(([type, count]) => `${type}: ${count}`).join(' · ')
    : 'Henüz teslim edilen eşya yok';
}

function showMessage(message) {
  hudMessage.textContent = message;
  clearTimeout(messageTimeout);
  messageTimeout = setTimeout(() => {
    hudMessage.textContent = 'WASD: Yürü · Q: Al · E: Havuz alanına bırak';
  }, 3000);
}

function levelForScore(totalScore) {
  return Math.floor(totalScore / LEVEL_SCORE) + 1;
}

function inventoryCapacity() {
  return Math.min(BASE_INVENTORY_CAPACITY + levelForScore(score) - 1, MAX_INVENTORY_CAPACITY);
}

function movementSpeed() {
  return Math.min(BASE_MOVE_SPEED + (levelForScore(score) - 1) * 5, MAX_MOVE_SPEED);
}

function distanceMeters(first, second) {
  const secondLatitude = Array.isArray(second) ? second[0] : second.lat;
  const secondLongitude = Array.isArray(second) ? second[1] : second.lng;
  const latitudeRadians = (first.lat + secondLatitude) / 2 * Math.PI / 180;
  const latitudeDistance = (first.lat - secondLatitude) * 111320;
  const longitudeDistance = (first.lng - secondLongitude) * 111320 * Math.cos(latitudeRadians);
  return Math.hypot(latitudeDistance, longitudeDistance);
}

function offsetCoordinates(origin, distance, angle) {
  const latitudeRadians = origin.lat * Math.PI / 180;
  return {
    lat: origin.lat + Math.sin(angle) * distance / 111320,
    lng: origin.lng + Math.cos(angle) * distance / (111320 * Math.cos(latitudeRadians))
  };
}

function saveData() {
  try {
    const state = {
      version: STATE_VERSION,
      worldInitialized,
      player,
      geoData: geoData.map(({ id, type, color, coords }) => ({ id, type, color, coords })),
      inventory,
      depositedItems: depositedItems.map(({ id, type, color, coords }) => ({ id, type, color, coords })),
      collection,
      score
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('LocalStorage kaydedilemedi.', error);
  }
}
