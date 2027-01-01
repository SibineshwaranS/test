# Single-service production Dockerfile for Render / Railway / Fly.io
# Includes Node.js 22, Python 3, and OpenJDK (javac + java)
FROM node:22-bookworm-slim

# Install Python 3 and Java JDK (needed by the code execution sandbox)
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 \
      default-jdk-headless \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy schema & seed assets
COPY database/ ./database/

# Build React frontend into /app/frontend/dist (needs devDependencies like vite & tailwindcss)
COPY frontend/package*.json ./frontend/
RUN npm --prefix frontend ci --include=dev --no-audit --no-fund
COPY frontend/ ./frontend/
RUN npm --prefix frontend run build

# Install backend production dependencies
COPY backend/package*.json ./backend/
RUN npm --prefix backend ci --omit=dev --no-audit --no-fund
COPY backend/ ./backend/

ENV NODE_ENV=production \
    PYTHON_BIN=python3 \
    JAVAC_BIN=javac \
    JAVA_BIN=java \
    CODE_EXEC_MODE=process \
    PORT=10000

# Non-root user for safer runtime execution
RUN useradd -m -s /bin/bash appuser && chown -R appuser:appuser /app
USER appuser

WORKDIR /app/backend
EXPOSE 10000

CMD ["node", "server.js"]
