const port = process.env.PORT || '3000';

fetch(`http://127.0.0.1:${port}/ready`, { signal: AbortSignal.timeout(2000) })
  .then(response => { process.exitCode = response.ok ? 0 : 1; })
  .catch(() => { process.exitCode = 1; });
