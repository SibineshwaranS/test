import React from 'react';
import {
  CheckCircle2,
  XCircle,
  Lock,
  Clock,
  Terminal,
  Table2,
  AlertTriangle,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export default function ConsoleOutput({
  question,
  consoleTab,
  setConsoleTab,
  customInput,
  setCustomInput,
  runOutput,
  executing,
  collapsed,
  onToggleCollapse,
}) {
  const isSql = question?.type === 'sql';

  return (
    <div
      className={`flex flex-col border-t border-slate-300 bg-white transition-all ${
        collapsed ? 'h-10' : 'h-64 xl:h-72'
      }`}
    >
      {/* Console Header Bar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => { setConsoleTab('results'); if (collapsed) onToggleCollapse(); }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              consoleTab === 'results'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {isSql ? <Table2 className="h-3.5 w-3.5" /> : <Terminal className="h-3.5 w-3.5" />}
            {isSql ? 'SQL Output Console' : 'Test Results'}
          </button>

          {!isSql && (
            <button
              type="button"
              onClick={() => { setConsoleTab('custom'); if (collapsed) onToggleCollapse(); }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                consoleTab === 'custom'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Custom Input (stdin)
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {runOutput && !executing && (
            <div className="hidden sm:flex items-center gap-2 text-[11px] font-semibold">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                  runOutput.status === 'passed'
                    ? 'bg-emerald-50 text-emerald-700'
                    : runOutput.status === 'partial'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                {runOutput.status === 'passed' ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <XCircle className="h-3 w-3" />
                )}
                {isSql
                  ? runOutput.type === 'submit'
                    ? runOutput.expectedMatch
                      ? `Accepted (${runOutput.marksAwarded}/${runOutput.maxMarks})`
                      : 'Output Mismatch'
                    : runOutput.executionStatus === 'success'
                    ? `${runOutput.rowCount} row(s)`
                    : 'SQL Error'
                  : runOutput.mode === 'custom'
                  ? 'Custom Run'
                  : `${runOutput.passedCount ?? 0}/${runOutput.totalCount ?? 0} Passed`}
              </span>
              {(runOutput.totalTimeMs !== undefined || runOutput.executionTimeMs !== undefined) && (
                <span className="inline-flex items-center gap-1 text-slate-500 font-mono">
                  <Clock className="h-3 w-3" />
                  {runOutput.executionTimeMs ?? runOutput.totalTimeMs}ms
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            title={collapsed ? 'Expand console' : 'Collapse console'}
          >
            {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Console Body */}
      {!collapsed && (
        <div className="flex-1 overflow-auto p-3 text-xs">
          {executing ? (
            <div className="flex h-full items-center justify-center gap-2.5 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
              <span className="font-medium">
                {isSql
                  ? 'Executing query in isolated read-only PostgreSQL transaction...'
                  : 'Compiling & executing code in isolated sandbox...'}
              </span>
            </div>
          ) : consoleTab === 'custom' && !isSql ? (
            <div className="flex h-full flex-col gap-2">
              <label className="text-[11px] font-semibold text-slate-600">
                Enter custom stdin input to test your solution before submitting:
              </label>
              <textarea
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder={'5 3\n1 2 1 2 1'}
                className="flex-1 resize-none rounded-lg border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs text-slate-900 outline-none focus:border-brand-500 focus:bg-white"
              />
            </div>
          ) : !runOutput ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
              {isSql ? <Table2 className="h-7 w-7 mb-2 opacity-40" /> : <Terminal className="h-7 w-7 mb-2 opacity-40" />}
              <p className="font-medium text-slate-500">
                {isSql
                  ? 'Click "Run Query" to preview results or "Submit Solution" to grade.'
                  : 'Click "Run Code" to test sample cases or "Submit Solution" to evaluate all tests.'}
              </p>
            </div>
          ) : isSql ? (
            <div className="space-y-3">
              {/* Verdict / Status Message */}
              <div
                className={`flex items-start gap-2 rounded-lg border p-2.5 ${
                  runOutput.errorMessage && runOutput.executionStatus !== 'mismatch'
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : runOutput.type === 'submit'
                    ? runOutput.expectedMatch
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-blue-200 bg-blue-50 text-blue-800'
                }`}
              >
                {runOutput.errorMessage && runOutput.executionStatus !== 'mismatch' ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                ) : runOutput.expectedMatch ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <Table2 className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <div className="font-medium">
                  {runOutput.errorMessage && runOutput.executionStatus !== 'mismatch'
                    ? runOutput.errorMessage
                    : runOutput.matchMessage}
                  {runOutput.type === 'submit' && (
                    <span className="ml-2 font-bold">
                      (Marks: {runOutput.marksAwarded} / {runOutput.maxMarks}
                      {runOutput.correctnessMarks !== undefined
                        ? ` · Accuracy ${runOutput.correctnessMarks} + Efficiency ${runOutput.efficiencyMarks} + Speed ${runOutput.speedMarks}`
                        : ''}
                      )
                    </span>
                  )}
                </div>
              </div>

              {/* Returned Rows Grid */}
              {runOutput.columns && runOutput.columns.length > 0 && (
                <div className="overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="bg-slate-800 text-slate-100">
                      <tr>
                        <th className="border-r border-slate-700 px-2.5 py-1.5 text-slate-400">#</th>
                        {runOutput.columns.map((col) => (
                          <th key={col} className="border-r border-slate-700 px-2.5 py-1.5 whitespace-nowrap font-semibold">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {runOutput.rows.length === 0 ? (
                        <tr>
                          <td colSpan={runOutput.columns.length + 1} className="px-3 py-4 text-center text-slate-400">
                            Query returned 0 rows.
                          </td>
                        </tr>
                      ) : (
                        runOutput.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="border-r border-slate-100 px-2.5 py-1 text-slate-400">{idx + 1}</td>
                            {runOutput.columns.map((col) => (
                              <td key={col} className="border-r border-slate-100 px-2.5 py-1 whitespace-nowrap text-slate-800">
                                {row[col] === null || row[col] === undefined ? (
                                  <span className="italic text-slate-400">NULL</span>
                                ) : (
                                  String(row[col])
                                )}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Compile / Runtime Error Banner */}
              {runOutput.errorMessage && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 font-mono text-[11px] text-rose-800 whitespace-pre-wrap">
                  <div className="font-sans font-bold text-rose-700 mb-1 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {runOutput.status === 'compile_error'
                      ? 'Compilation / Security Error'
                      : runOutput.status === 'timeout'
                      ? 'Time Limit Exceeded'
                      : 'Execution Error'}
                  </div>
                  {runOutput.errorMessage}
                </div>
              )}

              {/* Marks banner on official Submit */}
              {runOutput.type === 'submit' && (
                <div
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold ${
                    runOutput.status === 'passed'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : runOutput.status === 'partial'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  <span>
                    {runOutput.status === 'passed'
                      ? 'All test cases passed! Solution accepted.'
                      : `Passed ${runOutput.passedCount} of ${runOutput.totalCount} test cases.`}
                  </span>
                  <span className="font-bold text-right">
                    {runOutput.marksAwarded} / {runOutput.maxMarks} marks
                    {runOutput.correctnessMarks !== undefined && (
                      <span className="ml-2 font-normal text-[11px] opacity-85">
                        (Accuracy {runOutput.correctnessMarks} + Efficiency {runOutput.efficiencyMarks} + Speed {runOutput.speedMarks})
                      </span>
                    )}
                  </span>
                </div>
              )}

              {/* Custom Input Run Output */}
              {runOutput.mode === 'custom' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-500">Input (stdin)</div>
                    <pre className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] whitespace-pre-wrap">
                      {runOutput.results?.[0]?.inputData || '(empty)'}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-500">Your Output (stdout)</div>
                    <pre className="rounded-lg border border-slate-200 bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-300 whitespace-pre-wrap">
                      {runOutput.output || '(no output)'}
                    </pre>
                  </div>
                </div>
              )}

              {/* Per-Test Case Cards */}
              {runOutput.mode !== 'custom' && runOutput.results?.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5">
                  {runOutput.results.map((tc) => (
                    <div
                      key={tc.index}
                      className={`rounded-lg border p-2.5 ${
                        tc.passed
                          ? 'border-emerald-200 bg-emerald-50/40'
                          : 'border-rose-200 bg-rose-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          {tc.isHidden ? (
                            <Lock className="h-3.5 w-3.5 text-slate-500" />
                          ) : tc.passed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-rose-600" />
                          )}
                          Test Case {tc.index} {tc.isHidden ? '(Hidden)' : '(Sample)'}
                        </span>
                        <span className="flex items-center gap-2 font-mono text-[11px]">
                          <span className={tc.passed ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                            {tc.passed ? 'PASSED' : 'FAILED'}
                          </span>
                          <span className="text-slate-400">{tc.executionTimeMs}ms</span>
                        </span>
                      </div>

                      {!tc.isHidden ? (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 font-mono text-[11px]">
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500 mb-0.5">Input</div>
                            <pre className="rounded bg-white border border-slate-200 p-1.5 whitespace-pre-wrap max-h-20 overflow-auto">{tc.inputData}</pre>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500 mb-0.5">Expected Output</div>
                            <pre className="rounded bg-white border border-slate-200 p-1.5 whitespace-pre-wrap max-h-20 overflow-auto">{tc.expectedOutput}</pre>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans font-semibold text-slate-500 mb-0.5">Your Output</div>
                            <pre
                              className={`rounded border p-1.5 whitespace-pre-wrap max-h-20 overflow-auto ${
                                tc.passed
                                  ? 'bg-white border-emerald-200 text-emerald-800'
                                  : 'bg-white border-rose-200 text-rose-800'
                              }`}
                            >
                              {tc.errorMessage ? tc.errorMessage : (tc.actualOutput || '(empty)')}
                            </pre>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500 italic">
                          Hidden test case inputs and expected outputs are protected during the assessment.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
