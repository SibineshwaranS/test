import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  FileCode2,
  Database,
  ShieldAlert,
  CheckCircle2,
  LogOut,
  Play,
  Maximize2,
  AlertCircle,
  Loader2,
  Award,
  Info,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import BrandLogo from '../components/BrandLogo';

export default function InstructionsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [assessment, setAssessment] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch('/assessments/active');
        setAssessment(data.assessment);
        setSession(data.session);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleStart = async () => {
    if (!assessment) return;
    if (session && ['submitted', 'expired'].includes(session.status)) {
      navigate(`/result/${session.id}`);
      return;
    }

    setStarting(true);
    setError('');
    try {
      // Request browser fullscreen during user gesture before starting
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Browsers may block fullscreen in certain environments — assessment still runs & tracks status
      }

      if (!session || session.status === 'not_started') {
        await apiFetch(`/assessments/${assessment.id}/start`, { method: 'POST' });
      }
      navigate('/assessment');
    } catch (err) {
      if (err.payload?.sessionId && ['submitted', 'expired'].includes(err.payload?.status)) {
        navigate(`/result/${err.payload.sessionId}`);
        return;
      }
      setError(err.message || 'Could not start assessment.');
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
          <span className="text-sm font-medium">Loading assessment instructions...</span>
        </div>
      </div>
    );
  }

  const isCompleted = session && ['submitted', 'expired'].includes(session.status);
  const isInProgress = session && session.status === 'in_progress';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slatecorp-900 px-6 py-3.5 text-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <BrandLogo dark />
          <div className="flex items-center gap-4">
            <div className="hidden sm:block text-right">
              <div className="text-sm font-semibold text-white">{user?.fullName}</div>
              <div className="text-[11px] font-mono text-slate-400">
                {user?.candidate?.candidate_code || user?.email}
              </div>
            </div>
            <button
              onClick={() => { logout(); navigate('/login'); }}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-8 space-y-6">
        {error && (
          <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-4.5 w-4.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {assessment && (
          <>
            {/* Header Summary Banner */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-card">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div>
                  <span className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 border border-brand-200">
                    {assessment.code}
                  </span>
                  <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900">
                    {assessment.title}
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">{assessment.description}</p>
                </div>

                {isCompleted && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 shrink-0">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <CheckCircle2 className="h-4.5 w-4.5" />
                      Assessment Completed
                    </div>
                    <p className="text-xs mt-1">
                      Submitted {session.submitted_at ? new Date(session.submitted_at).toLocaleString() : ''}
                    </p>
                  </div>
                )}
              </div>

              {/* Key Metric Pills */}
              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <FileCode2 className="h-3.5 w-3.5 text-brand-600" />
                    Total Questions
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900">{assessment.question_count} Questions</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-brand-600" />
                    Duration
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900">{assessment.duration_minutes} Minutes</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Award className="h-3.5 w-3.5 text-brand-600" />
                    Total Marks
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900">{assessment.total_marks} Marks</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <ShieldAlert className="h-3.5 w-3.5 text-brand-600" />
                    Negative Marking
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900">
                    {assessment.negative_marking_enabled
                      ? `-${assessment.negative_marking_value}`
                      : 'None'}
                  </div>
                </div>
              </div>
            </div>

            {/* Marks Distribution Table */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card">
              <div className="border-b border-slate-200 bg-slate-50 px-6 py-3.5 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-800">Assessment Structure &amp; Marks Distribution</h2>
                <span className="text-xs font-medium text-slate-500">Pass Cutoff: {assessment.pass_percentage}%</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-white text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-6 py-3">Question</th>
                      <th className="px-6 py-3">Section</th>
                      <th className="px-6 py-3">Type</th>
                      <th className="px-6 py-3">Difficulty</th>
                      <th className="px-6 py-3 text-right">Marks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assessment.questions.map((q) => (
                      <tr key={q.id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3 font-semibold text-slate-900">Question {q.question_order}</td>
                        <td className="px-6 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
                              q.section === 'A'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {q.section === 'A' ? <FileCode2 className="h-3 w-3" /> : <Database className="h-3 w-3" />}
                            Section {q.section}: {q.section === 'A' ? 'Programming' : 'ANSI SQL'}
                          </span>
                        </td>
                        <td className="px-6 py-3 text-slate-600">
                          {q.type === 'programming' ? 'Python 3 / Java' : 'PostgreSQL (ANSI SQL)'}
                        </td>
                        <td className="px-6 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              q.difficulty === 'Moderate'
                                ? 'bg-amber-50 text-amber-700'
                                : q.difficulty === 'Hard'
                                ? 'bg-orange-50 text-orange-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {q.difficulty}
                          </span>
                        </td>
                        <td className="px-6 py-3 text-right font-bold text-slate-900">{q.marks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Rules Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3">
                  <FileCode2 className="h-4.5 w-4.5 text-brand-600" />
                  Programming &amp; SQL Sandbox Guidelines
                </div>
                <ul className="space-y-2.5 text-xs leading-relaxed text-slate-600 list-disc pl-4">
                  <li>
                    <strong>Programming (Q1–Q3):</strong> Switch between <strong>Python 3</strong> and{' '}
                    <strong>Java</strong> independently per question. Java submissions must keep{' '}
                    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-800">public class Main</code>.
                  </li>
                  <li>
                    <strong>Code Evaluation:</strong> <em>Run</em> executes visible sample tests or custom input.{' '}
                    <em>Submit</em> runs all visible and hidden test cases inside an isolated sandbox.
                  </li>
                  <li>
                    <strong>ANSI SQL (Q4–Q5):</strong> Execute read-only{' '}
                    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-800">SELECT</code> or{' '}
                    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-800">WITH</code> queries
                    against pre-populated PostgreSQL schemas. Destructive statements (DROP, DELETE, UPDATE, etc.) are
                    blocked inside rolled-back transactions.
                  </li>
                  <li>
                    <strong>Scoring Policy:</strong> Coding questions (20 test cases each) are scored on{' '}
                    <strong>75% test cases passed</strong>, <strong>15% code efficiency</strong>, and{' '}
                    <strong>10% submission speed</strong>. SQL questions are scored on{' '}
                    <strong>80% query accuracy</strong>, <strong>10% efficiency</strong>, and <strong>10% speed</strong>.
                    (Efficiency &amp; speed points require accurate output!)
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3">
                  <Maximize2 className="h-4.5 w-4.5 text-brand-600" />
                  Full-Screen Monitoring &amp; Submission Rules
                </div>
                <ul className="space-y-2.5 text-xs leading-relaxed text-slate-600 list-disc pl-4">
                  <li>
                    <strong>Strictly 1 full-screen exit chance:</strong> Exiting full-screen the first time shows a
                    final warning. Exiting full-screen a <strong>second time automatically submits</strong> your
                    assessment immediately.
                  </li>
                  <li>
                    Your countdown timer is strictly <strong>controlled by the backend server</strong>. Refreshing the
                    browser will NOT reset your remaining time, and all saved code/queries are automatically restored.
                  </li>
                  <li>
                    Warnings appear at <strong>15 minutes</strong> and <strong>5 minutes</strong> remaining. When time
                    reaches <code className="font-mono">00:00</code>, the assessment auto-submits immediately.
                  </li>
                  <li>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Info className="h-3 w-3 shrink-0" />
                      Note: Standard browser security prevents websites from permanently locking full-screen or blocking OS shortcuts; monitoring tracks detectable browser events only.
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Action Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              {!isCompleted ? (
                <label className="flex items-start gap-3 cursor-pointer max-w-xl">
                  <input
                    type="checkbox"
                    checked={agreed || isInProgress}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span className="text-xs leading-relaxed text-slate-700">
                    I understand this is a <strong>single attempt</strong> only and I have read all instructions above.
                    Ready to give it my best!
                  </span>
                </label>
              ) : (
                <div className="text-sm text-slate-600">
                  You have already used your single attempt. You can view your result below.
                </div>
              )}

              <button
                type="button"
                onClick={handleStart}
                disabled={starting || (!isCompleted && !isInProgress && !agreed)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {starting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Launching...
                  </>
                ) : isCompleted ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    View Assessment Result
                  </>
                ) : isInProgress ? (
                  <>
                    <Play className="h-4 w-4" />
                    Resume Assessment
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Start Assessment
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
