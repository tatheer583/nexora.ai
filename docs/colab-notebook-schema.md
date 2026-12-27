# Data-only job exchange

Job schema version 1 includes workspaceId, jobId, stepId, attemptId, title, objective, runtimePreference, approvedFields and createdAt. Desktop and CLI supply no company records. The service accepts a market string and HTTPS source references without URL credentials, query or fragment. Other fields are dropped. Text and URL paths may still contain sensitive data. Review before sharing. Files are created exclusively. Use a new filename for each export.

No notebook generator or hosted runner is included. Return schemaVersion 1 and the same four IDs with sourceReferences, model, runtime, runtimeMinutes, startedAt, finishedAt, result and errors. Accelerator, tokenizer and token measurements are optional. Unknown or mismatched IDs and previously imported results are rejected. Approval cannot be imported. Identity matching alone does not authenticate contents. Review results and never execute returned instructions automatically.

## Example result

Use your exported IDs and actual run details. This is fictional data for illustrating the format.

```json
{
  "schemaVersion": 1,
  "workspaceId": "example-workspace",
  "jobId": "example-job",
  "stepId": "example-step",
  "attemptId": "example-attempt",
  "sourceReferences": [],
  "model": null,
  "runtime": "CPU",
  "runtimeMinutes": 1.5,
  "startedAt": "2026-12-25T10:00:00Z",
  "finishedAt": "2026-12-25T10:01:30Z",
  "tokenBasis": "unavailable",
  "result": { "count": 3 },
  "errors": []
}
```

Enter timestamps with an explicit time zone. Runtime minutes can be fractional and must be non-negative. For locally measured tokens, provide the model name, set `tokenBasis` to `locally_measured` and supply both `promptTokens` and `generatedTokens` as non-negative whole numbers. Otherwise omit the counts. The repaired source build rejects malformed results before recording usage, so you can correct the file and import it again.
