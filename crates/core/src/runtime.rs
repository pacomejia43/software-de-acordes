use std::path::{Path, PathBuf};
pub fn resolve_runtime(
    executable: &Path,
    resource: impl FnOnce() -> anyhow::Result<PathBuf>,
) -> anyhow::Result<PathBuf> {
    let beside = executable
        .parent()
        .ok_or_else(|| anyhow::anyhow!("No se pudo resolver el directorio del programa."))?
        .join("runtime");
    if beside.is_dir() {
        return Ok(beside);
    }
    Ok(resource()?.join("runtime"))
}
