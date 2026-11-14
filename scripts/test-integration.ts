const url = new URL(process.env.DATABASE_URL!);
url.searchParams.set("schema", "integration_test");
const env = { ...process.env, DATABASE_URL: url.toString() };
for (const command of [
  [
    "bunx",
    "--bun",
    "prisma",
    "migrate",
    "deploy",
    "--schema",
    "apps/api/prisma/schema.prisma",
  ],
  ["bun", "test", "apps/api/tests"],
]) {
  const child = Bun.spawn(command, {
    env,
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await child.exited;
  if (code) process.exit(code);
}
