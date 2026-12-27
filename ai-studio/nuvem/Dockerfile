# NextMenu AI Studio: painel, agenda, artes, vídeo e legendas numa imagem só.
# Construir a partir da raiz do repositório: docker compose -f ai-studio/nuvem/compose.yml build
ARG BASE=ubuntu:24.04
FROM ${BASE}
COPY --from=node:22-bookworm-slim /usr/local /usr/local
ENV DEBIAN_FRONTEND=noninteractive PLAYWRIGHT_BROWSERS_PATH=/opt/navegadores PYTHONUNBUFFERED=1 TZ=America/Araguaina
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates git tini procps tzdata fonts-inter && rm -rf /var/lib/apt/lists/* && useradd -m node
RUN npm install -g @anthropic-ai/claude-code@2.1.358 playwright@1.63.0 && playwright install --with-deps --only-shell chromium \
 && ln -s "$(find /opt/navegadores -name chrome-headless-shell -type f | head -1)" /usr/local/bin/chrome-headless-shell
WORKDIR /studio
COPY video-studio/package.json video-studio/package-lock.json video-studio/
RUN cd video-studio && npm ci --no-audit --no-fund && npm cache clean --force
COPY video-studio/audio/requirements.lock video-studio/audio/
RUN cd video-studio/audio && python3 -m venv .venv && .venv/bin/pip install -q --no-cache-dir --require-hashes -r requirements.lock
COPY video-studio video-studio
RUN cd video-studio && audio/.venv/bin/python -I -c "import sys; sys.path.insert(0, 'audio'); import modelos; modelos.whisper()"
COPY ai-studio ai-studio
COPY src/lib src/lib
COPY public/brand public/brand
RUN mkdir -p /dados && chown -R node:node /dados /studio/video-studio/briefings /studio/video-studio/producoes /studio/video-studio/audio /studio/video-studio/public /studio/video-studio/out /studio/video-studio/node_modules/.cache 2>/dev/null; mkdir -p /studio/video-studio/producoes /studio/video-studio/out && chown node:node /dados /studio/video-studio /studio/video-studio/producoes /studio/video-studio/out
USER node
ENV STUDIO_DADOS=/dados REMOTION_BROWSER=/usr/local/bin/chrome-headless-shell NODE_PATH=/usr/local/lib/node_modules
WORKDIR /studio/ai-studio
VOLUME /dados
EXPOSE 8765
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python3 -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8765/api/saude', timeout=4)"
ENTRYPOINT ["tini", "--"]
CMD ["python3", "studio.py", "--no-browser", "--host", "0.0.0.0"]
