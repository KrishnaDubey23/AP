import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PAUSE_GAP_MS,
  bumpPauseFromGap,
  computeSpeechRate,
  countConsecutiveRepetitions,
  countHesitationWords,
} from './utils/features.js';
import './App.css';

const API_URL = 'http://localhost:5000/api/analyze';

const SAMPLE_PROMPTS = ['Describe your day', 'What did you eat today?'];

/** Resolve browser SpeechRecognition */
function getRecognitionCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export default function App() {
  const [transcript, setTranscript] = useState('');
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [speechRate, setSpeechRate] = useState(null);
  const [pauseCount, setPauseCount] = useState(null);
  const [hesitationCount, setHesitationCount] = useState(null);
  const [repetitionCount, setRepetitionCount] = useState(null);
  const [riskScore, setRiskScore] = useState(null);
  const [riskLevel, setRiskLevel] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [topicHint, setTopicHint] = useState('');
  const [analyzedTranscript, setAnalyzedTranscript] = useState('');

  const recRef = useRef(null);
  const startTimeRef = useRef(null);
  const timerRef = useRef(null);
  const lastResultAtRef = useRef(null);
  const pauseCountRef = useRef(0);
  const hadSpeechRef = useRef(false);
  /** Latest transcript from recognition (state can lag behind on Stop) */
  const transcriptRef = useRef('');

  // Sync elapsed timer while running
  useEffect(() => {
    if (!running || startTimeRef.current == null) return undefined;
    timerRef.current = window.setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 200);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [running]);

  const resetSession = useCallback(() => {
    if (recRef.current) {
      try {
        recRef.current.abort();
      } catch {
        /* ignore */
      }
      recRef.current = null;
    }
    if (timerRef.current) clearInterval(timerRef.current);
    setRunning(false);
    setTranscript('');
    transcriptRef.current = '';
    setElapsedMs(0);
    startTimeRef.current = null;
    lastResultAtRef.current = null;
    pauseCountRef.current = 0;
    hadSpeechRef.current = false;
    setTopicHint('');
    setAnalyzedTranscript('');
    setSpeechRate(null);
    setPauseCount(null);
    setHesitationCount(null);
    setRepetitionCount(null);
    setRiskScore(null);
    setRiskLevel(null);
    setError('');
    setLoading(false);
  }, []);

  const stopAndAnalyze = useCallback(async () => {
    const recognition = recRef.current;
    if (recognition && Rec) {
      try {
        recognition.stop();
      } catch {
        /* ignore */
      }
    }
    setRunning(false);
    if (timerRef.current) clearInterval(timerRef.current);

    const end = Date.now();
    const start = startTimeRef.current ?? end;
    const durationMs = Math.max(end - start, 1);

    const finalText = transcriptRef.current.trim();
    const rate = computeSpeechRate(finalText, durationMs);
    const pauses = pauseCountRef.current;
    const hesitations = countHesitationWords(finalText);
    const repetitions = countConsecutiveRepetitions(finalText);

    setSpeechRate(rate);
    setPauseCount(pauses);
    setHesitationCount(hesitations);
    setRepetitionCount(repetitions);
    setAnalyzedTranscript(finalText);

    setLoading(true);
    setError('');
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: finalText,
          speech_rate: rate,
          pause_count: pauses,
          hesitation_count: hesitations,
        }),
      });
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      setRiskScore(data.risk_score);
      setRiskLevel(data.level);
    } catch (e) {
      setError(e.message || 'Analysis failed. Is the server running on port 5000?');
      setRiskScore(null);
      setRiskLevel(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const startTest = useCallback(() => {
    const Rec = getRecognitionCtor();
    if (!Rec) {
      setError('Speech Recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (recRef.current) {
      try {
        recRef.current.abort();
      } catch {
        /* ignore */
      }
      recRef.current = null;
    }
    if (timerRef.current) clearInterval(timerRef.current);

    setRunning(false);
    setTranscript('');
    transcriptRef.current = '';
    setElapsedMs(0);
    pauseCountRef.current = 0;
    lastResultAtRef.current = null;
    hadSpeechRef.current = false;
    startTimeRef.current = null;
    setSpeechRate(null);
    setPauseCount(null);
    setHesitationCount(null);
    setRepetitionCount(null);
    setRiskScore(null);
    setRiskLevel(null);
    setAnalyzedTranscript('');
    setError('');
    setLoading(false);

    const recognition = new Rec();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      const now = Date.now();
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalChunk += piece;
        else interim += piece;
      }

      const combined = `${finalChunk} ${interim}`.trim();
      const prevHad = hadSpeechRef.current;
      if (combined.length > 0) {
        const extraPauses = bumpPauseFromGap({
          now,
          lastResultAt: lastResultAtRef.current,
          hasSpeech: prevHad,
        });
        pauseCountRef.current += extraPauses;
        hadSpeechRef.current = true;
        lastResultAtRef.current = now;
      }

      let built = '';
      for (let i = 0; i < event.results.length; i += 1) {
        built += event.results[i][0].transcript;
        if (i < event.results.length - 1) built += ' ';
      }
      const trimmed = built.trim();
      transcriptRef.current = trimmed;
      setTranscript(trimmed);
    };

    recognition.onerror = (ev) => {
      setError(ev.error || 'recognition error');
      setRunning(false);
    };

    recognition.onend = () => {
      if (recRef.current === recognition) {
        recRef.current = null;
      }
    };

    recRef.current = recognition;
    try {
      recognition.start();
      startTimeRef.current = Date.now();
      setElapsedMs(0);
      setRunning(true);
    } catch (e) {
      setError(e.message || 'Could not start microphone');
      setRunning(false);
      recRef.current = null;
    }
  }, []);

  const stopTest = useCallback(() => {
    stopAndAnalyze();
  }, [stopAndAnalyze]);

  const levelClass =
    riskLevel === 'Normal'
      ? 'risk--normal'
      : riskLevel === 'Moderate'
        ? 'risk--moderate'
        : riskLevel === 'High Risk'
          ? 'risk--high'
          : '';

  const fmtTime = (ms) => {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  return (
    <div className="app">
      <header className="header">
        <h1>Speech-Based Cognitive Risk Detection</h1>
        <p className="subtitle">
          Speak naturally. We transcribe in real time, extract simple speech features, and estimate a
          demo risk score via the API.
        </p>
      </header>

      <main className="main">
        <section className="panel">
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={startTest} disabled={running}>
              Start Test
            </button>
            <button type="button" className="btn btn-secondary" onClick={stopTest} disabled={!running}>
              Stop Test
            </button>
            <button type="button" className="btn btn-ghost" onClick={resetSession}>
              Reset
            </button>
          </div>

          <div className="prompts">
            <span className="prompts-label">Sample prompts (pick a topic, then Start):</span>
            {SAMPLE_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                className="chip"
                onClick={() => setTopicHint(p)}
                disabled={running}
              >
                {p}
              </button>
            ))}
          </div>
          {topicHint && (
            <p className="topic-hint">
              <strong>Practice topic:</strong> {topicHint}
            </p>
          )}

          <div className="timer">
            <strong>Timer:</strong> {fmtTime(elapsedMs)}
            {running && <span className="live-indicator"> Recording</span>}
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <label className="label">Live transcription</label>
          <div className="transcript-box">{transcript || '…'}</div>

          {loading && (
            <div className="loading">
              <span className="spinner" aria-hidden />
              Analyzing…
            </div>
          )}
        </section>

        <section className={`panel card-results ${levelClass}`}>
          <h2 className="card-title">Results</h2>
          <ul className="stats">
            <li className="stats-row--transcript">
              <span>Transcript</span>
              <strong className="transcript-snippet">
                {analyzedTranscript ? analyzedTranscript : '—'}
              </strong>
            </li>
            <li>
              <span>Speech rate (WPM)</span>
              <strong>{speechRate ?? '—'}</strong>
            </li>
            <li>
              <span>Pause count (~{PAUSE_GAP_MS}ms gaps)</span>
              <strong>{pauseCount ?? '—'}</strong>
            </li>
            <li>
              <span>Hesitation count</span>
              <strong>{hesitationCount ?? '—'}</strong>
            </li>
            <li>
              <span>Repetition count (consecutive)</span>
              <strong>{repetitionCount ?? '—'}</strong>
            </li>
            <li>
              <span>Risk score</span>
              <strong>{riskScore ?? '—'}</strong>
            </li>
            <li>
              <span>Risk level</span>
              <strong>{riskLevel ?? '—'}</strong>
            </li>
          </ul>
        </section>
      </main>

      <footer className="footer">
        Use Chrome or Edge for Web Speech API. Start the backend on port 5000 before Stop Test.
      </footer>
    </div>
  );
}
