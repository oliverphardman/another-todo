FROM node:24-slim AS build
RUN npm install --global pnpm@11
WORKDIR /repo
COPY apps/core/package.json apps/core/pnpm-lock.yaml apps/core/pnpm-workspace.yaml apps/core/
COPY apps/client/package.json apps/client/pnpm-lock.yaml apps/client/pnpm-workspace.yaml apps/client/
COPY apps/client/patches apps/client/patches
RUN pnpm --dir apps/client install --frozen-lockfile
COPY apps/web/package.json apps/web/pnpm-lock.yaml apps/web/pnpm-workspace.yaml apps/web/
RUN pnpm --dir apps/web install --frozen-lockfile
COPY apps/core apps/core
COPY apps/client apps/client
COPY apps/web apps/web
RUN pnpm --dir apps/client run build
RUN pnpm --dir apps/web run build

FROM node:24-slim
WORKDIR /app
COPY --from=build /repo/apps/web/dist/web.mjs ./web.mjs
COPY --from=build /repo/apps/client/dist ./web
ENV NODE_ENV=production \
    PORT=8080 \
    WEB_DIR=/app/web
EXPOSE 8080
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/runtime-config.js').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "web.mjs"]
