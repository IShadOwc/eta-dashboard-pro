import confetti from 'canvas-confetti';

let activeConfettiCount = 0;

export const isMonthlyGoalConfettiPlaying = () => activeConfettiCount > 0;

export const triggerMonthlyGoalConfetti = () => {
  const defaults = {
    particleCount: 100,
    spread: 60,
    colors: ['#8b5cf6', '#3b82f6', '#34d399', '#f59e0b'],
  };

  activeConfettiCount += 1;

  const left = confetti({ ...defaults, origin: { x: 0, y: 1 }, angle: 60 });
  const right = confetti({ ...defaults, origin: { x: 1, y: 1 }, angle: 120 });

  return Promise.all([left, right].filter(Boolean)).finally(() => {
    activeConfettiCount = Math.max(0, activeConfettiCount - 1);
  });
};
