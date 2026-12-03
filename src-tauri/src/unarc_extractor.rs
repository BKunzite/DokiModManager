use std::fs::{create_dir_all, File};
use std::path::PathBuf;
use std::sync::LazyLock;
use unarc_rs::ArchiveOptions;
use unarc_rs::unified::ArchiveFormat;

static ARCHIVE_OPTIONS: LazyLock<ArchiveOptions> = LazyLock::new(||
    ArchiveOptions::new()
    .with_max_entry_size(Some(4 * 1024 * 1024 * 1024)) // 4 GiB per entry
    .with_max_total_size(Some(16 * 1024 * 1024 * 1024)) // 16 GiB total output
);

pub fn is_archive_game_folder(
    path: &PathBuf,
    tld: &str,
) -> Result<bool, Box<dyn std::error::Error>> {
    let mut archive = ArchiveFormat::open_path(path)?;
    let mut is_game = false;

    while let Some(entry) = archive.next_entry()? {
        let mut name = strip_slash_prefix(entry.name());

        if name.starts_with(tld) {
            name = strip_slash_prefix(name.replacen(tld, "", 1).as_str());
        }

        if is_game_folder(&name) && !name.contains(std::path::MAIN_SEPARATOR) {
            is_game = true;
            break;
        }
    }

    Ok(is_game)
}

pub fn does_archive_contain_libs(
    path: &PathBuf,
) -> Result<bool, Box<dyn std::error::Error>> {
    let mut archive = ArchiveFormat::open_path(path)?;
    let mut is_game = false;

    while let Some(entry) = archive.next_entry()? {
        let name = strip_slash_prefix(entry.name());

        if name.contains("lib/python") || name.contains("lib/linux") || name.contains("lib/windows") ||
            name.contains("lib\\python") || name.contains("lib\\linux") || name.contains("lib\\windows") {
            is_game = true;
            break;
        }
    }

    Ok(is_game)
}

pub fn is_archive_nested(
    path: &PathBuf,
    tld: &str,
) -> Result<Option<String>, Box<dyn std::error::Error>> {
    if path.file_name().expect("Failed to get file name.").to_str().unwrap().ends_with("rpa") {
        return Ok(None);
    }

    let mut archive = ArchiveFormat::open_path(path)?;
    let mut is_compressed = None;

    while let Some(entry) = archive.next_entry()? {
        let mut name = strip_slash_prefix(entry.name());

        if name.starts_with(tld) && !tld.is_empty() {
            name = strip_slash_prefix(name.replacen(tld, "", 1).as_str());
        }

        if is_file_compressed(&name.trim()) {
            is_compressed = Some(name);
        } else if !is_credit(&name.trim()) {
            is_compressed = None;
            break;
        }
    }

    Ok(is_compressed)
}


fn parent_dir(name: &str) -> Option<String> {
    let trimmed = name.trim_end_matches(['/', '\\']);
    let idx = trimmed.rfind(['/', '\\'])?;
    let head = trimmed[..idx].trim_end_matches(['/', '\\']);
    let head = head.strip_prefix("./").unwrap_or(head);
    let head = head.replace('\\', "/");
    (head != "." && !head.is_empty()).then_some(head)
}

fn common_prefix(a: &str, b: &str) -> String {
    let mut out = String::new();
    for (x, y) in a.split('/').zip(b.split('/')) {
        if x != y {
            break;
        }
        if !out.is_empty() {
            out.push('/');
        }
        out.push_str(x);
    }
    out
}

pub fn detect_nest(archive_file: &PathBuf) -> Result<Option<String>, Box<dyn std::error::Error>> {
    let archive_name = archive_file
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .trim()
        .to_string();

    let mut archive = ArchiveFormat::open_path(archive_file)?;
    let mut nest: Option<String> = None;

    while let Some(entry) = archive.next_entry()? {
        if !entry.is_directory() {
            let name = entry.name();
            match parent_dir(name) {
                None => {
                    if !is_credit(name) && name.trim() != archive_name {
                        return Ok(None);
                    }
                }
                Some(dir) => {
                    nest = Some(match nest.take() {
                        None => dir,
                        Some(cur) => common_prefix(&cur, &dir),
                    });
                    if nest.as_deref() == Some("") {
                        return Ok(None);
                    }
                }
            }
        }
        archive.skip(&entry)?;
    }

    Ok(nest)
}

