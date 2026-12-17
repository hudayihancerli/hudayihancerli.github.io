import { CONFIG, resolveTypeId } from './config.js';

export function createInitialState() {
  return {
    worldInitialized: false,
    nextItemId: 1,
    player: { ...CONFIG.HUB },
    geoData: [],
    inventory: [],
    depositedItems: [],
    collection: {},
    score: 0
  };
}

export function loadGameState() {
  const state = createInitialState();
  try {
    const saved = localStorage.getItem(CONFIG.STORAGE_KEY);
    if (!saved) return state;
    const parsed = JSON.parse(saved);
    if ([2, 3, 4, CONFIG.STATE_VERSION].includes(parsed.version)) {
      if (parsed.player && Number.isFinite(parsed.player.lat) && Number.isFinite(parsed.player.lng)) {
        state.player = parsed.player;
      }
      if (Array.isArray(parsed.geoData)) {
        state.geoData = parsed.geoData
          .filter(item => hasCoordinates(item.coords))
          .map((item, index) => normalizeItem(item, index, 'world'));
      }
      if (Array.isArray(parsed.inventory)) {
        state.inventory = parsed.inventory.map((item, index) => normalizeItem(item, index, 'carry'));
      }
      if (Array.isArray(parsed.depositedItems)) {
        state.depositedItems = parsed.depositedItems
          .filter(item => hasCoordinates(item.coords))
          .map((item, index) => {
            const normalized = normalizeItem(item, index, 'dropped');
            return {
              ...normalized,
              poolId: CONFIG.ITEM_TYPES[item.poolId] ? item.poolId : normalized.typeId
            };
          });
      }
      if (parsed.collection && typeof parsed.collection === 'object') {
        state.collection = Object.entries(parsed.collection).reduce((collection, [type, count]) => {
          if (!Number.isFinite(count) || count <= 0) return collection;
          const typeId = resolveTypeId(type);
          collection[typeId] = (collection[typeId] || 0) + count;
          return collection;
        }, {});
      }
      if (Number.isFinite(parsed.score)) state.score = parsed.score;
      const savedNextId = Number.isFinite(parsed.nextItemId) ? parsed.nextItemId : 1;
      const existingIds = [...state.geoData, ...state.inventory, ...state.depositedItems]
        .map(item => Number(item.id.match(/(\d+)$/)?.[1]) || 0);
      state.nextItemId = Math.max(savedNextId, ...existingIds.map(id => id + 1));
      state.worldInitialized = parsed.worldInitialized === true;
    }
  } catch (error) {
    console.warn('Kayıtlı oyun verisi okunamadı.', error);
  }
  return state;
}

function normalizeItem(item, index, prefix) {
  const typeId = CONFIG.ITEM_TYPES[item.typeId] ? item.typeId : resolveTypeId(item.type);
  return {
    id: String(item.id || `${prefix}-${index + 1}`),
    typeId,
    color: CONFIG.ITEM_TYPES[typeId].color,
    ...(Array.isArray(item.coords) ? { coords: item.coords } : {})
  };
}

function hasCoordinates(coords) {
  return Array.isArray(coords) &&
    coords.length === 2 &&
    coords.every(Number.isFinite);
}
export function loadHighScore() {
  try {
    const stored = Number(localStorage.getItem(CONFIG.HIGH_SCORE_KEY));
    return Number.isFinite(stored) ? stored : 0;
  } catch (error) {
    console.warn('Rekor skor okunamadı.', error);
    return 0;
  }
}

export function saveGameState(state) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify({
      version: CONFIG.STATE_VERSION,
      ...state
    }));
  } catch (error) {
    console.warn('Oyun durumu kaydedilemedi.', error);
  }
}

export function saveHighScore(score) {
  try {
    localStorage.setItem(CONFIG.HIGH_SCORE_KEY, String(score));
  } catch (error) {
    console.warn('Rekor skor kaydedilemedi.', error);
  }
}

export function clearGameState() {
  try {
    localStorage.removeItem(CONFIG.STORAGE_KEY);
  } catch (error) {
    console.warn('Kayıtlı oyun temizlenemedi.', error);
  }
}
