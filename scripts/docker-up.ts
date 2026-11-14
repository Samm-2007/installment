// Direct builds also work around Docker Compose/Buildx's Unicode-path bake issue.
const bunImage = process.env.BUN_IMAGE ?? "oven/bun:1.4.4";
const nginxImage = process.env.NGINX_IMAGE ?? "nginx:alpine";
for (const target of ["api", "web"]) {
  const child = Bun.spawn(
    [
      "docker",
      "build",
      "--pull=false",
      "--target",
      target,
      "--build-arg",
      `BUN_IMAGE=${bunImage}`,
      "--build-arg",
      `NGINX_IMAGE=${nginxImage}`,
      "-t",
      `mehran-installments-${target}:latest`,
      ".",
    ],
    { stdout: "inherit", stderr: "inherit" },
  );
  const code = await child.exited;
  if (code) process.exit(code);
}
const compose = Bun.spawn(["docker", "compose", "up", "-d", "--no-build"], {
  stdout: "inherit",
  stderr: "inherit",
});
process.exit(await compose.exited);
