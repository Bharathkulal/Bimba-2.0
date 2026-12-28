# ============================================================
# Bimba AI 2.0 — Frontend Production Dockerfile (Multi-Stage)
# Stage 1: Build React 19 + Vite + Tailwind CSS v4 bundle
# Stage 2: Serve static assets & reverse-proxy /api via Nginx
# ============================================================

# ── Stage 1: Build ──────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

# Install dependencies with deterministic lockfile
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Copy only frontend source files required for Vite build
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src

# Build-time Vite configuration
# Empty VITE_API_URL routes API calls through Nginx (/api -> http://backend:8000/api).
# Test credentials remain disabled in production builds.
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_ENABLE_TEST_CREDENTIALS=false

RUN npm run build

# ── Stage 2: Production Nginx Runtime ───────────────────────
FROM nginx:alpine AS runtime

# Apply latest Alpine security patches
RUN apk upgrade --no-cache

# Remove default Nginx server config
RUN rm -f /etc/nginx/conf.d/default.conf

# Install Bimba AI SPA + reverse-proxy config
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# Copy compiled static production bundle from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/nginx-health || exit 1

CMD ["nginx", "-g", "daemon off;"]
