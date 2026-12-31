# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["dmgbuild==1.6.7", "ds-store==1.3.4", "mac-alias==2.2.4"]
# ///
"""Pack an existing Hemogoblin.app. Never rebuild, re-sign, install or submit it."""
import argparse
import hashlib
import os
import plistlib
import re
import subprocess
import sys
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "target/Hemogoblin.app"
POLICY = {"submission": "notary-submission", "distribution": "distribution"}


def run(*args, **kwargs):
    return subprocess.run(args, check=True, timeout=180, **kwargs)


def output(*args, **kwargs):
    return run(*args, stdout=subprocess.PIPE, text=True, **kwargs).stdout.strip()


def verify(app, version, stage):
    run("codesign", "--verify", "--deep", "--strict", app)
    if stage in POLICY:
        run("syspolicy_check", POLICY[stage], app)
        details = output("codesign", "-dvv", app, stderr=subprocess.STDOUT)
        if not re.search(r"^Authority=Developer ID Application:", details, re.M):
            raise ValueError("Sign the application with Developer ID Application")
        if not re.search(r"^Timestamp=.+", details, re.M):
            raise ValueError("A secure timestamp is required")
        if not re.search(r"^CodeDirectory .*flags=.*\bruntime\b", details, re.M):
            raise ValueError("Enable the hardened runtime")
    contents = app / "Contents"
    with (contents / "Info.plist").open("rb") as stream:
        info = plistlib.load(stream)
    for key, expected in {
        "CFBundleIdentifier": "io.hemogoblin.app",
        "CFBundleExecutable": "hemogoblin",
        "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": version,
        "CFBundleVersion": version,
        "LSMinimumSystemVersion": "15.0",
        "CFBundleIconFile": "AppIcon",
    }.items():
        if info.get(key) != expected:
            raise ValueError(f"{key} should be {expected}, got {info.get(key)}")
    if not (contents / "Resources/AppIcon.icns").stat().st_size:
        raise ValueError("Empty application icon")
    binary = contents / "MacOS/hemogoblin"
    run("lipo", binary, "-verify_arch", "arm64")
    commands = output("otool", "-arch", "arm64", "-l", binary)
    if not re.search(r"^\s*minos 15\.0(?:\.0)?$", commands, re.M):
        raise ValueError("The arm64 executable must target macOS 15.0")
    for lib in output("otool", "-arch", "arm64", "-L", binary).splitlines()[1:]:
        if not lib.strip().startswith(("/System/Library/", "/usr/lib/")):
            raise ValueError(f"Unexpected external dependency {lib.strip()}")
    return binary


POSITIONS = {"Hemogoblin.app": (144, 149), "Applications": (416, 149)}


def build_image(package, staging):
    import dmgbuild

    run("swift", ROOT / "scripts/installer-background.swift", staging)
    dmgbuild.build_dmg(str(package), "Hemogoblin", settings={
        "format": "UDZO",
        "filesystem": "HFS+",
        "files": [str(APP)],
        "symlinks": {"Applications": "/Applications"},
        "icon": str(APP / "Contents/Resources/AppIcon.icns"),
        "background": str(staging / "install.png"),
        "window_rect": ((200, 160), (560, 324)),
        "icon_locations": POSITIONS,
        "icon_size": 112,
        "text_size": 13,
    })


def copy_from_image(package, staging, extracted):
    from ds_store import DSStore

    run("hdiutil", "verify", "-quiet", package)
    mount = staging / "Mounted installer"
    mount.mkdir()
    run("hdiutil", "attach", "-readonly", "-nobrowse", "-mountpoint", mount, package)
    try:
        if os.readlink(mount / "Applications") != "/Applications":
            raise ValueError("Invalid Applications shortcut")
        if not (mount / ".background.tiff").is_file():
            raise ValueError("Missing Retina background")
        with DSStore.open(str(mount / ".DS_Store"), "r") as layout:
            for item, expected in POSITIONS.items():
                if tuple(layout[item]["Iloc"]) != expected:
                    raise ValueError(f"Wrong Finder position for {item}")
        run("ditto", mount / APP.name, extracted / APP.name)
        probe = staging / "test-login"
        run("clang", "-fobjc-arc", "-std=c23", ROOT / "scripts/test_macos_login.m",
            "-framework", "AppKit", "-framework", "ServiceManagement", "-o", probe)
        run(probe, mount / APP.name, extracted / APP.name)
    finally:
        run("hdiutil", "detach", mount)


