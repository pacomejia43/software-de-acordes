use anyhow::{Context, Result};
use std::{
    io::{Read, Seek, SeekFrom},
    path::Path,
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};

/// Native arguments only. Output goes to bounded disk logs to avoid pipe deadlocks.
pub fn run_tool(exe: &Path, args: &[String], cwd: &Path, cancel: &AtomicBool) -> Result<String> {
    anyhow::ensure!(!cancel.load(Ordering::Relaxed), "Trabajo cancelado.");
    anyhow::ensure!(
        exe.is_file(),
        "Falta la herramienta local: {}",
        exe.display()
    );
    let stdout = tempfile::tempfile_in(cwd)?;
    let stderr = tempfile::tempfile_in(cwd)?;
    let mut command = Command::new(exe);
    command
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(stdout.try_clone()?)
        .stderr(stderr.try_clone()?);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command
        .spawn()
        .with_context(|| format!("No se pudo ejecutar {}", exe.display()))?;
    let tree = match ProcessTree::attach(&child) {
        Ok(t) => t,
        Err(e) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(e);
        }
    };
    let start = Instant::now();
    let status = loop {
        if cancel.load(Ordering::Relaxed)
            || start.elapsed() > Duration::from_secs(3600)
            || stdout.metadata()?.len() > 32 * 1024 * 1024
            || stderr.metadata()?.len() > 32 * 1024 * 1024
        {
            drop(tree);
            let _ = child.kill();
            let _ = child.wait();
            anyhow::bail!(if cancel.load(Ordering::Relaxed) {
                "Trabajo cancelado."
            } else {
                "La herramienta excedió sus límites de tiempo o de salida."
            });
        }
        if let Some(status) = child.try_wait()? {
            break status;
        }
        std::thread::sleep(Duration::from_millis(35));
    };
    drop(tree);
    let read_tail = |mut file: std::fs::File| -> Result<String> {
        let len = file.metadata()?.len();
        file.seek(SeekFrom::Start(len.saturating_sub(2 * 1024 * 1024)))?;
        let mut out = String::new();
        file.read_to_string(&mut out)?;
        Ok(out)
    };
    let out = read_tail(stdout)?;
    let err = read_tail(stderr)?;
    anyhow::ensure!(
        status.success(),
        "{} terminó con un error: {}",
        exe.file_name().unwrap_or_default().to_string_lossy(),
        err.chars()
            .rev()
            .take(3000)
            .collect::<String>()
            .chars()
            .rev()
            .collect::<String>()
    );
    Ok(out)
}

#[cfg(windows)]
struct ProcessTree(windows_sys::Win32::Foundation::HANDLE);
#[cfg(windows)]
impl ProcessTree {
    fn attach(child: &std::process::Child) -> Result<Self> {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::{Foundation::CloseHandle, System::JobObjects::*};
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            anyhow::ensure!(
                !handle.is_null(),
                "No se pudo crear el grupo del proceso: {}",
                std::io::Error::last_os_error()
            );
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                std::mem::size_of_val(&limits) as u32,
            ) == 0
                || AssignProcessToJobObject(handle, child.as_raw_handle()) == 0
            {
                let error = std::io::Error::last_os_error();
                CloseHandle(handle);
                anyhow::bail!("No se pudo controlar el proceso y sus hijos: {error}");
            }
            Ok(Self(handle))
        }
    }
}
#[cfg(windows)]
impl Drop for ProcessTree {
    fn drop(&mut self) {
        unsafe {
            windows_sys::Win32::Foundation::CloseHandle(self.0);
        }
    }
}
#[cfg(unix)]
struct ProcessTree(i32);
#[cfg(unix)]
impl ProcessTree {
    fn attach(child: &std::process::Child) -> Result<Self> {
        Ok(Self(child.id() as i32))
    }
}
#[cfg(unix)]
impl Drop for ProcessTree {
    fn drop(&mut self) {
        unsafe {
            libc::kill(-self.0, libc::SIGKILL);
        }
    }
}
