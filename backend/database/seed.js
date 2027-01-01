const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./db');

// =============================================================================
// SQL Sandbox Schema for Q4 (Cognizant GenC Pattern: 3-Table INNER JOIN + GROUP BY + HAVING)
// =============================================================================
const Q4_SETUP_SQL = `
CREATE SCHEMA IF NOT EXISTS assessment_sql_q4;
DROP TABLE IF EXISTS assessment_sql_q4.projects;
DROP TABLE IF EXISTS assessment_sql_q4.employees;
DROP TABLE IF EXISTS assessment_sql_q4.departments;

CREATE TABLE assessment_sql_q4.departments (
    dept_id   INTEGER PRIMARY KEY,
    dept_name VARCHAR(100) NOT NULL,
    location  VARCHAR(100) NOT NULL
);

CREATE TABLE assessment_sql_q4.employees (
    emp_id     INTEGER PRIMARY KEY,
    emp_name   VARCHAR(100) NOT NULL,
    dept_id    INTEGER NOT NULL REFERENCES assessment_sql_q4.departments(dept_id),
    salary     NUMERIC(10,2) NOT NULL,
    city       VARCHAR(60) NOT NULL
);

CREATE TABLE assessment_sql_q4.projects (
    project_id   INTEGER PRIMARY KEY,
    emp_id       INTEGER NOT NULL REFERENCES assessment_sql_q4.employees(emp_id),
    project_name VARCHAR(120) NOT NULL,
    status       VARCHAR(30) NOT NULL,
    budget       NUMERIC(12,2) NOT NULL
);

INSERT INTO assessment_sql_q4.departments (dept_id, dept_name, location) VALUES
(10, 'Engineering', 'Chennai'),
(20, 'Data Analytics', 'Bengaluru'),
(30, 'Cloud Ops', 'Hyderabad'),
(40, 'Quality Assurance', 'Pune'),
(50, 'HR Operations', 'Mumbai');

INSERT INTO assessment_sql_q4.employees (emp_id, emp_name, dept_id, salary, city) VALUES
(101, 'Arun Kumar',    10, 85000.00, 'Chennai'),
(102, 'Divya Nair',    10, 92000.00, 'Chennai'),
(103, 'Karthik Raja',  10, 72000.00, 'Coimbatore'),
(201, 'Meena Sundar',  20, 95000.00, 'Bengaluru'),
(202, 'Rahul Menon',   20, 68000.00, 'Bengaluru'),
(301, 'Surya Prakash', 30, 88000.00, 'Hyderabad'),
(302, 'Nithya Sri',    30, 61000.00, 'Hyderabad'),
(401, 'Deepak Raj',    40, 54000.00, 'Pune'),
(501, 'Anitha Devi',   50, 48000.00, 'Mumbai');

INSERT INTO assessment_sql_q4.projects (project_id, emp_id, project_name, status, budget) VALUES
(1001, 101, 'API Gateway Upgrade',     'Completed', 120000.00),
(1002, 101, 'Auth Microservice',       'Completed',  80000.00),
(1003, 102, 'Payment Integration',     'Completed', 150000.00),
(1004, 103, 'Mobile Checkout UI',      'Active',     90000.00),
(1005, 201, 'Sales Forecast Model',    'Completed', 140000.00),
(1006, 202, 'Churn Dashboard',         'Completed',  75000.00),
(1007, 202, 'ETL Pipeline Sync',       'Active',     60000.00),
(1008, 301, 'Kubernetes Migration',    'Completed', 160000.00),
(1009, 302, 'Log Monitoring Setup',    'Completed',  55000.00),
(1010, 401, 'Regression Suite Auto',   'Completed',  65000.00),
(1011, 501, 'Onboarding Portal',       'Active',     45000.00);
`;

const Q4_EXPECTED_QUERY = `SELECT
    d.dept_name,
    COUNT(DISTINCT e.emp_id) AS employee_count,
    ROUND(SUM(p.budget), 2) AS total_budget
FROM departments d
INNER JOIN employees e ON d.dept_id = e.dept_id
INNER JOIN projects p ON e.emp_id = p.emp_id
WHERE p.status = 'Completed'
GROUP BY d.dept_name
HAVING SUM(p.budget) >= 100000
ORDER BY total_budget DESC, d.dept_name ASC`;

