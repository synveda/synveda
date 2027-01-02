use super::*;

use std::time::Instant;

use crate::windows_private as fixture;

const DELETE: u32 = 0x0001_0000;

struct Scratch(PathBuf);
impl Scratch {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let path = std::env::temp_dir().join(format!(
            "synveda Windows '文' {:032x}",
            u128::from_be_bytes(nonce)
        ));
        std::fs::create_dir(&path).unwrap();
        fixture::private(&path);
        Self(path)
    }
    fn directory(&self) -> Directory {
        Directory::open(&self.0.join("config/synveda"), true)
            .unwrap_or_else(|error| {
                // Test-owned ancestry only; no credential content is read.
                for path in self.0.ancestors() {
                    eprintln!(
                        "{path:?}: {:?}",
                        open_directory(path, false).and_then(|file| acl(&file))
                    );
                }
                panic!("private fixture directory: {error}");
            })
            .unwrap()
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn windows_private_child_creation_is_exclusive_and_seals_ownership() {
    let scratch = Scratch::new();
    let directory = scratch.directory();
    assert!(directory.create_child("stage").unwrap());
    assert!(
        Directory::open(&directory.path.join("stage"), false)
            .unwrap()
            .is_some()
    );
    assert!(!directory.create_child("stage").unwrap());
    directory.replace("occupied", b"retained").unwrap();
    assert!(!directory.create_child("occupied").unwrap());
    assert_eq!(directory.read("occupied").unwrap().unwrap().1, b"retained");
    assert!(directory.create_child("../outside").is_err());
}

#[test]
fn windows_private_create_read_replace_and_lock_preserve_private_identity() {
    let scratch = Scratch::new();
    let directory = scratch.directory();
    assert!(directory.read("credentials.json").unwrap().is_none());
    directory
        .replace("credentials.json", b"first private value")
        .unwrap();
    let first = directory.read("credentials.json").unwrap().unwrap();
    directory
        .replace("credentials.json", b"second private value")
        .unwrap();
    let second = directory.read("credentials.json").unwrap().unwrap();
    assert_ne!(first.0, second.0);
    assert_eq!(second.1, b"second private value");
    let descriptor = acl(&options(false, false)
        .open(directory.path.join("credentials.json"))
        .unwrap())
    .unwrap();
    assert!(descriptor.starts_with(&format!("O:{}D:", user_sid().unwrap())));
    let lock = directory.lock_file().unwrap();
    lock.try_lock().unwrap();
    assert!(matches!(
        directory.lock_file().unwrap().try_lock(),
        Err(std::fs::TryLockError::WouldBlock)
    ));
    drop(lock);
    directory.lock_file().unwrap().try_lock().unwrap();
    assert_eq!(std::fs::read_dir(&directory.path).unwrap().count(), 2);
    // .NET independently checks the real OS ACL, not the SDDL admission parser.
    fixture::powershell(
        &directory.path.join("credentials.json"),
        None,
        r#"
$acl = Get-Acl -LiteralPath $env:SYNVEDA_TEST_ACL_PATH
if (-not $acl.AreAccessRulesProtected) { throw 'unprotected credential ACL' }
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
if ($acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid) { throw 'wrong owner' }
foreach ($rule in $acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])) {
  if ($rule.IdentityReference.Value -notin @($sid, 'S-1-5-18', 'S-1-5-32-544') -or $rule.IsInherited) { throw 'unexpected credential access' }
}
"#,
    );
}

#[test]
fn windows_private_rename_failure_preserves_original_and_cleans_only_its_temporary() {
    let scratch = Scratch::new();
    let directory = scratch.directory();
    directory
        .replace("credentials.json", b"keep original")
        .unwrap();
    let path = directory.path.join("credentials.json");
    let reader = options(false, false).open(&path).unwrap();
    assert!(
        directory
            .replace("credentials.json", b"replacement must fail")
            .is_err()
    );
    assert_eq!(std::fs::read(&path).unwrap(), b"keep original");
    assert_eq!(std::fs::read_dir(&directory.path).unwrap().count(), 1);
    drop(reader);
    // A short-lived reader must not lose a rotated token by preventing commit.
    let reader = options(false, false).open(&path).unwrap();
    let release = std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(100));
        drop(reader);
    });
    directory
        .replace("credentials.json", b"retry succeeds")
        .unwrap();
    release.join().unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), b"retry succeeds");
    assert!(std::fs::rename(&directory.path, scratch.0.join("moved")).is_err());
}

