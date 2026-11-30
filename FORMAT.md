# Trace format, version 1

The contract between anything that writes run logs (a harness, an app) and the run log viewer. A program that
writes this format can be viewed; the viewer refers to nothing else.

## The file

- **One file per run**, named `<run_id>.trace.jsonl`.
- **JSON Lines:** one JSON object per line, appended as the run goes, so a run cut short still leaves a readable
  file.
- **Every record** has `"record"` (its kind, below) and `"run_id"` (a GUID made at the start of the run).

## Records

### `run_start` (first line)

| field | meaning |
|---|---|
| `format_version` | `1` |
| `time` | start time, ISO 8601 UTC |
| `task` | the task's id, when the writer knows it (else `""`) |
| `harness` | the harness or app and its version, e.g. `"v6"` |
| `gen_ai.request.model` | the model's name |
| `settings` | the run's settings (free-form object); `prices` in it (`input`, `cached`, `output`, US dollars per million tokens) lets the viewer split cost by token type |
| `limits` | the run's limits as given (free-form object) |

### `message`

A message of a conversation, stored **once**; calls refer to it by id.

| field | meaning |
|---|---|
| `message_id` | an id made from the message's exact JSON text: the same message always gets the same id |
| `message` | the message **exactly as sent**, in the OpenAI chat format (`role`, `content`, `tool_calls`, `tool_call_id`, and any extra fields the model returned) |

### `tools`

A list of tools offered to the model, stored **once**.

| field | meaning |
|---|---|
| `tools_id` | an id made from the list's exact JSON text |
| `tools` | the tool definitions, as sent |

### `call` (one per model call)

| field | meaning |
|---|---|
| `call_id` | a GUID for this call |
| `seq` | its number in the run, from 1 |
| `role` | the role or phase making the call (e.g. `work`) |
| `purpose` | a short label of why the call was made |
| `start_time`, `end_time` | ISO 8601 UTC |
| `duration_s` | seconds, retries and waits included |
| `outcome` | `ok`, or why there was no answer (e.g. `budget`, `time_up`, `rejected`, `too_long`) |
| `retries` | times the call was sent again |
| `fold_before` | `""`, or a note saying the conversation was cut or summarised just before this call |
| `request.message_ids` | the messages sent, in order (the instructions are the first, `role: system`) |
| `request.tools_id` | the tools offered (`""`: none) |
| `request.sha256` | SHA-256 of `json.dumps(messages)` (Python defaults) of the exact message list sent |
| `request.*` | other request settings (e.g. `level`, `tool_choice`) |
| `reply.text`, `reply.tool_calls`, `reply.finish_reason` | what came back; each tool call has `id`, `name`, `arguments` |
| `gen_ai.usage.input_tokens` | all input tokens, cached ones included |
| `gen_ai.usage.output_tokens` | all output tokens, thinking included |
| `cached_input_tokens` | input tokens read from the cache |
| `thinking_tokens` | the thinking part of the output, when reported |
| `cost_usd` | the call's cost in US dollars |
| `raw_usage` | the token counts exactly as the model's gateway returned them |

### `tool` (one per tool call the model made)

| field | meaning |
|---|---|
| `call_id`, `call_seq` | the model call that asked for it |
| `name`, `arguments` | the tool and its inputs |
| `start_time`, `duration_s` | when it ran and how long it took |
| `result_chars` | the size of the tool's full result |
| `returned_chars` | the size of what was returned to the model |
| `clipped` | whether the result was cut before the model saw it |
| `message_id` | the message holding what the model got back |
| `wrote_file` | the path written, for a tool that writes a file (`""` otherwise) |

### `run_end` (last line, when the run ends normally)

| field | meaning |
|---|---|
| `time` | end time |
| `outcome` | how the run ended |
| `calls` | the number of model calls |
| `final_message_chars` | the size of the final message |

## Field names

The names `gen_ai.request.model`, `gen_ai.usage.input_tokens` and `gen_ai.usage.output_tokens` are taken from the
OpenTelemetry semantic conventions for generative AI. `cached_input_tokens`, `thinking_tokens` and `cost_usd` are
this format's own names.

## Other logs the viewer reads

These give a partial view of older runs; what they do not hold is shown as missing.

- **The competition kit's run folders**: a trial folder (`.../jobs/<job>/<task>__<id>/`) with
  `agent/trajectory.json` (the tool calls and their full results, without timestamps or the model calls that asked
  for them) and `verifier/reward.txt` and `verifier/metrics.json` (the score and its parts).
- **Per-call counts logs** (`models.jsonl`, one JSON object per call): `label`, `phase`, `input_tokens`,
  `cached_tokens`, `output_tokens`, `thinking_tokens`, `dollars`, `seconds`, `retries`, `outcome` and `time`; no
  request or reply. A call whose label contains "fold" or "summary" is taken as a summary of older steps.