// =============================================================================
// SQL Sandbox Schema for Q5 (Cognizant GenC Pattern: Self Join + INNER JOIN + CASE WHEN)
// =============================================================================
const Q5_SETUP_SQL = `
CREATE SCHEMA IF NOT EXISTS assessment_sql_q5;
DROP TABLE IF EXISTS assessment_sql_q5.employees;
DROP TABLE IF EXISTS assessment_sql_q5.departments;

CREATE TABLE assessment_sql_q5.departments (
    dept_id   INTEGER PRIMARY KEY,
    dept_name VARCHAR(100) NOT NULL
);

CREATE TABLE assessment_sql_q5.employees (
    emp_id     INTEGER PRIMARY KEY,
    emp_name   VARCHAR(100) NOT NULL,
    dept_id    INTEGER NOT NULL REFERENCES assessment_sql_q5.departments(dept_id),
    manager_id INTEGER REFERENCES assessment_sql_q5.employees(emp_id),
    salary     NUMERIC(10,2) NOT NULL,
    hire_date  DATE NOT NULL
);

INSERT INTO assessment_sql_q5.departments (dept_id, dept_name) VALUES
(1, 'Engineering'),
(2, 'Analytics'),
(3, 'Support'),
(4, 'Product');

INSERT INTO assessment_sql_q5.employees (emp_id, emp_name, dept_id, manager_id, salary, hire_date) VALUES
(1,  'Suresh Babu',     1, NULL, 90000.00, '2019-04-10'),
(2,  'Priya Dharshini', 1,    1, 98000.00, '2021-07-15'),
(3,  'Vignesh Raj',     1,    1, 76000.00, '2022-03-01'),
(4,  'Kavitha Raman',   1,    3, 82000.00, '2023-01-20'),
(5,  'Ramesh Kumar',    2, NULL, 70000.00, '2020-02-11'),
(6,  'Harini Selvam',   2,    5, 74000.00, '2022-09-05'),
(7,  'Ajith Kumar',     2,    5, 65000.00, '2023-06-12'),
(8,  'Lakshmi Narayn',  3, NULL, 42000.00, '2020-11-18'),
(9,  'Manoj Prabhu',    3,    8, 48000.00, '2023-04-22'),
(10, 'Swathi Mohan',    3,    8, 39000.00, '2024-01-08'),
(11, 'Balaji Sekar',    4, NULL, 85000.00, '2019-08-19'),
(12, 'Keerthana V',     4,   11, 85000.00, '2022-10-30');
`;

const Q5_EXPECTED_QUERY = `SELECT
    e.emp_name,
    d.dept_name,
    ROUND(e.salary, 2) AS emp_salary,
    m.emp_name AS manager_name,
    ROUND(m.salary, 2) AS manager_salary,
    CASE
        WHEN e.salary >= 80000 THEN 'High'
        WHEN e.salary >= 50000 THEN 'Medium'
        ELSE 'Low'
    END AS salary_band
FROM employees e
INNER JOIN employees m ON e.manager_id = m.emp_id
INNER JOIN departments d ON e.dept_id = d.dept_id
WHERE e.salary > m.salary
ORDER BY emp_salary DESC, e.emp_name ASC`;

// =============================================================================
// 20 Test Cases Builders (3 Original Questions: 1 String + 2 Array)
// =============================================================================
function solveLogCompressor(s) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    let j = i;
    while (j < s.length && s[j] === s[i]) j++;
    out += s[i] + String(j - i);
    i = j;
  }
  return out.length < s.length ? out : s;
}

function buildLogCompressorTestCases() {
  const inputs = [
    // 2 visible sample tests
    { s: 'aaabbbccdaa', hidden: false, explanation: '"a3b3c2d1a2" has length 10 < 11, so output compressed.' },
    { s: 'aabbcc', hidden: false, explanation: '"a2b2c2" has length 6 (not strictly shorter than 6), so keep original "aabbcc".' },
    // 18 hidden tests (total = 20)
    { s: 'abcde', hidden: true, explanation: 'All distinct characters; compressed is longer.' },
    { s: 'z', hidden: true, explanation: 'Single character.' },
    { s: 'zzzzz', hidden: true, explanation: 'Single repeated run -> z5.' },
    { s: 'AAAaa', hidden: true, explanation: 'Case-sensitive: A3a2 (len 4 < 5).' },
    { s: 'AAaa', hidden: true, explanation: 'Case-sensitive tie: A2a2 (len 4 == 4) -> keep AAaa.' },
    { s: 'aabcccccaaa', hidden: true, explanation: 'Multiple runs including repeated letter later -> a2b1c5a3.' },
    { s: 'wwwwaaadexxxxxx', hidden: true, explanation: 'Classic mixed run lengths -> w4a3d1e1x6.' },
    { s: 'abababab', hidden: true, explanation: 'Alternating chars -> no compression gain.' },
    { s: 'a'.repeat(12) + 'b' + 'c'.repeat(10), hidden: true, explanation: 'Multi-digit run counts -> a12b1c10.' },
    { s: 'xxxxxxxxxxx', hidden: true, explanation: 'Two-digit count (11) -> x11.' },
    { s: 'abbbbbbbbb', hidden: true, explanation: 'Run at end -> a1b9.' },
    { s: 'bbbbbbbbba', hidden: true, explanation: 'Run at start -> b9a1.' },
    { s: 'AaBbCcDd', hidden: true, explanation: 'Alternating case -> original kept.' },
    { s: 'MMMMMnnnnOOOO', hidden: true, explanation: 'Three mixed-case runs -> M5n4O4.' },
    { s: 'qwwerty', hidden: true, explanation: 'Almost unique -> q1w2e1r1t1y1 longer.' },
    { s: 'p'.repeat(100) + 'q'.repeat(50), hidden: true, explanation: 'Large counts -> p100q50.' },
    { s: 'x'.repeat(2500) + 'y'.repeat(2500), hidden: true, explanation: 'Large string (5,000 chars) efficiency test.' },
    { s: 'a'.repeat(1000) + 'B'.repeat(1000) + 'c'.repeat(1000) + 'D'.repeat(1000), hidden: true, explanation: 'Large multi-run (4,000 chars) efficiency test.' },
  ];
  return inputs.map((x) => ({
    input: x.s,
    expected: solveLogCompressor(x.s),
    hidden: x.hidden,
    explanation: x.explanation,
  }));
}