#[test]
fn windows_private_read_waits_for_a_replacement_handle_to_close() {
    let scratch = Scratch::new();
    let directory = scratch.directory();
    directory.replace("credentials.json", b"rotated").unwrap();
    let path = directory.path.join("credentials.json");
    // A rename holds its source open with DELETE access, and that handle
    // outlives the moment the file takes its new name.
    let mut replacement = Some(OpenOptions::new().access_mode(DELETE).open(&path).unwrap());
    let started = Instant::now();
    assert_eq!(
        directory
            .read("credentials.json")
            .unwrap_err()
            .raw_os_error(),
        Some(32)
    );
    let waited = started.elapsed();
    assert!(
        waited >= Duration::from_millis(250),
        "the read gave up after {waited:?}, before using its retries"
    );
    let (_, bytes) = retry_while_busy(|| {
        let attempt = directory.read_once("credentials.json");
        if attempt.is_err() {
            drop(replacement.take());
        }
        attempt
    })
    .unwrap()
    .unwrap();
    assert_eq!(bytes, b"rotated");
}

#[test]
fn windows_private_broad_acl_refuses_read_replacement_and_creation_without_repair() {
    let scratch = Scratch::new();
    let directory = scratch.directory();
    directory
        .replace("credentials.json", b"retained private bytes")
        .unwrap();
    let path = directory.path.join("credentials.json");
    fixture::allow(&path, "S-1-1-0", "Read", "None");
    let before = acl(&options(false, false).open(&path).unwrap()).unwrap();
    assert!(directory.read("credentials.json").is_err());
    assert!(
        directory
            .replace("credentials.json", b"never written")
            .is_err()
    );
    assert_eq!(std::fs::read(&path).unwrap(), b"retained private bytes");
    assert_eq!(
        acl(&options(false, false).open(&path).unwrap()).unwrap(),
        before
    );
    drop(directory);
    fixture::allow(
        &scratch.0,
        "S-1-1-0",
        "FullControl",
        "ContainerInherit,ObjectInherit",
    );
    let absent = scratch.0.join("must-stay-absent");
    assert!(Directory::open(&absent, true).is_err());
    assert!(!absent.exists());
    // The final directory remains protected. A public ancestor must still
    // prevent access instead of relying only on the leaf's private permissions.
    assert!(Directory::open(&scratch.0.join("config/synveda"), false).is_err());
}

#[test]
fn windows_private_hardlinks_junctions_and_oversized_files_are_refused() {
    let scratch = Scratch::new();
    let directory = scratch.directory();
    directory.replace("credentials.json", b"retained").unwrap();
    let path = directory.path.join("credentials.json");
    let alias = directory.path.join("alias.json");
    std::fs::hard_link(&path, &alias).unwrap();
    assert!(directory.read("credentials.json").is_err());
    assert!(
        directory
            .replace("credentials.json", b"never written")
            .is_err()
    );
    assert_eq!(std::fs::read(&alias).unwrap(), b"retained");
    std::fs::remove_file(&alias).unwrap();
    directory.lock_file().unwrap();
    let lock_path = directory.path.join("credentials.lock");
    std::fs::hard_link(&lock_path, &alias).unwrap();
    assert!(directory.lock_file().is_err());
    std::fs::remove_file(&alias).unwrap();
    options(true, false)
        .open(&path)
        .unwrap()
        .set_len(MAX_BYTES + 1)
        .unwrap();
    assert!(directory.read("credentials.json").is_err());
    let junction = scratch.0.join("junction");
    fixture::powershell(
        &junction,
        Some(&directory.path),
        r#"
New-Item -ItemType Junction -Path $env:SYNVEDA_TEST_ACL_PATH -Target $env:SYNVEDA_TEST_ACL_TARGET | Out-Null
"#,
    );
    assert!(Directory::open(&junction, false).is_err());
    assert!(Directory::open(&junction.join("child"), true).is_err());
    assert!(!directory.path.join("child").exists());
    std::fs::remove_dir(&junction).unwrap();
}

#[test]
fn windows_private_ambiguous_paths_refuse_before_mutation() {
    for path in [
        "relative",
        "C:relative",
        r"\\server\share",
        r"\\?\C:\temp",
        "C:/one/../two",
        "C:/one/./two",
        "C:/one./two",
        "C:/one /two",
        "C:/CON",
        "C:/NUL.txt",
        "C:/COM1",
        "C:/LPT².log",
        "C:/file:stream",
        "C:/one//two",
        "C:/one/*",
        "C:/one/\0",
    ] {
        assert!(Directory::open(Path::new(path), true).is_err(), "{path:?}");
    }
}
