const TOUCH_CONTROLS_STORAGE_KEY = 'civicverse.touch-controls-enabled.v1';

export const TOUCH_CONTROLS_CHANGE_EVENT = 'civicverse:touch-controls-change';
export const GAMEPAD_ACTIVITY_DEADZONE = 0.12;

export interface GamepadStick {
  x: number;
  y: number;
}

export interface GamepadInput {
  axes: number[];
  buttons: Array<{ pressed: boolean; value: number }>;
}

export function getKeyboardMoveStick(keys: Record<string, boolean>): GamepadStick {
  const horizontal = Number(Boolean(keys.KeyD || keys.ArrowRight)) -
    Number(Boolean(keys.KeyA || keys.ArrowLeft));
  const vertical = Number(Boolean(keys.KeyS || keys.ArrowDown)) -
    Number(Boolean(keys.KeyW || keys.ArrowUp));
  return { x: horizontal, y: vertical };
}

let gamepadReadWarningShown = false;

export function readConnectedGamepads(): ArrayLike<Gamepad | null> | undefined {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return undefined;
  try {
    return navigator.getGamepads();
  } catch (error) {
    if (!gamepadReadWarningShown) {
      gamepadReadWarningShown = true;
      console.warn('[GameControls] Browser blocked controller access. Tap the game view, then reconnect or retry the controller.', error);
    }
    return undefined;
  }
}

function gamepadHasInput(gamepad: Gamepad): boolean {
  return gamepad.axes.some(axis => Math.abs(axis) >= GAMEPAD_ACTIVITY_DEADZONE) ||
    gamepad.buttons.some(button => button.pressed || button.value >= GAMEPAD_ACTIVITY_DEADZONE);
}

export function mergeGamepadInputs(gamepads: ArrayLike<Gamepad | null>): GamepadInput | undefined {
  const connected = Array.from(gamepads).filter((gamepad): gamepad is Gamepad => Boolean(gamepad?.connected));
  if (connected.length === 0) return undefined;

  const axisCount = Math.max(...connected.map(gamepad => gamepad.axes.length));
  const buttonCount = Math.max(...connected.map(gamepad => gamepad.buttons.length));
  const axes = Array.from({ length: axisCount }, (_, index) =>
    connected.reduce((strongest, gamepad) => {
      const value = gamepad.axes[index] || 0;
      return Math.abs(value) > Math.abs(strongest) ? value : strongest;
    }, 0)
  );
  const buttons = Array.from({ length: buttonCount }, (_, index) => {
    const values = connected.map(gamepad => gamepad.buttons[index]).filter(Boolean);
    return {
      pressed: values.some(button => button.pressed),
      value: values.reduce((strongest, button) => Math.max(strongest, button.value), 0)
    };
  });

  return { axes, buttons };
}

export function selectActiveGamepad(
  gamepads: ArrayLike<Gamepad | null>,
  activeIndex?: number
): Gamepad | undefined {
  const connected = Array.from(gamepads).filter((gamepad): gamepad is Gamepad => Boolean(gamepad?.connected));
  const preferred = connected.find(gamepad => gamepad.index === activeIndex);
  if (preferred && gamepadHasInput(preferred)) return preferred;
  return connected.find(gamepadHasInput) || preferred || connected[0];
}

export function normalizeGamepadStick(x = 0, y = 0, deadzone = GAMEPAD_ACTIVITY_DEADZONE): GamepadStick {
  const magnitude = Math.hypot(x, y);
  if (magnitude <= deadzone) return { x: 0, y: 0 };
  const normalizedMagnitude = (Math.min(1, magnitude) - deadzone) / (1 - deadzone);
  const scale = normalizedMagnitude / magnitude;
  return { x: x * scale, y: y * scale };
}

export function getGamepadMoveStick(input?: GamepadInput): GamepadStick {
  const buttonDown = (index: number) => {
    const button = input?.buttons[index];
    return Boolean(button?.pressed || (button?.value || 0) > 0.45);
  };
  const clamp = (value: number) => Math.max(-1, Math.min(1, value));
  const x = clamp((input?.axes[0] || 0) + Number(buttonDown(15)) - Number(buttonDown(14)));
  const y = clamp((input?.axes[1] || 0) + Number(buttonDown(13)) - Number(buttonDown(12)));
  return normalizeGamepadStick(x, y, 0.08);
}

export function isPhoneOrTabletWithTouch(): boolean {
  if (typeof navigator === 'undefined') return false;

  const isAppleTablet = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isPhoneOrTablet = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || isAppleTablet;
  return navigator.maxTouchPoints > 0 && isPhoneOrTablet;
}

export function getTouchControlsEnabled(): boolean {
  try {
    const saved = localStorage.getItem(TOUCH_CONTROLS_STORAGE_KEY);
    return saved === null || saved === 'true';
  } catch {
    return true;
  }
}

export function saveTouchControlsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(TOUCH_CONTROLS_STORAGE_KEY, String(enabled));
  } catch {}
  window.dispatchEvent(new Event(TOUCH_CONTROLS_CHANGE_EVENT));
}
