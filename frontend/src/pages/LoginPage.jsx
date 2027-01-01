import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Terminal,
  Database,
  Clock,
  ArrowRight,
  UserCheck,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Trophy,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../services/api';
import BrandLogo from '../components/BrandLogo';

function formatElapsed(sec) {
  if (sec === null || sec === undefined) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export default function LoginPage() {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Public Score Ranking (no login required)
  const [rankings, setRankings] = useState([]);
  const [loadingBoard, setLoadingBoard] = useState(true);

  const { loginCandidate } = useAuth();
  const navigate = useNavigate();

  const loadLeaderboard = useCallback(async () => {
    setLoadingBoard(true);
    try {
      const data = await apiFetch('/leaderboard');
      setRankings(data.rankings || []);
    } catch {
      // Ignore transient network hiccup
    } finally {
      setLoadingBoard(false);
    }
  }, []);

  useEffect(() => {
    loadLeaderboard();
    const timer = setInterval(loadLeaderboard, 30000);
    return () => clearInterval(timer);
  }, [loadLeaderboard]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await loginCandidate(identifier, password);
      navigate('/instructions');
    } catch (err) {
      setError(err.message || 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Panel: Welcome + Live Score Ranking Leaderboard */}
      <div className="lg:w-[55%] xl:w-[57%] flex flex-col justify-between bg-slatecorp-900 p-7 sm:p-10 xl:p-12 text-white relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 18% 20%, #2563eb 0%, transparent 45%), radial-gradient(circle at 85% 85%, #4f46e5 0%, transparent 42%)',
          }}
        />

        <div className="relative z-10 space-y-6">
          <BrandLogo dark subtitle="Friendly Knowledge Check" />

          <div className="space-y-2.5 max-w-xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Velai Illa Pattadhari Assessment
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              A friendly coding and SQL challenge among friends — <strong className="text-white">1 String + 2 Array</strong>{' '}
              coding problems (20 test cases each) and <strong className="text-white">2 ANSI SQL</strong> queries.
              Scored on <strong className="text-white">test cases passed</strong>, <strong className="text-white">code efficiency</strong>,
              and <strong className="text-white">submission speed</strong>.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { icon: Terminal, label: '3 Coding', desc: '20 tests each' },
              { icon: Database, label: '2 SQL', desc: 'Cognizant style' },
              { icon: Zap, label: 'Smart Score', desc: 'Accuracy + Speed' },
              { icon: Clock, label: '90 Mins', desc: '1 attempt only' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-800 bg-slate-800/50 p-3">
                <item.icon className="h-4 w-4 text-brand-400 mb-1.5" />
                <div className="text-xs font-semibold text-white">{item.label}</div>
                <div className="text-[10px] text-slate-400">{item.desc}</div>
              </div>
            ))}
          </div>

          {/* Public Live Score Ranking Card */}
          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/70 backdrop-blur-sm overflow-hidden shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-400" />
                <span className="text-sm font-bold text-white">Score Ranking</span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  Live
                </span>
              </div>
              <button
                type="button"
                onClick={loadLeaderboard}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-300 hover:bg-slate-700"
              >
                <RefreshCw className={`h-3 w-3 ${loadingBoard ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-800/40 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Rank</th>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Accuracy / Eff / Speed</th>
                    <th className="px-4 py-2.5 text-right">Time</th>
                    <th className="px-4 py-2.5 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loadingBoard && rankings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                        Loading rankings...
                      </td>
                    </tr>
                  ) : rankings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                        No participants yet.
                      </td>
                    </tr>
                  ) : (
                    rankings.map((p) => {
                      const medal =
                        p.rank === 1
                          ? 'bg-amber-400/20 text-amber-300 border-amber-400/40'
                          : p.rank === 2
                          ? 'bg-slate-300/20 text-slate-200 border-slate-300/40'
                          : p.rank === 3
                          ? 'bg-orange-400/20 text-orange-300 border-orange-400/40'
                          : 'bg-slate-800 text-slate-400 border-slate-700';

                      return (
                        <tr key={p.username} className="hover:bg-slate-800/40 transition">
                          <td className="px-4 py-2.5">
                            <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold ${medal}`}>
                              {p.rank ? p.rank : '—'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-white">{p.full_name}</div>
                            <div className="font-mono text-[10px] text-slate-400">{p.username}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                p.status === 'submitted' || p.status === 'expired'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : p.status === 'in_progress'
                                  ? 'bg-blue-500/15 text-blue-300'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {p.status === 'submitted' || p.status === 'expired'
                                ? 'Done'
                                : p.status === 'in_progress'
                                ? 'Taking Test'
                                : 'Not Started'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-300">
                            {p.total_marks !== null
                              ? `${p.correctness_marks} / ${p.efficiency_marks} / ${p.speed_marks}`
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-300">
                            {formatElapsed(p.elapsed_seconds)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {p.total_marks !== null ? (
                              <span className="font-bold text-white">
                                {p.total_marks}
                                <span className="text-[10px] font-normal text-slate-400">/{p.max_marks}</span>
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center lg:text-left">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sign In</h2>
            <p className="mt-1 text-sm text-slate-500">
              Log in with your username and password to start your single attempt.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-card">
            {error && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Username
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <UserCheck className="h-4 w-4" />
                    Login &amp; Continue
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Each participant has 1 attempt · Live ranking updates automatically</span>
          </div>
        </div>
      </div>
    </div>
  );
}
