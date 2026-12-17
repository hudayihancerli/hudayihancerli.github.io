export const CONFIG = Object.freeze({
  STORAGE_KEY: 'pool-collector-state',
  HIGH_SCORE_KEY: 'pool-collector-best-score',
  STATE_VERSION: 5,
  MAX_CARRY: 10,
  CORRECT_POOL_POINTS: 10,
  WRONG_POOL_POINTS: -5,
  PICKUP_RADIUS_METERS: 20,
  DELIVERY_RADIUS_METERS: 35,
  POOL_ITEM_RADIUS_METERS: 14,
  SPAWN_RADIUS_METERS: 500,
  CARRIED_ITEM_RADIUS_METERS: 22,
  MAX_FRAME_DELTA_SECONDS: 0.1,
  MAP_RECENTER_DISTANCE_METERS: 35,
  CARRIED_MARKER_UPDATE_INTERVAL_MS: 80,
  NEAREST_UPDATE_INTERVAL_MS: 150,
  AUTOSAVE_INTERVAL_MS: 1000,
  MESSAGE_DURATION_MS: 3000,
  LEVEL_BANNER_DURATION_MS: 1800,
  FLOATING_SCORE_DURATION_MS: 1100,
  FULL_CIRCLE_RADIANS: Math.PI * 2,
  METERS_PER_LATITUDE_DEGREE: 111320,
  RADIANS_PER_DEGREE: Math.PI / 180,
  MAP_ZOOM: 16,
  MAP_MIN_ZOOM: 14,
  MAP_MAX_ZOOM: 18,
  PLAYER_MARKER_RADIUS: 10,
  ITEM_ICON_SIZE: 36,
  CARRIED_ICON_SIZE: 24,
  POOL_ICON_SIZE: [144, 96],
  SCORE_POPUP_ICON_SIZE: [70, 32],
  SCORE_POPUP_ICON_ANCHOR: [35, 32],
  LAST_LEVEL_PROGRESS_RANGE: 100,
  MAP_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  MAP_ATTRIBUTION: '&copy; OpenStreetMap contributors',
  ITEM_MARKER_BORDER_WEIGHT: 2,
  PLAYER_MARKER_BORDER_WEIGHT: 2,
  PLAYER_MARKER_COLOR: '#ef4444',
  NEAREST_LINE_COLOR: '#16a34a',
  NEAREST_LINE_WEIGHT: 2,
  NEAREST_LINE_DASH: '5,5',
  HUB: { lat: 41.015137, lng: 28.979530 },
  ITEM_TYPES: {
    star: { label: 'Yıldız', icon: '★', color: '#fbbf24', poolOffset: [0, 0] },
    heart: { label: 'Kalp', icon: '♥', color: '#fb7185', poolOffset: [0.00075, 0] },
    diamond: { label: 'Elmas', icon: '◆', color: '#60a5fa', poolOffset: [0, 0.001] }
  },
  LEVELS: [
    { threshold: 0, itemCount: 8, typeIds: ['star'], speed: 90 },
    { threshold: 100, itemCount: 12, typeIds: ['star', 'heart'], speed: 105 },
    { threshold: 250, itemCount: 16, typeIds: ['star', 'heart', 'diamond'], speed: 120 },
    { threshold: 450, itemCount: 20, typeIds: ['star', 'heart', 'diamond'], speed: 135 },
    { threshold: 700, itemCount: 24, typeIds: ['star', 'heart', 'diamond'], speed: 150 }
  ],
  AUDIO: {
    pickup: 680,
    correct: 740,
    wrong: 220,
    gain: 0.08,
    minimumGain: 0.001,
    durationSeconds: 0.12
  },
  JOYSTICK_RADIUS_FACTOR: 0.38
});

export function resolveTypeId(type) {
  if (type === 'Star' || type === 'star') return 'star';
  if (type === 'Heart' || type === 'heart') return 'heart';
  return 'diamond';
}

export function poolCoordinates(typeId) {
  const [latitudeOffset, longitudeOffset] = CONFIG.ITEM_TYPES[typeId].poolOffset;
  return [CONFIG.HUB.lat + latitudeOffset, CONFIG.HUB.lng + longitudeOffset];
}

export function offsetCoordinates(origin, distance, angle) {
  const latitudeRadians = origin.lat * CONFIG.RADIANS_PER_DEGREE;
  return {
    lat: origin.lat + Math.sin(angle) * distance / CONFIG.METERS_PER_LATITUDE_DEGREE,
    lng: origin.lng + Math.cos(angle) * distance /
      (CONFIG.METERS_PER_LATITUDE_DEGREE * Math.cos(latitudeRadians))
  };
}

export function distanceMeters(first, second) {
  const secondLatitude = Array.isArray(second) ? second[0] : second.lat;
  const secondLongitude = Array.isArray(second) ? second[1] : second.lng;
  const latitudeRadians = (first.lat + secondLatitude) / 2 * CONFIG.RADIANS_PER_DEGREE;
  const latitudeDistance = (first.lat - secondLatitude) * CONFIG.METERS_PER_LATITUDE_DEGREE;
  const longitudeDistance = (first.lng - secondLongitude) * CONFIG.METERS_PER_LATITUDE_DEGREE * Math.cos(latitudeRadians);
  return Math.hypot(latitudeDistance, longitudeDistance);
}

export function levelForScore(totalScore) {
  let level = 1;
  CONFIG.LEVELS.forEach((entry, index) => {
    if (totalScore >= entry.threshold) level = index + 1;
  });
  return level;
}

export function levelConfigForScore(totalScore) {
  return CONFIG.LEVELS[levelForScore(totalScore) - 1];
}

export function applyMovement(player, movement, speed, deltaTime) {
  const magnitude = Math.hypot(movement.x, movement.y);
  if (magnitude === 0 || deltaTime === 0) return false;
  const distance = speed * deltaTime;
  const latitudeRadians = player.lat * CONFIG.RADIANS_PER_DEGREE;
  player.lat -= movement.y / magnitude * distance / CONFIG.METERS_PER_LATITUDE_DEGREE;
  player.lng += movement.x / magnitude * distance /
    (CONFIG.METERS_PER_LATITUDE_DEGREE * Math.cos(latitudeRadians));
  return true;
}
