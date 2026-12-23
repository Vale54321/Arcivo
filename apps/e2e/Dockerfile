# Keep this version equal to @playwright/test in package.json. The browsers in
# the image only work with the matching Playwright version.
FROM mcr.microsoft.com/playwright:v1.66.1-noble

WORKDIR /e2e
COPY apps/e2e/package.json apps/e2e/package-lock.json ./
RUN npm ci --omit=dev
COPY apps/e2e/playwright.config.ts ./
COPY apps/e2e/fixtures ./fixtures
COPY apps/e2e/tests ./tests

ENTRYPOINT ["npx", "playwright", "test"]
