import {
  CONFIG,
  applyMovement,
  distanceMeters,
  levelConfigForScore,
  levelForScore,
  offsetCoordinates,
  poolCoordinates,
  resolveTypeId
} from './config.js';
import { createInputController } from './input.js';
import { createRenderer } from './render.js';
import {
  clearGameState,
  loadGameState,
  loadHighScore,
  saveGameState,
  saveHighScore
} from './state.js';

export class Game {
  constructor() {
    this.state = loadGameState();
    this.highScore = loadHighScore();
    if (this.state.score > this.highScore) {
      this.highScore = this.state.score;
      saveHighScore(this.highScore);
    }
    this.renderer = createRenderer();
    this.input = createInputController(action => this.handleAction(action));
    this.objectTemplates = [];
    this.started = false;
    this.paused = false;
    this.audioEnabled = true;
    this.audioContext = null;
    this.lastFrameTime = null;
    this.lastSaveTime = 0;
    this.lastNearestUpdate = 0;
  }

  async start() {
    if (this.started) return;
    this.started = true;
    try {
      const response = await fetch('objects.json');
      if (!response.ok) throw new Error(`objects.json yüklenemedi (${response.status})`);
      this.objectTemplates = await response.json();
      if (!Array.isArray(this.objectTemplates) || this.objectTemplates.length === 0) {
        throw new Error('objects.json boş veya geçersiz.');
      }

      this.state.worldInitialized = true;
      this.ensureLevelItems();
      saveGameState(this.state);

      this.renderer.initMap(
        this.state.player,
        this.state.geoData,
        this.state.inventory,
        this.state.depositedItems
      );
      this.renderHud();
      this.renderer.showMessage('Eşyaları topla, doğru havuz alanına bırak ve puan kazan.');
      requestAnimationFrame(timestamp => this.gameLoop(timestamp));
    } catch (error) {
      this.started = false;
      throw error;
    }
  }

  handleAction(action) {
    if (action === 'restart') {
      if (this.started) {
        clearGameState();
        window.location.reload();
      }
      return;
    }
    if (!this.started) return;

    if (action === 'pause') {
      this.togglePause();
      return;
    }
    if (action === 'audio') {
      this.audioEnabled = !this.audioEnabled;
      this.renderer.showMessage(`Ses ${this.audioEnabled ? 'açık' : 'kapalı'} (M)`);
      return;
    }
    if (this.paused) return;
    if (action === 'pickup') this.collectNearestItem();
    if (action === 'deliver') this.deliverInventory();
  }

  collectNearestItem() {
    if (this.state.inventory.length >= CONFIG.MAX_CARRY) {
      this.renderer.showMessage(`Taşıma dolu: ${CONFIG.MAX_CARRY}/${CONFIG.MAX_CARRY}`);
      return;
    }

    const nearest = this.getNearestItem();
    if (!nearest || distanceMeters(this.state.player, nearest.coords) > CONFIG.PICKUP_RADIUS_METERS) {
      this.renderer.showMessage('Yakınında alınabilecek eşya yok.');
      return;
    }

    this.state.inventory.push({
      id: nearest.id,
      typeId: nearest.typeId,
      color: nearest.color
    });
    this.renderer.removeWorldItem(nearest.id);
    this.state.geoData = this.state.geoData.filter(item => item.id !== nearest.id);
    this.renderer.updateCarriedItems(this.state.inventory, this.state.player);
    this.renderer.showMessage(`${CONFIG.ITEM_TYPES[nearest.typeId].label} alındı.`);
    this.playTone(CONFIG.AUDIO.pickup);
    this.renderHud();
    saveGameState(this.state);
  }

