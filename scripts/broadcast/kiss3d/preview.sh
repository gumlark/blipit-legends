#!/bin/sh
# Builds the Kiss3d Wasm for this trial's own Vercel preview, and does nothing anywhere else.
# Vercel has no Rust, so the pinned tools go into a throwaway folder. Remove this with the trial.
set -eu
if [ "${VERCEL_ENV:-}" != preview ] || [ "${VERCEL_GIT_COMMIT_REF:-}" != preview/pr-635 ]; then
  exit 0
fi

RUST=1.97.0
RUSTUP=1.29.4
RUSTUP_SHA=dd881cd289f588cae10e098b675fe77e2dc66cba7246a2ef2381f33a0f363c13
BINDGEN=wasm-bindgen-0.2.129-x86_64-unknown-linux-musl
BINDGEN_SHA=82d12bb940e2d4e72e0d5605387fc1b8ca179044e012b620f0ce4e7440e8320e

cd "$(dirname "$0")"
tools="$(mktemp -d)"
trap 'rm -rf "$tools"' EXIT
export CARGO_HOME="$tools/cargo" RUSTUP_HOME="$tools/rustup" CARGO_TARGET_DIR="$tools/target"

fetch() { # address, file, checksum
  curl --proto '=https' --tlsv1.2 -fsSL --retry 3 -o "$2" "$1"
  echo "$3  $2" | sha256sum -c -
}

fetch "https://static.rust-lang.org/rustup/archive/$RUSTUP/x86_64-unknown-linux-gnu/rustup-init" \
  "$tools/rustup-init" "$RUSTUP_SHA"
chmod +x "$tools/rustup-init"
"$tools/rustup-init" -y --no-modify-path --profile minimal \
  --default-toolchain "$RUST" --target wasm32-unknown-unknown
fetch "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.129/$BINDGEN.tar.gz" \
  "$tools/bindgen.tar.gz" "$BINDGEN_SHA"
tar xzf "$tools/bindgen.tar.gz" -C "$tools"

"$CARGO_HOME/bin/cargo" build --locked --release --target wasm32-unknown-unknown
# The names of functions are over half of the file, and only help in a debugger.
"$tools/$BINDGEN/wasm-bindgen" --target web --remove-name-section --out-dir pkg \
  "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/first_base.wasm"
ls -l pkg
