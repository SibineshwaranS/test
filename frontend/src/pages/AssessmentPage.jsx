import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  Maximize2,
  Minimize2,
  Play,
  Send,
  RotateCcw,
  Flag,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileCode2,
  Database,
  Sun,
  Moon,
  Copy,
  Check,
  Save,
  ShieldAlert,
  Lock,
  History,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useFullscreenMonitor } from '../hooks/useFullscreenMonitor';
import BrandLogo from '../components/BrandLogo';
import CodeEditor from '../components/CodeEditor';
import ConsoleOutput from '../components/ConsoleOutput';
import ConfirmModal from '../components/ConfirmModal';

function formatTimer(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const STATUS_STYLES = {
  not_visited: 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200',
  visited: 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100',
  answered: 'bg-emerald-50 text-emerald-700 border-emerald-400 hover:bg-emerald-100',
  marked_for_review: 'bg-amber-50 text-amber-800 border-amber-400 hover:bg-amber-100',
};

const STATUS_DOT = {
  not_visited: 'bg-slate-400',
  visited: 'bg-blue-500',
  answered: 'bg-emerald-500',
  marked_for_review: 'bg-amber-500',
};

export default function AssessmentPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [session, setSession] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({}); // keyed by question_id
  const [submissionsByQ, setSubmissionsByQ] = useState({});
  const [activeIdx, setActiveIdx] = useState(0);

  // Timer & Warnings
  const [remainingSeconds, setRemainingSeconds] = useState(5400);
  const [timerWarning, setTimerWarning] = useState(null); // { level: 15|5, message }
  const autoSubmitTriggered = useRef(false);

  // Editor State
  const [editorTheme, setEditorTheme] = useState('dark');
  const [fontSize, setFontSize] = useState(14);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [executing, setExecuting] = useState(false);
  const [consoleTab, setConsoleTab] = useState('results');
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [runOutputs, setRunOutputs] = useState({}); // keyed by question_id
  const [copiedSample, setCopiedSample] = useState(false);

  // Modals
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [toast, setToast] = useState(null);

  const saveTimerRef = useRef(null);
  const answersRef = useRef(answers);
  const questionsRef = useRef(questions);
  const activeIdxRef = useRef(activeIdx);
  const sessionRef = useRef(session);

  answersRef.current = answers;
  questionsRef.current = questions;
  activeIdxRef.current = activeIdx;
  sessionRef.current = session;

  const showToast = useCallback((text, tone = 'info') => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 3200);
  }, []);

  // Hydrate assessment session from backend (full page refresh recovery!)
  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch('/sessions/current');
        if (!data.session) {
          navigate('/instructions');
          return;
        }
        if (['submitted', 'expired'].includes(data.session.status)) {
          navigate(`/result/${data.session.id}`);
          return;
        }
        setSession(data.session);
        setQuestions(data.questions || []);
        setAnswers(data.answers || {});
        setSubmissionsByQ(data.submissionsByQuestion || {});
        setRemainingSeconds(data.session.timer?.remaining_seconds ?? 5400);
      } catch (err) {
        setLoadError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [navigate]);

  const activeQuestion = questions[activeIdx] || null;
  const activeAnswer = activeQuestion ? answers[activeQuestion.id] : null;
  const activeLang = activeAnswer?.selected_language || (activeQuestion?.type === 'sql' ? 'sql' : 'python');
  const activeCode = activeAnswer?.source_code ?? '';

  // Immediate save function
  const persistAnswer = useCallback(async (qId, payloadOverride = null) => {
    const sess = sessionRef.current;
    if (!sess || sess.status !== 'in_progress') return;
    const ans = payloadOverride || answersRef.current[qId];
    if (!ans) return;

    setSaveState('saving');
    try {
      const res = await apiFetch(`/sessions/${sess.id}/save-answer`, {
        method: 'POST',
        body: {
          questionId: qId,
          selectedLanguage: ans.selected_language,
          sourceCode: ans.source_code,
          codeByLanguage: ans.code_by_language,
          status: ans.status,
          isMarkedForReview: Boolean(ans.is_marked_for_review),
        },
      });
      setSaveState('saved');
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      if (res.timer?.remaining_seconds !== undefined) {
        setRemainingSeconds(res.timer.remaining_seconds);
      }
    } catch (err) {
      if (err.status === 409 && ['expired', 'submitted'].includes(err.payload?.sessionStatus)) {
        navigate(`/result/${sess.id}`);
        return;
      }
      setSaveState('error');
    }
  }, [navigate]);

  const saveCurrentBeforeEvent = useCallback(async () => {
    const q = questionsRef.current[activeIdxRef.current];
    if (q) await persistAnswer(q.id);
  }, [persistAnswer]);

  // Fullscreen & tab monitoring (1 warning on exit #1, automatic submit on exit #2!)
  const handleViolation = useCallback(async (violationType, details) => {
    const sess = sessionRef.current;
    if (!sess || sess.status !== 'in_progress') return;
    try {
      const res = await apiFetch(`/sessions/${sess.id}/violations`, {
        method: 'POST',
        body: { violationType, details },
      });
      setSession((prev) =>
        prev
          ? {
              ...prev,
              fullscreen_exits: res.fullscreen_exits ?? prev.fullscreen_exits,
              tab_switches: res.tab_switches ?? prev.tab_switches,
              window_blurs: res.window_blurs ?? prev.window_blurs,
            }
          : prev
      );
      if (res.auto_submitted) {
        autoSubmitTriggered.current = true;
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
        navigate(`/result/${sess.id}`);
      }
    } catch {
      // Ignore network hiccup during violation log
    }
  }, [navigate]);

  const { isFullscreen, activeWarning, requestFullscreen, dismissWarning } = useFullscreenMonitor({
    enabled: Boolean(session && session.status === 'in_progress' && !finishing),
    onViolation: handleViolation,
    onBeforeWarning: saveCurrentBeforeEvent,
  });

  // Final submission handler
  const finalizeNow = useCallback(
    async (isAuto = false) => {
      const sess = sessionRef.current;
      if (!sess || autoSubmitTriggered.current) return;
      autoSubmitTriggered.current = true;
      setFinishing(true);
      try {
        await saveCurrentBeforeEvent();
        await apiFetch(`/sessions/${sess.id}/finish`, {
          method: 'POST',
          body: { autoSubmitted: isAuto },
        });
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
        navigate(`/result/${sess.id}`);
      } catch (err) {
        autoSubmitTriggered.current = false;
        setFinishing(false);
        showToast(err.message || 'Failed to finalize assessment.', 'error');
      }
    },
    [navigate, saveCurrentBeforeEvent, showToast]
  );

  // Client 1-second tick + Backend heartbeat every 20s
  useEffect(() => {
    if (!session || session.status !== 'in_progress') return;

    const tick = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(tick);
          finalizeNow(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const hb = setInterval(async () => {
      try {
        const res = await apiFetch(`/sessions/${session.id}/heartbeat`, { method: 'POST' });
        if (res.expired) {
          navigate(`/result/${session.id}`);
          return;
        }
        if (res.timer?.remaining_seconds !== undefined) {
          setRemainingSeconds(res.timer.remaining_seconds);
        }
        if (res.trigger_warning_15) {
          setTimerWarning({
            level: 15,
            message: '15 minutes remaining! Please review your answers and ensure all solutions are submitted.',
          });
        } else if (res.trigger_warning_5) {
          setTimerWarning({
            level: 5,
            message: 'Only 5 minutes left! Your assessment will auto-submit immediately when time expires.',
          });
        }
      } catch {
        // Silent retry next beat
      }
    }, 20000);

    return () => {
      clearInterval(tick);
      clearInterval(hb);
    };
  }, [session, finalizeNow, navigate]);

  // Warn user before leaving tab/refresh & flush save
  useEffect(() => {
    const handleUnload = (e) => {
      if (sessionRef.current?.status === 'in_progress') {
        saveCurrentBeforeEvent();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [saveCurrentBeforeEvent]);

  // Debounced auto-save on code change
  const handleCodeChange = (newCode) => {
    if (!activeQuestion) return;
    const qId = activeQuestion.id;
    const current = answers[qId] || {
      question_id: qId,
      selected_language: activeLang,
      code_by_language: {},
      status: 'visited',
      is_marked_for_review: false,
    };

    const updated = {
      ...current,
      source_code: newCode,
      code_by_language: {
        ...(current.code_by_language || {}),
        [current.selected_language]: newCode,
      },
      status: current.status === 'not_visited' ? 'visited' : current.status,
    };

    setAnswers((prev) => ({ ...prev, [qId]: updated }));
    setSaveState('saving');

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      persistAnswer(qId, updated);
    }, 1200);
  };

  // Switch between Python and Java cleanly while preserving per-language drafts
  const handleLanguageSwitch = (newLang) => {
    if (!activeQuestion || activeQuestion.type === 'sql' || newLang === activeLang) return;
    const qId = activeQuestion.id;
    const current = answers[qId] || { question_id: qId, code_by_language: {}, status: 'visited', is_marked_for_review: false };
    const codeMap = {
      ...(current.code_by_language || {}),
      [activeLang]: activeCode,
    };
    const starterFallback =
      newLang === 'java' ? activeQuestion.starter_code_java || '' : activeQuestion.starter_code_python || '';
    const nextCode = codeMap[newLang] !== undefined ? codeMap[newLang] : starterFallback;

    const updated = {
      ...current,
      selected_language: newLang,
      source_code: nextCode,
      code_by_language: { ...codeMap, [newLang]: nextCode },
    };
    setAnswers((prev) => ({ ...prev, [qId]: updated }));
    persistAnswer(qId, updated);
  };

  // Switch question safely (saving current first!)
  const selectQuestion = async (idx) => {
    if (idx === activeIdx || idx < 0 || idx >= questions.length) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      await saveCurrentBeforeEvent();
    }
    const nextQ = questions[idx];
    setActiveIdx(idx);
    setConsoleTab('results');
    const existing = answers[nextQ.id];
    if (!existing || existing.status === 'not_visited') {
      const updated = {
        question_id: nextQ.id,
        selected_language: existing?.selected_language || (nextQ.type === 'sql' ? 'sql' : 'python'),
        source_code:
          existing?.source_code ??
          (nextQ.type === 'sql' ? nextQ.starter_sql || '' : nextQ.starter_code_python || ''),
        code_by_language: existing?.code_by_language || {},
        status: 'visited',
        is_marked_for_review: Boolean(existing?.is_marked_for_review),
      };
      setAnswers((prev) => ({ ...prev, [nextQ.id]: updated }));
      persistAnswer(nextQ.id, updated);
    }
  };

  const handleToggleReview = () => {
    if (!activeQuestion) return;
    const qId = activeQuestion.id;
    const current = answers[qId];
    if (!current) return;
    const nextFlag = !current.is_marked_for_review;
    const hasSub = (submissionsByQ[qId] || []).some((s) => s.submission_type === 'submit');
    const updated = {
      ...current,
      is_marked_for_review: nextFlag,
      status: nextFlag ? 'marked_for_review' : hasSub ? 'answered' : 'visited',
    };
    setAnswers((prev) => ({ ...prev, [qId]: updated }));
    persistAnswer(qId, updated);
  };

  const handleResetCode = () => {
    if (!activeQuestion) return;
    const starter =
      activeLang === 'java'
        ? activeQuestion.starter_code_java || ''
        : activeLang === 'sql'
        ? activeQuestion.starter_sql || ''
        : activeQuestion.starter_code_python || '';
    const updated = {
      ...(answers[activeQuestion.id] || {}),
      question_id: activeQuestion.id,
      selected_language: activeLang,
      source_code: starter,
      code_by_language: {
        ...(answers[activeQuestion.id]?.code_by_language || {}),
        [activeLang]: starter,
      },
    };
    setAnswers((prev) => ({ ...prev, [activeQuestion.id]: updated }));
    persistAnswer(activeQuestion.id, updated);
    setResetModalOpen(false);
    showToast('Editor reset to starter template.', 'info');
  };

  // Run code (sample or custom input) / Run SQL query
  const handleRun = async () => {
    if (!activeQuestion || !session || executing) return;
    setExecuting(true);
    setConsoleCollapsed(false);
    setConsoleTab('results');
    try {
      await persistAnswer(activeQuestion.id);
      const useCustom = activeQuestion.type === 'programming' && consoleTab === 'custom' && customInput.length > 0;
      const res = await apiFetch(`/sessions/${session.id}/run`, {
        method: 'POST',
        body: {
          questionId: activeQuestion.id,
          language: activeLang,
          sourceCode: activeCode,
          ...(useCustom ? { customInput } : {}),
        },
      });
      setRunOutputs((prev) => ({ ...prev, [activeQuestion.id]: res }));
      if (res.timer?.remaining_seconds !== undefined) setRemainingSeconds(res.timer.remaining_seconds);
    } catch (err) {
      if (err.status === 409 && ['expired', 'submitted'].includes(err.payload?.sessionStatus)) {
        navigate(`/result/${session.id}`);
        return;
      }
      setRunOutputs((prev) => ({
        ...prev,
        [activeQuestion.id]: { status: 'error', errorMessage: err.message, results: [] },
      }));
    } finally {
      setExecuting(false);
    }
  };

  // Submit Solution (runs ALL visible + hidden tests or evaluates SQL)
  const handleSubmitQuestion = async () => {
    if (!activeQuestion || !session || executing) return;
    setExecuting(true);
    setConsoleCollapsed(false);
    setConsoleTab('results');
    try {
      await persistAnswer(activeQuestion.id);
      const res = await apiFetch(`/sessions/${session.id}/submit`, {
        method: 'POST',
        body: {
          questionId: activeQuestion.id,
          language: activeLang,
          sourceCode: activeCode,
        },
      });
      setRunOutputs((prev) => ({ ...prev, [activeQuestion.id]: res }));
      if (res.timer?.remaining_seconds !== undefined) setRemainingSeconds(res.timer.remaining_seconds);

      setAnswers((prev) => ({
        ...prev,
        [activeQuestion.id]: {
          ...prev[activeQuestion.id],
          status: prev[activeQuestion.id]?.is_marked_for_review ? 'marked_for_review' : 'answered',
        },
      }));

      if (res.submission) {
        setSubmissionsByQ((prev) => ({
          ...prev,
          [activeQuestion.id]: [
            {
              ...res.submission,
              marks_awarded: Number(res.submission.marks_awarded),
              max_marks: Number(res.submission.max_marks),
            },
            ...(prev[activeQuestion.id] || []),
          ].slice(0, 8),
        }));
      }

      if (res.status === 'passed') {
        showToast(`Accepted! Awarded ${res.marksAwarded} / ${res.maxMarks} marks.`, 'success');
      } else if (res.status === 'partial') {
        showToast(`Partial credit: ${res.marksAwarded} / ${res.maxMarks} marks.`, 'warning');
      } else {
        showToast('Submission recorded — check console output for details.', 'error');
      }
    } catch (err) {
      if (err.status === 409 && ['expired', 'submitted'].includes(err.payload?.sessionStatus)) {
        navigate(`/result/${session.id}`);
        return;
      }
      showToast(err.message || 'Submission failed.', 'error');
    } finally {
      setExecuting(false);
    }
  };

  const handleCopySample = () => {
    if (!activeQuestion?.sample_input) return;
    navigator.clipboard.writeText(activeQuestion.sample_input);
    setCopiedSample(true);
    setTimeout(() => setCopiedSample(false), 1800);
  };

  // Compute navigation counts
  const counts = questions.reduce(
    (acc, q) => {
      const st = answers[q.id]?.status || 'not_visited';
      acc[st] = (acc[st] || 0) + 1;
      return acc;
    },
    { not_visited: 0, visited: 0, answered: 0, marked_for_review: 0 }
  );

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-900 text-white">
        <div className="flex items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
          <span className="text-sm font-medium">Restoring your assessment workspace...</span>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-card">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-500 mb-3" />
          <h2 className="text-lg font-bold text-slate-900">Unable to Load Assessment</h2>
          <p className="mt-1 text-sm text-slate-600">{loadError}</p>
          <button
            onClick={() => navigate('/instructions')}
            className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Instructions
          </button>
        </div>
      </div>
    );
  }

  const timerTone =
    remainingSeconds <= 300
      ? 'bg-rose-600/20 text-rose-300 border-rose-500/50 animate-pulse'
      : remainingSeconds <= 900
      ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
      : 'bg-slate-800 text-slate-100 border-slate-700';

  const activeSubs = activeQuestion ? submissionsByQ[activeQuestion.id] || [] : [];
  const bestActiveSub = activeSubs
    .filter((s) => s.submission_type === 'submit')
    .sort((a, b) => b.marks_awarded - a.marks_awarded)[0];

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-100 select-none">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-xl animate-fade-in ${
            toast.tone === 'success'
              ? 'bg-emerald-600'
              : toast.tone === 'warning'
              ? 'bg-amber-600'
              : toast.tone === 'error'
              ? 'bg-rose-600'
              : 'bg-slate-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 bg-slatecorp-900 px-4 text-white">
        <div className="flex items-center gap-4 min-w-0">
          <BrandLogo dark subtitle={session?.assessment_code} />
          <div className="hidden md:flex items-center gap-2 border-l border-slate-700 pl-4 text-xs">
            <div className="font-semibold text-white truncate max-w-[160px]">{user?.fullName}</div>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              {user?.candidate?.candidate_code}
            </span>
          </div>
        </div>

        {/* Center Countdown Timer */}
        <div className={`flex items-center gap-2 rounded-lg border px-3.5 py-1.5 font-mono text-sm font-bold ${timerTone}`}>
          <Clock className="h-4 w-4" />
          <span>{formatTimer(remainingSeconds)}</span>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2.5">
          {/* Save Status */}
          <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-slate-400">
            <Save className="h-3.5 w-3.5" />
            {saveState === 'saving'
              ? 'Saving...'
              : saveState === 'error'
              ? 'Save error'
              : lastSavedAt
              ? `Saved ${lastSavedAt}`
              : 'Auto-save ON'}
          </div>

          {/* Fullscreen Toggle / Status */}
          <button
            type="button"
            onClick={requestFullscreen}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              isFullscreen
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
            }`}
            title="Full-screen monitoring status"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {isFullscreen ? 'Fullscreen' : 'Enter Fullscreen'}
          </button>

          {/* Finish Assessment */}
          <button
            type="button"
            onClick={() => setFinishModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Finish Test
          </button>
        </div>
      </header>

      {/* Main Workspace Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar: Question List & Status Legend */}
        <aside className="hidden md:flex w-52 shrink-0 flex-col border-r border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Questions ({questions.length})
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${(counts.answered / (questions.length || 1)) * 100}%` }}
              />
            </div>
            <div className="mt-1 text-[10px] font-medium text-slate-500">
              {counts.answered} of {questions.length} answered
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {['A', 'B'].map((sec) => {
              const secQs = questions
                .map((q, idx) => ({ q, idx }))
                .filter((x) => x.q.section === sec);
              if (secQs.length === 0) return null;
              return (
                <div key={sec}>
                  <div className="mb-1.5 px-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {sec === 'A' ? <FileCode2 className="h-3 w-3 text-brand-600" /> : <Database className="h-3 w-3 text-indigo-600" />}
                    {sec === 'A' ? 'Section A · Code' : 'Section B · SQL'}
                  </div>
                  <div className="space-y-1.5">
                    {secQs.map(({ q, idx }) => {
                      const st = answers[q.id]?.status || 'not_visited';
                      const isActive = idx === activeIdx;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => selectQuestion(idx)}
                          className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                            isActive
                              ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-500/20'
                              : STATUS_STYLES[st]
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-xs font-bold">
                              <span className={`h-2 w-2 rounded-full ${STATUS_DOT[st]}`} />
                              Question {q.question_order}
                            </span>
                            <span className="text-[10px] font-semibold opacity-80">{q.marks}m</span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] opacity-80">{q.difficulty} · {q.title}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Status Legend */}
          <div className="border-t border-slate-200 bg-slate-50 p-3 space-y-1.5 text-[10px] text-slate-600">
            <div className="font-bold uppercase tracking-wider text-slate-500 mb-1">Legend</div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-400" /> Not visited</span>
              <span className="font-bold">{counts.not_visited}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue-500" /> Visited</span>
              <span className="font-bold">{counts.visited}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Answered</span>
              <span className="font-bold">{counts.answered}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" /> Marked for review</span>
              <span className="font-bold">{counts.marked_for_review}</span>
            </div>
          </div>
        </aside>

        {/* Center Split Pane: Problem Description + Editor/Console */}
        {activeQuestion && (
          <div className="flex flex-1 flex-col lg:flex-row overflow-hidden">
            {/* Problem Statement Pane */}
            <section className="flex lg:w-[44%] xl:w-[40%] flex-col border-b lg:border-b-0 lg:border-r border-slate-300 bg-white overflow-hidden max-h-[38vh] lg:max-h-none">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900">Q{activeQuestion.question_order}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      activeQuestion.difficulty === 'Moderate'
                        ? 'bg-amber-100 text-amber-800'
                        : activeQuestion.difficulty === 'Hard'
                        ? 'bg-orange-100 text-orange-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {activeQuestion.difficulty}
                  </span>
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700 border border-brand-200">
                    {activeQuestion.marks} Marks
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-500">{activeQuestion.question_code}</span>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-sm leading-relaxed text-slate-700 select-text">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{activeQuestion.title}</h2>
                  {activeQuestion.topics?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {activeQuestion.topics.map((t) => (
                        <span
                          key={t}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="whitespace-pre-line text-[13px] text-slate-700">
                  {activeQuestion.problem_statement}
                </div>

                {/* Programming-specific sections */}
                {activeQuestion.type === 'programming' ? (
                  <>
                    <div className="space-y-3 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="font-bold uppercase tracking-wider text-slate-500 text-[10px] mb-1">Input Format</div>
                        <div className="whitespace-pre-line text-slate-700">{activeQuestion.input_format}</div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="font-bold uppercase tracking-wider text-slate-500 text-[10px] mb-1">Output Format</div>
                        <div className="whitespace-pre-line text-slate-700">{activeQuestion.output_format}</div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="font-bold uppercase tracking-wider text-slate-500 text-[10px] mb-1">Constraints</div>
                        <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-800">{activeQuestion.constraints_text}</pre>
                      </div>
                    </div>

                    {/* Sample Input/Output */}
                    <div className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">Sample Input</span>
                        <button
                          type="button"
                          onClick={handleCopySample}
                          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-brand-600 hover:bg-brand-50"
                        >
                          {copiedSample ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {copiedSample ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <pre className="rounded-lg bg-slate-900 p-3 font-mono text-[12px] text-slate-100 whitespace-pre-wrap">
                        {activeQuestion.sample_input}
                      </pre>

                      <div className="font-bold text-slate-900 pt-1">Sample Output</div>
                      <pre className="rounded-lg bg-slate-900 p-3 font-mono text-[12px] text-emerald-300 whitespace-pre-wrap">
                        {activeQuestion.sample_output}
                      </pre>

                      {activeQuestion.explanation && (
                        <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-slate-700">
                          <div className="font-bold text-blue-900 text-[11px] mb-1">Explanation</div>
                          <div className="whitespace-pre-line text-xs">{activeQuestion.explanation}</div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        <strong>{(activeQuestion.sample_test_cases || []).length}</strong> visible sample tests ·{' '}
                        <strong>{activeQuestion.hidden_test_case_count}</strong> hidden evaluation tests
                      </span>
                    </div>
                  </>
                ) : (
                  /* SQL-specific schema & sample table previews */
                  <div className="space-y-4 text-xs">
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3">
                      <div className="font-bold text-indigo-900 text-[11px] mb-1 flex items-center gap-1.5">
                        <Database className="h-3.5 w-3.5" />
                        Database Schema (ANSI SQL / PostgreSQL)
                      </div>
                      <pre className="whitespace-pre-wrap font-mono text-[11px] text-indigo-950 leading-relaxed">
                        {activeQuestion.sql_schema_description}
                      </pre>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="font-bold uppercase tracking-wider text-slate-500 text-[10px] mb-1">Expected Output Columns</div>
                      <div className="font-mono text-[11px] text-slate-800">{activeQuestion.output_format}</div>
                    </div>

                    {/* Sample Table Records */}
                    {(activeQuestion.sql_sample_tables || []).map((tbl) => (
                      <div key={tbl.table_name} className="space-y-1.5">
                        <div className="font-mono text-[11px] font-bold text-slate-700">Table: {tbl.table_name}</div>
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full text-left font-mono text-[10px]">
                            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                              <tr>
                                {tbl.columns.map((c) => (
                                  <th key={c} className="px-2 py-1.5 whitespace-nowrap font-semibold">{c}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {tbl.rows.map((row, ri) => (
                                <tr key={ri} className="hover:bg-slate-50">
                                  {row.map((val, ci) => (
                                    <td key={ci} className="px-2 py-1 whitespace-nowrap text-slate-700">{String(val)}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="font-bold uppercase tracking-wider text-slate-500 text-[10px] mb-1">Sandbox Rules</div>
                      <div className="whitespace-pre-line text-slate-600">{activeQuestion.constraints_text}</div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Code / SQL Editor + Console Pane */}
            <section className="flex flex-1 flex-col overflow-hidden bg-white">
              {/* Editor Toolbar */}
              <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3 gap-2">
                <div className="flex items-center gap-2">
                  {activeQuestion.type === 'programming' ? (
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => handleLanguageSwitch('python')}
                        className={`rounded-md px-3 py-1 transition ${
                          activeLang === 'python'
                            ? 'bg-brand-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Python 3
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLanguageSwitch('java')}
                        className={`rounded-md px-3 py-1 transition ${
                          activeLang === 'java'
                            ? 'bg-brand-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Java 22
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800">
                      <Database className="h-3.5 w-3.5" />
                      ANSI SQL (PostgreSQL Sandbox)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleReview}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      activeAnswer?.is_marked_for_review
                        ? 'border-amber-400 bg-amber-100 text-amber-800'
                        : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Flag className="h-3 w-3" />
                    <span className="hidden sm:inline">
                      {activeAnswer?.is_marked_for_review ? 'Marked' : 'Review'}
                    </span>
                  </button>

                  <div className="hidden sm:flex items-center rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-600">
                    <button
                      type="button"
                      onClick={() => setFontSize((f) => Math.max(11, f - 1))}
                      className="px-2 py-1 hover:bg-slate-100 rounded-l-lg"
                      title="Decrease font size"
                    >
                      A-
                    </button>
                    <span className="border-x border-slate-200 px-1.5 font-mono text-[10px]">{fontSize}</span>
                    <button
                      type="button"
                      onClick={() => setFontSize((f) => Math.min(20, f + 1))}
                      className="px-2 py-1 hover:bg-slate-100 rounded-r-lg"
                      title="Increase font size"
                    >
                      A+
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setEditorTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                    className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                    title="Toggle editor theme"
                  >
                    {editorTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setResetModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                    title="Reset code to starter template"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                </div>
              </div>

              {/* CodeMirror 6 Editor */}
              <div className="flex-1 min-h-[140px] overflow-hidden">
                <CodeEditor
                  language={activeLang}
                  value={activeCode}
                  onChange={handleCodeChange}
                  fontSize={fontSize}
                  theme={editorTheme}
                />
              </div>

              {/* Run & Submit Action Strip */}
              <div className="flex h-12 shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-3 gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectQuestion(activeIdx - 1)}
                    disabled={activeIdx === 0}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => selectQuestion(activeIdx + 1)}
                    disabled={activeIdx === questions.length - 1}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRun}
                    disabled={executing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-800 shadow-sm transition hover:bg-slate-100 disabled:opacity-60"
                  >
                    {executing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 text-brand-600" />}
                    {activeQuestion.type === 'sql' ? 'Run Query' : 'Run Code'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitQuestion}
                    disabled={executing}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
                  >
                    {executing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Submit Solution
                  </button>
                </div>
              </div>

              {/* Output Console */}
              <ConsoleOutput
                question={activeQuestion}
                consoleTab={consoleTab}
                setConsoleTab={setConsoleTab}
                customInput={customInput}
                setCustomInput={setCustomInput}
                runOutput={runOutputs[activeQuestion.id] || null}
                executing={executing}
                collapsed={consoleCollapsed}
                onToggleCollapse={() => setConsoleCollapsed((c) => !c)}
              />
            </section>
          </div>
        )}

        {/* Right Info Sidebar (Desktop XL+) */}
        {activeQuestion && (
          <aside className="hidden xl:flex w-60 shrink-0 flex-col border-l border-slate-200 bg-white overflow-y-auto">
            {/* Quick Grid Nav */}
            <div className="border-b border-slate-200 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">Quick Navigator</div>
              <div className="grid grid-cols-5 gap-1.5">
                {questions.map((q, idx) => {
                  const st = answers[q.id]?.status || 'not_visited';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => selectQuestion(idx)}
                      className={`h-8 rounded-md border text-xs font-bold transition ${
                        idx === activeIdx
                          ? 'bg-brand-600 text-white border-brand-600'
                          : STATUS_STYLES[st]
                      }`}
                    >
                      {q.question_order}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Current Question Status */}
            <div className="border-b border-slate-200 p-4 space-y-2.5 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Submission Status</div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Best Score</span>
                  <span className="font-bold text-slate-900">
                    {bestActiveSub ? `${bestActiveSub.marks_awarded} / ${activeQuestion.marks}` : `— / ${activeQuestion.marks}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Tests</span>
                  <span className="font-semibold text-slate-700">
                    {activeQuestion.type === 'sql'
                      ? '1 SQL Eval'
                      : `${(activeQuestion.sample_test_cases || []).length} sample + ${activeQuestion.hidden_test_case_count} hidden`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Time Limit</span>
                  <span className="font-mono text-slate-700">{(activeQuestion.time_limit_ms || 5000) / 1000}s</span>
                </div>
              </div>
            </div>

            {/* Recent Submissions */}
            <div className="border-b border-slate-200 p-4 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                <History className="h-3.5 w-3.5" />
                Recent Attempts
              </div>
              {activeSubs.length === 0 ? (
                <p className="text-[11px] text-slate-400">No runs or submissions yet for Q{activeQuestion.question_order}.</p>
              ) : (
                <div className="space-y-2">
                  {activeSubs.slice(0, 6).map((s) => (
                    <div key={s.id} className="rounded-lg border border-slate-200 p-2 text-[11px]">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="uppercase text-slate-600">
                          {s.submission_type === 'run' ? 'RUN' : 'SUB'} · {s.language}
                        </span>
                        <span
                          className={
                            s.status === 'passed'
                              ? 'text-emerald-600'
                              : s.status === 'partial'
                              ? 'text-amber-600'
                              : 'text-rose-600'
                          }
                        >
                          {s.status === 'passed' ? 'PASS' : s.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                        <span>
                          {s.passed_test_cases}/{s.total_test_cases} · {s.execution_time_ms}ms
                        </span>
                        {s.submission_type === 'submit' && (
                          <span className="font-bold text-slate-700">{s.marks_awarded}m</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Monitoring Counter */}
            <div className="p-4 text-[11px] bg-slate-50">
              <div className="flex items-center gap-1.5 font-bold text-slate-600 mb-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                Session Monitor
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Fullscreen exits</span>
                <span className={`font-bold ${session?.fullscreen_exits > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                  {session?.fullscreen_exits || 0}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 mt-1">
                <span>Tab switches</span>
                <span className={`font-bold ${session?.tab_switches > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                  {session?.tab_switches || 0}
                </span>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Fullscreen / Tab Switch Warning Modal */}
      <ConfirmModal
        open={Boolean(activeWarning)}
        title={activeWarning?.title || 'Monitoring Alert'}
        message={activeWarning?.message}
        tone="amber"
        confirmLabel="Return to Full-Screen"
        cancelLabel="Dismiss"
        onConfirm={() => dismissWarning(true)}
        onCancel={() => dismissWarning(false)}
      />

      {/* Timer Warning Modal (15 min / 5 min) */}
      <ConfirmModal
        open={Boolean(timerWarning)}
        title={timerWarning?.level === 5 ? 'Final 5-Minute Warning' : '15 Minutes Remaining'}
        message={timerWarning?.message}
        tone={timerWarning?.level === 5 ? 'red' : 'amber'}
        confirmLabel="Continue Assessment"
        onConfirm={() => setTimerWarning(null)}
      />

      {/* Reset Code Confirm Modal */}
      <ConfirmModal
        open={resetModalOpen}
        title="Reset Code Editor?"
        message="This will replace your current code for the selected language with the original starter template."
        tone="amber"
        confirmLabel="Reset Code"
        cancelLabel="Keep My Code"
        onConfirm={handleResetCode}
        onCancel={() => setResetModalOpen(false)}
      />

      {/* Finish Assessment Confirm Modal */}
      <ConfirmModal
        open={finishModalOpen}
        title="Submit Final Assessment?"
        message="Once submitted, you will NOT be able to modify your answers or re-enter the assessment."
        tone="emerald"
        confirmLabel="Yes, Submit Assessment"
        cancelLabel="Return to Test"
        loading={finishing}
        onConfirm={() => finalizeNow(false)}
        onCancel={() => setFinishModalOpen(false)}
      >
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Answered:</span>
            <strong className="text-emerald-700">{counts.answered}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Marked Review:</span>
            <strong className="text-amber-700">{counts.marked_for_review}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Visited only:</span>
            <strong className="text-blue-700">{counts.visited}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Not visited:</span>
            <strong className="text-slate-700">{counts.not_visited}</strong>
          </div>
        </div>
      </ConfirmModal>
    </div>
  );
}
