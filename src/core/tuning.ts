/** Feel settings, editable live in the hit tuning panel (press ` in development). */
export const TUNING = {
  hitPauseMs: { value: 60, min: 0, max: 200, step: 5, label: "Impact pause (ms)" },
  shake: { value: 1, min: 0, max: 3, step: 0.05, label: "Camera shake" },
  push: { value: 1, min: 0, max: 3, step: 0.05, label: "Piece force" },
  spread: { value: 1, min: 0, max: 3, step: 0.05, label: "Outward burst" },
  spin: { value: 1, min: 0, max: 3, step: 0.05, label: "Piece spin" },
  pieces: { value: 1, min: 0.3, max: 2, step: 0.05, label: "Piece count" },
  chips: { value: 1, min: 0, max: 3, step: 0.05, label: "Chips" },
  dust: { value: 1, min: 0, max: 3, step: 0.05, label: "Dust" },
  followThrough: { value: 0.82, min: 0.2, max: 1, step: 0.02, label: "Swing speed kept" },
  sweetSpot: { value: 1.35, min: 1, max: 2, step: 0.05, label: "Sweet spot bonus" },
  soundBody: { value: 1, min: 0, max: 2, step: 0.05, label: "Sound: bat and thump" },
  soundCrack: { value: 1, min: 0, max: 2, step: 0.05, label: "Sound: shatter" },
  soundTail: { value: 1, min: 0, max: 2, step: 0.05, label: "Sound: tinkle" },
};
export type TuningKey = keyof typeof TUNING;
export const tune = (k: TuningKey): number => TUNING[k].value;
