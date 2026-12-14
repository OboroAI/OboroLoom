FROM node:22-trixie-slim@sha256:68c76cfad89921b927eae28ba21407475e29d0ce450afcdbe70c1532db042b64 AS web-runtime
WORKDIR /opt/oboro
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/lib/oboro /library /etc/oboro && chown node:node /var/lib/oboro
COPY LICENSE ./
COPY licenses ./licenses
COPY docs ./docs
COPY src ./src
COPY web ./web
COPY examples/demo ./examples/demo
ENV OBORO_WEB_HOST=0.0.0.0 OBORO_WEB_PORT=8787 OBORO_WEB_AUDIO=0 \
    OBORO_WEB_USERS=/etc/oboro/users.json OBORO_STATE_DIR=/var/lib/oboro
EXPOSE 8787
USER node
CMD ["node", "web/server.mjs"]

FROM python:3.12-slim-trixie@sha256:5e2bdb1b0d542d5039cffb8181c65930093949194a65c365dfb1b0fe13a4fa5b AS audio
WORKDIR /opt/oboro
COPY --from=web-runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=web-runtime /opt/oboro/ ./
COPY worker/*.py worker/requirements.txt ./worker/
COPY worker/oboro_worker/*.py ./worker/oboro_worker/
COPY worker/oboro_worker/constants/*.py ./worker/oboro_worker/constants/
COPY worker/oboro_worker/types/*.py ./worker/oboro_worker/types/
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && python -m pip install --no-cache-dir torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu \
    && python -m pip install --no-cache-dir -r worker/requirements.txt \
    && useradd --uid 1000 --create-home oboro \
    && mkdir -p /var/lib/oboro /library /etc/oboro && chown oboro /var/lib/oboro
ENV OBORO_WEB_HOST=0.0.0.0 OBORO_WEB_PORT=8787 OBORO_WEB_AUDIO=1 \
    OBORO_WEB_USERS=/etc/oboro/users.json OBORO_STATE_DIR=/var/lib/oboro \
    OBORO_MODEL_CACHE=/var/lib/oboro/models OBORO_AUDIO_TMP=/var/lib/oboro/audio-tmp OBORO_PYTHON=python
EXPOSE 8787
USER oboro
CMD ["node", "web/server.mjs"]

FROM web-runtime AS web