function solveEquilibrium(arr) {
  let total = 0n;
  for (const v of arr) total += BigInt(v);
  let left = 0n;
  for (let i = 0; i < arr.length; i++) {
    const right = total - left - BigInt(arr[i]);
    if (left === right) return i + 1;
    left += BigInt(arr[i]);
  }
  return -1;
}

function buildEquilibriumTestCases() {
  const cases = [
    // 2 visible sample tests
    { arr: [1, 7, 3, 6, 5, 6], hidden: false, explanation: 'Position 4 (value 6): left sum = 1+7+3 = 11, right sum = 5+6 = 11.' },
    { arr: [1, 2, 3], hidden: false, explanation: 'No position has equal left and right sums -> -1.' },
    // 18 hidden tests (total = 20)
    { arr: [2, 1, -1], hidden: true, explanation: 'Position 1: left = 0, right = 1 + (-1) = 0.' },
    { arr: [-1, 1, 5], hidden: true, explanation: 'Position 3: left = -1 + 1 = 0, right = 0.' },
    { arr: [42], hidden: true, explanation: 'Single element: left = 0, right = 0 -> position 1.' },
    { arr: [0, 0, 0, 0], hidden: true, explanation: 'Multiple equilibria; return leftmost -> 1.' },
    { arr: [5, -5, 10, 0, 0], hidden: true, explanation: 'Position 3 (value 10): left = 0, right = 0.' },
    { arr: [-7, 1, 5, 2, -4, 3, 0], hidden: true, explanation: 'Leftmost negative balance -> position 4.' },
    { arr: [10, 20], hidden: true, explanation: 'Two unequal non-zero elements -> -1.' },
    { arr: [0, 10], hidden: true, explanation: 'Position 2: left = 0, right = 0.' },
    { arr: [10, 0], hidden: true, explanation: 'Position 1: left = 0, right = 0.' },
    { arr: [1, 2, 3, 4, 3, 2, 1], hidden: true, explanation: 'Symmetric array -> middle position 4.' },
    { arr: [1000000000, 1000000000, 1000000000, 5, 1000000000, 1000000000, 1000000000], hidden: true, explanation: 'Tests 64-bit long sum (> 2^31-1).' },
    { arr: [3, 3, 3, 3, 3, 15], hidden: true, explanation: 'Position 6: left = 15, right = 0? No, wait -> calculated by solver!' },
    { arr: [1, -1, 1, -1, 1, -1, 7], hidden: true, explanation: 'Alternating canceling pairs before last element.' },
    { arr: [2, 3, -1, 8, 4], hidden: true, explanation: 'Position 4 (value 8): left = 4, right = 4.' },
    { arr: [10, -10, 10, -10, 10], hidden: true, explanation: 'Alternating +/- -> check leftmost!' },
    { arr: [-1, -1, -1, -1, -1, 0], hidden: true, explanation: 'All negatives plus trailing zero.' },
  ];

  // 2 large performance tests (total = 20)
  const big1 = new Array(2001).fill(1);
  big1[1000] = 999; // Symmetric -> position 1001
  cases.push({ arr: big1, hidden: true, explanation: 'Performance test (N=2001) — O(N) prefix sum.' });

  const big2 = [];
  for (let i = 0; i < 4000; i++) big2.push(i < 2500 ? 3 : 5);
  cases.push({ arr: big2, hidden: true, explanation: 'Performance test (N=4000) — exact balance check.' });

  return cases.map((c) => ({
    input: `${c.arr.length}\n${c.arr.join(' ')}`,
    expected: String(solveEquilibrium(c.arr)),
    hidden: c.hidden,
    explanation: c.explanation,
  }));
}

function solveMaxDistinctWindow(arr, k) {
  const freq = new Map();
  let winSum = 0n;
  let best = -1n;
  let found = false;

  for (let i = 0; i < arr.length; i++) {
    const val = arr[i];
    winSum += BigInt(val);
    freq.set(val, (freq.get(val) || 0) + 1);

    if (i >= k) {
      const rem = arr[i - k];
      winSum -= BigInt(rem);
      const next = freq.get(rem) - 1;
      if (next === 0) freq.delete(rem);
      else freq.set(rem, next);
    }

    if (i >= k - 1 && freq.size === k) {
      if (!found || winSum > best) {
        best = winSum;
        found = true;
      }
    }
  }
  return found ? best.toString() : '-1';
}

function makeLargeDistinctWindow(n, k, seed) {
  const arr = [];
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    arr.push((x % (k * 2)) + 1);
  }
  return {
    input: `${n} ${k}\n${arr.join(' ')}`,
    expected: solveMaxDistinctWindow(arr, k),
    hidden: true,
    explanation: `Performance test (N=${n}, K=${k}) — O(N) sliding window + HashMap.`,
  };
}

