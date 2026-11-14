ARG BUN_IMAGE=oven/bun:1.4.4
ARG NGINX_IMAGE=nginx:alpine
FROM ${BUN_IMAGE:-oven/bun:1.4.4} AS base
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
COPY packages/domain/package.json packages/domain/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN bun install --frozen-lockfile
COPY packages packages
COPY apps apps
RUN bun run db:generate

FROM base AS api
ENV HOST=0.0.0.0 PORT=4100
EXPOSE 4100
CMD ["sh", "-c", "bun run db:migrate && bun run db:seed && bun run apps/api/src/index.ts"]

FROM base AS web-build
RUN bun run build

FROM ${NGINX_IMAGE:-nginx:alpine} AS web
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
