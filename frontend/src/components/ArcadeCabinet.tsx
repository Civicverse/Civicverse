import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';

export type ArcadeGameId = 'snake' | 'pong';

interface ArcadeCabinetProps {
  gameId: ArcadeGameId;
  onClose: () => void;
}

const GAME_DETAILS: Record<ArcadeGameId, { title: string; controls: string }> = {
  snake: { title: 'Neon Snake', controls: 'Arrow keys or WASD to steer' },
  pong: { title: 'Twin-Paddle Pong', controls: 'W/S or Up/Down to move' }
};

interface Point {
  x: number;
  y: number;
}

export function ArcadeCabinet({ gameId, onClose }: ArcadeCabinetProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [roundOver, setRoundOver] = useState(false);
  const game = GAME_DETAILS[gameId];

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) throw new Error('Could not initialize the arcade game canvas.');

    const width = canvas.width;
    const height = canvas.height;
    let frameId = 0;
    let lastFrame = 0;
    let accumulator = 0;
    let currentScore = 0;
    let finished = false;
    const pressedKeys = new Set<string>();

    const snake: Point[] = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
    const cell = 20;
    const columns = Math.floor(width / cell);
    const rows = Math.floor(height / cell);
    let direction: Point = { x: 1, y: 0 };
    let queuedDirection: Point = { x: 1, y: 0 };
    let food: Point = { x: 20, y: 10 };
    let ball: Point = { x: width / 2, y: height / 2 };
    let ballVelocity: Point = { x: 250, y: 160 };
    let playerPaddleY = height / 2;
    let computerPaddleY = height / 2;
    let pongPlayerScore = 0;
    let pongComputerScore = 0;

    const setCurrentScore = (value: number) => {
      currentScore = value;
      setScore(value);
    };

    const randomFood = (): Point => ({
      x: Math.floor(Math.random() * columns),
      y: Math.floor(Math.random() * rows)
    });

    const drawCabinetScreen = () => {
      context.fillStyle = '#070916';
      context.fillRect(0, 0, width, height);
      context.strokeStyle = 'rgba(58, 217, 255, 0.12)';
      context.lineWidth = 1;
      for (let x = 0; x < width; x += 32) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, height);
        context.stroke();
      }
      for (let y = 0; y < height; y += 32) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
      }
    };

    const drawSnake = () => {
      drawCabinetScreen();
      context.fillStyle = '#ff4fd8';
      context.fillRect(food.x * cell + 2, food.y * cell + 2, cell - 4, cell - 4);
      snake.forEach((part, index) => {
        context.fillStyle = index === 0 ? '#b7ffef' : '#25e0c3';
        context.fillRect(part.x * cell + 2, part.y * cell + 2, cell - 4, cell - 4);
      });
      context.fillStyle = '#eafcff';
      context.font = 'bold 18px monospace';
      context.fillText(`SCORE ${currentScore}`, 16, 25);
    };

    const drawPong = () => {
      drawCabinetScreen();
      context.setLineDash([12, 12]);
      context.strokeStyle = 'rgba(183, 255, 239, 0.55)';
      context.beginPath();
      context.moveTo(width / 2, 0);
      context.lineTo(width / 2, height);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = '#ff4fd8';
      context.fillRect(24, playerPaddleY - 44, 12, 88);
      context.fillStyle = '#25e0c3';
      context.fillRect(width - 36, computerPaddleY - 44, 12, 88);
      context.fillStyle = '#f6ffff';
      context.shadowColor = '#25e0c3';
      context.shadowBlur = 16;
      context.beginPath();
      context.arc(ball.x, ball.y, 9, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
      context.font = 'bold 34px monospace';
      context.textAlign = 'center';
      context.fillText(`${pongPlayerScore}   ${pongComputerScore}`, width / 2, 48);
      context.textAlign = 'left';
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
        event.preventDefault();
      }
      pressedKeys.add(key);
      if (gameId !== 'snake') return;

      const proposed: Record<string, Point> = {
        arrowup: { x: 0, y: -1 }, w: { x: 0, y: -1 },
        arrowdown: { x: 0, y: 1 }, s: { x: 0, y: 1 },
        arrowleft: { x: -1, y: 0 }, a: { x: -1, y: 0 },
        arrowright: { x: 1, y: 0 }, d: { x: 1, y: 0 }
      };
      const next = proposed[key];
      if (next && (next.x !== -direction.x || next.y !== -direction.y)) {
        queuedDirection = next;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => pressedKeys.delete(event.key.toLowerCase());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const advanceSnake = () => {
      direction = queuedDirection;
      const nextHead = { x: snake[0].x + direction.x, y: snake[0].y + direction.y };
      const ateFood = nextHead.x === food.x && nextHead.y === food.y;
      const collisionBody = ateFood ? snake : snake.slice(0, -1);
      if (
        nextHead.x < 0 || nextHead.x >= columns ||
        nextHead.y < 0 || nextHead.y >= rows ||
        collisionBody.some(part => part.x === nextHead.x && part.y === nextHead.y)
      ) {
        finished = true;
        setRoundOver(true);
        return;
      }
      snake.unshift(nextHead);
      if (ateFood) {
        food = randomFood();
        setCurrentScore(currentScore + 10);
      } else {
        snake.pop();
      }
    };

    const updatePong = (delta: number) => {
      if (pressedKeys.has('w') || pressedKeys.has('arrowup')) playerPaddleY -= delta * 360;
      if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) playerPaddleY += delta * 360;
      playerPaddleY = Math.max(48, Math.min(height - 48, playerPaddleY));
      computerPaddleY += Math.max(-1, Math.min(1, ball.y - computerPaddleY)) * delta * 230;
      ball.x += ballVelocity.x * delta;
      ball.y += ballVelocity.y * delta;

      if (ball.y < 10 || ball.y > height - 10) ballVelocity.y *= -1;
      if (ballVelocity.x < 0 && ball.x < 42 && Math.abs(ball.y - playerPaddleY) < 54) {
        ballVelocity.x = Math.abs(ballVelocity.x) * 1.04;
        ballVelocity.y += (ball.y - playerPaddleY) * 2.2;
      } else if (ballVelocity.x > 0 && ball.x > width - 42 && Math.abs(ball.y - computerPaddleY) < 54) {
        ballVelocity.x = -Math.abs(ballVelocity.x) * 1.04;
        ballVelocity.y += (ball.y - computerPaddleY) * 2.2;
      }

      if (ball.x < 0 || ball.x > width) {
        if (ball.x > width) pongPlayerScore += 1;
        else pongComputerScore += 1;
        setCurrentScore(pongPlayerScore);
        ball = { x: width / 2, y: height / 2 };
        ballVelocity = { x: pongPlayerScore > pongComputerScore ? -250 : 250, y: 160 };
      }
    };

    const frame = (timestamp: number) => {
      const delta = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 0;
      lastFrame = timestamp;
      if (gameId === 'snake') {
        accumulator += delta;
        while (accumulator >= 0.13 && !finished) {
          advanceSnake();
          accumulator -= 0.13;
        }
        drawSnake();
      } else {
        updatePong(delta);
        drawPong();
      }
      frameId = window.requestAnimationFrame(frame);
    };
    frameId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [gameId, round]);

  return (
    <div
      className="absolute inset-0 z-[90] flex items-center justify-center bg-[#03050b]/90 p-4 backdrop-blur-md pointer-events-auto"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="arcade-title"
        className="w-full max-w-3xl overflow-hidden rounded-2xl border border-fuchsia-300/40 bg-[#0b0c1a] text-white shadow-[0_0_60px_rgba(217,70,239,.22)]"
      >
        <header className="flex items-center justify-between border-b border-white/10 bg-[#151328] px-5 py-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-fuchsia-300">Civicverse Arcade · MIT</p>
            <h2 id="arcade-title" className="mt-1 text-xl font-black tracking-wide">{game.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-xs font-bold text-cyan-100">
              Score {score}
            </span>
            <button
              type="button"
              onClick={() => {
                setScore(0);
                setRoundOver(false);
                setRound(value => value + 1);
              }}
              className="rounded-lg border border-white/15 p-2 text-gray-200 hover:bg-white/10"
              aria-label="Restart game"
              title="Restart game"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/15 p-2 text-gray-200 hover:bg-white/10"
              aria-label="Close arcade game"
              title="Close arcade game"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
        <div className="p-4 sm:p-6">
          <div className="relative overflow-hidden rounded-xl border border-cyan-200/20 bg-black shadow-[inset_0_0_30px_rgba(34,211,238,.12)]">
            <canvas ref={canvasRef} width={640} height={400} className="block h-auto w-full" />
            {roundOver && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-center">
                <p className="text-2xl font-black text-fuchsia-200">GAME OVER</p>
                <p className="mt-1 text-sm text-cyan-100">Score {score}</p>
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-300">
            <span>{game.controls}</span>
            <span>Esc or close button to leave the machine</span>
          </div>
        </div>
      </section>
    </div>
  );
}
