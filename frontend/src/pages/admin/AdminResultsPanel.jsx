import React, { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Eye,
  X,
  CheckCircle2,
  XCircle,
  Lock,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch, apiDownload } from '../../services/api';

export default function AdminResultsPanel({ results }) {
  const [inspecting, setInspecting] = useState(null); // { loading, data, error }
  const [exporting, setExporting] = useState('');

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await apiDownload(`/admin/results/export?format=${format}`, `assessment_results.${format}`);
    } catch (err) {
      alert(err.message);
    } finally {
      setExporting('');
    }
  };

  const openInspect = async (sessionId) => {
    setInspecting({ loading: true, data: null, error: null });
    try {
      const data = await apiFetch(`/admin/results/${sessionId}/details`);
      setInspecting({ loading: false, data, error: null });
    } catch (err) {
      setInspecting({ loading: false, data: null, error: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Assessment Results &amp; Submissions</h2>
          <p className="text-xs text-slate-500">
            Inspect submitted Python/Java source code, ANSI SQL queries, hidden test traces, and export reports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === 'csv' ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {exporting === 'xlsx' ? 'Exporting...' : 'Export Excel (.xlsx)'}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Candidate</th>
                <th className="px-4 py-3">Sec A (Code)</th>
                <th className="px-4 py-3">Sec B (SQL)</th>
                <th className="px-4 py-3">Total Score</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Violations</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    No completed assessments yet.
                  </td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{r.candidate_name}</div>
                      <div className="font-mono text-[10px] text-slate-500">{r.candidate_code}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {r.section_a_marks} / {r.section_a_max}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {r.section_b_marks} / {r.section_b_max}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">
                        {r.total_marks_obtained} / {r.total_max_marks}
                      </div>
                      <div className="text-[10px] font-semibold text-brand-600">{r.percentage}%</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                          r.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {r.passed ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                        {r.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <ShieldAlert className={`h-3.5 w-3.5 ${(r.fullscreen_exits + r.tab_switches) > 0 ? 'text-amber-500' : 'text-slate-300'}`} />
                        {r.fullscreen_exits} FS · {r.tab_switches} Tabs
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {r.submitted_at ? new Date(r.submitted_at).toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openInspect(r.session_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 font-semibold text-brand-700 hover:bg-brand-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect Code
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Submission Inspector Modal */}
      {inspecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {inspecting.data ? `Submissions: ${inspecting.data.result.candidate_name} (${inspecting.data.result.candidate_code})` : 'Loading Details...'}
                </h3>
                {inspecting.data && (
                  <p className="text-xs text-slate-500">
                    Total: {inspecting.data.result.total_marks_obtained} / {inspecting.data.result.total_max_marks} ({inspecting.data.result.percentage}%)
                  </p>
                )}
              </div>
              <button onClick={() => setInspecting(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {inspecting.loading ? (
                <div className="flex items-center justify-center py-12 text-slate-500 gap-2">
                  <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
                  Loading candidate source code and test logs...
                </div>
              ) : inspecting.error ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-700">{inspecting.error}</div>
              ) : inspecting.data ? (
                <>
                  {/* Submissions List */}
                  <div className="space-y-4">
                    {inspecting.data.submissions.map((sub) => (
                      <div key={sub.id} className="rounded-xl border border-slate-200 overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-600">{sub.question_code}</span>
                            <span className="font-bold text-slate-900">{sub.question_title}</span>
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-700">
                              {sub.language}
                            </span>
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
                              {sub.submission_type}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-semibold text-slate-700">
                              {sub.passed_test_cases}/{sub.total_test_cases} tests · {sub.execution_time_ms}ms
                            </span>
                            <span className="font-bold text-brand-700">
                              {sub.marks_awarded} / {sub.max_marks} marks
                            </span>
                          </div>
                        </div>

                        <pre className="max-h-60 overflow-auto bg-slate-900 p-4 font-mono text-[11px] text-slate-100 whitespace-pre-wrap">
                          {sub.source_code}
                        </pre>

                        {/* Admin-only per-test-case results (including hidden tests!) */}
                        {sub.code_execution_results?.length > 0 && (
                          <div className="border-t border-slate-200 bg-white p-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                            {sub.code_execution_results.map((cr, idx) => (
                              <div
                                key={cr.id}
                                className={`rounded border p-2 text-[10px] font-mono ${
                                  cr.passed ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/40'
                                }`}
                              >
                                <div className="flex items-center justify-between font-sans font-semibold mb-1">
                                  <span className="flex items-center gap-1">
                                    {cr.is_hidden && <Lock className="h-3 w-3 text-slate-500" />}
                                    TC #{idx + 1} {cr.is_hidden ? '(Hidden)' : '(Sample)'}
                                  </span>
                                  <span className={cr.passed ? 'text-emerald-700' : 'text-rose-700'}>
                                    {cr.passed ? 'PASS' : 'FAIL'} · {cr.execution_time_ms}ms
                                  </span>
                                </div>
                                <div className="text-slate-600 truncate">Exp: {cr.expected_output}</div>
                                <div className="text-slate-800 truncate">Got: {cr.error_message || cr.actual_output}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {sub.sql_execution_result && (
                          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-700 flex items-center justify-between">
                            <span>
                              SQL Status: <strong>{sub.sql_execution_result.execution_status}</strong> ·{' '}
                              {sub.sql_execution_result.row_count} rows · Match:{' '}
                              <strong>{sub.sql_execution_result.expected_match ? 'YES' : 'NO'}</strong>
                            </span>
                            {sub.sql_execution_result.error_message && (
                              <span className="text-rose-600 truncate max-w-md">{sub.sql_execution_result.error_message}</span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
