import { Game } from './game.js';

export function initializeGame() {
  const home = document.getElementById('home');
  const mapWrap = document.getElementById('mapWrap');
  const startButton = document.getElementById('clickableCircle');
  const statusText = document.getElementById('statusText');
  const game = new Game();

  startButton.addEventListener('click', async () => {
    if (game.started) return;
    startButton.disabled = true;
    home.style.display = 'none';
    mapWrap.style.display = 'block';
    try {
      await game.start();
    } catch (error) {
      console.error('Oyun başlatılamadı.', error);
      startButton.disabled = false;
      home.style.display = 'flex';
      mapWrap.style.display = 'none';
      statusText.textContent = 'Oyun yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.';
    }
  });
  return game;
}

initializeGame();
