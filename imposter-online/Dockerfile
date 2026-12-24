FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json server.mjs game.mjs ./
COPY --chown=node:node data ./data
COPY --chown=node:node public ./public
RUN mkdir -p /app/runtime && chown node:node /app/runtime
USER node
ENV NODE_ENV=production PORT=3000 DATA_DIR=/app/runtime
EXPOSE 3000
CMD ["node", "server.mjs"]
