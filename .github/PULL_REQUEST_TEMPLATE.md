## Summary

<!-- What changed and why in 2 sentences. -->

## Type of Change

- [ ] Bug fix
- [ ] New feature
- [ ] Performance
- [ ] Documentation / assets
- [ ] Refactor / cleanup

## Verification

- [ ] `blood check && blood test` passes
- [ ] `cd web && bun run lint && bun test && bun run build` passes (zero `any`, zero `as ` casts, design-system gate green)
- [ ] `./scripts/build-macos.sh` succeeds (if binary/native/UI changed)
- [ ] No secrets, `target/`, `.blood/`, `web/dist/`, or local `hemogoblin.toml` files committed
- [ ] `stdio` mode keeps `stdout` pure JSON-RPC (if transport/logging changed)
- [ ] Real screenshots attached for visual UI changes (Dark & Light parity checked)

### Evidence & Notes

```text
# paste brief before/after output summary here
```