function buildMaxDistinctWindowTestCases() {
  const cases = [
    // 2 visible sample tests
    { arr: [4, 2, 4, 5, 6], k: 3, hidden: false, explanation: 'Valid length-3 distinct windows: [2,4,5]=11, [4,5,6]=15 -> max 15.' },
    { arr: [5, 5, 5, 5], k: 2, hidden: false, explanation: 'Every length-2 window repeats 5 -> -1.' },
    // 18 hidden tests (total = 20)
    { arr: [1, 5, 4, 2, 9, 9, 9], k: 3, hidden: true, explanation: 'Best distinct window is [4,2,9] = 15.' },
    { arr: [1, 2, 3, 4, 5], k: 5, hidden: true, explanation: 'Entire array is one valid window -> 15.' },
    { arr: [1, 2, 3, 4, 5], k: 1, hidden: true, explanation: 'Single-element window -> max element 5.' },
    { arr: [7], k: 1, hidden: true, explanation: 'Minimum size array.' },
    { arr: [1, 2], k: 3, hidden: true, explanation: 'K exceeds N -> -1.' },
    { arr: [0, 0, 0], k: 1, hidden: true, explanation: 'Zero is a valid maximum sum (0, not -1!).' },
    { arr: [0, 1, 0, 2, 3], k: 3, hidden: true, explanation: 'Best window [0,2,3] = 5.' },
    { arr: [9, 9, 1, 2, 3, 4, 4], k: 4, hidden: true, explanation: 'Only [1,2,3,4] is distinct -> 10.' },
    { arr: [10, 20, 10, 30, 40, 20], k: 3, hidden: true, explanation: 'Windows [10,30,40]=80 and [30,40,20]=90 -> 90.' },
    { arr: [1000000000, 999999999, 999999998], k: 3, hidden: true, explanation: 'Tests 64-bit long sum (~3e9).' },
    { arr: [1000000000, 1000000000, 999999999, 999999998], k: 3, hidden: true, explanation: 'Skips duplicate 1e9 window, takes last 3.' },
    { arr: [3, 1, 2, 1, 4, 5, 1, 6], k: 3, hidden: true, explanation: 'Multiple valid and invalid windows.' },
    { arr: [8, 7, 6, 5, 4, 3], k: 2, hidden: true, explanation: 'Descending distinct -> first window [8,7]=15.' },
    { arr: [1, 2, 1, 2, 1, 2], k: 3, hidden: true, explanation: 'No window of length 3 is distinct -> -1.' },
    { arr: [2, 5, 3, 5, 4, 6, 7], k: 4, hidden: true, explanation: 'Last window [5,4,6,7] = 22.' },
    { arr: [10, 1, 2, 3, 4, 1, 5, 6, 7], k: 4, hidden: true, explanation: 'Valid window at end [1,5,6,7] = 19.' },
  ];

  const mapped = cases.map((c) => ({
    input: `${c.arr.length} ${c.k}\n${c.arr.join(' ')}`,
    expected: solveMaxDistinctWindow(c.arr, c.k),
    hidden: c.hidden,
    explanation: c.explanation,
  }));

  mapped.push(makeLargeDistinctWindow(2000, 25, 101));
  mapped.push(makeLargeDistinctWindow(4000, 40, 777));
  return mapped;
}

