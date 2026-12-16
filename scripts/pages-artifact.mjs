// The deployment action reads a separate artifact service. Require two stable
// REST observations to allow propagation, without repeating deployment writes.
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export async function waitForArtifact(env, request = fetch, sleep = delay) {
  const { GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt, PAGES_ARTIFACT_ID: upload } = env;
  if (env.GITHUB_REPOSITORY !== 'serg1210/swarm' || env.GITHUB_REF !== 'refs/heads/main' || !env.GH_TOKEN ||
      ![run, attempt, upload].every(v => /^[1-9]\d*$/.test(v) && Number.isSafeInteger(Number(v)))) {
    throw Error('Expected the upstream Pages upload on main');
  }
  const name = 'github-pages-' + attempt;
  const url = 'https://api.github.com/repos/serg1210/swarm/actions/runs/' + run + '/artifacts?per_page=100&name=' + name;
  let seen = false;
  for (let i = 0; i < 6; i++) {
    // REST listed the upload 2.45s after creation while deploy-pages still
    // saw no matching artifact. Allow propagation, then confirm the same ID.
    if (i) await sleep(seen ? 8000 : 2000);
    const response = await request(url, {
      redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + env.GH_TOKEN },
    });
    if (!response.ok) throw Error('Pages artifact lookup returned ' + response.status);
    const { total_count, artifacts } = await response.json();
    if (!Array.isArray(artifacts) || total_count !== artifacts.length || total_count > 1) {
      throw Error('Incomplete or ambiguous Pages artifact list');
    }
    if (!total_count) {
      seen = false;
      continue;
    }
    const artifact = artifacts[0];
    if (artifact?.id !== Number(upload) || artifact.name !== name || artifact.workflow_run?.id !== Number(run) ||
        artifact.expired !== false || !(Date.parse(artifact.expires_at) > Date.now()) ||
        !Number.isSafeInteger(artifact.size_in_bytes) || artifact.size_in_bytes < 1) {
      throw Error('Unexpected, empty or expired Pages artifact');
    }
    if (seen) {
      console.log('Confirmed ' + name + ' upload ' + upload + ' after ' + (i + 1) + ' reads.');
      return;
    }
    seen = true;
  }
  throw Error('Pages artifact not ready within six reads');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await waitForArtifact(process.env);
}