fn is_credit(name: &str) -> bool {
    let lower = name.trim().to_lowercase();
    lower.contains("credit") || lower.contains("read") || lower.ends_with(".pdf") || lower.ends_with(".html") || lower.ends_with(".txt")
}

pub fn extract_archive(
    path: &PathBuf,
    target_dir: &PathBuf,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut archive = ArchiveFormat::open_path(path)?;
    let mut simple_logger = crate::simple_logger::SimpleLogger::new(format!(
        "Extract {}",
        target_dir.to_str().unwrap()
    ));

    while let Some(entry) = archive.next_entry()? {
        let name = strip_slash_prefix(entry.name());
        let path = target_dir.join(name);

        if entry.is_directory() {
            create_dir_all(&path).unwrap_or_else(|_| {
                println!("Failed to create directories!");
            });
            archive.skip(&entry)?;
            continue;
        } else {
            create_parent(&path).unwrap_or_else( |_| {
                println!("Failed to create parent!");
            });
        }

        let mut output = File::create(&path)?;
        simple_logger.log(format!(
            "Extract {} as {}",
            entry.file_name(),
            path.to_str().expect("Invalid Path")
        ));
        archive.read_to_with_options(&entry, &mut output, &*ARCHIVE_OPTIONS)?;
    }

    simple_logger.finish();
    Ok(())
}

pub fn extract_archive_without_tld(
    path: &PathBuf,
    target_dir: &PathBuf,
    tld_s: &str,
) -> Result<(), Box<dyn std::error::Error>> {
    let binding = strip_slash_prefix(tld_s);
    let tld = binding.as_str();
    let mut archive = ArchiveFormat::open_path(path)?;
    let mut simple_logger =
        crate::simple_logger::SimpleLogger::new(format!("Extract (w/o TLD) TLD = {}", tld));

    while let Some(entry) = archive.next_entry()? {
        let mut name = strip_slash_prefix(entry.name());

        if name.starts_with(tld) {
            name = strip_slash_prefix(name.replacen(tld, "", 1).as_str());
        }

        let path = target_dir.join(name);
        if entry.is_directory() || path.is_dir() {
            create_dir_all(&path).unwrap_or_else(|_| {
                println!("Failed to create directories!");
            });
            archive.skip(&entry)?;
            continue;
        } else {
            create_parent(&path).unwrap_or_else( |_| {
                println!("Failed to create parent!");
            });
        }

        let mut output = File::create(&path)?;
        simple_logger.log(format!(
            "Extract {} as {}",
            entry.file_name(),
            path.to_str().expect("Invalid Path")
        ));
        archive.read_to_with_options(&entry, &mut output, &*ARCHIVE_OPTIONS)?;
    }

    simple_logger.finish();
    Ok(())
}

fn create_parent(path: &PathBuf) -> Result<(), Box<dyn std::error::Error>> {
    let parent = path.parent().expect("Invalid Path");
    create_dir_all(parent)?;
    Ok(())
}

fn strip_slash_prefix(name: &str) -> String {
    strip_backslash_prefix(name.strip_prefix("/").unwrap_or(name))
        .trim()
        .to_string()
}

fn strip_backslash_prefix(name: &str) -> String {
    if cfg!(target_os = "windows") {
        path_fix_windows(name.strip_prefix("\\").unwrap_or(name).to_string())
    } else {
        path_fix_linux(name.strip_prefix("\\").unwrap_or(name).to_string())
    }
}

fn path_fix_windows(path: String) -> String {
    path.replace("/", &*std::path::MAIN_SEPARATOR.to_string())
}

fn path_fix_linux(path: String) -> String {
    path.replace("\\", &*std::path::MAIN_SEPARATOR.to_string())
}

pub fn is_game_folder(name: &str) -> bool {
    name.ends_with(".rpyc")
        || name.ends_with(".rpa")
        || name.starts_with("mod_assets")
        || name.ends_with(".rpy")
}

pub fn is_file_compressed(name: &str) -> bool {
    name.ends_with(".zip")
        || name.ends_with(".rar")
}
