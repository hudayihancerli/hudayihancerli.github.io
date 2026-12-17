import { Game } from './game.js';

const game = new Game();
if (!window.L) {
  document.getElementById('gameMessage').textContent =
    'Harita yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.';
} else {
  game.start().catch(error => {
    console.error('Oyun başlatılamadı.', error);
    document.getElementById('gameMessage').textContent =
      'Oyun yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.';
  });
}
