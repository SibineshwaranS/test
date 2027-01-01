const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
const JAVAC_BIN = process.env.JAVAC_BIN || 'javac';
const JAVA_BIN = process.env.JAVA_BIN || 'java';
const EXEC_MODE = (process.env.CODE_EXEC_MODE || 'process').toLowerCase();
const DEFAULT_TIMEOUT_MS = Number(process.env.CODE_TIMEOUT_MS) || 5000;
const JAVA_COMPILE_TIMEOUT_MS = Number(process.env.JAVA_COMPILE_TIMEOUT_MS) || 10000;
const MAX_OUTPUT_BYTES = Number(process.env.CODE_MAX_OUTPUT_BYTES) || 262144; // 256 KB

// Static security guards for local process mode (defense-in-depth alongside container isolation)
const PYTHON_BLOCKED_PATTERNS = [
  { regex: /\bimport\s+(os|subprocess|socket|urllib|http|ftplib|smtplib|shutil|ctypes|multiprocessing|threading|pty|signal|resource|webbrowser|pathlib|tempfile|pickle|marshal|glob|sqlite3|psycopg2)\b/, reason: 'Restricted module import detected in Python code.' },
  { regex: /\bfrom\s+(os|subprocess|socket|urllib|http|ftplib|smtplib|shutil|ctypes|multiprocessing|threading|pty|signal|resource|webbrowser|pathlib|tempfile|pickle|marshal|glob|sqlite3|psycopg2)\s+import\b/, reason: 'Restricted module import detected in Python code.' },
  { regex: /\b(__import__|eval|exec|compile|open|globals|locals|breakpoint)\s*\(/, reason: 'Restricted built-in function call detected in Python code.' },
  { regex: /__subclasses__|__builtins__|__globals__/, reason: 'Restricted dunder attribute access detected.' },
];

const JAVA_BLOCKED_PATTERNS = [
  { regex: /\bRuntime\.getRuntime\b/, reason: 'Runtime process execution is not permitted.' },
  { regex: /\bProcessBuilder\b/, reason: 'ProcessBuilder is not permitted.' },
  { regex: /\bjava\.net\./, reason: 'Networking APIs (java.net) are not permitted.' },
  { regex: /\bjava\.nio\.file\./, reason: 'File system APIs (java.nio.file) are not permitted.' },
  { regex: /\bjava\.io\.File(Reader|Writer|InputStream|OutputStream)?\b/, reason: 'Direct file I/O is not permitted. Use System.in / System.out.' },
  { regex: /\bjava\.lang\.reflect\./, reason: 'Reflection APIs are not permitted.' },
  { regex: /\bSystem\.exit\s*\(/, reason: 'System.exit() is not permitted.' },
  { regex: /\bThread\b|\bExecutorService\b/, reason: 'Multi-threading APIs are not permitted.' },
];

function validateSourceCode(language, code) {
  if (!code || typeof code !== 'string' || !code.trim()) {
    return { ok: false, message: 'Source code cannot be empty.' };
  }
  if (code.length > 100000) {
    return { ok: false, message: 'Source code exceeds maximum allowed size (100 KB).' };
  }
  const patterns = language === 'python' ? PYTHON_BLOCKED_PATTERNS : JAVA_BLOCKED_PATTERNS;
  for (const rule of patterns) {
    if (rule.regex.test(code)) {
      return { ok: false, message: `Security restriction: ${rule.reason}` };
    }
  }
  return { ok: true };
}

function createSandboxDir() {
  const unique = crypto.randomBytes(8).toString('hex');
  const dir = path.join(os.tmpdir(), `assess_sandbox_${unique}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) {
    // Ignore cleanup race conditions on Windows
  }
}

function safeEnv() {
  // Minimal sanitized environment — strips secrets like DATABASE_URL, JWT_SECRET, etc.
  const keep = {};
  for (const key of ['PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'JAVA_HOME', 'PATHEXT']) {
    if (process.env[key]) keep[key] = process.env[key];
  }
  keep.PYTHONNOUSERSITE = '1';
  keep.PYTHONDONTWRITEBYTECODE = '1';
  return keep;
}

function runCommand(command, args, { cwd, stdin = '', timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = MAX_OUTPUT_BYTES }) {
  return new Promise((resolve) => {
    const start = Date.now();
    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    let outputExceeded = false;
    let settled = false;

    const child = spawn(command, args, {
      cwd,
      env: safeEnv(),
      shell: false,
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch (_) {}
    }, timeoutMs);

    const finish = (code, spawnErr) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const durationMs = Date.now() - start;
      resolve({
        exitCode: spawnErr ? -1 : code,
        stdout,
        stderr: spawnErr ? `${stderr}\n${spawnErr.message}`.trim() : stderr,
        timedOut,
        outputExceeded,
        durationMs,
      });
    };

    child.stdout.on('data', (chunk) => {
      if (stdoutBytes < maxBytes) {
        const remaining = maxBytes - stdoutBytes;
        stdout += chunk.slice(0, remaining).toString('utf8');
        stdoutBytes += chunk.length;
        if (stdoutBytes >= maxBytes) {
          outputExceeded = true;
          try { child.kill('SIGKILL'); } catch (_) {}
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      if (stderrBytes < maxBytes) {
        const remaining = maxBytes - stderrBytes;
        stderr += chunk.slice(0, remaining).toString('utf8');
        stderrBytes += chunk.length;
      }
    });

    child.on('error', (err) => finish(-1, err));
    child.on('close', (code) => finish(code));

    try {
      if (stdin) {
        child.stdin.write(stdin);
      }
      child.stdin.end();
    } catch (_) {
      // Child may exit before reading stdin
    }
  });
}

function normalizeOutput(text) {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .trim();
}

function extractJavaClassName(code) {
  const publicMatch = code.match(/\bpublic\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
  if (publicMatch) return publicMatch[1];
  return 'Main';
}

function buildDockerArgs(image, dir, innerArgs) {
  return [
    'run', '--rm', '-i',
    '--network', 'none',
    '--memory', '256m',
    '--cpus', '0.5',
    '--pids-limit', '64',
    '--read-only',
    '--tmpfs', '/tmp:rw,size=64m',
    '-v', `${dir}:/workspace:ro`,
    '-w', '/workspace',
    image,
    ...innerArgs,
  ];
}

/**
 * Executes Python 3 or Java code against one or more test cases inside an isolated sandbox.
 * Returns structured results per test case plus aggregate status, timing, and error info.
 */
async function executeCode({ language, sourceCode, testCases = [], timeLimitMs = DEFAULT_TIMEOUT_MS }) {
  const lang = String(language || '').toLowerCase();
  if (!['python', 'java'].includes(lang)) {
    return {
      status: 'error',
      errorMessage: `Unsupported language: ${language}. Supported: python, java.`,
      totalTimeMs: 0,
      results: [],
      passedCount: 0,
      totalCount: testCases.length,
    };
  }

  const safety = validateSourceCode(lang, sourceCode);
  if (!safety.ok) {
    return {
      status: 'compile_error',
      errorMessage: safety.message,
      totalTimeMs: 0,
      results: [],
      passedCount: 0,
      totalCount: testCases.length,
    };
  }

  const sandboxDir = createSandboxDir();
  const safeTimeout = Math.max(1000, Math.min(Number(timeLimitMs) || DEFAULT_TIMEOUT_MS, 10000));

  try {
    let runCmd;
    let runArgs;
    let compileTimeMs = 0;

    if (lang === 'python') {
      const scriptPath = path.join(sandboxDir, 'solution.py');
      fs.writeFileSync(scriptPath, sourceCode, 'utf8');
      if (EXEC_MODE === 'docker') {
        runCmd = 'docker';
        runArgs = buildDockerArgs('python:3.12-alpine', sandboxDir, ['python', '-I', '-u', 'solution.py']);
      } else {
        runCmd = PYTHON_BIN;
        runArgs = ['-I', '-u', scriptPath];
      }
    } else {
      const className = extractJavaClassName(sourceCode);
      const javaPath = path.join(sandboxDir, `${className}.java`);
      fs.writeFileSync(javaPath, sourceCode, 'utf8');

      // Compile Java once for all test cases
      const compileRes = await runCommand(
        JAVAC_BIN,
        ['-encoding', 'UTF-8', '-d', sandboxDir, javaPath],
        { cwd: sandboxDir, timeoutMs: JAVA_COMPILE_TIMEOUT_MS }
      );
      compileTimeMs = compileRes.durationMs;

      if (compileRes.timedOut) {
        return {
          status: 'timeout',
          errorMessage: 'Java compilation timed out.',
          totalTimeMs: compileTimeMs,
          results: [],
          passedCount: 0,
          totalCount: testCases.length,
        };
      }
      if (compileRes.exitCode !== 0) {
        const cleanErr = (compileRes.stderr || compileRes.stdout || 'Compilation failed.')
          .replaceAll(sandboxDir, '<sandbox>');
        return {
          status: 'compile_error',
          errorMessage: cleanErr.slice(0, 4000),
          totalTimeMs: compileTimeMs,
          results: [],
          passedCount: 0,
          totalCount: testCases.length,
        };
      }

      if (EXEC_MODE === 'docker') {
        runCmd = 'docker';
        runArgs = buildDockerArgs('eclipse-temurin:21-jre-alpine', sandboxDir, ['java', '-Xmx128m', '-cp', '/workspace', className]);
      } else {
        runCmd = JAVA_BIN;
        runArgs = ['-Xmx128m', '-Dfile.encoding=UTF-8', '-cp', sandboxDir, className];
      }
    }

    const results = [];
    let totalRunMs = compileTimeMs;
    let passedCount = 0;
    let hasTimeout = false;
    let hasRuntimeError = false;
    let firstError = null;

    for (let i = 0; i < testCases.length; i++) {
      const tc = testCases[i];
      const stdin = String(tc.input_data ?? tc.input ?? '');
      const hasExpected = tc.expected_output !== undefined && tc.expected_output !== null;
      const expectedNorm = hasExpected ? normalizeOutput(tc.expected_output) : null;

      const execRes = await runCommand(runCmd, runArgs, {
        cwd: sandboxDir,
        stdin,
        timeoutMs: safeTimeout,
      });

      totalRunMs += execRes.durationMs;
      const actualNorm = normalizeOutput(execRes.stdout);
      const cleanStderr = (execRes.stderr || '').replaceAll(sandboxDir, '<sandbox>').trim();

      let passed = false;
      let errMsg = null;

      if (execRes.timedOut) {
        hasTimeout = true;
        errMsg = `Time Limit Exceeded (${safeTimeout} ms)`;
        if (!firstError) firstError = errMsg;
      } else if (execRes.outputExceeded) {
        hasRuntimeError = true;
        errMsg = 'Output Limit Exceeded (256 KB)';
        if (!firstError) firstError = errMsg;
      } else if (execRes.exitCode !== 0) {
        hasRuntimeError = true;
        errMsg = cleanStderr.slice(0, 2000) || `Runtime error (exit code ${execRes.exitCode})`;
        if (!firstError) firstError = errMsg;
      } else if (hasExpected) {
        passed = actualNorm === expectedNorm;
        if (passed) passedCount += 1;
      } else {
        passed = true; // Custom stdin run without expected output
        passedCount += 1;
      }

      results.push({
        testCaseId: tc.id || null,
        isHidden: Boolean(tc.is_hidden),
        inputData: stdin,
        expectedOutput: hasExpected ? String(tc.expected_output) : '',
        actualOutput: actualNorm,
        passed,
        executionTimeMs: execRes.durationMs,
        errorMessage: errMsg,
      });
    }

    let status = 'failed';
    if (testCases.length === 0) {
      status = 'passed';
    } else if (passedCount === testCases.length) {
      status = 'passed';
    } else if (passedCount > 0) {
      status = 'partial';
    } else if (hasTimeout && !hasRuntimeError) {
      status = 'timeout';
    } else if (hasRuntimeError) {
      status = 'runtime_error';
    }

    return {
      status,
      errorMessage: firstError,
      totalTimeMs: totalRunMs,
      compileTimeMs,
      results,
      passedCount,
      totalCount: testCases.length,
    };
  } finally {
    cleanupDir(sandboxDir);
  }
}

module.exports = {
  executeCode,
  validateSourceCode,
  normalizeOutput,
  EXEC_MODE,
};
