FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY archimate-font ./archimate-font
RUN npm ci --omit=dev

COPY --chown=node:node . .

RUN mkdir -p /data/archimate-cache \
  && chown -R node:node /data/archimate-cache /app/node_modules

ENV ARCHI_HOST=0.0.0.0 \
    ARCHI_PORT=4173 \
    ARCHI_WORKSPACE_ROOT=/app \
    ARCHI_MODEL_ROOT=/app/examples-archi-files \
    ARCHI_CACHE_DIR=/data/archimate-cache

USER node

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4173/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "start"]
