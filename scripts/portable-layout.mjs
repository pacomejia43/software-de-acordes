import path from "node:path";
export function portableLayout(root, platform, arch, variant = "") {
  if (variant)
    throw new Error(
      "Las variantes de release están deshabilitadas; usa la ruta única de cada plataforma.",
    );
  const output = path.join(root, "release", `${platform}-${arch}`);
  const resources =
    platform === "darwin"
      ? path.join(output, "Mis Acordes.app", "Contents", "Resources")
      : output;
  const executable =
    platform === "darwin"
      ? path.join(output, "Mis Acordes.app", "Contents", "MacOS", "mis-acordes")
      : path.join(
          output,
          platform === "win32" ? "Mis Acordes.exe" : "mis-acordes",
        );
  return {
    output,
    executable,
    resources,
    archive:
      platform === "win32"
        ? null
        : path.join(root, "release", `mis-acordes-${platform}-${arch}.tar.gz`),
  };
}
