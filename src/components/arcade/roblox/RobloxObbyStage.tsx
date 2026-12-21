import React, { useRef, useState } from 'react';
import { DifficultyLevel } from '../../../types';
import { DIFFICULTY_CONFIG } from '../../../utils/constants';
import { hasArabicChars, hasLatinChars, resolveTextDirection } from '../../../utils/gameLogic';
import { shuffleWithRng } from '../../../utils/randomization';
import { useSound } from '../../../hooks/useSound';
import { computeArcadeMiniGamePoints } from '../../../utils/activityRewards';
import { ObbyChallenge, renderBidiInline, RobloxStageProps, useRobloxCanvasLoop } from './robloxTypes';

const OBBY_POOL: ObbyChallenge[] = [
  { stageNum: 1, zoneName: 'Spawn Lobby · Neon Pad', prompt: 'Pick the synonym of "BRAVE" to jump onto the neon truss!', englishHint: 'شجاع / جريء', options: ['Courageous', 'Sleepy', 'Fragile', 'Silent'], answer: 'Courageous' },
  { stageNum: 2, zoneName: 'Laser Grid Alley', prompt: 'Choose the correct past tense of "RUN" before the laser sweeps!', englishHint: 'جرى / ركض', options: ['Ran', 'Runned', 'Running', 'Runs'], answer: 'Ran' },
  { stageNum: 3, zoneName: 'Spinning Kill-Brick Bridge', prompt: 'Which word means "مخطوطة نادرة" in English?', englishHint: 'Museum clue', options: ['Manuscript', 'Sidewalk', 'Calendar', 'Receipt'], answer: 'Manuscript' },
  { stageNum: 4, zoneName: 'Wall-Hop Neon Shaft', prompt: 'Complete: "Jump ___ the glowing checkpoint pad!"', englishHint: 'Preposition boost', options: ['onto', 'between', 'underneath', 'beside'], answer: 'onto' },
  { stageNum: 5, zoneName: 'Conveyor Turbo Belt', prompt: 'Spot the antonym of "ANCIENT" to reverse the belt speed!', englishHint: 'عكس قديم جداً', options: ['Modern', 'Historic', 'Dusty', 'Antique'], answer: 'Modern' },
  { stageNum: 6, zoneName: 'Disappearing Stud Tiles', prompt: 'What does "INVESTIGATE" mean in Arabic?', englishHint: 'Action verb', options: ['يحقق / يتحرى', 'يهرب بعيداً', 'ينام مبكراً', 'يتجاهل الدليل'], answer: 'يحقق / يتحرى' },
  { stageNum: 7, zoneName: 'Sky Glass Bridge', prompt: 'Pick the word meaning "صامت / هادئ تماماً":', englishHint: 'Stealth clue', options: ['Silent', 'Crowded', 'Noisy', 'Visible'], answer: 'Silent' },
  { stageNum: 8, zoneName: 'Crown Spire Summit', prompt: 'Final Leap! Choose the meaning of "VICTORY":', englishHint: 'Summit flag', options: ['النصر / الفوز', 'الهزيمة', 'الانسحاب', 'الانتظار'], answer: 'النصر / الفوز' },
  { stageNum: 9, zoneName: 'Plasma Trampoline Deck', prompt: 'Choose the synonym of "SWIFT" to clear the double bounce!', englishHint: 'سريع وخفيف', options: ['Rapid', 'Heavy', 'Clumsy', 'Delayed'], answer: 'Rapid' },
  { stageNum: 10, zoneName: 'Floating Prism Steps', prompt: 'What is the opposite of "GENEROUS"?', englishHint: 'عكس كريم', options: ['Selfish', 'Helpful', 'Cheerful', 'Polite'], answer: 'Selfish' },
  { stageNum: 11, zoneName: 'Zero-G Checkpoints', prompt: 'Pick the English word for "دليل قاطع":', englishHint: 'Case proof', options: ['Evidence', 'Mistake', 'Rumor', 'Guess'], answer: 'Evidence' },
  { stageNum: 12, zoneName: 'Neon Rail Grind', prompt: 'Complete: "Stay calm ___ pressure to clear the final beam!"', englishHint: 'Idiom phrase', options: ['under', 'behind', 'inside', 'across'], answer: 'under' },
];

