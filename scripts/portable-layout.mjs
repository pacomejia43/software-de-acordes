import path from "node:path";
export function portableLayout(root, platform, arch, variant = "") {
  if (variant && !/^[a-z0-9-]+$/.test(variant))
    throw new Error("Invalid package variant");
  const suffix = variant ? `-${variant}` : "";
  const output = path.join(root, "release", `${platform}-${arch}${suffix}`);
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
        : path.join(
            root,
            "release",
            `mis-acordes-${platform}-${arch}${suffix}.tar.gz`,
          ),
  };
}
