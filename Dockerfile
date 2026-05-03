FROM node:24-alpine AS workspace

WORKDIR /workspace

RUN corepack enable pnpm

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps ./apps
COPY packages ./packages
COPY tsconfig.base.json eslint.config.js .prettierrc .prettierignore ./

RUN pnpm install --frozen-lockfile

CMD ["pnpm", "typecheck"]
