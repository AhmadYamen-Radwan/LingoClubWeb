import React, { useRef, useState } from 'react';
import { DIFFICULTY_CONFIG } from '../../../utils/constants';
import { hasArabicChars, hasLatinChars, resolveTextDirection } from '../../../utils/gameLogic';
import { shuffleWithRng } from '../../../utils/randomization';
import { useSound } from '../../../hooks/useSound';
import { computeArcadeMiniGamePoints } from '../../../utils/activityRewards';
import { DoorsRoomPrompt, renderBidiInline, RobloxStageProps, useRobloxCanvasLoop } from './robloxTypes';

const DOORS_ROOMS: DoorsRoomPrompt[] = [
  { doorFrom: 1, doorTo: 12, flickerAlert: false, entityName: 'Hotel Lobby Desk', clueTitle: 'Reception Key Cipher', prompt: 'Pick the English word for "مفتاح الغرفة" to unlock Door 12:', options: ['Room Key', 'Locked Window', 'Elevator Bell', 'Broken Lamp'], answer: 'Room Key' },
  { doorFrom: 12, doorTo: 24, flickerAlert: true, entityName: '⚡ RUSH FLICKER!', clueTitle: 'Closet Escape Check', prompt: 'Lights flickered! Hide in the Wardrobe OR pick what "WARDROBE / CLOSET" means:', options: ['خزانة الملابس للاختباء', 'نافذة الممر السريع', 'سجادة الاستقبال', 'مصباح السقف'], answer: 'خزانة الملابس للاختباء' },
  { doorFrom: 24, doorTo: 38, flickerAlert: false, entityName: 'Dupe Twin-Door Trick', clueTitle: 'Number Logic Check', prompt: 'You exited Door 24. Which numbered door comes NEXT after +14?', options: ['Door 38', 'Door 29', 'Door 42', 'Door 34'], answer: 'Door 38' },
  { doorFrom: 38, doorTo: 50, flickerAlert: true, entityName: '👁️ EYES IN THE HALL!', clueTitle: 'Dark Hallway Warning', prompt: 'Do NOT stare! Choose the opposite of "BLIND / DARKNESS":', options: ['Illumination', 'Shadow', 'Silence', 'Fog'], answer: 'Illumination' },
  { doorFrom: 50, doorTo: 65, flickerAlert: false, entityName: 'The Library Padlock', clueTitle: 'Figure Codebook', prompt: 'Solve the library book code: Which word means "لغز / شيفرة سرية"?', options: ['Cipher', 'Blanket', 'Luggage', 'Corridor'], answer: 'Cipher' },
  { doorFrom: 65, doorTo: 78, flickerAlert: true, entityName: '⚡ AMBUSH WARNING!', clueTitle: 'Speed Survival Reflex', prompt: 'Choose the exact Arabic meaning of "EVADE / DODGE":', options: ['يتفادى / يراوغ', 'ينتظر في الوسط', 'يفتح الإنذار', 'يتوقف فوراً'], answer: 'يتفادى / يراوغ' },
  { doorFrom: 78, doorTo: 90, flickerAlert: false, entityName: 'Greenhouse Mist', clueTitle: 'Listening Clue', prompt: 'Listen closely for snare traps! Pick the synonym of "CAUTIOUS":', options: ['Careful', 'Reckless', 'Noisy', 'Careless'], answer: 'Careful' },
  { doorFrom: 90, doorTo: 100, flickerAlert: true, entityName: '⚡ DOOR 100 BREAKER!', clueTitle: 'Electrical Escape Elevator', prompt: 'Power the Breaker Box! Pick the meaning of "ESCAPE / BREAKOUT":', options: ['الهروب / النجاة', 'الانغلاق التام', 'البداية من الصفر', 'التجمد مكانه'], answer: 'الهروب / النجاة' },
];

