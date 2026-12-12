# Tahap 1: build frontend React
FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

# Tahap 2: backend FastAPI yang sekaligus menyajikan hasil build frontend
FROM python:3.12-slim
# Hemat memori untuk server RAM kecil: batasi arena malloc & thread library numerik
ENV MALLOC_ARENA_MAX=2 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
COPY data/ /app/data/
COPY --from=web /web/dist /app/frontend/dist
EXPOSE 8000
# PORT diisi otomatis oleh platform hosting (mis. Render); default 8000 untuk lokal/Docker
CMD ["sh", "-c", "python -m scripts.seed && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