const QUESTIONS_SEED = [
  {
    question_code: 'PROG-Q1',
    section: 'A',
    order: 1,
    type: 'programming',
    title: 'Smart Log Compressor',
    difficulty: 'Moderate',
    marks: 25,
    topics: ['Strings', 'Two Pointers', 'Run-Length Encoding'],
    problem_statement:
      'A telemetry system compresses consecutive repeated characters in a log token string S.\n\nFor each consecutive run of the same character, replace the run with the character immediately followed by its count (case-sensitive: "A" and "a" are treated as different characters).\n\nHowever, return the compressed string ONLY if it is STRICTLY shorter than the original string S. Otherwise, return the original string S unchanged.',
    input_format:
      'A single line containing the string S (uppercase/lowercase letters, no spaces).',
    output_format:
      'A single string: the compressed form if strictly shorter, otherwise the original string S.',
    constraints_text:
      '1 <= |S| <= 10^5\nComparison is strictly shorter: len(compressed) < len(original).\nExpected Time Complexity: O(N)\nExpected Space Complexity: O(N)',
    sample_input: 'aaabbbccdaa',
    sample_output: 'a3b3c2d1a2',
    explanation:
      'The compressed form "a3b3c2d1a2" has length 10, which is strictly shorter than the original length 11.\nFor "aabbcc", compressed "a2b2c2" also has length 6 (not shorter), so output "aabbcc".',
    starter_code_python: `import sys

def compress_log(s):
    # Group consecutive identical chars into <char><count>
    # Return compressed only if len(compressed) < len(s)
    return s

def main():
    s = sys.stdin.readline().strip()
    if not s:
        return
    print(compress_log(s))

if __name__ == "__main__":
    main()
`,
    starter_code_java: `import java.io.*;

public class Main {
    public static String compressLog(String s) {
        // Group consecutive identical chars into <char><count>
        // Return compressed only if length < s.length()
        return s;
    }

    public static void main(String[] args) throws Exception {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        String s = br.readLine();
        if (s == null) return;
        System.out.println(compressLog(s.trim()));
    }
}
`,
    test_cases: buildLogCompressorTestCases(),
  },
  {
    question_code: 'PROG-Q2',
    section: 'A',
    order: 2,
    type: 'programming',
    title: 'Warehouse Equilibrium Point',
    difficulty: 'Moderate',
    marks: 30,
    topics: ['Arrays', 'Prefix Sum', 'Greedy'],
    problem_statement:
      'A warehouse conveyor belt holds N crates in a row with signed weights W[0], W[1], ..., W[N-1] (weights may be positive, zero, or negative due to counterweights).\n\nFind the LEFTMOST 1-based position P (1 <= P <= N) such that the sum of all weights strictly to the LEFT of P equals the sum of all weights strictly to the RIGHT of P.\n\nIf P = 1, the left sum is 0. If P = N, the right sum is 0. If no equilibrium position exists, print -1.',
    input_format:
      'Line 1: Integer N.\nLine 2: N space-separated integers W[0..N-1].',
    output_format:
      'A single integer representing the leftmost 1-based equilibrium position, or -1 if none exists.',
    constraints_text:
      '1 <= N <= 10^5\n-10^9 <= W[i] <= 10^9\nNote: Use 64-bit integer (long in Java) to avoid sum overflow.\nExpected Time Complexity: O(N)\nExpected Space Complexity: O(1) extra',
    sample_input: '6\n1 7 3 6 5 6',
    sample_output: '4',
    explanation:
      'At 1-based position 4 (value 6): left sum = 1 + 7 + 3 = 11, right sum = 5 + 6 = 11.',
    starter_code_python: `import sys

def find_equilibrium(weights):
    # Return leftmost 1-based equilibrium position, or -1
    return -1

def main():
    data = list(map(int, sys.stdin.read().split()))
    if not data:
        return
    n = data[0]
    weights = data[1:1 + n]
    print(find_equilibrium(weights))

if __name__ == "__main__":
    main()
`,
    starter_code_java: `import java.io.*;
import java.util.*;

public class Main {
    public static int findEquilibrium(long[] weights) {
        // Return leftmost 1-based equilibrium position, or -1
        return -1;
    }

    public static void main(String[] args) throws Exception {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        String first = br.readLine();
        if (first == null || first.trim().isEmpty()) return;
        int n = Integer.parseInt(first.trim());
        long[] weights = new long[n];
        int idx = 0;
        while (idx < n) {
            String line = br.readLine();
            if (line == null) break;
            StringTokenizer st = new StringTokenizer(line);
            while (st.hasMoreTokens() && idx < n) {
                weights[idx++] = Long.parseLong(st.nextToken());
            }
        }
        System.out.println(findEquilibrium(weights));
    }
}
`,
    test_cases: buildEquilibriumTestCases(),
  },
  {
    question_code: 'PROG-Q3',
    section: 'A',
    order: 3,
    type: 'programming',
    title: 'Maximum Sum of K Distinct Consecutive Readings',
    difficulty: 'Hard',
    marks: 45,
    topics: ['Arrays', 'Sliding Window', 'HashMap'],
    problem_statement:
      'A sensor station records N non-negative integer readings in sequence.\n\nChoose a contiguous subarray (window) of EXACTLY K consecutive readings such that ALL K readings inside the window are distinct (no value appears more than once in that window).\n\nFind the maximum possible sum among all valid windows. If no valid window of length K exists, print -1.',
    input_format:
      'Line 1: Two space-separated integers N and K.\nLine 2: N space-separated non-negative integers.',
    output_format:
      'A single integer representing the maximum sum of a valid length-K distinct window, or -1 if none exists.',
    constraints_text:
      '1 <= N, K <= 10^5\n0 <= A[i] <= 10^9\nNote: Use 64-bit integer (long in Java) for the window sum. Note that 0 is a valid sum if all elements are distinct.\nExpected Time Complexity: O(N)\nExpected Space Complexity: O(K)',
    sample_input: '5 3\n4 2 4 5 6',
    sample_output: '15',
    explanation:
      'Length-3 windows are:\n- [4, 2, 4]: invalid (duplicate 4)\n- [2, 4, 5]: valid, sum = 11\n- [4, 5, 6]: valid, sum = 15 (maximum).',
    starter_code_python: `import sys

def max_distinct_window_sum(nums, k):
    # Use a sliding window + frequency dictionary in O(N)
    return -1

def main():
    data = list(map(int, sys.stdin.read().split()))
    if not data:
        return
    n, k = data[0], data[1]
    nums = data[2:2 + n]
    print(max_distinct_window_sum(nums, k))

if __name__ == "__main__":
    main()
`,
    starter_code_java: `import java.io.*;
import java.util.*;

public class Main {
    public static long maxDistinctWindowSum(long[] nums, int k) {
        // Use a sliding window + HashMap frequency count in O(N)
        return -1L;
    }

    public static void main(String[] args) throws Exception {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        String first = br.readLine();
        if (first == null || first.trim().isEmpty()) return;
        StringTokenizer st = new StringTokenizer(first);
        int n = Integer.parseInt(st.nextToken());
        int k = Integer.parseInt(st.nextToken());
        long[] nums = new long[n];
        int idx = 0;
        while (idx < n) {
            String line = br.readLine();
            if (line == null) break;
            StringTokenizer st2 = new StringTokenizer(line);
            while (st2.hasMoreTokens() && idx < n) {
                nums[idx++] = Long.parseLong(st2.nextToken());
            }
        }
        System.out.println(maxDistinctWindowSum(nums, k));
    }
}
`,
    test_cases: buildMaxDistinctWindowTestCases(),
  },
  {
    question_code: 'SQL-Q4',
    section: 'B',
    order: 4,
    type: 'sql',
    title: 'Department Completed Project Summary (3-Table JOIN)',
    difficulty: 'Moderate',
    marks: 40,
    topics: ['INNER JOIN', 'GROUP BY', 'HAVING', 'SUM', 'COUNT DISTINCT'],
    problem_statement:
      'Using ANSI SQL, join the departments, employees, and projects tables to summarize Completed projects per department.\n\nRequirements:\n1. Consider ONLY projects where status = \'Completed\'.\n2. For each department, calculate:\n   - employee_count: number of DISTINCT employees who worked on completed projects\n   - total_budget: total sum of completed project budgets rounded to 2 decimal places\n3. Show ONLY departments where total_budget >= 100000.\n4. Output columns in this exact order: dept_name, employee_count, total_budget.\n5. Order by total_budget DESC, dept_name ASC.',
    input_format: 'Tables: departments, employees, projects',
    output_format: 'dept_name | employee_count | total_budget',
    constraints_text:
      '• Single read-only SELECT or WITH query.\n• Use INNER JOIN across all 3 tables.\n• Round total_budget to 2 decimal places.',
    sample_input: 'Tables: departments, employees, projects',
    sample_output: 'Engineering | 2 | 350000.00\nData Analytics | 2 | 215000.00\nCloud Ops | 2 | 215000.00',
    explanation:
      'Active projects are excluded by WHERE status = \'Completed\'. Quality Assurance (65000) and HR Operations (0 completed) are excluded by HAVING SUM(p.budget) >= 100000.',
    starter_sql: `-- Write your ANSI SQL query below
-- Available tables: departments, employees, projects

SELECT
    d.dept_name
FROM departments d
ORDER BY d.dept_name ASC;
`,
    sql_schema_name: 'assessment_sql_q4',
    sql_setup_script: Q4_SETUP_SQL,
    sql_schema_description:
      'departments(dept_id INT PK, dept_name VARCHAR, location VARCHAR)\nemployees(emp_id INT PK, emp_name VARCHAR, dept_id INT FK, salary NUMERIC, city VARCHAR)\nprojects(project_id INT PK, emp_id INT FK, project_name VARCHAR, status VARCHAR, budget NUMERIC)',
    sql_sample_tables_json: [
      {
        table_name: 'departments',
        columns: ['dept_id', 'dept_name', 'location'],
        rows: [
          [10, 'Engineering', 'Chennai'],
          [20, 'Data Analytics', 'Bengaluru'],
          [30, 'Cloud Ops', 'Hyderabad'],
          [40, 'Quality Assurance', 'Pune'],
          [50, 'HR Operations', 'Mumbai'],
        ],
      },
      {
        table_name: 'employees (preview — 9 rows)',
        columns: ['emp_id', 'emp_name', 'dept_id', 'salary', 'city'],
        rows: [
          [101, 'Arun Kumar', 10, '85000.00', 'Chennai'],
          [102, 'Divya Nair', 10, '92000.00', 'Chennai'],
          [201, 'Meena Sundar', 20, '95000.00', 'Bengaluru'],
          [301, 'Surya Prakash', 30, '88000.00', 'Hyderabad'],
          [401, 'Deepak Raj', 40, '54000.00', 'Pune'],
        ],
      },
      {
        table_name: 'projects (preview — 11 rows)',
        columns: ['project_id', 'emp_id', 'project_name', 'status', 'budget'],
        rows: [
          [1001, 101, 'API Gateway Upgrade', 'Completed', '120000.00'],
          [1002, 101, 'Auth Microservice', 'Completed', '80000.00'],
          [1003, 102, 'Payment Integration', 'Completed', '150000.00'],
          [1004, 103, 'Mobile Checkout UI', 'Active', '90000.00'],
          [1008, 301, 'Kubernetes Migration', 'Completed', '160000.00'],
        ],
      },
    ],
    sql_expected_query: Q4_EXPECTED_QUERY,
    sql_order_sensitive: true,
    test_cases: [],
  },
  {
    question_code: 'SQL-Q5',
    section: 'B',
    order: 5,
    type: 'sql',
    title: 'Employees Earning More Than Their Manager (Self Join + CASE)',
    difficulty: 'Hard',
    marks: 60,
    topics: ['Self Join', 'INNER JOIN', 'CASE WHEN', 'ORDER BY'],
    problem_statement:
      'Using ANSI SQL, find all employees who earn STRICTLY MORE than their direct manager, along with their department name and salary band.\n\nRequirements:\n1. Use a Self Join on employees (e.manager_id = m.emp_id) and join departments.\n2. Keep only rows where e.salary > m.salary.\n3. Assign salary_band using CASE WHEN:\n   - \'High\' if e.salary >= 80000\n   - \'Medium\' if e.salary >= 50000\n   - \'Low\' otherwise\n4. Round emp_salary and manager_salary to 2 decimal places.\n5. Output columns in this exact order: emp_name, dept_name, emp_salary, manager_name, manager_salary, salary_band.\n6. Order results by emp_salary DESC, emp_name ASC.',
    input_format: 'Tables: employees, departments',
    output_format: 'emp_name | dept_name | emp_salary | manager_name | manager_salary | salary_band',
    constraints_text:
      '• Single read-only SELECT or WITH query.\n• Employees with NULL manager_id are top-level managers and excluded automatically by INNER JOIN.\n• Strict comparison: e.salary > m.salary (ties excluded).',
    sample_input: 'Tables: employees, departments',
    sample_output: 'Priya Dharshini | Engineering | 98000.00 | Suresh Babu | 90000.00 | High\n...',
    explanation:
      'Keerthana V earns 85000 (equal to her manager Balaji Sekar), so she is excluded because the condition is strictly greater (>).',
    starter_sql: `-- Write your ANSI SQL query below
-- Available tables: employees, departments

SELECT
    e.emp_name,
    e.salary
FROM employees e
ORDER BY e.salary DESC;
`,
    sql_schema_name: 'assessment_sql_q5',
    sql_setup_script: Q5_SETUP_SQL,
    sql_schema_description:
      'departments(dept_id INT PK, dept_name VARCHAR)\nemployees(emp_id INT PK, emp_name VARCHAR, dept_id INT FK, manager_id INT FK nullable, salary NUMERIC, hire_date DATE)',
    sql_sample_tables_json: [
      {
        table_name: 'departments',
        columns: ['dept_id', 'dept_name'],
        rows: [
          [1, 'Engineering'],
          [2, 'Analytics'],
          [3, 'Support'],
          [4, 'Product'],
        ],
      },
      {
        table_name: 'employees (preview — 12 rows)',
        columns: ['emp_id', 'emp_name', 'dept_id', 'manager_id', 'salary', 'hire_date'],
        rows: [
          [1, 'Suresh Babu', 1, 'NULL', '90000.00', '2019-04-10'],
          [2, 'Priya Dharshini', 1, 1, '98000.00', '2021-07-15'],
          [3, 'Vignesh Raj', 1, 1, '76000.00', '2022-03-01'],
          [4, 'Kavitha Raman', 1, 3, '82000.00', '2023-01-20'],
          [5, 'Ramesh Kumar', 2, 'NULL', '70000.00', '2020-02-11'],
          [6, 'Harini Selvam', 2, 5, '74000.00', '2022-09-05'],
          [12, 'Keerthana V', 4, 11, '85000.00', '2022-10-30'],
        ],
      },
    ],
    sql_expected_query: Q5_EXPECTED_QUERY,
    sql_order_sensitive: true,
    test_cases: [],
  },
];

