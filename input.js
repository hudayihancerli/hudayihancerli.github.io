import { CONFIG } from './config.js';

export function createInputController(onAction) {
  const keys = { w: false, s: false, a: false, d: false };
  const joystick = { pointerId: null, x: 0, y: 0 };
  const joystickElement = document.getElementById('joystick');
  const joystickKnob = document.getElementById('joystickKnob');

  function reset() {
    keys.w = false;
    keys.s = false;
    keys.a = false;
    keys.d = false;
    joystick.pointerId = null;
    joystick.x = 0;
    joystick.y = 0;
    joystickKnob.style.transform = 'translate(-50%, -50%)';
  }

  function onKeyDown(event) {
    if (event.code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat) return;
    if (event.code === 'KeyP' || event.code === 'Escape') return onAction('pause');
    if (event.code === 'KeyR') return onAction('restart');
    if (event.code === 'KeyM') return onAction('audio');
    if (event.code === 'KeyQ') return onAction('pickup');
    if (event.code === 'KeyE') return onAction('deliver');

    const key = ({
      KeyW: 'w',
      ArrowUp: 'w',
      KeyS: 's',
      ArrowDown: 's',
      KeyA: 'a',
      ArrowLeft: 'a',
      KeyD: 'd',
      ArrowRight: 'd'
    })[event.code];
    if (key) keys[key] = true;
  }

  function onKeyUp(event) {
    const key = ({
      KeyW: 'w',
      ArrowUp: 'w',
      KeyS: 's',
      ArrowDown: 's',
      KeyA: 'a',
      ArrowLeft: 'a',
      KeyD: 'd',
      ArrowRight: 'd'
    })[event.code];
    if (key) keys[key] = false;
  }

  function updateJoystick(event) {
    const bounds = joystickElement.getBoundingClientRect();
    const radius = bounds.width * CONFIG.JOYSTICK_RADIUS_FACTOR;
    let x = event.clientX - (bounds.left + bounds.width / 2);
    let y = event.clientY - (bounds.top + bounds.height / 2);
    const distance = Math.hypot(x, y);
    if (distance > radius) {
      x = x / distance * radius;
      y = y / distance * radius;
    }
    joystick.x = x / radius;
    joystick.y = y / radius;
    joystickKnob.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }

  function releaseJoystick(event) {
    if (event && event.pointerId !== joystick.pointerId) return;
    joystick.pointerId = null;
    joystick.x = 0;
    joystick.y = 0;
    joystickKnob.style.transform = 'translate(-50%, -50%)';
  }

  document.body.addEventListener('keydown', onKeyDown);
  document.body.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', reset);
  document.getElementById('mobilePickup').addEventListener('click', () => onAction('pickup'));
  document.getElementById('mobileDrop').addEventListener('click', () => onAction('deliver'));
  document.body.classList.toggle(
    'touch-device',
    'ontouchstart' in window || navigator.maxTouchPoints > 0
  );
  joystickElement.addEventListener('pointerdown', event => {
    event.preventDefault();
    joystick.pointerId = event.pointerId;
    joystickElement.setPointerCapture(event.pointerId);
    updateJoystick(event);
  });
  joystickElement.addEventListener('pointermove', event => {
    if (event.pointerId === joystick.pointerId) updateJoystick(event);
  });
  joystickElement.addEventListener('pointerup', releaseJoystick);
  joystickElement.addEventListener('pointercancel', releaseJoystick);

  return {
    getVector() {
      return {
        x: Number(keys.d) - Number(keys.a) + joystick.x,
        y: Number(keys.s) - Number(keys.w) + joystick.y
      };
    },
    reset
  };
}
