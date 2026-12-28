FROM node:24-bookworm-slim AS assets
WORKDIR /src
COPY web/package*.json ./
RUN npm ci --no-fund --no-audit
COPY web/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 STORE_DB=/state/find.sqlite OCR_LANG=chi_sim+eng
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-chi-sim ca-certificates \
    && rm -rf /var/lib/apt/lists/* && useradd -m -u 10001 findstore \
    && install -d -o findstore /state
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server/ server/
COPY data/ data/
COPY --from=assets /src/dist web/dist
USER findstore
EXPOSE 8000
HEALTHCHECK --start-period=25s --timeout=6s CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/config',timeout=5)"
CMD ["python","-m","uvicorn","server.main:api","--host","0.0.0.0","--port","8000","--no-access-log"]