async function applySchema() {
  const schemaPath = path.resolve(__dirname, '../../database/schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await db.exec(schemaSql);
  console.log('[DB] Schema applied.');
}

async function seedDatabase() {
  await applySchema();

  // Always ensure isolated SQL sandbox schemas are initialized
  await db.exec(Q4_SETUP_SQL);
  await db.exec(Q5_SETUP_SQL);
  console.log('[DB] SQL sandbox schemas (assessment_sql_q4, assessment_sql_q5) initialized.');

  const rounds = Number(process.env.BCRYPT_ROUNDS) || 10;

  // 1. Seed Admin User
  const adminEmail = 'admin@talentsphere.io';
  let adminUser = (await db.query('SELECT id FROM users WHERE email = $1', [adminEmail])).rows[0];
  if (!adminUser) {
    const hash = await bcrypt.hash('Admin@123', rounds);
    adminUser = (
      await db.query(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, 'admin') RETURNING id`,
        [adminEmail, hash, 'Platform Administrator']
      )
    ).rows[0];
  }

  // 2. Seed Only the 5 Invited Friend Accounts (username == password, 1 attempt each)
  const invitedCandidates = [
    { username: 'thiru2027', name: 'Thiru velan', email: 'thiru2027@vip.local', targetRole: 'Participant' },
    { username: 'vimal2027', name: 'Sri Vimalraj', email: 'vimal2027@vip.local', targetRole: 'Participant' },
    { username: 'vijay2027', name: 'Vijayamilan', email: 'vijay2027@vip.local', targetRole: 'Participant' },
    { username: 'Sri2027', name: 'Sriranganathan', email: 'sri2027@vip.local', targetRole: 'Participant' },
    { username: 'sibi2027', name: 'Sibineshwaran', email: 'sibi2027@vip.local', targetRole: 'Participant' },
  ];

  for (const c of invitedCandidates) {
    let userRow = (await db.query('SELECT id FROM users WHERE LOWER(email) = $1', [c.email.toLowerCase()])).rows[0];
    if (!userRow) {
      const hash = await bcrypt.hash(c.username, rounds);
      userRow = (
        await db.query(
          `INSERT INTO users (email, password_hash, full_name, role)
           VALUES ($1, $2, $3, 'candidate') RETURNING id`,
          [c.email.toLowerCase(), hash, c.name]
        )
      ).rows[0];
    }
    const candRow = (await db.query('SELECT id FROM candidates WHERE LOWER(candidate_code) = $1', [c.username.toLowerCase()])).rows[0];
    if (!candRow) {
      await db.query(
        `INSERT INTO candidates (user_id, candidate_code, full_name, email, target_role)
         VALUES ($1, $2, $3, $4, $5)`,
        [userRow.id, c.username, c.name, c.email.toLowerCase(), c.targetRole]
      );
    }
  }

  // 3. Seed Primary Assessment
  const assessmentCode = 'VIP-2027';
  let assessment = (await db.query('SELECT id FROM assessments WHERE code = $1', [assessmentCode])).rows[0];
  if (!assessment) {
    const instructions = {
      overview: 'Welcome to the Velai Illa Pattadhari Assessment! A friendly 90-minute coding and SQL challenge modeled on Cognizant GenC patterns.',
      sections: [
        { section: 'Section A', title: 'Programming', count: 3, marks: 100, details: '2 Medium + 1 Hard (20 test cases each). Scored on correctness (75%), code efficiency (15%), and submission speed (10%).' },
        { section: 'Section B', title: 'ANSI SQL', count: 2, marks: 100, details: '3-table JOIN + GROUP BY/HAVING & Self-Join + CASE WHEN. Scored on correctness (80%), query efficiency (10%), and submission speed (10%).' },
      ],
      rules: [
        'Each participant gets strictly ONE attempt.',
        'Total duration is 90 minutes, controlled by the server timer.',
        'Scoring combines test cases passed, code efficiency, and submission speed.',
        'All answers are auto-saved as you type and before navigation.',
        'Exiting full-screen or switching tabs is recorded in the summary.',
      ],
    };
    assessment = (
      await db.query(
        `INSERT INTO assessments (
            code, title, description, duration_minutes, total_marks,
            pass_percentage, negative_marking_enabled, negative_marking_value,
            supported_languages, instructions_json, is_active, created_by
         ) VALUES ($1,$2,$3,90,200,60,FALSE,0,$4::jsonb,$5::jsonb,TRUE,$6)
         RETURNING id`,
        [
          assessmentCode,
          'Velai Illa Pattadhari Assessment',
          'A friendly 90-minute coding and SQL challenge — 2 Medium + 1 Hard coding questions (20 test cases each) and 2 Cognizant-style ANSI SQL queries. Scored on accuracy, efficiency, and speed!',
          JSON.stringify(['python', 'java', 'sql']),
          JSON.stringify(instructions),
          adminUser.id,
        ]
      )
    ).rows[0];
  }

  // 4. Seed 5 Questions + Test Cases + Assessment Mapping
  for (const q of QUESTIONS_SEED) {
    let qRow = (await db.query('SELECT id FROM questions WHERE question_code = $1', [q.question_code])).rows[0];
    if (!qRow) {
      qRow = (
        await db.query(
          `INSERT INTO questions (
              question_code, type, title, difficulty, marks, topics,
              problem_statement, input_format, output_format, constraints_text,
              sample_input, sample_output, explanation,
              starter_code_python, starter_code_java, starter_sql,
              sql_schema_name, sql_setup_script, sql_schema_description,
              sql_sample_tables_json, sql_expected_query, sql_order_sensitive,
              time_limit_ms, created_by
           ) VALUES (
              $1,$2,$3,$4,$5,$6::jsonb,
              $7,$8,$9,$10,
              $11,$12,$13,
              $14,$15,$16,
              $17,$18,$19,
              $20::jsonb,$21,$22,
              5000,$23
           ) RETURNING id`,
          [
            q.question_code, q.type, q.title, q.difficulty, q.marks, JSON.stringify(q.topics),
            q.problem_statement, q.input_format, q.output_format, q.constraints_text,
            q.sample_input, q.sample_output, q.explanation,
            q.starter_code_python || null, q.starter_code_java || null, q.starter_sql || null,
            q.sql_schema_name || null, q.sql_setup_script || null, q.sql_schema_description || null,
            q.sql_sample_tables_json ? JSON.stringify(q.sql_sample_tables_json) : null,
            q.sql_expected_query || null,
            q.sql_order_sensitive !== false,
            adminUser.id,
          ]
        )
      ).rows[0];
    }

    if (q.test_cases && q.test_cases.length > 0) {
      const existingTc = await db.query('SELECT COUNT(*)::int AS cnt FROM question_test_cases WHERE question_id = $1', [qRow.id]);
      if (existingTc.rows[0].cnt === 0) {
        for (let i = 0; i < q.test_cases.length; i++) {
          const tc = q.test_cases[i];
          await db.query(
            `INSERT INTO question_test_cases (question_id, input_data, expected_output, is_hidden, weight, order_index, explanation)
             VALUES ($1,$2,$3,$4,1,$5,$6)`,
            [qRow.id, tc.input, tc.expected, tc.hidden, i + 1, tc.explanation || null]
          );
        }
      }
    }

    await db.query(
      `INSERT INTO assessment_questions (assessment_id, question_id, section, question_order, marks_override)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (assessment_id, question_id) DO NOTHING`,
      [assessment.id, qRow.id, q.section, q.order, q.marks]
    );
  }

  console.log('[DB] Seed completed successfully (5 users, 5 Cognizant-level questions, 60 programming test cases).');
}

module.exports = {
  seedDatabase,
  applySchema,
  Q4_SETUP_SQL,
  Q5_SETUP_SQL,
  Q4_EXPECTED_QUERY,
  Q5_EXPECTED_QUERY,
};
