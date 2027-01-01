import React, { useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Database,
  FileCode2,
  Play,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import ConfirmModal from '../../components/ConfirmModal';

const EMPTY_FORM = {
  question_code: '',
  type: 'programming',
  title: '',
  difficulty: 'Moderate',
  marks: 20,
  topicsText: '',
  problem_statement: '',
  input_format: '',
  output_format: '',
  constraints_text: '',
  sample_input: '',
  sample_output: '',
  explanation: '',
  starter_code_python: 'import sys\n\ndef main():\n    pass\n\nif __name__ == "__main__":\n    main()\n',
  starter_code_java: 'import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        \n    }\n}\n',
  starter_sql: 'SELECT 1;',
  sql_schema_name: '',
  sql_setup_script: '',
  sql_schema_description: '',
  sql_expected_query: '',
  sql_order_sensitive: true,
  time_limit_ms: 5000,
  test_cases: [{ input_data: '', expected_output: '', is_hidden: false, weight: 1, explanation: '' }],
};

export default function AdminQuestionsPanel({ questions, onRefresh }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [verifyState, setVerifyState] = useState(null); // { questionId, loading, data, error }

  const openCreate = (type = 'programming') => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, type });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (q) => {
    setEditingId(q.id);
    setForm({
      question_code: q.question_code || '',
      type: q.type,
      title: q.title || '',
      difficulty: q.difficulty || 'Moderate',
      marks: Number(q.marks) || 20,
      topicsText: (q.topics || []).join(', '),
      problem_statement: q.problem_statement || '',
      input_format: q.input_format || '',
      output_format: q.output_format || '',
      constraints_text: q.constraints_text || '',
      sample_input: q.sample_input || '',
      sample_output: q.sample_output || '',
      explanation: q.explanation || '',
      starter_code_python: q.starter_code_python || '',
      starter_code_java: q.starter_code_java || '',
      starter_sql: q.starter_sql || '',
      sql_schema_name: q.sql_schema_name || '',
      sql_setup_script: q.sql_setup_script || '',
      sql_schema_description: q.sql_schema_description || '',
      sql_expected_query: q.sql_expected_query || '',
      sql_order_sensitive: q.sql_order_sensitive !== false,
      time_limit_ms: q.time_limit_ms || 5000,
      test_cases:
        q.test_cases && q.test_cases.length > 0
          ? q.test_cases.map((tc) => ({
              input_data: tc.input_data,
              expected_output: tc.expected_output,
              is_hidden: Boolean(tc.is_hidden),
              weight: Number(tc.weight || 1),
              explanation: tc.explanation || '',
            }))
          : [],
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        question_code: form.question_code.trim(),
        type: form.type,
        title: form.title.trim(),
        difficulty: form.difficulty,
        marks: Number(form.marks),
        topics: form.topicsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        problem_statement: form.problem_statement,
        input_format: form.input_format,
        output_format: form.output_format,
        constraints_text: form.constraints_text,
        sample_input: form.sample_input,
        sample_output: form.sample_output,
        explanation: form.explanation,
        starter_code_python: form.type === 'programming' ? form.starter_code_python : null,
        starter_code_java: form.type === 'programming' ? form.starter_code_java : null,
        starter_sql: form.type === 'sql' ? form.starter_sql : null,
        sql_schema_name: form.type === 'sql' ? form.sql_schema_name : null,
        sql_setup_script: form.type === 'sql' ? form.sql_setup_script : null,
        sql_schema_description: form.type === 'sql' ? form.sql_schema_description : null,
        sql_expected_query: form.type === 'sql' ? form.sql_expected_query : null,
        sql_order_sensitive: form.sql_order_sensitive,
        time_limit_ms: Number(form.time_limit_ms) || 5000,
        test_cases: form.type === 'programming' ? form.test_cases : [],
      };

      if (editingId) {
        await apiFetch(`/admin/questions/${editingId}`, { method: 'PUT', body: payload });
      } else {
        await apiFetch('/admin/questions', { method: 'POST', body: payload });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/admin/questions/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleVerifySql = async (q) => {
    setVerifyState({ questionId: q.id, loading: true, data: null, error: null });
    try {
      const res = await apiFetch(`/admin/questions/${q.id}/verify-sql`, { method: 'POST', body: {} });
      setVerifyState({ questionId: q.id, loading: false, data: res.result, error: null });
    } catch (err) {
      setVerifyState({ questionId: q.id, loading: false, data: null, error: err.message });
    }
  };

  const updateTestCase = (idx, field, value) => {
    setForm((prev) => {
      const copy = [...prev.test_cases];
      copy[idx] = { ...copy[idx], [field]: value };
      return { ...prev, test_cases: copy };
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Question Bank ({questions.length})</h2>
          <p className="text-xs text-slate-500">
            Configure programming problems, visible/hidden test cases, and isolated ANSI SQL challenges.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => openCreate('programming')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Programming Question
          </button>
          <button
            type="button"
            onClick={() => openCreate('sql')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add SQL Question
          </button>
        </div>
      </div>

      {/* Question Cards */}
      <div className="grid grid-cols-1 gap-3.5">
        {questions.map((q) => (
          <div key={q.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-500">{q.question_code}</span>
                  {q.question_order && (
                    <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white">
                      Exam Q{q.question_order} · Sec {q.section}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      q.type === 'programming' ? 'bg-blue-50 text-blue-700' : 'bg-indigo-50 text-indigo-700'
                    }`}
                  >
                    {q.type === 'programming' ? <FileCode2 className="h-3 w-3" /> : <Database className="h-3 w-3" />}
                    {q.type === 'programming' ? 'Python / Java' : `SQL (${q.sql_schema_name})`}
                  </span>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                    {q.difficulty}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    {q.marks} Marks
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{q.title}</h3>
                <p className="text-xs text-slate-500 line-clamp-2 max-w-3xl">{q.problem_statement}</p>
                <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-500">
                  {q.type === 'programming' ? (
                    <span>
                      Test cases: <strong>{q.test_cases.length}</strong> (
                      {q.test_cases.filter((t) => !t.is_hidden).length} visible,{' '}
                      {q.test_cases.filter((t) => t.is_hidden).length} hidden)
                    </span>
                  ) : (
                    <span>Order sensitive: <strong>{q.sql_order_sensitive ? 'Yes' : 'No'}</strong></span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {q.type === 'sql' && (
                  <button
                    type="button"
                    onClick={() => handleVerifySql(q)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Play className="h-3 w-3" />
                    Test Expected SQL
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(q)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(q)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Inline Expected SQL Verification Preview */}
            {verifyState && verifyState.questionId === q.id && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                {verifyState.loading ? (
                  <div className="flex items-center gap-2 text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                    Running reference query in sandbox...
                  </div>
                ) : verifyState.error ? (
                  <div className="flex items-center gap-2 text-rose-700 font-medium">
                    <AlertCircle className="h-4 w-4" />
                    {verifyState.error}
                  </div>
                ) : verifyState.data ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-emerald-700 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" />
                        Verified! Returned {verifyState.data.totalRowCount} rows in {verifyState.data.executionTimeMs}ms
                      </span>
                      <button onClick={() => setVerifyState(null)} className="text-slate-400 hover:text-slate-600">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                      <table className="w-full font-mono text-[10px] text-left">
                        <thead className="bg-slate-800 text-white">
                          <tr>
                            {verifyState.data.columns.map((c) => (
                              <th key={c} className="px-2 py-1 whitespace-nowrap">{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {verifyState.data.rows.slice(0, 6).map((r, i) => (
                            <tr key={i}>
                              {verifyState.data.columns.map((c) => (
                                <td key={c} className="px-2 py-1 whitespace-nowrap">{String(r[c])}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Add / Edit Question Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Question' : `Create New ${form.type === 'sql' ? 'SQL' : 'Programming'} Question`}
              </h3>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-700 font-medium">{formError}</div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Code *</label>
                  <input
                    required
                    value={form.question_code}
                    onChange={(e) => setForm({ ...form, question_code: e.target.value })}
                    placeholder="PROG-Q4"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Type</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  >
                    <option value="programming">Programming</option>
                    <option value="sql">ANSI SQL</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Difficulty</label>
                  <select
                    value={form.difficulty}
                    onChange={(e) => setForm({ ...form, difficulty: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Hard">Hard</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Marks *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.marks}
                    onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Title *</label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Topics (comma-separated)</label>
                  <input
                    value={form.topicsText}
                    onChange={(e) => setForm({ ...form, topicsText: e.target.value })}
                    placeholder="Arrays, HashMap, DP"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Problem Statement *</label>
                <textarea
                  required
                  rows={4}
                  value={form.problem_statement}
                  onChange={(e) => setForm({ ...form, problem_statement: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Output Format</label>
                  <textarea
                    rows={2}
                    value={form.output_format}
                    onChange={(e) => setForm({ ...form, output_format: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Constraints</label>
                  <textarea
                    rows={2}
                    value={form.constraints_text}
                    onChange={(e) => setForm({ ...form, constraints_text: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono"
                  />
                </div>
              </div>

              {form.type === 'programming' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">Python Starter Code</label>
                      <textarea
                        rows={4}
                        value={form.starter_code_python}
                        onChange={(e) => setForm({ ...form, starter_code_python: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">Java Starter Code</label>
                      <textarea
                        rows={4}
                        value={form.starter_code_java}
                        onChange={(e) => setForm({ ...form, starter_code_java: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-[11px]"
                      />
                    </div>
                  </div>

                  {/* Test Cases Editor */}
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">Test Cases ({form.test_cases.length})</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            test_cases: [...p.test_cases, { input_data: '', expected_output: '', is_hidden: true, weight: 1, explanation: '' }],
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        <Plus className="h-3 w-3" /> Add Test Case
                      </button>
                    </div>
                    {form.test_cases.map((tc, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 items-start">
                        <textarea
                          rows={2}
                          placeholder="stdin input"
                          value={tc.input_data}
                          onChange={(e) => updateTestCase(idx, 'input_data', e.target.value)}
                          className="sm:col-span-4 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                        />
                        <textarea
                          rows={2}
                          placeholder="expected output"
                          value={tc.expected_output}
                          onChange={(e) => updateTestCase(idx, 'expected_output', e.target.value)}
                          className="sm:col-span-4 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                        />
                        <label className="sm:col-span-3 flex items-center gap-1.5 pt-1 text-[11px] font-medium">
                          <input
                            type="checkbox"
                            checked={tc.is_hidden}
                            onChange={(e) => updateTestCase(idx, 'is_hidden', e.target.checked)}
                          />
                          Hidden Case
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({ ...p, test_cases: p.test_cases.filter((_, i) => i !== idx) }))
                          }
                          className="sm:col-span-1 rounded p-1 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">Sandbox Schema Name *</label>
                      <input
                        value={form.sql_schema_name}
                        onChange={(e) => setForm({ ...form, sql_schema_name: e.target.value })}
                        placeholder="assessment_sql_q6"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono"
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-5 font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.sql_order_sensitive}
                        onChange={(e) => setForm({ ...form, sql_order_sensitive: e.target.checked })}
                      />
                      Enforce Row Order (ORDER BY sensitive)
                    </label>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">Schema Description (shown to candidates)</label>
                    <textarea
                      rows={2}
                      value={form.sql_schema_description}
                      onChange={(e) => setForm({ ...form, sql_schema_description: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">Reference Expected ANSI SQL Query *</label>
                    <textarea
                      rows={4}
                      value={form.sql_expected_query}
                      onChange={(e) => setForm({ ...form, sql_expected_query: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">Setup DDL + Seed SQL Script (optional update)</label>
                    <textarea
                      rows={4}
                      value={form.sql_setup_script}
                      onChange={(e) => setForm({ ...form, sql_setup_script: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-[11px]"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-brand-600 px-5 py-2 font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Update Question' : 'Create Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Question?"
        message={`Are you sure you want to delete "${deleteTarget?.title}" (${deleteTarget?.question_code})? This cannot be undone.`}
        tone="red"
        confirmLabel="Delete Question"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
