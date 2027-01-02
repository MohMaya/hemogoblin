PATH := $(HOME)/.blood/bin:$(PATH)
UNAME_S := $(shell uname -s)
UNAME_M := $(shell uname -m)

.PHONY: help check lint test build dev app run serve inspect debug debug-serve debug-profile debug-events bench profile web-build web-test web-typecheck web-lint smoke test-login dmg candidate submission-archive release-archive verify-dmg distribution-check clean

help:
	@echo "Linetap targets (primary: Apple Silicon macOS arm64):"
	@echo "  make check          Type-check with Blood"
	@echo "  make lint           Run Blood linter"
	@echo "  make test           Run full test suite"
	@echo "  make build          Build release binary (target/linetap)"
	@echo "  make dev            Build fast dev binary (target/linetap-dev)"
	@echo "  make app            Build release binary + target/Linetap.app (macOS)"
	@echo "  make run            Build and launch desktop UI + HTTP gateway"
	@echo "  make serve          Build and run headless Streamable HTTP gateway"
	@echo "  make inspect        Show configured servers and RSS offline"
	@echo "  make debug          Build and launch desktop UI with --debug + NDJSON trace"
	@echo "  make debug-serve    Build and run headless gateway with --debug + NDJSON trace"
	@echo "  make debug-profile  Pretty-print GET /api/debug/profile"
	@echo "  make debug-events   Pretty-print GET /api/debug/events"
	@echo "  make bench          Run Blood hot-path microbenchmarks"
	@echo "  make profile        Run Blood allocation/line profiler on --help"
	@echo "  make web-build      Install deps and build web/ UI bundle (web/dist/)"
	@echo "  make web-test       Run web/ frontend unit & contrast tests"
	@echo "  make web-typecheck  Type-check web/ frontend with TypeScript"
	@echo "  make web-lint       Run web/ typecheck and design-system lint gate"
	@echo "  make smoke          Test local stdio, HTTP, and OAuth account flows"
	@echo "  make dmg            Build and test target/local/Linetap.dmg"
	@echo "  make verify-dmg     Verify a signed, stapled disk image and write its checksum"
	@echo "  make candidate      Package the existing app as a local disk image"
	@echo "  make submission-archive  Check and package a Developer ID app without uploading"
	@echo "  make release-archive     Package and check the stapled app for distribution"
	@echo "  make distribution-check  Check the existing macOS bundle for public distribution"
	@echo "  make clean          Remove target/ build artifacts"

check:
	blood check

lint:
	blood lint

test:
	blood test --show-output

build:
ifeq ($(UNAME_S) $(UNAME_M),Darwin arm64)
	./scripts/build-macos.sh --skip-tests --no-app
else
	mkdir -p target
	blood build --release -o target/linetap
endif

dev:
	./scripts/build-macos.sh --dev --skip-tests

app:
	./scripts/build-macos.sh --skip-tests

ifeq ($(UNAME_S) $(UNAME_M),Darwin arm64)
run: app
	./target/Linetap.app/Contents/MacOS/linetap
else
run: build
	./target/linetap
endif

serve: build
	./target/linetap serve

inspect: build
	./target/linetap inspect

ifeq ($(UNAME_S) $(UNAME_M),Darwin arm64)
debug: app
	./target/Linetap.app/Contents/MacOS/linetap --debug --debug-log target/debug-trace.jsonl
else
debug: build
	./target/linetap --debug --debug-log target/debug-trace.jsonl
endif

debug-serve: build
	./target/linetap serve --debug --debug-log target/debug-trace.jsonl

debug-profile:
	curl -fsS http://127.0.0.1:7420/api/debug/profile | python3 -m json.tool

debug-events:
	curl -fsS http://127.0.0.1:7420/api/debug/events | python3 -m json.tool

bench:
	blood bench

profile:
	blood profile linetap.main --alloc --lines -- --help

web-build:
	cd web && bun install --frozen-lockfile && bun run build

web-test:
	cd web && bun test

web-typecheck:
	cd web && bun run typecheck

web-lint:
	cd web && bun run lint

smoke: build
	python3 scripts/smoke.py target/linetap
	python3 scripts/smoke_oauth.py target/linetap
	python3 scripts/smoke_reconnect.py target/linetap

test-login:
	mkdir -p target
	clang -fobjc-arc -std=c23 scripts/test_macos_login.m -framework AppKit -framework ServiceManagement -o target/test-login
	./target/test-login

dmg: app
	$(MAKE) candidate

# These commands consume the existing app. A build would replace a signed bundle.
candidate:
	uv run --script scripts/archive-macos.py local

submission-archive:
	uv run --script scripts/archive-macos.py submission

release-archive:
	uv run --script scripts/archive-macos.py distribution

verify-dmg:
	uv run --script scripts/archive-macos.py verify

distribution-check:
	codesign --verify --strict --deep target/Linetap.app
	syspolicy_check distribution target/Linetap.app

clean:
	rm -rf target
