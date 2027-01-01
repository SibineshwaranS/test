-- =============================================================================
-- Professional Technical Assessment Portal - SQL Sandbox Datasets (Standalone)
-- Note: Runtime seeding (with bcrypt password hashes, test cases, and sample
--       candidates) is performed idempotently by backend/database/seed.js.
-- =============================================================================

-- Isolated SQL Sandbox Schema for Question 4 (Hard, 40 Marks)
CREATE SCHEMA IF NOT EXISTS assessment_sql_q4;

DROP TABLE IF EXISTS assessment_sql_q4.employees;
DROP TABLE IF EXISTS assessment_sql_q4.departments;

CREATE TABLE assessment_sql_q4.departments (
    department_id   INTEGER PRIMARY KEY,
    department_name VARCHAR(100) NOT NULL,
    location        VARCHAR(100) NOT NULL
);

CREATE TABLE assessment_sql_q4.employees (
    employee_id   INTEGER PRIMARY KEY,
    employee_name VARCHAR(100) NOT NULL,
    department_id INTEGER NOT NULL REFERENCES assessment_sql_q4.departments(department_id),
    salary        NUMERIC(10,2) NOT NULL,
    hire_date     DATE NOT NULL,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO assessment_sql_q4.departments (department_id, department_name, location) VALUES
(1, 'Engineering', 'Bengaluru'),
(2, 'Finance',     'Mumbai'),
(3, 'Analytics',   'Hyderabad'),
(4, 'Legal',       'Chennai');

INSERT INTO assessment_sql_q4.employees (employee_id, employee_name, department_id, salary, hire_date, is_active) VALUES
(101, 'Aarav Mehta',    1, 140000.00, '2021-03-15', TRUE),
(102, 'Priya Nair',     1, 115000.00, '2022-06-01', TRUE),
(103, 'Rohan Verma',    1, 105000.00, '2022-11-10', TRUE),
(104, 'Sneha Iyer',     1,  80000.00, '2024-01-20', TRUE),
(105, 'Vikram Rao',     1, 160000.00, '2019-08-05', FALSE),
(201, 'Karthik Das',    2, 120000.00, '2020-04-12', TRUE),
(202, 'Ananya Sen',     2,  95000.00, '2023-02-14', TRUE),
(203, 'Dev Patel',      2,  85000.00, '2024-05-01', TRUE),
(301, 'Divya Menon',    3, 130000.00, '2021-07-19', TRUE),
(302, 'Siddharth Roy',  3, 130000.00, '2022-01-08', TRUE),
(303, 'Neha Kulkarni',  3, 100000.00, '2023-09-22', TRUE),
(304, 'Amit Joshi',     3,  80000.00, '2024-03-11', TRUE),
(401, 'Meera Kapoor',   4, 150000.00, '2020-10-01', TRUE);

-- Isolated SQL Sandbox Schema for Question 5 (Advanced, 60 Marks)
CREATE SCHEMA IF NOT EXISTS assessment_sql_q5;

DROP TABLE IF EXISTS assessment_sql_q5.order_items;
DROP TABLE IF EXISTS assessment_sql_q5.orders;
DROP TABLE IF EXISTS assessment_sql_q5.products;
DROP TABLE IF EXISTS assessment_sql_q5.customers;

CREATE TABLE assessment_sql_q5.customers (
    customer_id   INTEGER PRIMARY KEY,
    customer_name VARCHAR(100) NOT NULL,
    region        VARCHAR(50) NOT NULL,
    signup_date   DATE NOT NULL
);

CREATE TABLE assessment_sql_q5.products (
    product_id   INTEGER PRIMARY KEY,
    product_name VARCHAR(100) NOT NULL,
    category     VARCHAR(50) NOT NULL,
    unit_price   NUMERIC(10,2) NOT NULL
);

CREATE TABLE assessment_sql_q5.orders (
    order_id    INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES assessment_sql_q5.customers(customer_id),
    order_date  DATE NOT NULL,
    status      VARCHAR(20) NOT NULL
);

CREATE TABLE assessment_sql_q5.order_items (
    item_id      INTEGER PRIMARY KEY,
    order_id     INTEGER NOT NULL REFERENCES assessment_sql_q5.orders(order_id),
    product_id   INTEGER NOT NULL REFERENCES assessment_sql_q5.products(product_id),
    quantity     INTEGER NOT NULL,
    discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0
);

INSERT INTO assessment_sql_q5.customers (customer_id, customer_name, region, signup_date) VALUES
(1, 'Arjun Sharma',  'North', '2024-01-10'),
(2, 'Kavya Reddy',   'South', '2024-02-14'),
(3, 'Manish Gupta',  'North', '2024-03-05'),
(4, 'Ishita Bose',   'South', '2024-04-20'),
(5, 'Rahul Khanna',  'West',  '2024-05-12'),
(6, 'Pooja Deshmukh','West',  '2024-06-01');

INSERT INTO assessment_sql_q5.products (product_id, product_name, category, unit_price) VALUES
(10, 'Cloud Server License', 'Software', 1000.00),
(11, 'Analytics Add-on',     'Software',  500.00),
(12, 'Hardware Security Key','Hardware',  200.00),
(13, 'Priority Support Pack','Services',  400.00);

INSERT INTO assessment_sql_q5.orders (order_id, customer_id, order_date, status) VALUES
(501, 1, '2025-01-12', 'COMPLETED'),
(502, 1, '2025-02-18', 'COMPLETED'),
(503, 1, '2025-03-05', 'CANCELLED'),
(504, 1, '2025-03-21', 'COMPLETED'),
(505, 2, '2025-01-25', 'COMPLETED'),
(506, 2, '2025-02-10', 'COMPLETED'),
(507, 3, '2025-01-08', 'COMPLETED'),
(508, 3, '2025-03-14', 'COMPLETED'),
(509, 4, '2025-02-02', 'COMPLETED'),
(510, 4, '2025-02-28', 'CANCELLED'),
(511, 5, '2025-01-15', 'COMPLETED'),
(512, 5, '2025-02-16', 'COMPLETED'),
(513, 6, '2025-01-20', 'COMPLETED'),
(514, 6, '2025-03-09', 'COMPLETED');

INSERT INTO assessment_sql_q5.order_items (item_id, order_id, product_id, quantity, discount_pct) VALUES
(1,  501, 10, 1, 10.00),
(2,  501, 12, 2,  0.00),
(3,  502, 11, 2,  0.00),
(4,  503, 10, 3,  0.00),
(5,  504, 10, 1,  0.00),
(6,  504, 13, 1, 25.00),
(7,  505, 10, 2,  5.00),
(8,  506, 11, 3, 10.00),
(9,  507, 13, 2,  0.00),
(10, 508, 12, 5, 10.00),
(11, 509, 10, 1,  0.00),
(12, 510, 10, 2,  0.00),
(13, 511, 11, 1,  0.00),
(14, 511, 12, 1,  0.00),
(15, 512, 10, 1, 20.00),
(16, 513, 10, 1,  0.00),
(17, 513, 11, 2,  0.00),
(18, 514, 13, 3,  0.00);