  deliverInventory() {
    const nearestPool = this.getNearestPool();
    if (!nearestPool || nearestPool.distance > CONFIG.DELIVERY_RADIUS_METERS) {
      this.renderer.showMessage('Eşyaları bırakmak için havuz alanına yaklaş.');
      return;
    }
    if (this.state.inventory.length === 0) {
      this.renderer.showMessage('Teslim edilecek eşya yok.');
      return;
    }

    const oldLevel = levelForScore(this.state.score);
    let correctCount = 0;
    let wrongCount = 0;
    this.state.inventory.forEach(item => {
      const correctPool = item.typeId === nearestPool.typeId;
      const points = correctPool ? CONFIG.CORRECT_POOL_POINTS : CONFIG.WRONG_POOL_POINTS;
      this.state.score += points;
      correctCount += Number(correctPool);
      wrongCount += Number(!correctPool);
      this.state.collection[item.typeId] = (this.state.collection[item.typeId] || 0) + 1;

      const pool = poolCoordinates(nearestPool.typeId);
      const coords = offsetCoordinates(
        { lat: pool[0], lng: pool[1] },
        Math.random() * CONFIG.POOL_ITEM_RADIUS_METERS,
        Math.random() * CONFIG.FULL_CIRCLE_RADIANS
      );
      const dropped = {
        id: item.id,
        typeId: item.typeId,
        poolId: nearestPool.typeId,
        color: CONFIG.ITEM_TYPES[item.typeId].color,
        coords: [coords.lat, coords.lng]
      };
      this.state.depositedItems.push(dropped);
      this.renderer.drawDepositedItem(dropped);
      this.renderer.showFloatingScore(points, dropped.coords);
      this.playTone(correctPool ? CONFIG.AUDIO.correct : CONFIG.AUDIO.wrong);
    });

    this.state.inventory = [];
    this.renderer.updateCarriedItems([], this.state.player);
    if (this.state.score > this.highScore) {
      this.highScore = this.state.score;
      saveHighScore(this.highScore);
    }

    const newLevel = levelForScore(this.state.score);
    const previousWorldItemCount = this.state.geoData.length;
    this.ensureLevelItems();
    this.state.geoData.slice(previousWorldItemCount).forEach(item => this.renderer.drawWorldItem(item));
    const penalty = wrongCount * CONFIG.WRONG_POOL_POINTS;
    const reward = correctCount * CONFIG.CORRECT_POOL_POINTS;
    if (newLevel > oldLevel) {
      this.renderer.showLevelBanner(newLevel);
      const wrongPoolMessage = wrongCount ? ` Yanlış havuz! ${penalty} puan.` : '';
      this.renderer.showMessage(`Seviye ${newLevel}! Yeni eşyalar açıldı.${wrongPoolMessage}`);
    } else if (wrongCount > 0) {
      this.renderer.showMessage(`Yanlış havuz! ${penalty} puan · doğru havuz: +${reward} puan`);
    } else {
      this.renderer.showMessage(`${correctCount} eşya doğru havuza bırakıldı. +${correctCount * CONFIG.CORRECT_POOL_POINTS} puan`);
    }
    this.renderHud();
    saveGameState(this.state);
  }

  gameLoop(timestamp) {
    const deltaTime = this.lastFrameTime === null
      ? 0
      : Math.min(
        (timestamp - this.lastFrameTime) / 1000,
        CONFIG.MAX_FRAME_DELTA_SECONDS
      );
    this.lastFrameTime = timestamp;

    if (!this.paused) {
      const movement = this.input.getVector();
      const moved = applyMovement(
        this.state.player,
        movement,
        levelConfigForScore(this.state.score).speed,
        deltaTime
      );
      if (moved) {
        this.renderer.updatePlayer(this.state.player, this.state.inventory);
      }

      if (timestamp - this.lastNearestUpdate >= CONFIG.NEAREST_UPDATE_INTERVAL_MS) {
        const nearest = this.getNearestItem();
        this.renderer.updateNearest(
          nearest,
          nearest ? distanceMeters(this.state.player, nearest.coords) : 0,
          this.state.player
        );
        this.lastNearestUpdate = timestamp;
      }
      if (timestamp - this.lastSaveTime > CONFIG.AUTOSAVE_INTERVAL_MS) {
        saveGameState(this.state);
        this.lastSaveTime = timestamp;
      }
    }
    requestAnimationFrame(nextTimestamp => this.gameLoop(nextTimestamp));
  }

  getNearestItem() {
    let nearest = null;
    let minimumDistance = Infinity;
    this.state.geoData.forEach(item => {
      const distance = distanceMeters(this.state.player, item.coords);
      if (distance < minimumDistance) {
        minimumDistance = distance;
        nearest = item;
      }
    });
    return nearest;
  }

  getNearestPool() {
    return Object.keys(CONFIG.ITEM_TYPES)
      .map(typeId => ({
        typeId,
        distance: distanceMeters(this.state.player, poolCoordinates(typeId))
      }))
      .sort((first, second) => first.distance - second.distance)[0];
  }

  ensureLevelItems() {
    const level = levelConfigForScore(this.state.score);
    while (this.state.geoData.length < level.itemCount) {
      const typeId = level.typeIds[Math.floor(Math.random() * level.typeIds.length)];
      const template = this.objectTemplates.find(item => resolveTypeId(item.type) === typeId);
      if (!template) throw new Error(`Eşya türü bulunamadı: ${typeId}`);
      const coords = offsetCoordinates(
        CONFIG.HUB,
        Math.random() * CONFIG.SPAWN_RADIUS_METERS,
        Math.random() * CONFIG.FULL_CIRCLE_RADIANS
      );
      this.state.geoData.push({
        id: `world-${this.state.nextItemId++}`,
        typeId,
        color: CONFIG.ITEM_TYPES[typeId].color,
        coords: [coords.lat, coords.lng]
      });
    }
  }

  renderHud() {
    this.renderer.renderHud(this.state, this.highScore);
  }

  togglePause() {
    this.paused = !this.paused;
    this.input.reset();
    this.renderer.setPaused(this.paused);
    if (!this.paused) this.lastFrameTime = null;
  }

  playTone(frequency) {
    if (!this.audioEnabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    this.audioContext ??= new AudioContextClass();
    const oscillator = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    const now = this.audioContext.currentTime;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(CONFIG.AUDIO.gain, now);
    gain.gain.exponentialRampToValueAtTime(CONFIG.AUDIO.minimumGain, now + CONFIG.AUDIO.durationSeconds);
    oscillator.connect(gain);
    gain.connect(this.audioContext.destination);
    oscillator.start();
    oscillator.stop(now + CONFIG.AUDIO.durationSeconds);
  }
}
