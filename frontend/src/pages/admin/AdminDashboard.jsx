import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CheckCircle2,
  Clock,
  Award,
  TrendingUp,
  ShieldAlert,
  Search,
  Eye,
  X,
  Loader2,
  Database,
  Save,
  FileCode2,
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import AdminLayout from '../../layouts/AdminLayout';
import AdminQuestionsPanel from './AdminQuestionsPanel';
import AdminResultsPanel from './AdminResultsPanel';

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState(null);

  const [questions, setQuestions] = useState([]);
  const [results, setResults] = useState([]);
  const [violations, setViolations] = useState([]);
  const [violationFilter, setViolationFilter] = useState('all');

  const [assessments, setAssessments] = useState([]);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyMsg, setPolicyMsg] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, cand, q, r, v, a] = await Promise.all([
        apiFetch('/admin/overview'),
        apiFetch('/admin/candidates'),
        apiFetch('/admin/questions'),
        apiFetch('/admin/results'),
        apiFetch('/admin/violations'),
        apiFetch('/admin/assessments'),
      ]);
      setOverview(ov);
      setCandidates(cand.candidates || []);
      setQuestions(q.questions || []);
      setResults(r.results || []);
      setViolations(v.violations || []);
      setAssessments(a.assessments || []);
    } catch (err) {
      console.error('Admin load error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSearchCandidates = async (value) => {
    setCandidateSearch(value);
    const data = await apiFetch(`/admin/candidates?search=${encodeURIComponent(value)}`);
    setCandidates(data.candidates || []);
  };

  const openCandidateDetail = async (id) => {
    const data = await apiFetch(`/admin/candidates/${id}`);
    setSelectedCandidate(data);
  };

  const handleFilterViolations = async (type) => {
    setViolationFilter(type);
    const data = await apiFetch(`/admin/violations?type=${encodeURIComponent(type)}`);
    setViolations(data.violations || []);
  };

  const handleSavePolicy = async (assessment) => {
    setSavingPolicy(true);
    setPolicyMsg('');
    try {
      await apiFetch(`/admin/assessments/${assessment.id}`, {
        method: 'PUT',
        body: {
          title: assessment.title,
          duration_minutes: Number(assessment.duration_minutes),
          pass_percentage: Number(assessment.pass_percentage),
          negative_marking_enabled: Boolean(assessment.negative_marking_enabled),
          negative_marking_value: Number(assessment.negative_marking_value),
        },
      });
      setPolicyMsg('Assessment policy saved successfully.');
      await loadAll();
    } catch (err) {
      setPolicyMsg(`Error: ${err.message}`);
    } finally {
      setSavingPolicy(false);
    }
  };

  const maxBucket = Math.max(1, ...((overview?.score_distribution || []).map((b) => b.count)));

  return (
    <AdminLayout
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      user={user}
      onLogout={() => { logout(); navigate('/login'); }}
    >
      {loading && !overview ? (
        <div className="flex h-64 items-center justify-center gap-2 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
          <span className="text-sm font-medium">Loading analytics dashboard...</span>
        </div>
      ) : (
        <div className="mx-auto max-w-7xl space-y-6 animate-fade-in">
          {/* ==================== OVERVIEW TAB ==================== */}
          {activeTab === 'overview' && overview && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Recruitment Assessment Overview</h2>
                  <p className="text-xs text-slate-500">Real-time candidate progress, evaluation metrics, and proctoring events.</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-sm">
                  <Database className="h-3.5 w-3.5 text-brand-600" />
                  DB: {overview.db_mode === 'postgres' ? 'PostgreSQL' : 'Embedded PostgreSQL (PGlite)'}
                </span>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
                {[
                  { label: 'Total Candidates', value: overview.kpis.total_candidates, icon: Users, color: 'text-blue-600 bg-blue-50' },
                  { label: 'Assessments', value: overview.kpis.total_assessments, icon: FileCode2, color: 'text-indigo-600 bg-indigo-50' },
                  { label: 'Completed', value: overview.kpis.completed_assessments, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
                  { label: 'In Progress', value: overview.kpis.in_progress_assessments, icon: Clock, color: 'text-amber-600 bg-amber-50' },
                  { label: 'Avg Score', value: `${overview.kpis.average_score}`, icon: TrendingUp, color: 'text-sky-600 bg-sky-50' },
                  { label: 'Pass Rate', value: `${overview.kpis.pass_percentage}%`, icon: Award, color: 'text-emerald-700 bg-emerald-50' },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
                    <div className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${kpi.color}`}>
                      <kpi.icon className="h-4 w-4" />
                    </div>
                    <div className="mt-3 text-2xl font-extrabold text-slate-900">{kpi.value}</div>
                    <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
                  </div>
                ))}
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
                  <h3 className="text-sm font-bold text-slate-900 mb-4">Candidate Score Distribution</h3>
                  <div className="flex h-44 items-end gap-4 px-2">
                    {overview.score_distribution.map((bucket) => (
                      <div key={bucket.label} className="flex flex-1 flex-col items-center gap-2">
                        <span className="text-xs font-bold text-slate-700">{bucket.count}</span>
                        <div className="w-full rounded-t-lg bg-slate-100 h-32 flex items-end overflow-hidden">
                          <div
                            className="w-full rounded-t-lg bg-brand-600 transition-all"
                            style={{ height: `${Math.max(4, (bucket.count / maxBucket) * 100)}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">{bucket.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">Section Averages &amp; Alerts</h3>
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Section A (Programming)</span>
                      <span>{overview.kpis.avg_section_a} / 100</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-brand-600" style={{ width: `${overview.kpis.avg_section_a}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>Section B (ANSI SQL)</span>
                      <span>{overview.kpis.avg_section_b} / 100</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-indigo-600" style={{ width: `${overview.kpis.avg_section_b}%` }} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
                      <div className="text-xl font-extrabold text-amber-800">{overview.kpis.fullscreen_exits}</div>
                      <div className="text-[10px] font-semibold text-amber-700">Fullscreen Exits</div>
                    </div>
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-center">
                      <div className="text-xl font-extrabold text-rose-800">{overview.kpis.tab_switches}</div>
                      <div className="text-[10px] font-semibold text-rose-700">Tab Switches</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Recent Activity Row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card">
                  <div className="border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-800">
                    Recent Submissions
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {overview.recent_submissions.length === 0 ? (
                      <div className="p-5 text-center text-slate-400">No submissions yet.</div>
                    ) : (
                      overview.recent_submissions.map((s) => (
                        <div key={s.id} className="flex items-center justify-between px-5 py-3">
                          <div>
                            <div className="font-semibold text-slate-900">{s.candidate_name} · {s.question_code}</div>
                            <div className="text-[11px] text-slate-500 uppercase">{s.language} · {s.status}</div>
                          </div>
                          <span className="font-bold text-brand-700">{s.marks_awarded}/{s.max_marks}m</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card">
                  <div className="border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-800">
                    Recent Monitoring Events
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {overview.recent_violations.length === 0 ? (
                      <div className="p-5 text-center text-slate-400">No monitoring events logged.</div>
                    ) : (
                      overview.recent_violations.map((v) => (
                        <div key={v.id} className="flex items-center justify-between px-5 py-3">
                          <div>
                            <div className="font-semibold text-slate-900">{v.candidate_name}</div>
                            <div className="text-[11px] text-slate-500">{v.details || v.violation_type}</div>
                          </div>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700">
                            {v.violation_type.replace('_', ' ')}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ==================== CANDIDATES TAB ==================== */}
          {activeTab === 'candidates' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Candidate Management ({candidates.length})</h2>
                  <p className="text-xs text-slate-500">Search registered candidates and inspect their assessment progress.</p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={candidateSearch}
                    onChange={(e) => handleSearchCandidates(e.target.value)}
                    placeholder="Search name, email, ID..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Candidate ID</th>
                        <th className="px-4 py-3">Name &amp; Email</th>
                        <th className="px-4 py-3">Institution</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Score</th>
                        <th className="px-4 py-3">Alerts</th>
                        <th className="px-4 py-3 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {candidates.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono font-bold text-slate-700">{c.candidate_code}</td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{c.full_name}</div>
                            <div className="text-[11px] text-slate-500">{c.email}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{c.institution || '—'}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                c.session_status === 'submitted'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : c.session_status === 'in_progress'
                                  ? 'bg-blue-50 text-blue-700'
                                  : c.session_status === 'expired'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {c.session_status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-900">
                            {c.total_marks_obtained !== null ? `${c.total_marks_obtained}/${c.total_max_marks} (${c.percentage}%)` : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {c.session_id ? `${c.fullscreen_exits} FS · ${c.tab_switches} Tabs` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openCandidateDetail(c.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==================== QUESTIONS TAB ==================== */}
          {activeTab === 'questions' && (
            <AdminQuestionsPanel questions={questions} onRefresh={loadAll} />
          )}

          {/* ==================== RESULTS TAB ==================== */}
          {activeTab === 'results' && (
            <AdminResultsPanel results={results} />
          )}

          {/* ==================== MONITORING TAB ==================== */}
          {activeTab === 'monitoring' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Proctoring &amp; Monitoring Logs ({violations.length})</h2>
                  <p className="text-xs text-slate-500">
                    Recorded browser full-screen exits, tab switches, window focus changes, and timer events.
                  </p>
                </div>
                <select
                  value={violationFilter}
                  onChange={(e) => handleFilterViolations(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  <option value="all">All Event Types</option>
                  <option value="fullscreen_exit">Fullscreen Exit</option>
                  <option value="tab_switch">Tab Switch</option>
                  <option value="window_blur">Window Blur</option>
                  <option value="timer_warning">Timer Warning</option>
                  <option value="auto_submit">Auto Submit</option>
                </select>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3">Candidate</th>
                        <th className="px-4 py-3">Event Type</th>
                        <th className="px-4 py-3">Details</th>
                        <th className="px-4 py-3">Session Totals</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {violations.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            No events matching this filter.
                          </td>
                        </tr>
                      ) : (
                        violations.map((v) => (
                          <tr key={v.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              {new Date(v.occurred_at).toLocaleString()}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{v.candidate_name}</div>
                              <div className="font-mono text-[10px] text-slate-500">{v.candidate_code}</div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                  v.violation_type === 'fullscreen_exit'
                                    ? 'bg-rose-50 text-rose-700'
                                    : v.violation_type === 'tab_switch'
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                <ShieldAlert className="h-3 w-3" />
                                {v.violation_type.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600 max-w-md">{v.details || '—'}</td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                              FS: {v.fullscreen_exits} · Tabs: {v.tab_switches}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==================== SETTINGS / POLICY TAB ==================== */}
          {activeTab === 'settings' && (
            <div className="space-y-5 max-w-2xl">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Assessment Policy Configuration</h2>
                <p className="text-xs text-slate-500">Adjust duration, pass threshold, and negative marking policy.</p>
              </div>
              {policyMsg && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700">
                  {policyMsg}
                </div>
              )}
              {assessments.map((a, idx) => (
                <div key={a.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-4 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">Assessment Title</label>
                    <input
                      value={a.title}
                      onChange={(e) => {
                        const copy = [...assessments];
                        copy[idx] = { ...copy[idx], title: e.target.value };
                        setAssessments(copy);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">Duration (Minutes)</label>
                      <input
                        type="number"
                        value={a.duration_minutes}
                        onChange={(e) => {
                          const copy = [...assessments];
                          copy[idx] = { ...copy[idx], duration_minutes: e.target.value };
                          setAssessments(copy);
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">Pass Percentage (%)</label>
                      <input
                        type="number"
                        value={a.pass_percentage}
                        onChange={(e) => {
                          const copy = [...assessments];
                          copy[idx] = { ...copy[idx], pass_percentage: e.target.value };
                          setAssessments(copy);
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center gap-2 font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(a.negative_marking_enabled)}
                        onChange={(e) => {
                          const copy = [...assessments];
                          copy[idx] = { ...copy[idx], negative_marking_enabled: e.target.checked };
                          setAssessments(copy);
                        }}
                      />
                      Enable Negative Marking
                    </label>
                    {a.negative_marking_enabled && (
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">Penalty per wrong submission:</span>
                        <input
                          type="number"
                          step="0.5"
                          value={a.negative_marking_value}
                          onChange={(e) => {
                            const copy = [...assessments];
                            copy[idx] = { ...copy[idx], negative_marking_value: e.target.value };
                            setAssessments(copy);
                          }}
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1"
                        />
                      </div>
                    )}
                  </div>
                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={savingPolicy}
                      onClick={() => handleSavePolicy(a)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingPolicy ? 'Saving...' : 'Save Policy Changes'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Candidate Detail Modal */}
      {selectedCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selectedCandidate.candidate.full_name}</h3>
                <p className="text-xs font-mono text-slate-500">
                  {selectedCandidate.candidate.candidate_code} · {selectedCandidate.candidate.email}
                </p>
              </div>
              <button onClick={() => setSelectedCandidate(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div><strong>Institution:</strong> {selectedCandidate.candidate.institution || '—'}</div>
                <div><strong>Phone:</strong> {selectedCandidate.candidate.phone || '—'}</div>
                <div><strong>Session Status:</strong> {selectedCandidate.session?.status || 'Not Started'}</div>
                <div>
                  <strong>Final Score:</strong>{' '}
                  {selectedCandidate.result
                    ? `${selectedCandidate.result.total_marks_obtained} / ${selectedCandidate.result.total_max_marks} (${selectedCandidate.result.percentage}%)`
                    : '—'}
                </div>
              </div>

              {selectedCandidate.violations?.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-800 mb-2">Monitoring Events ({selectedCandidate.violations.length})</h4>
                  <div className="space-y-1.5">
                    {selectedCandidate.violations.map((v) => (
                      <div key={v.id} className="flex justify-between rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                        <span className="font-semibold text-amber-900">{v.violation_type.replace('_', ' ')}: {v.details}</span>
                        <span className="font-mono text-[10px] text-amber-700">{new Date(v.occurred_at).toLocaleTimeString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-bold text-slate-800 mb-2">Submissions ({selectedCandidate.submissions?.length || 0})</h4>
                {selectedCandidate.submissions?.length === 0 ? (
                  <p className="text-slate-400">No submissions recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedCandidate.submissions.slice(0, 8).map((s) => (
                      <div key={s.id} className="rounded-lg border border-slate-200 p-3 flex justify-between items-center">
                        <div>
                          <div className="font-semibold text-slate-900">{s.question_code} · {s.question_title}</div>
                          <div className="text-[10px] text-slate-500 uppercase">{s.submission_type} · {s.language} · {s.status}</div>
                        </div>
                        <span className="font-bold text-brand-700">{s.marks_awarded}/{s.max_marks}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
