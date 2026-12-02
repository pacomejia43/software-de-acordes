use anyhow::{Context, Result};
use mis_acordes_core::service::Service;
use std::path::PathBuf;

fn main() {
    if let Err(error) = run() {
        eprintln!("{error:#}");
        std::process::exit(1);
    }
}
fn run() -> Result<()> {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let mut data = std::env::var_os("MIS_ACORDES_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(".local/data"));
    let mut runtime = std::env::var_os("MIS_ACORDES_RUNTIME_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(".local/runtime"));
    while args
        .first()
        .is_some_and(|s| s == "--data-dir" || s == "--runtime")
    {
        let flag = args.remove(0);
        anyhow::ensure!(!args.is_empty(), "Falta el valor de {flag}");
        let value = PathBuf::from(args.remove(0));
        if flag == "--data-dir" {
            data = value
        } else {
            runtime = value
        }
    }
    let command = args.first().map(String::as_str).unwrap_or("doctor");
    let service = Service::new(&std::path::absolute(data)?, &std::path::absolute(runtime)?)?;
    let argument = |n: usize| args.get(n).context("Falta un argumento del comando.");
    let output=match command{
        "doctor"=>serde_json::to_value(service.diagnostics()?)?,
        "list"=>serde_json::to_value(service.store.list_songs()?)?,
        "show"=>serde_json::to_value(service.store.load_song(argument(1)?)?)?,
        "import"|"analyze-file"=>{
            let song=service.import_file(&PathBuf::from(argument(1)?))?;
            if command=="analyze-file"{let job=service.begin_job(&song.id)?;serde_json::to_value(service.run_job(&job.job_id,!args.iter().any(|a|a=="--no-lyrics"),&print_progress)?)?}else{serde_json::to_value(song)?}
        },
        "youtube"=>{let mut settings=service.store.settings()?;settings.offline=false;service.store.save_settings(&settings)?;let song=service.import_youtube(argument(1)?)?;let job=service.begin_job(&song.id)?;serde_json::to_value(service.run_job(&job.job_id,!args.iter().any(|a|a=="--no-lyrics"),&print_progress)?)?},
        "analyze"=>{let job=service.begin_job(argument(1)?)?;serde_json::to_value(service.run_job(&job.job_id,!args.iter().any(|a|a=="--no-lyrics"),&print_progress)?)?},
        "settings"=>{
            let mut settings=service.store.settings()?;
            let mut i=1;while i<args.len(){let value=args.get(i+1).context("Falta el valor del ajuste.")?;match args[i].as_str(){"--model"=>settings.model_path=value.into(),"--language"=>settings.language=value.into(),"--threads"=>settings.threads=value.parse()?,"--separate"=>settings.separate_sources=value.parse()?,"--separator"=>settings.separator_path=value.into(),_=>anyhow::bail!("Ajuste desconocido: {}",args[i])};i+=2;}
            service.store.save_settings(&settings)?;serde_json::to_value(settings)?
        },
        "export"=>{service.store.export(argument(1)?,argument(2)?,&PathBuf::from(argument(3)?))?;serde_json::json!({"exported":argument(3)?})},
        _=>anyhow::bail!("Comandos: doctor, list, import ARCHIVO, analyze-file ARCHIVO [--no-lyrics], youtube URL, analyze ID, show ID, export ID json|txt DESTINO, settings --model RUTA --language es|auto"),
    };
    println!("{}", serde_json::to_string_pretty(&output)?);
    Ok(())
}
fn print_progress(progress: mis_acordes_core::model::Progress) {
    eprintln!(
        "{} {:3.0}% {}",
        progress.stage,
        progress.fraction * 100.0,
        progress.message
    );
}
