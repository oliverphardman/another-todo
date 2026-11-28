FROM node:24-slim AS build
RUN npm install --global pnpm@11
WORKDIR /repo
COPY apps/core/package.json apps/core/pnpm-lock.yaml apps/core/pnpm-workspace.yaml apps/core/
COPY apps/api/package.json apps/api/pnpm-lock.yaml apps/api/pnpm-workspace.yaml apps/api/
RUN pnpm --dir apps/api install --frozen-lockfile
COPY apps/core apps/core
COPY apps/api apps/api
RUN pnpm --dir apps/api run build

FROM node:24-slim
WORKDIR /app
COPY --from=build /repo/apps/api/dist/server.mjs ./server.mjs
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data
RUN mkdir /data && chown node:node /data
VOLUME /data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/config').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.mjs"]