def output_dir(target, stage, version):
    if stage == "distribution":
        return target / "signing" / version
    if stage == "verify":
        return target / "distribution" / version
    return target / stage


def write_checksum(package):
    with package.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    checksum = package.with_name(package.name + ".sha256")
    checksum.write_text(f"{digest}  {package.name}\n")
    return checksum


def save_verified_pair(package, destination):
    # Make both files visible together. Rechecking an identical release is safe.
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent, prefix=".pair-") as tmp:
        pair = Path(tmp) / "ready"
        pair.mkdir()
        staged = package.replace(pair / package.name)
        checksum = write_checksum(staged)
        if destination.exists():
            existing = destination / staged.name
            if ((destination / checksum.name).read_bytes() == checksum.read_bytes()
                    and existing.read_bytes() == staged.read_bytes()):
                return
            raise ValueError(f"Different release already exists at {destination}. Use a new version.")
        pair.rename(destination)


def archive(stage):
    manifest = (ROOT / "package.blood").read_text()
    match = re.search(r'^\s*version:\s*"(\d+\.\d+\.\d+)"', manifest, re.M)
    if not match:
        raise ValueError("Expected a numeric release version in package.blood")
    version = match[1]
    target = ROOT / "target"
    destination = output_dir(target, stage, version)
    final = stage == "verify"
    if final:
        stage = "distribution"
    name = "Hemogoblin-submission.zip" if stage == "submission" else "Hemogoblin.dmg"
    if not final:
        if not APP.is_dir():
            raise ValueError("Missing target/Hemogoblin.app. Run make app first.")
        verify(APP, version, stage)
        destination.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="archive test ", dir=target) as tmp:
        staging = Path(tmp)
        package = staging / name
        if final:
            source = output_dir(target, "distribution", version) / name
            run("ditto", source, package)
            run("codesign", "--verify", "--strict", package)
            run("xcrun", "stapler", "validate", package)
        extracted = staging / "Clean install" / "Applications"
        extracted.mkdir(parents=True)
        if stage == "submission":
            run("ditto", "-c", "-k", "--keepParent", APP, package)
            run("ditto", "-x", "-k", package, extracted)
        else:
            if not final:
                build_image(package, staging)
            copy_from_image(package, staging, extracted)
        binary = verify(extracted / APP.name, version, stage)
        home = staging / "Test home"
        home.mkdir()
        env = {"HOME": str(home), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"}
        if output(binary, "--version", cwd=home, env=env) != f"hemogoblin {version}":
            raise ValueError("Packaged CLI and package.blood versions differ")
        for script in ("smoke.py", "smoke_oauth.py", "smoke_reconnect.py"):
            run(sys.executable, "-B", ROOT / "scripts" / script, binary, cwd=home, env=env)
        if final:
            save_verified_pair(package, destination)
        else:
            checksum = write_checksum(package) if stage != "distribution" else None
            package.replace(destination / name)
            if checksum:
                checksum.replace(destination / checksum.name)
    label = "signing candidate" if stage == "distribution" and not final else stage
    print(f"Verified {label} archive at {destination / name}")
    if stage == "distribution" and not final:
        print("Sign, notarize and staple this disk image, then run make verify-dmg.")
    elif stage != "distribution":
        print("For local checks or submission only. Do not distribute this archive.")



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("local", *POLICY, "verify"))
    args = parser.parse_args()
    try:
        archive(args.stage)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        sys.exit(f"Archive check failed. {exc}")