export const RobloxObbyStage: React.FC<Omit<RobloxStageProps, 'mode'>> = ({
  difficulty,
  playerName,
  isArabic = false,
  onTaskRecord,
  onRecordMistake,
  onFinish,
  toast,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const { play: playGameSound } = useSound();
  const diffCfg = DIFFICULTY_CONFIG[difficulty];

  const [obbyDeck] = useState<ObbyChallenge[]>(() =>
    shuffleWithRng(OBBY_POOL)
      .slice(0, 8)
      .map((item, idx) => ({
        ...item,
        stageNum: idx + 1,
        options: shuffleWithRng(item.options),
      }))
  );
  const [obbyIdx, setObbyIdx] = useState(0);
  const [obbyHearts, setObbyHearts] = useState(difficulty === DifficultyLevel.HARD ? 2 : 3);
  const [jumpBoostUntil, setJumpBoostUntil] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [attempts, setAttempts] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef({ obbyIdx, jumpBoostUntil });
  animRef.current = { obbyIdx, jumpBoostUntil };

  useRobloxCanvasLoop(
    canvasRef,
    boxRef,
    (ctx, w, h, now) => {
      const s = animRef.current;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0F172A');
      bg.addColorStop(0.55, '#1E1B4B');
      bg.addColorStop(1, '#312E81');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let gx = 16; gx < w; gx += 28) {
        for (let gy = 16; gy < h; gy += 28) {
          ctx.beginPath();
          ctx.arc(gx, gy, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const lavaPulse = Math.sin(now * 0.005) * 3;
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(0, h - 18 + lavaPulse, w, 24);
      ctx.fillStyle = '#FCD34D';
      ctx.fillRect(0, h - 18 + lavaPulse, w, 3);

      const count = 8;
      const stepX = (w - 64) / (count - 1);
      for (let i = 0; i < count; i++) {
        const px = 32 + i * stepX;
        const py = h - 42 - i * 21;
        const passed = i <= s.obbyIdx;
        ctx.fillStyle = i === count - 1 ? '#F59E0B' : passed ? '#10B981' : '#475569';
        ctx.beginPath();
        ctx.roundRect(px - 20, py, 40, 11, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(i === count - 1 ? '👑' : `${i + 1}`, px, py + 8.5);
      }

      const laserX = ((now * 0.09) % (w - 40)) + 20;
      ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
      ctx.fillRect(laserX, 20, 4, h - 40);

      const curIdx = Math.min(count - 1, s.obbyIdx);
      const ax = 32 + curIdx * stepX;
      const jumpArc =
        now < s.jumpBoostUntil
          ? Math.sin(((s.jumpBoostUntil - now) / 550) * Math.PI) * 26
          : Math.abs(Math.sin(now * 0.004)) * 3;
      const ay = h - 42 - curIdx * 21 - jumpArc;

      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(ax - 7, ay - 11, 6, 11);
      ctx.fillRect(ax + 1, ay - 11, 6, 11);
      ctx.fillStyle = '#563AE4';
      ctx.fillRect(ax - 8, ay - 24, 16, 13);
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.roundRect(ax - 6, ay - 35, 12, 11, 3);
      ctx.fill();
    },
    []
  );

  const curObby = obbyDeck[obbyIdx % obbyDeck.length];

  const pickObbyOption = (opt: string) => {
    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);
    if (opt === curObby.answer) {
      playGameSound('answer-correct');
      const nextStreak = streak + 1;
      const nextBest = Math.max(bestStreak, nextStreak);
      const pts = computeArcadeMiniGamePoints('STANDARD', diffCfg.xpMultiplier, { streak: nextStreak });
      const nextScore = score + pts;
      const nextCorrect = correctCount + 1;
      setStreak(nextStreak);
      setBestStreak(nextBest);
      setCorrectCount(nextCorrect);
      setScore(nextScore);
      setJumpBoostUntil(Date.now() + 550);
      onTaskRecord(true, pts, nextStreak, `Obby Stage ${curObby.stageNum} Cleared!`);

      if (obbyIdx + 1 >= obbyDeck.length) {
        onFinish('Roblox Tower Obby', nextScore, Math.round((nextCorrect / nextAttempts) * 100), obbyDeck.length, nextBest);
      } else {
        setObbyIdx((i) => i + 1);
      }
    } else {
      playGameSound('answer-wrong');
      setStreak(0);
      onTaskRecord(false, 0, 0, `Fell onto kill-brick on Stage ${curObby.stageNum}`);
      onRecordMistake?.({
        english: curObby.answer,
        arabic: curObby.englishHint,
        prompt: curObby.prompt,
        source: 'Roblox Obby',
      });
      toast(
        tr(`Watch out! Right pad was: ${curObby.answer}`, `انتبه! الإجابة الصحيحة: ${curObby.answer}`),
        'error'
      );
      const rem = obbyHearts - 1;
      setObbyHearts(rem);
      if (rem <= 0) {
        onFinish('Roblox Tower Obby', score, Math.round((correctCount / nextAttempts) * 100), nextAttempts, bestStreak);
      }
    }
  };

  return (
    <div
      className={`stack-md ${isArabic ? 'arabic-text' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="roblox-obby-stage"
    >
      <div className="row-between row-wrap">
        <span className="badge-pill card-soft-secondary mono tabular-nums">
          {'❤️'.repeat(Math.max(0, obbyHearts))} · {tr(`Stage ${curObby.stageNum}/8`, `المرحلة ${curObby.stageNum}/8`)}
        </span>
        <span className="badge-pill card-soft-primary">🧱 <bdi dir="ltr">{curObby.zoneName}</bdi></span>
        <span className="mono small tabular-nums" dir="ltr" style={{ fontWeight: 800 }}>
          {score} {tr('pts', 'نقطة')} · 🔥{streak}x
        </span>
      </div>

      <div ref={boxRef} className="arcade-canvas-box" style={{ height: 236 }}>
        <canvas ref={canvasRef} />
      </div>

      <div className="card card-soft-primary stack-xs">
        <div className="row-between row-wrap">
          <span className="xs muted">
            {tr(`CHECKPOINT CLUE · ${playerName.toUpperCase()}`, `تلميح نقطة التفتيش · ${playerName}`)}
          </span>
          <span
            dir={resolveTextDirection(curObby.englishHint)}
            className={`badge-pill card-soft-amber ${hasArabicChars(curObby.englishHint) ? 'arabic-text' : 'ltr-text'}`}
          >
            {curObby.englishHint}
          </span>
        </div>
        <h2
          dir={resolveTextDirection(curObby.prompt)}
          className={`card-title bidi-auto ${hasArabicChars(curObby.prompt) && !hasLatinChars(curObby.prompt) ? 'arabic-text' : ''}`}
          style={{ margin: 0 }}
        >
          {renderBidiInline(curObby.prompt)}
        </h2>
      </div>

      <div className="grid-2" dir="ltr" key={`obby-grid-${obbyIdx}`}>
        {curObby.options.map((opt, idx) => {
          const optIsAr = hasArabicChars(opt);
          return (
            <button
              key={`obby-${obbyIdx}-${idx}`}
              type="button"
              dir="ltr"
              className="btn btn-outline"
              style={{ minHeight: 54, justifyContent: 'space-between', whiteSpace: 'normal' }}
              onClick={(e) => {
                e.currentTarget.blur();
                pickObbyOption(opt);
              }}
            >
              <span className="badge-pill card-soft-primary mono">{idx + 1}</span>
              <span
                dir={resolveTextDirection(opt)}
                className={`flex-1 ${optIsAr ? 'arabic-text' : 'ltr-text'}`}
                style={{ textAlign: 'center' }}
              >
                {opt}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