export const RobloxDoorsStage: React.FC<Omit<RobloxStageProps, 'mode'>> = ({
  difficulty,
  isArabic = false,
  onTaskRecord,
  onRecordMistake,
  onFinish,
  sfx,
  toast,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const { play: playGameSound } = useSound();
  const diffCfg = DIFFICULTY_CONFIG[difficulty];

  const [doorsDeck] = useState<DoorsRoomPrompt[]>(() => {
    const doorRanges = [
      [1, 12],
      [12, 24],
      [24, 38],
      [38, 50],
      [50, 65],
      [65, 78],
      [78, 90],
      [90, 100],
    ];
    return shuffleWithRng(DOORS_ROOMS).map((room, idx) => ({
      ...room,
      doorFrom: doorRanges[idx]?.[0] ?? room.doorFrom,
      doorTo: doorRanges[idx]?.[1] ?? room.doorTo,
      options: shuffleWithRng(room.options),
    }));
  });

  const [doorIdx, setDoorIdx] = useState(0);
  const [doorHearts, setDoorHearts] = useState(3);
  const [closetSafe, setClosetSafe] = useState(false);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [attempts, setAttempts] = useState(0);

  const curDoor = doorsDeck[doorIdx % doorsDeck.length];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ curDoor, closetSafe });
  stateRef.current = { curDoor, closetSafe };

  useRobloxCanvasLoop(
    canvasRef,
    boxRef,
    (ctx, w, h, now) => {
      const { curDoor: activeDoor, closetSafe: safe } = stateRef.current;
      const flicker = activeDoor.flickerAlert && !safe && Math.sin(now * 0.025) > 0.25;

      ctx.fillStyle = flicker ? '#09090B' : '#1E1B2E';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = flicker ? 'rgba(239,68,68,0.45)' : 'rgba(245, 158, 11, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w * 0.28, h * 0.24);
      ctx.moveTo(w, 0);
      ctx.lineTo(w * 0.72, h * 0.24);
      ctx.moveTo(0, h);
      ctx.lineTo(w * 0.28, h * 0.78);
      ctx.moveTo(w, h);
      ctx.lineTo(w * 0.72, h * 0.78);
      ctx.stroke();

      ctx.fillStyle = flicker ? '#450A0A' : '#7F1D1D';
      ctx.beginPath();
      ctx.moveTo(w * 0.2, h);
      ctx.lineTo(w * 0.8, h);
      ctx.lineTo(w * 0.6, h * 0.76);
      ctx.lineTo(w * 0.4, h * 0.76);
      ctx.closePath();
      ctx.fill();

      const dx = w * 0.38;
      const dy = h * 0.22;
      const dw = w * 0.24;
      const dh = h * 0.54;
      ctx.fillStyle = '#5C3A21';
      ctx.beginPath();
      ctx.roundRect(dx, dy, dw, dh, 6);
      ctx.fill();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 28, dy + 16, 56, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#1F2937';
      ctx.font = '900 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`00${activeDoor.doorTo}`.slice(-3), w / 2, dy + 27);

      if (!flicker) {
        const glow = ctx.createRadialGradient(w / 2, 24, 4, w / 2, 24, 72);
        glow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(w / 2, 24, 72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#EF4444';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⚠️ LIGHTS FLICKERING! HIDE OR ANSWER FAST!', w / 2, 24);
      }
    },
    []
  );

  const shieldPts = computeArcadeMiniGamePoints('BONUS', diffCfg.xpMultiplier);

  return (
    <div
      className={`stack-md ${isArabic ? 'arabic-text' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="roblox-doors-stage"
    >
      <div className="row-between row-wrap">
        <span className="badge-pill card-soft-secondary mono tabular-nums">
          {'❤️'.repeat(Math.max(0, doorHearts))} · {tr(`Door ${curDoor.doorFrom} → ${curDoor.doorTo}`, `الباب ${curDoor.doorFrom} → ${curDoor.doorTo}`)}
        </span>
        <span className="badge-pill card-soft-amber" dir="ltr">{curDoor.entityName}</span>
        <span className="mono small tabular-nums" dir="ltr" style={{ fontWeight: 800 }}>
          {score} {tr('pts', 'نقطة')} · 🔥{streak}x
        </span>
      </div>

      <div ref={boxRef} className="arcade-canvas-box" style={{ height: 236 }}>
        <canvas ref={canvasRef} />
      </div>

      {curDoor.flickerAlert && !closetSafe ? (
        <div className="card card-soft-secondary row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">
              {tr('⚡ Lights Flickering — Entity Approaching!', '⚡ وميض الأضواء — خطر يقترب!')}
            </strong>
            <span className="xs">
              {tr(
                `Hop in the Wardrobe for +${shieldPts} shield bonus before unlocking the door!`,
                `اختبئ في الخزانة للحصول على درع +${shieldPts} نقطة قبل فتح الباب!`
              )}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              sfx.playReveal();
              setClosetSafe(true);
              setScore((s) => s + shieldPts);
              onTaskRecord(true, shieldPts, streak, `Dodged entity in Wardrobe (Door ${curDoor.doorFrom})`);
              toast(
                tr(
                  `🛡️ Hidden safely inside Wardrobe! +${shieldPts} pts`,
                  `🛡️ اختبأت بأمان داخل الخزانة! +${shieldPts} نقطة`
                ),
                'info'
              );
            }}
          >
            {tr('🚪 Hide in Wardrobe', '🚪 الاختباء في الخزانة')}
          </button>
        </div>
      ) : null}

      <div className="card card-soft-primary stack-xs">
        <span className="xs muted ltr-text">{curDoor.clueTitle.toUpperCase()}</span>
        <h2
          dir={resolveTextDirection(curDoor.prompt)}
          className={`card-title bidi-auto ${hasArabicChars(curDoor.prompt) && !hasLatinChars(curDoor.prompt) ? 'arabic-text' : ''}`}
          style={{ margin: 0 }}
        >
          {renderBidiInline(curDoor.prompt)}
        </h2>
      </div>

      <div className="grid-2" dir="ltr" key={`door-grid-${doorIdx}`}>
        {curDoor.options.map((opt, idx) => {
          const optIsAr = hasArabicChars(opt);
          return (
            <button
              key={`door-${doorIdx}-${idx}`}
              type="button"
              dir="ltr"
              className="btn btn-outline"
              style={{ minHeight: 54, justifyContent: 'space-between', whiteSpace: 'normal' }}
              onClick={(e) => {
                e.currentTarget.blur();
                const nextAttempts = attempts + 1;
                setAttempts(nextAttempts);
                if (opt === curDoor.answer) {
                  playGameSound('answer-correct');
                  const nextStreak = streak + 1;
                  const nextBest = Math.max(bestStreak, nextStreak);
                  const pts = computeArcadeMiniGamePoints('STANDARD', diffCfg.xpMultiplier, {
                    streak: nextStreak,
                    bonusFlat: closetSafe ? 25 : 0,
                  });
                  const nextScore = score + pts;
                  const nextCorrect = correctCount + 1;
                  setStreak(nextStreak);
                  setBestStreak(nextBest);
                  setCorrectCount(nextCorrect);
                  setScore(nextScore);
                  setClosetSafe(false);
                  onTaskRecord(true, pts, nextStreak, `Unlocked Door ${curDoor.doorTo}`);

                  if (doorIdx + 1 >= doorsDeck.length) {
                    onFinish('Roblox Doors Escape', nextScore, Math.round((nextCorrect / nextAttempts) * 100), doorsDeck.length, nextBest);
                  } else {
                    setDoorIdx((i) => i + 1);
                  }
                } else {
                  playGameSound('answer-wrong');
                  setStreak(0);
                  setClosetSafe(false);
                  onTaskRecord(false, 0, 0, `Entity ambush at Door ${curDoor.doorTo}`);
                  onRecordMistake?.({
                    english: curDoor.answer,
                    arabic: curDoor.clueTitle,
                    prompt: curDoor.prompt,
                    source: 'Roblox Doors',
                  });
                  toast(
                    tr(`Wrong door! Safe answer: ${curDoor.answer}`, `باب خاطئ! الإجابة الصحيحة: ${curDoor.answer}`),
                    'error'
                  );
                  const rem = doorHearts - 1;
                  setDoorHearts(rem);
                  if (rem <= 0) {
                    onFinish('Roblox Doors Escape', score, Math.round((correctCount / nextAttempts) * 100), nextAttempts, bestStreak);
                  }
                }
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
