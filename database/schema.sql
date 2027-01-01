-- =============================================================================
-- Professional Technical Assessment Portal - PostgreSQL Database Schema
-- Compatible with PostgreSQL 14 - 17 and Embedded PostgreSQL (PGlite)
-- =============================================================================

-- 1. users: Authentication & RBAC accounts (admin, candidate)
CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    email           VARCHAR(255) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    full_name       VARCHAR(150) NOT NULL,
    role            VARCHAR(30)  NOT NULL CHECK (role IN ('admin', 'candidate')),
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 2. candidates: Candidate profile metadata linked to users
CREATE TABLE IF NOT EXISTS candidates (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER      NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    candidate_code  VARCHAR(60)  NOT NULL UNIQUE,
    full_name       VARCHAR(150) NOT NULL,
    email           VARCHAR(255) NOT NULL UNIQUE,
    phone           VARCHAR(40),
    institution     VARCHAR(180),
    target_role     VARCHAR(120) DEFAULT 'Software Engineer Trainee',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 3. assessments: Assessment configuration and policies
CREATE TABLE IF NOT EXISTS assessments (
    id                       SERIAL PRIMARY KEY,
    code                     VARCHAR(60)  NOT NULL UNIQUE,
    title                    VARCHAR(200) NOT NULL,
    description              TEXT,
    duration_minutes         INTEGER      NOT NULL DEFAULT 90,
    total_marks              NUMERIC(8,2) NOT NULL DEFAULT 200,
    pass_percentage          NUMERIC(5,2) NOT NULL DEFAULT 60,
    negative_marking_enabled BOOLEAN      NOT NULL DEFAULT FALSE,
    negative_marking_value   NUMERIC(6,2) NOT NULL DEFAULT 0,
    supported_languages      JSONB        NOT NULL DEFAULT '["python","java","sql"]'::jsonb,
    instructions_json        JSONB,
    is_active                BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by               INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 4. questions: Programming (Python/Java) and SQL question bank
CREATE TABLE IF NOT EXISTS questions (
    id                     SERIAL PRIMARY KEY,
    question_code          VARCHAR(60)  NOT NULL UNIQUE,
    type                   VARCHAR(20)  NOT NULL CHECK (type IN ('programming', 'sql')),
    title                  VARCHAR(220) NOT NULL,
    difficulty             VARCHAR(30)  NOT NULL CHECK (difficulty IN ('Easy', 'Moderate', 'Hard', 'Advanced')),
    marks                  NUMERIC(8,2) NOT NULL,
    topics                 JSONB        NOT NULL DEFAULT '[]'::jsonb,
    problem_statement      TEXT         NOT NULL,
    input_format           TEXT,
    output_format          TEXT,
    constraints_text       TEXT,
    sample_input           TEXT,
    sample_output          TEXT,
    explanation            TEXT,
    starter_code_python    TEXT,
    starter_code_java      TEXT,
    starter_sql            TEXT,
    sql_schema_name        VARCHAR(80),
    sql_setup_script       TEXT,
    sql_schema_description TEXT,
    sql_sample_tables_json JSONB,
    sql_expected_query     TEXT,
    sql_order_sensitive    BOOLEAN      NOT NULL DEFAULT TRUE,
    time_limit_ms          INTEGER      NOT NULL DEFAULT 5000,
    created_by             INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    created_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 5. question_test_cases: Visible and hidden test cases for programming questions
CREATE TABLE IF NOT EXISTS question_test_cases (
    id              SERIAL PRIMARY KEY,
    question_id     INTEGER      NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    input_data      TEXT         NOT NULL,
    expected_output TEXT         NOT NULL,
    is_hidden       BOOLEAN      NOT NULL DEFAULT FALSE,
    weight          NUMERIC(6,2) NOT NULL DEFAULT 1,
    order_index     INTEGER      NOT NULL DEFAULT 1,
    explanation     TEXT,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 6. assessment_questions: Mapping assessments to exactly ordered questions & sections
CREATE TABLE IF NOT EXISTS assessment_questions (
    id              SERIAL PRIMARY KEY,
    assessment_id   INTEGER      NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    question_id     INTEGER      NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    section         VARCHAR(20)  NOT NULL CHECK (section IN ('A', 'B')),
    question_order  INTEGER      NOT NULL,
    marks_override  NUMERIC(8,2),
    UNIQUE (assessment_id, question_id),
    UNIQUE (assessment_id, question_order)
);

-- 7. assessment_sessions: Backend-controlled timer and session state
CREATE TABLE IF NOT EXISTS assessment_sessions (
    id                SERIAL PRIMARY KEY,
    candidate_id      INTEGER      NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    assessment_id     INTEGER      NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    status            VARCHAR(25)  NOT NULL DEFAULT 'in_progress'
                      CHECK (status IN ('not_started', 'in_progress', 'submitted', 'expired')),
    started_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at        TIMESTAMPTZ  NOT NULL,
    submitted_at      TIMESTAMPTZ,
    auto_submitted    BOOLEAN      NOT NULL DEFAULT FALSE,
    fullscreen_exits  INTEGER      NOT NULL DEFAULT 0,
    tab_switches      INTEGER      NOT NULL DEFAULT 0,
    window_blurs      INTEGER      NOT NULL DEFAULT 0,
    warning_15_sent   BOOLEAN      NOT NULL DEFAULT FALSE,
    warning_5_sent    BOOLEAN      NOT NULL DEFAULT FALSE,
    last_activity_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (candidate_id, assessment_id)
);

-- 8. candidate_answers: Persisted latest draft/answer per question in a session
CREATE TABLE IF NOT EXISTS candidate_answers (
    id                   SERIAL PRIMARY KEY,
    session_id           INTEGER      NOT NULL REFERENCES assessment_sessions(id) ON DELETE CASCADE,
    question_id          INTEGER      NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_language    VARCHAR(20)  NOT NULL CHECK (selected_language IN ('python', 'java', 'sql')),
    source_code          TEXT         NOT NULL DEFAULT '',
    code_by_language     JSONB        NOT NULL DEFAULT '{}'::jsonb,
    status               VARCHAR(25)  NOT NULL DEFAULT 'not_visited'
                         CHECK (status IN ('not_visited', 'visited', 'answered', 'marked_for_review')),
    is_marked_for_review BOOLEAN      NOT NULL DEFAULT FALSE,
    visited_at           TIMESTAMPTZ,
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (session_id, question_id)
);

-- 9. submissions: Every run/submit/final code or SQL evaluation record
CREATE TABLE IF NOT EXISTS submissions (
    id                 SERIAL PRIMARY KEY,
    session_id         INTEGER      NOT NULL REFERENCES assessment_sessions(id) ON DELETE CASCADE,
    question_id        INTEGER      NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    candidate_id       INTEGER      NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    submission_type    VARCHAR(20)  NOT NULL CHECK (submission_type IN ('run', 'submit', 'final')),
    language           VARCHAR(20)  NOT NULL CHECK (language IN ('python', 'java', 'sql')),
    source_code        TEXT         NOT NULL,
    status             VARCHAR(30)  NOT NULL
                       CHECK (status IN ('pending', 'passed', 'partial', 'failed', 'compile_error', 'runtime_error', 'timeout', 'sql_error', 'error')),
    marks_awarded      NUMERIC(8,2) NOT NULL DEFAULT 0,
    correctness_marks  NUMERIC(8,2) NOT NULL DEFAULT 0,
    efficiency_marks   NUMERIC(8,2) NOT NULL DEFAULT 0,
    speed_marks        NUMERIC(8,2) NOT NULL DEFAULT 0,
    max_marks          NUMERIC(8,2) NOT NULL DEFAULT 0,
    passed_test_cases  INTEGER      NOT NULL DEFAULT 0,
    total_test_cases   INTEGER      NOT NULL DEFAULT 0,
    execution_time_ms  INTEGER      NOT NULL DEFAULT 0,
    error_message      TEXT,
    submitted_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 10. code_execution_results: Per-test-case execution trace for programming submissions
CREATE TABLE IF NOT EXISTS code_execution_results (
    id                SERIAL PRIMARY KEY,
    submission_id     INTEGER      NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
    test_case_id      INTEGER      REFERENCES question_test_cases(id) ON DELETE SET NULL,
    is_hidden         BOOLEAN      NOT NULL DEFAULT FALSE,
    input_data        TEXT,
    expected_output   TEXT,
    actual_output     TEXT,
    passed            BOOLEAN      NOT NULL DEFAULT FALSE,
    execution_time_ms INTEGER      NOT NULL DEFAULT 0,
    error_message     TEXT,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 11. sql_execution_results: Execution output & correctness check for SQL submissions
CREATE TABLE IF NOT EXISTS sql_execution_results (
    id                SERIAL PRIMARY KEY,
    submission_id     INTEGER      NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
    executed_query    TEXT         NOT NULL,
    column_names_json JSONB        NOT NULL DEFAULT '[]'::jsonb,
    rows_json         JSONB        NOT NULL DEFAULT '[]'::jsonb,
    row_count         INTEGER      NOT NULL DEFAULT 0,
    expected_match    BOOLEAN      NOT NULL DEFAULT FALSE,
    execution_status  VARCHAR(30)  NOT NULL,
    execution_time_ms INTEGER      NOT NULL DEFAULT 0,
    error_message     TEXT,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 12. violation_logs: Full-screen exits, tab switches, blur events & timer warnings
CREATE TABLE IF NOT EXISTS violation_logs (
    id              SERIAL PRIMARY KEY,
    session_id      INTEGER      NOT NULL REFERENCES assessment_sessions(id) ON DELETE CASCADE,
    candidate_id    INTEGER      NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    violation_type  VARCHAR(40)  NOT NULL
                    CHECK (violation_type IN ('fullscreen_exit', 'tab_switch', 'window_blur', 'copy_attempt', 'timer_warning', 'auto_submit')),
    details         TEXT,
    occurred_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 13. assessment_results: Final computed scorecards
CREATE TABLE IF NOT EXISTS assessment_results (
    id                      SERIAL PRIMARY KEY,
    session_id              INTEGER      NOT NULL UNIQUE REFERENCES assessment_sessions(id) ON DELETE CASCADE,
    candidate_id            INTEGER      NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    assessment_id           INTEGER      NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    total_marks_obtained    NUMERIC(8,2) NOT NULL DEFAULT 0,
    total_max_marks         NUMERIC(8,2) NOT NULL DEFAULT 200,
    percentage              NUMERIC(5,2) NOT NULL DEFAULT 0,
    passed                  BOOLEAN      NOT NULL DEFAULT FALSE,
    section_a_marks         NUMERIC(8,2) NOT NULL DEFAULT 0,
    section_a_max           NUMERIC(8,2) NOT NULL DEFAULT 100,
    section_b_marks         NUMERIC(8,2) NOT NULL DEFAULT 0,
    section_b_max           NUMERIC(8,2) NOT NULL DEFAULT 100,
    question_breakdown_json JSONB        NOT NULL DEFAULT '[]'::jsonb,
    elapsed_seconds         INTEGER      NOT NULL DEFAULT 0,
    completion_status       VARCHAR(30)  NOT NULL DEFAULT 'completed',
    evaluated_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_candidates_code ON candidates(candidate_code);
CREATE INDEX IF NOT EXISTS idx_test_cases_question ON question_test_cases(question_id, order_index);
CREATE INDEX IF NOT EXISTS idx_sessions_candidate ON assessment_sessions(candidate_id);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON assessment_sessions(status);
CREATE INDEX IF NOT EXISTS idx_answers_session ON candidate_answers(session_id);
CREATE INDEX IF NOT EXISTS idx_submissions_session_q ON submissions(session_id, question_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_code_exec_submission ON code_execution_results(submission_id);
CREATE INDEX IF NOT EXISTS idx_sql_exec_submission ON sql_execution_results(submission_id);
CREATE INDEX IF NOT EXISTS idx_violations_session ON violation_logs(session_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_results_assessment ON assessment_results(assessment_id);
