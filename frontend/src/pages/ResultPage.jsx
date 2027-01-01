import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Award,
  FileCode2,
  Database,
  LogOut,
  AlertTriangle,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import BrandLogo from '../components/BrandLogo';

export default function ResultPage() {
  const { sessionId } = useParams();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    (async () => {
      try {
        const data = await apiFetch(`/sessions/${sessionId}/result`);
        setResult(data.result);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [sessionId]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-800 bg-slatecorp-900 px-6 py-3.5 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <BrandLogo dark />
          <div className="flex items-center gap-3">
            <button
              onClick={() => { logout(); navigate('/login'); }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-8 space-y-6">
        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
            {error}
          </div>
        ) : result ? (
          <>
            {/* Top Scorecard */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-card">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {result.auto_submitted ? 'Auto-Submitted (Time Expired)' : 'Assessment Submitted Successfully'}
                  </div>
                  <h1 className="text-2xl font-bold text-slate-900">{result.assessment_title}</h1>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                    <span><strong>Candidate:</strong> {result.candidate_name}</span>
                    <span><strong>ID:</strong> <span className="font-mono">{result.candidate_code}</span></span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {result.submitted_at ? new Date(result.submitted_at).toLocaleString() : '—'}
                    </span>
                  </div>
                </div>

                {/* Big Percentage Badge */}
                <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-6 py-4">
                  <div className="text-right">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Final Score</div>
                    <div className="text-3xl font-extrabold text-slate-900">
                      {result.total_marks_obtained}
                      <span className="text-base font-semibold text-slate-400"> / {result.total_max_marks}</span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-brand-600">{result.percentage}%</div>
                  </div>
                  <div
                    className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl font-bold text-xs ${
                      result.passed
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {result.passed ? <Award className="h-6 w-6" /> : <XCircle className="h-6 w-6" />}
                    <span className="mt-0.5">{result.passed ? 'PASS' : 'REVIEW'}</span>
                  </div>
                </div>
              </div>

              {/* Section Summary Bars */}
              <div className="mt-7 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between text-sm font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <FileCode2 className="h-4 w-4 text-brand-600" />
                      Section A: Programming
                    </span>
                    <span>{result.section_a_marks} / {result.section_a_max}</span>
                  </div>
                  <div className="mt-2.5 h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all"
                      style={{ width: `${Math.min(100, (result.section_a_marks / (result.section_a_max || 1)) * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between text-sm font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <Database className="h-4 w-4 text-indigo-600" />
                      Section B: ANSI SQL
                    </span>
                    <span>{result.section_b_marks} / {result.section_b_max}</span>
                  </div>
                  <div className="mt-2.5 h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${Math.min(100, (result.section_b_marks / (result.section_b_max || 1)) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Question-wise Breakdown */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card">
              <div className="border-b border-slate-200 bg-slate-50 px-6 py-3.5">
                <h2 className="text-sm font-bold text-slate-800">Question-Wise Evaluation Breakdown</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-white text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-6 py-3">Q#</th>
                      <th className="px-6 py-3">Title</th>
                      <th className="px-6 py-3">Language</th>
                      <th className="px-6 py-3">Difficulty</th>
                      <th className="px-6 py-3">Tests Passed</th>
                      <th className="px-6 py-3">Breakdown (Acc / Eff / Spd)</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Marks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(result.question_breakdown || []).map((item) => (
                      <tr key={item.question_id} className="hover:bg-slate-50/60">
                        <td className="px-6 py-3 font-bold text-slate-700">Q{item.question_order}</td>
                        <td className="px-6 py-3 font-medium text-slate-900">{item.title}</td>
                        <td className="px-6 py-3 uppercase font-mono text-xs text-slate-600">{item.language}</td>
                        <td className="px-6 py-3 text-xs text-slate-600">{item.difficulty}</td>
                        <td className="px-6 py-3 text-xs font-semibold text-slate-700">
                          {item.total_test_cases > 0 ? `${item.passed_test_cases} / ${item.total_test_cases}` : '—'}
                        </td>
                        <td className="px-6 py-3 font-mono text-[11px] text-slate-600">
                          {item.correctness_marks !== undefined
                            ? `${item.correctness_marks} / ${item.efficiency_marks} / ${item.speed_marks}`
                            : '—'}
                        </td>
                        <td className="px-6 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                              item.status === 'passed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.status === 'partial'
                                ? 'bg-amber-50 text-amber-700'
                                : item.status === 'unattempted'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {item.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-6 py-3 text-right font-bold text-slate-900">
                          {item.marks_awarded} / {item.max_marks}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer Note */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  Fullscreen exits logged: <strong>{result.fullscreen_exits}</strong>
                </span>
                <span>Tab switches logged: <strong>{result.tab_switches}</strong></span>
              </div>
              <span className="text-slate-400">
                Hidden test cases and reference SQL solutions are restricted to administrators.
              </span>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
