/**
 * Cognitive Risk Detection API
 * POST /api/analyze — computes risk from speech features
 */

const express = require('express');
const cors = require('cors');

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

/**
 * Maps aggregate risk points to a display level
 * @param {number} score
 * @returns {'Normal' | 'Moderate' | 'High Risk'}
 */
function scoreToLevel(score) {
  if (score <= 30) return 'Normal';
  if (score <= 60) return 'Moderate';
  return 'High Risk';
}

app.post('/api/analyze', (req, res) => {
  const { text, speech_rate, pause_count, hesitation_count } = req.body;

  // Coerce numbers; treat missing as non-triggering (no false positives)
  const rate = Number(speech_rate);
  const pauses = Number(pause_count);
  const hesitations = Number(hesitation_count);

  let risk = 0;

  if (!Number.isNaN(rate) && rate < 100) risk += 30;
  if (!Number.isNaN(pauses) && pauses > 4) risk += 30;
  if (!Number.isNaN(hesitations) && hesitations > 3) risk += 40;

  const level = scoreToLevel(risk);

  res.json({
    risk_score: risk,
    level,
  });
});

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Cognitive risk API listening on http://localhost:${PORT}`);
});
