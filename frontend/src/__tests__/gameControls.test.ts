import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getGamepadMoveStick, getKeyboardMoveStick, type GamepadInput } from '../lib/gameControls';

function createGamepadInput(axes: number[], pressedButtons: number[] = []): GamepadInput {
  return {
    axes,
    buttons: Array.from({ length: 16 }, (_, index) => {
      const pressed = pressedButtons.includes(index);
      return { pressed, value: pressed ? 1 : 0 };
    })
  };
}

test('idle keyboard input stays neutral', () => {
  assert.deepEqual(getKeyboardMoveStick({}), { x: 0, y: 0 });
});

test('maps WASD and arrow keys to movement axes', () => {
  assert.deepEqual(getKeyboardMoveStick({ KeyW: true, ArrowRight: true }), { x: 1, y: -1 });
});

test('maps the standard left stick to normalized walking input', () => {
  assert.deepEqual(getGamepadMoveStick(createGamepadInput([0.6, -0.8])), { x: 0.6, y: -0.8 });
});

test('supports D-pad walking when analog movement is unavailable', () => {
  const movement = getGamepadMoveStick(createGamepadInput([0, 0], [12, 15]));
  assert.ok(Math.abs(movement.x - Math.SQRT1_2) < 0.0001);
  assert.ok(Math.abs(movement.y + Math.SQRT1_2) < 0.0001);
});

test('ignores minor stick drift', () => {
  assert.deepEqual(getGamepadMoveStick(createGamepadInput([0.04, -0.03])), { x: 0, y: 0 });
});
