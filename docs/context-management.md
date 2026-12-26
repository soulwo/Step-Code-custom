# Adaptive context management

Step Code Custom (version `0.1.9`, synced with public upstream `ed1d6c0`) defaults to **native summary compaction** with UTF-8 byte-based prompt estimation, verbatim user message retention, deterministic evidence ledgers, and configurable global or per-model trigger ratios. Settings live in the standard TOML files documented in [Step configuration files](step-configuration.md):

- Global: `~/.stepcode/config.toml`
- Trusted project override: `<cwd>/.stepcode/config.toml`

## Compression mode defaults (`0.1.9`)

- **Default (`off`)**: Native summary compaction runs when the threshold is reached. It avoids full-window maintenance prefill overhead near 1M-token windows while preserving verbatim user messages, tool evidence ledgers, and anti-repetition framing.
- **Opt-in CLM (`clm-v1`)**: Enable via `compaction.contextProjection = "clm-v1"`, `--context-projection clm-v1`, or `/clm on`. When an automatic CLM maintenance request cannot reuse the cached actor prefix and exceeds `compaction.autoClm.coldMaxPrefillTokens` (default `262144`), it automatically falls back to native compaction.
- **UTF-8 byte estimation**: Prompt sizing counts UTF-8 bytes rather than JavaScript UTF-16 code units, preventing CJK-heavy histories from being underestimated near the provider context window.

## Configure the trigger

The following example compacts at 85% of the model context window by default and at 80% for one model:

```toml
[compaction]
contextProjection = "off"
triggerRatio = 0.85
# Optional absolute ceiling; it can only trigger compaction earlier.
# tokenLimit = 120000

[compaction.modelTriggerRatios]
"provider/model-id" = 0.80
```

Replace `provider/model-id` with the provider and model identifier shown by your current model configuration (or the `models` tool). Other models continue to use `triggerRatio`.

| Setting | Default | Behavior |
| --- | ---: | --- |
| `contextProjection` | `"off"` | `"off"` uses native summary compaction; `"clm-v1"` or `"lightweight-v1"` are opt-in. |
| `triggerPolicy` | `"v2"` | Uses ratio-based triggering and response-headroom protection. |
| `triggerRatio` | `0.90` | Global context-window ratio for windows ≥ 131K. Valid values are `0.50` through `0.95`. |
| `modelTriggerRatios` | `{}` | Per-model ratios keyed by `provider/model-id`. |
| `tokenLimit` | unset | Optional positive token ceiling; it only makes compaction earlier. |
| `keepRecentTokens` | `20000` | Approximate recent content retained after compaction (auto-capped by trigger threshold). |

Run `step config check` to report any unrecognized or invalid keys before starting a session.

## Response room on smaller windows

The v2 policy reserves room for the next response. A configured ratio is capped when necessary, and the threshold never falls below 50% of the declared context window. With the default ratio and an 8K-or-larger output limit, the effective thresholds are:

| Context window | Effective trigger | Approximate share |
| ---: | ---: | ---: |
| 16,384 tokens | 8,192 tokens | 50% |
| 32,768 tokens | 20,480 tokens | 62.5% |
| 65,536 tokens | 53,248 tokens | 81.25% |
| 131,072 tokens and larger | 90% of the window | 90% |

This prevents automatic compaction from starting so late that a small-window model has almost no output space left.

## Restore defaults or legacy behavior

Remove custom trigger keys to return to the v2 defaults. To select the previous reserve-based trigger explicitly, use:

```toml
[compaction]
triggerPolicy = "legacy"
```

An explicit `reserveTokens` value can only move the trigger earlier under the v2 policy. For session-history and summary behavior, see [Session compaction integrity](compaction-integrity.md).
