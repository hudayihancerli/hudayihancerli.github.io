import { CONFIG, distanceMeters, levelForScore } from './config.js';

export function createRenderer() {
  const hudScore = document.getElementById('score');
  const hudHighScore = document.getElementById('highScore');
  const hudLevel = document.getElementById('level');
  const hudProgress = document.getElementById('levelProgress');
  const hudProgressLabel = document.getElementById('levelProgressLabel');
  const hudInventory = document.getElementById('inventory');
  const hudCarryCount = document.getElementById('carryCount');
  const hudCollection = document.getElementById('collection');
  const hudNearest = document.getElementById('nearestItem');
  const hudMessage = document.getElementById('gameMessage');
  const levelBanner = document.getElementById('levelBanner');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const worldMarkers = new Map();
  const carriedMarkers = new Map();
  const depositedMarkers = new Map();
  let map = null;
  let playerMarker = null;
  let arrowLine = null;
  let activeNearestId = null;
  let messageTimeout = null;
  let bannerTimeout = null;
  let lastCarriedMarkerUpdate = 0;

  function makeItemIcon(typeId, carried = false) {
    const type = CONFIG.ITEM_TYPES[typeId];
    return L.divIcon({
      className: carried ? 'carried-item-icon' : 'world-item-icon',
      html: `<span class="item-symbol ${typeId}" style="--item-color:${type.color};--item-border-width:${CONFIG.ITEM_MARKER_BORDER_WEIGHT}px">${type.icon}</span>`,
      iconSize: carried ? [CONFIG.CARRIED_ICON_SIZE, CONFIG.CARRIED_ICON_SIZE] : [CONFIG.ITEM_ICON_SIZE, CONFIG.ITEM_ICON_SIZE],
      iconAnchor: carried
        ? [CONFIG.CARRIED_ICON_SIZE / 2, CONFIG.CARRIED_ICON_SIZE / 2]
        : [CONFIG.ITEM_ICON_SIZE / 2, CONFIG.ITEM_ICON_SIZE / 2]
    });
  }

  function markerForItem(item, deposited = false) {
    const marker = L.marker(item.coords, {
      icon: makeItemIcon(item.typeId, deposited),
      keyboard: false,
      interactive: true
    }).addTo(map);
    const type = CONFIG.ITEM_TYPES[item.typeId];
    marker.itemTypeId = item.typeId;
    marker.bindTooltip(`${type.icon} ${type.label}`);
    return marker;
  }

  function initMap(player, worldItems, carriedItems, droppedItems) {
    map = L.map('map', {
      zoom: CONFIG.MAP_ZOOM,
      minZoom: CONFIG.MAP_MIN_ZOOM,
      maxZoom: CONFIG.MAP_MAX_ZOOM,
      zoomControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      touchZoom: false,
      keyboard: false
    }).setView([player.lat, player.lng], CONFIG.MAP_ZOOM);

    L.tileLayer(CONFIG.MAP_TILE_URL, {
      attribution: CONFIG.MAP_ATTRIBUTION
    }).addTo(map);

    Object.entries(CONFIG.ITEM_TYPES).forEach(([typeId, type]) => {
      const [latOffset, lngOffset] = type.poolOffset;
      const coords = [CONFIG.HUB.lat + latOffset, CONFIG.HUB.lng + lngOffset];
      L.marker(coords, {
        icon: L.divIcon({
          className: 'depot-icon',
          html: `<div class="depot-pool" style="--pool-color:${type.color}"><span>${type.icon}</span></div>`,
          iconSize: CONFIG.POOL_ICON_SIZE,
          iconAnchor: [CONFIG.POOL_ICON_SIZE[0] / 2, CONFIG.POOL_ICON_SIZE[1] / 2]
        }),
        keyboard: false
      }).addTo(map);
    });

    playerMarker = L.circleMarker([player.lat, player.lng], {
      radius: CONFIG.PLAYER_MARKER_RADIUS,
      color: '#ffffff',
      weight: CONFIG.PLAYER_MARKER_BORDER_WEIGHT,
      fillColor: CONFIG.PLAYER_MARKER_COLOR,
      fillOpacity: 1
    }).addTo(map).bindTooltip('Sen');

    worldItems.forEach(drawWorldItem);
    droppedItems.forEach(drawDepositedItem);
    updateCarriedItems(carriedItems, player);
  }

  function drawWorldItem(item) {
    if (!worldMarkers.has(item.id)) worldMarkers.set(item.id, markerForItem(item));
  }

  function removeWorldItem(itemId) {
    const marker = worldMarkers.get(itemId);
    if (marker) map.removeLayer(marker);
    worldMarkers.delete(itemId);
    if (activeNearestId === itemId) activeNearestId = null;
  }

  function drawDepositedItem(item) {
    if (!depositedMarkers.has(item.id)) {
      depositedMarkers.set(item.id, markerForItem(item, true));
    }
  }

  function updateCarriedItems(items, player) {
    const ids = new Set(items.map(item => item.id));
    carriedMarkers.forEach((marker, id) => {
      if (!ids.has(id)) {
        map.removeLayer(marker);
        carriedMarkers.delete(id);
      }
    });
    items.forEach((item, index) => {
      let marker = carriedMarkers.get(item.id);
      if (!marker) {
        marker = markerForItem(item, true);
        carriedMarkers.set(item.id, marker);
      }
      const angle = CONFIG.FULL_CIRCLE_RADIANS * index / Math.max(items.length, 1);
      const latitudeRadians = player.lat * CONFIG.RADIANS_PER_DEGREE;
      const lat = player.lat + Math.sin(angle) * CONFIG.CARRIED_ITEM_RADIUS_METERS / CONFIG.METERS_PER_LATITUDE_DEGREE;
      const lng = player.lng + Math.cos(angle) * CONFIG.CARRIED_ITEM_RADIUS_METERS /
        (CONFIG.METERS_PER_LATITUDE_DEGREE * Math.cos(latitudeRadians));
      marker.setLatLng([lat, lng]);
    });
  }

  function updatePlayer(player, carriedItems) {
    playerMarker.setLatLng([player.lat, player.lng]);
    if (distanceMeters(player, map.getCenter()) >= CONFIG.MAP_RECENTER_DISTANCE_METERS) {
      map.setView([player.lat, player.lng], map.getZoom(), { animate: false });
    }
    const now = performance.now();
    if (now - lastCarriedMarkerUpdate >= CONFIG.CARRIED_MARKER_UPDATE_INTERVAL_MS) {
      updateCarriedItems(carriedItems, player);
      lastCarriedMarkerUpdate = now;
    }
  }

  function updateNearest(item, distance, player = null) {
    if (activeNearestId !== (item?.id ?? null)) {
      const previous = worldMarkers.get(activeNearestId);
      if (previous) {
        const type = CONFIG.ITEM_TYPES[previous.itemTypeId];
        previous.getElement()?.querySelector('.item-symbol')?.classList.remove('is-nearest');
        previous.closeTooltip();
        previous.bindTooltip(`${type.icon} ${type.label}`);
      }

      activeNearestId = item?.id ?? null;
      const current = item ? worldMarkers.get(item.id) : null;
      if (current && item) {
        const type = CONFIG.ITEM_TYPES[item.typeId];
        current.getElement()?.querySelector('.item-symbol')?.classList.add('is-nearest');
        current.bindTooltip(`Q · ${type.icon} ${type.label}`, {
          permanent: true,
          direction: 'top',
          className: 'item-hint'
        }).openTooltip();
      }
    }

    if (!item) {
      hudNearest.textContent = 'Yakındaki eşya: Yok';
      if (arrowLine) {
        map.removeLayer(arrowLine);
        arrowLine = null;
      }
      return;
    }

    const type = CONFIG.ITEM_TYPES[item.typeId];
    hudNearest.textContent = `Yakındaki eşya: ${type.icon} ${type.label} (${Math.round(distance)} m) · Q`;
    const currentPlayer = player ?? playerMarker.getLatLng();
    const playerCoords = [currentPlayer.lat, currentPlayer.lng];
    if (!arrowLine) {
      arrowLine = L.polyline([playerCoords, item.coords], {
        color: CONFIG.NEAREST_LINE_COLOR,
        weight: CONFIG.NEAREST_LINE_WEIGHT,
        dashArray: CONFIG.NEAREST_LINE_DASH
      }).addTo(map);
    } else {
      arrowLine.setLatLngs([playerCoords, item.coords]);
    }
  }

  function renderHud(state, highScore) {
    const level = levelForScore(state.score);
    const currentLevel = CONFIG.LEVELS[level - 1];
    const nextLevel = CONFIG.LEVELS[level];
    const progressStart = currentLevel.threshold;
    const progressEnd = nextLevel?.threshold ?? progressStart + CONFIG.LAST_LEVEL_PROGRESS_RANGE;
    const progress = Math.max(0, state.score - progressStart);
    const progressPercent = Math.min(100, progress / (progressEnd - progressStart) * 100);
    hudScore.textContent = `${state.score} puan`;
    hudHighScore.textContent = `Rekor: ${highScore} puan`;
    hudLevel.textContent = `Seviye ${level}`;
    hudProgress.firstElementChild.style.width = `${progressPercent}%`;
    hudProgress.setAttribute('aria-valuenow', String(Math.round(progressPercent)));
    hudProgressLabel.textContent = nextLevel ? `${state.score} / ${nextLevel.threshold}` : `${state.score} / MAX`;
    hudCarryCount.textContent = `${state.inventory.length} / ${CONFIG.MAX_CARRY}`;
    hudCarryCount.classList.toggle('is-full', state.inventory.length >= CONFIG.MAX_CARRY);
    hudInventory.textContent = Object.entries(CONFIG.ITEM_TYPES)
      .map(([typeId, type]) => {
        const count = state.inventory.filter(item => item.typeId === typeId).length;
        return count ? `${type.icon} x${count}` : null;
      })
      .filter(Boolean)
      .join(' · ') || 'Boş';
    const collected = Object.entries(state.collection)
      .filter(([, count]) => count > 0)
      .map(([typeId, count]) => `${CONFIG.ITEM_TYPES[typeId].icon} ${CONFIG.ITEM_TYPES[typeId].label}: ${count}`);
    hudCollection.textContent = collected.join(' · ') || 'Henüz teslim edilen eşya yok';
  }

  function showMessage(message) {
    hudMessage.textContent = message;
    clearTimeout(messageTimeout);
    messageTimeout = setTimeout(() => {
      hudMessage.textContent = 'WASD: Yürü · Q: Al · E: Havuz alanına bırak · M: Ses';
    }, CONFIG.MESSAGE_DURATION_MS);
  }

  function showLevelBanner(level) {
    levelBanner.textContent = `SEVİYE ${level}`;
    levelBanner.classList.add('is-visible');
    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => levelBanner.classList.remove('is-visible'), CONFIG.LEVEL_BANNER_DURATION_MS);
  }

  function showFloatingScore(points, coords) {
    const positive = points > 0;
    const marker = L.marker(coords, {
      icon: L.divIcon({
        className: 'score-popup-icon',
        html: `<span class="score-float ${positive ? 'is-positive' : 'is-negative'}">${positive ? '+' : ''}${points}</span>`,
        iconSize: CONFIG.SCORE_POPUP_ICON_SIZE,
        iconAnchor: CONFIG.SCORE_POPUP_ICON_ANCHOR
      }),
      keyboard: false,
      interactive: false
    }).addTo(map);
    setTimeout(() => map.removeLayer(marker), CONFIG.FLOATING_SCORE_DURATION_MS);
  }

  function setPaused(paused) {
    pauseOverlay.classList.toggle('is-visible', paused);
    pauseOverlay.setAttribute('aria-hidden', String(!paused));
  }

  return {
    initMap,
    drawWorldItem,
    removeWorldItem,
    drawDepositedItem,
    updateCarriedItems,
    updatePlayer,
    updateNearest,
    renderHud,
    showMessage,
    showLevelBanner,
    showFloatingScore,
    setPaused
  };
}
