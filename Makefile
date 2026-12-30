PATH := $(HOME)/.blood/bin:$(PATH)
UNAME_S := $(shell uname -s)
UNAME_M := $(shell uname -m)

.PHONY: help check lint test build dev app run serve inspect debug debug-serve debug-profile debug-events bench profile clean

help:
	@echo "Hemogoblin targets (primary: Apple Silicon macOS arm64):"
	@echo "  make check          Type-check with Blood"
	@echo "  make lint           Run Blood linter"
	@echo "  make test           Run full test suite"
	@echo "  make build          Build release binary (target/hemogoblin)"
	@echo "  make dev            Build fast dev binary (target/hemogoblin-dev)"
	@echo "  make app            Build release binary + target/Hemogoblin.app (macOS)"
	@echo "  make run            Build and launch desktop UI + HTTP gateway"
	@echo "  make serve          Build and run headless Streamable HTTP gateway"
	@echo "  make inspect        Build and inspect routes, tokens, and RSS"
	@echo "  make debug          Build and launch desktop UI with --debug + NDJSON trace"
	@echo "  make debug-serve    Build and run headless gateway with --debug + NDJSON trace"
	@echo "  make debug-profile  Pretty-print GET /api/debug/profile"
	@echo "  make debug-events   Pretty-print GET /api/debug/events"
	@echo "  make bench          Run Blood hot-path microbenchmarks"
	@echo "  make profile        Run Blood allocation/line profiler on --help"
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
	blood build --release -o target/hemogoblin
endif

dev:
	./scripts/build-macos.sh --dev --skip-tests

app:
	./scripts/build-macos.sh --skip-tests

ifeq ($(UNAME_S) $(UNAME_M),Darwin arm64)
run: app
	./target/Hemogoblin.app/Contents/MacOS/hemogoblin
else
run: build
	./target/hemogoblin
endif

serve: build
	./target/hemogoblin serve

inspect: build
	./target/hemogoblin inspect

ifeq ($(UNAME_S) $(UNAME_M),Darwin arm64)
debug: app
	./target/Hemogoblin.app/Contents/MacOS/hemogoblin --debug --debug-log target/debug-trace.jsonl
else
debug: build
	./target/hemogoblin --debug --debug-log target/debug-trace.jsonl
endif

debug-serve: build
	./target/hemogoblin serve --debug --debug-log target/debug-trace.jsonl

debug-profile:
	curl -fsS http://127.0.0.1:7420/api/debug/profile | python3 -m json.tool

debug-events:
	curl -fsS http://127.0.0.1:7420/api/debug/events | python3 -m json.tool

bench:
	blood bench

profile:
	blood profile hemogoblin.main --alloc --lines -- --help

clean:
	rm -rf target
