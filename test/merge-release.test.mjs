import { readdirSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { parse } from "yaml";
import { expect, test, vi } from "vitest";

const read = (file) =>
  readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// Execute the actual shared action body, without a checkout of caller code.
const action = parse(read(".github/actions/merge-release/action.yml"));
const script = action.runs.steps[0].with.script;
// Read from GitHub for this repository's own release pull request.
const reading = JSON.parse(read("test/fixtures/merge-release/release-pr.json"));
const release = reading.pr;
const sha = release.head.sha;
const [owner, name] = release.head.repo.full_name.split("/");
const repo = { owner, repo: name };

async function execute({
  prs = [release],
  current = release,
  refreshed = current,
  checks = reading.checks,
  statuses = reading.status.statuses,
  totalCount = statuses.length,
  dryRun = "false",
  token = "app-token",
  author = release.user.login,
  refusal,
} = {}) {
  const merge = vi.fn(
    async () =>
      new Response(
        JSON.stringify(
          refusal
            ? { message: refusal.message }
            : { merged: true, message: "Pull Request successfully merged" },
        ),
        { status: refusal?.status ?? 200 },
      ),
  );
  const summary = [];
  const failed = vi.fn();
  const github = {
    rest: {
      pulls: {
        list: "pulls",
        get: vi
          .fn()
          .mockResolvedValueOnce({ data: current })
          .mockResolvedValue({ data: refreshed }),
      },
      checks: { listForRef: "checks" },
      repos: {
        getCombinedStatusForRef: vi.fn(async () => ({
          data: { statuses, total_count: totalCount },
        })),
      },
    },
    paginate: vi.fn(async (endpoint) => {
      if (endpoint !== "pulls" && endpoint !== "checks")
        throw new Error("Unsupported pagination endpoint");
      return { pulls: prs, checks }[endpoint];
    }),
  };
  const core = {
    info() {},
    setFailed: failed,
    summary: {
      addHeading() {
        return this;
      },
      addRaw(message) {
        summary.push(message);
        return this;
      },
      async write() {},
    },
  };
  await runInNewContext(`(async () => { ${script}\n })()`, {
    github,
    core,
    context: { repo },
    fetch: merge,
    process: {
      env: {
        GITHUB_API_URL: "https://api.github.com",
        RELEASE_AUTHOR: author,
        RELEASE_TOKEN: token,
        DRY_RUN: dryRun,
      },
    },
  });
  return { merge, summary: summary.join("\n"), failed, github };
}

// Intent (release switch): the merge stays bound to the exact inspected head and
// uses the App token, not the job's read token.
test("squashes only the exact reviewed release head using the release App", async () => {
  const result = await execute();
  expect(result.merge).toHaveBeenCalledExactlyOnceWith(
    `https://api.github.com/repos/${owner}/${name}/pulls/${release.number}/merge`,
    {
      method: "PUT",
      headers: {
        authorization: "Bearer app-token",
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "x-github-api-version": "2022-11-28",
      },
      body: JSON.stringify({ sha, merge_method: "squash" }),
    },
  );
  expect(
    result.github.rest.repos.getCombinedStatusForRef,
  ).toHaveBeenCalledExactlyOnceWith({ ...repo, ref: sha, per_page: 100 });
  expect(result.github.paginate).toHaveBeenCalledWith(
    "checks",
    expect.objectContaining({ ref: sha }),
  );
});

const failing = { name: "CI", status: "completed", conclusion: "failure" };

// Intent (release switch): a blocked eligible release turns the run red.
test.each([
  { prs: [release, release] },
  { current: { ...release, state: "closed" } },
  { refreshed: { ...release, head: { ...release.head, sha: "0".repeat(40) } } },
  { refreshed: { ...release, title: "not a release" } },
  { checks: [] },
  { totalCount: 101 },
  { checks: [{ ...failing, status: "in_progress", conclusion: null }] },
  { checks: [failing] },
  { statuses: [{ context: "external", state: "pending" }] },
  { statuses: [{ context: "external", state: "failure" }] },
  { current: { ...release, mergeable_state: "blocked" } },
  { current: { ...release, mergeable: null } },
])("fails the run and explains a blocked release: %j", async (options) => {
  const result = await execute(options);
  expect(result.merge).not.toHaveBeenCalled();
  expect(result.summary).toMatch(/No merge/);
  expect(result.failed).toHaveBeenCalledOnce();
});

// Intent (release switch): only the release App's own release pull request is a
// candidate, and a dry run requests nothing.
test.each([
  { prs: [] },
  { prs: [{ ...release, title: "chore: something else" }] },
  { prs: [{ ...release, user: { type: "Bot", login: "other[bot]" } }] },
  { author: "other-app[bot]" },
  { prs: [{ ...release, head: { ...release.head, ref: "feature" } }] },
  {
    prs: [
      {
        ...release,
        head: { ...release.head, repo: { full_name: "fork/argocd-axi" } },
      },
    ],
  },
  { prs: [{ ...release, draft: true }] },
  { dryRun: "true", token: "" },
])("passes without merging: %j", async (options) => {
  const result = await execute(options);
  expect(result.merge).not.toHaveBeenCalled();
  expect(result.summary).toMatch(/No merge|Dry run/);
  expect(result.failed).not.toHaveBeenCalled();
});

// Intent (release switch): callers now pass identity and token in, so a missing
// one must fail rather than read as nothing to release.
test.each([
  [{ author: "" }, "release-author is required."],
  [{ token: "" }, "release-token is required for a real merge."],
])("fails before any read on %j", async (options, message) => {
  const result = await execute(options);
  expect(result.failed).toHaveBeenCalledExactlyOnceWith(message);
  expect(result.github.paginate).not.toHaveBeenCalled();
  expect(result.merge).not.toHaveBeenCalled();
});

test("GitHub's successful skipped attestation is allowed", async () => {
  const result = await execute({
    checks: [
      { name: "attestation", status: "completed", conclusion: "skipped" },
    ],
  });
  expect(result.merge).toHaveBeenCalledOnce();
});

test("reports the exact App ruleset refusal without retrying or bypassing", async () => {
  const result = await execute({
    refusal: Object.assign(
      new Error("Repository rule violations found: required approval"),
      { status: 405 },
    ),
  });
  expect(result.merge).toHaveBeenCalledOnce();
  expect(result.summary).toContain(
    "GitHub HTTP 405; merged=undefined; Repository rule violations found: required approval",
  );
  expect(result.failed).toHaveBeenCalledOnce();
});

// Intent (release switch): dry-run safety, identity, checks, exact head and red
// on a blocked release hold for every combination, not only the examples.
// The expected answer is typed beside each input, never derived from the action.
test("merges only when every condition holds, over every combination", async () => {
  const candidates = [
    { pr: release, eligible: true },
    { pr: { ...release, draft: true } },
    { pr: { ...release, state: "closed" } },
    { pr: { ...release, base: { ref: "next" } } },
    {
      pr: {
        ...release,
        head: { ...release.head, repo: { full_name: "fork/argocd-axi" } },
      },
    },
    { pr: { ...release, head: { ...release.head, ref: "feature" } } },
    { pr: { ...release, title: "chore(main): bump" } },
    { pr: { ...release, user: { type: "Bot", login: "other[bot]" } } },
  ];
  const checkSets = [
    { checks: [], state: "none" },
    { checks: reading.checks, state: "green" },
    { checks: [...reading.checks, failing], state: "red" },
    {
      checks: [{ ...failing, status: "queued", conclusion: null }],
      state: "red",
    },
  ];
  const statusSets = [
    { statuses: [], state: "none" },
    { statuses: [{ context: "ci", state: "success" }], state: "green" },
    { statuses: [{ context: "ci", state: "pending" }], state: "red" },
    { statuses: [], totalCount: 101, state: "red" },
  ];
  const mergeabilities = [
    { mergeable: true, mergeable_state: "clean" },
    { mergeable: true, mergeable_state: "blocked" },
    { mergeable: false, mergeable_state: "dirty" },
    { mergeable: null, mergeable_state: "unknown" },
  ];
  let cases = 0;
  for (const dryRun of ["false", "true", "", "False"])
    for (const token of ["app-token", ""])
      for (const candidate of candidates)
        for (const open of [0, 1, 2])
          for (const moved of [false, true])
            for (const history of checkSets)
              for (const status of statusSets)
                for (const mergeability of mergeabilities) {
                  const result = await execute({
                    dryRun,
                    token,
                    prs: Array(open).fill(candidate.pr),
                    current: candidate.pr,
                    refreshed: {
                      ...candidate.pr,
                      ...mergeability,
                      head: {
                        ...candidate.pr.head,
                        sha: moved ? "0".repeat(40) : sha,
                      },
                    },
                    checks: history.checks,
                    statuses: status.statuses,
                    totalCount: status.totalCount,
                  });
                  const noToken = dryRun === "false" && token === "";
                  const found = candidate.eligible === true && open > 0;
                  const green =
                    history.state !== "red" &&
                    status.state !== "red" &&
                    (history.state === "green" || status.state === "green");
                  const clean =
                    mergeability.mergeable === true &&
                    mergeability.mergeable_state === "clean";
                  const blocked =
                    found && (open > 1 || !green || moved || !clean);
                  const merges =
                    !noToken && found && !blocked && dryRun === "false";
                  const label = JSON.stringify({
                    dryRun,
                    token,
                    candidate: candidate.pr,
                    open,
                    moved,
                    history: history.state,
                    status,
                    mergeability,
                  });
                  expect(result.merge.mock.calls.length, label).toBe(
                    merges ? 1 : 0,
                  );
                  expect(result.failed.mock.calls.length, label).toBe(
                    noToken || blocked ? 1 : 0,
                  );
                  cases++;
                }
  expect(cases).toBe(4 * 2 * 8 * 3 * 2 * 4 * 4 * 4);
}, 120_000);

const workflows = new Map(
  readdirSync(new URL("../.github/workflows/", import.meta.url)).map((file) => [
    file,
    parse(read(`.github/workflows/${file}`)),
  ]),
);

// Intent (release switch): no pull request, tag or branch run, and no dry run,
// reaches the release App key.
test("only a real merge on main reaches the keyed job", () => {
  const { preview, release: merge } = workflows.get("monthly-release.yml").jobs;
  const runs = (job, ref, event, dryRun) =>
    // The conditions use only operators JavaScript evaluates the same way here.
    runInNewContext(job.if.replaceAll("inputs.dry-run", 'inputs["dry-run"]'), {
      needs: { gate: { outputs: { run: "true" } } },
      github: { ref, event_name: event },
      inputs: { "dry-run": dryRun },
    });
  const refs = [
    "refs/heads/main",
    "refs/heads/next",
    "refs/tags/v1.0.0",
    "refs/pull/7/merge",
  ];
  const events = [
    "schedule",
    "workflow_dispatch",
    "push",
    "pull_request",
    "pull_request_target",
    "workflow_run",
    "repository_dispatch",
  ];
  const reached = [];
  for (const ref of refs)
    for (const event of events)
      for (const dryRun of [true, false, null]) {
        if (runs(preview, ref, event, dryRun))
          reached.push(["preview", ref, event, dryRun]);
        if (runs(merge, ref, event, dryRun))
          reached.push(["merge", ref, event, dryRun]);
      }
  expect(reached).toEqual([
    ["merge", "refs/heads/main", "schedule", true],
    ["merge", "refs/heads/main", "schedule", false],
    ["merge", "refs/heads/main", "schedule", null],
    ["preview", "refs/heads/main", "workflow_dispatch", true],
    ["merge", "refs/heads/main", "workflow_dispatch", false],
    ["merge", "refs/heads/main", "workflow_dispatch", null],
  ]);
  expect(merge.environment).toBe("trusted-main-automation");
  expect(preview.environment).toBeUndefined();
  expect(JSON.stringify(preview)).not.toMatch(/secrets|create-github-app-token/);
  const [dry] = preview.steps.filter((step) => step.with?.["dry-run"]);
  expect(dry.with["dry-run"]).toBe("true");
});

// Intent (release switch): the key is read only by the token step of a job in the
// protected Environment, in a workflow that no pull request or tag can start.
test("no workflow hands the release App key anywhere else", () => {
  const readers = [];
  for (const [file, workflow] of workflows) {
    expect(JSON.stringify(workflow), file).not.toContain('"secrets":"inherit"');
    for (const [id, job] of Object.entries(workflow.jobs)) {
      const uses = JSON.stringify(job).match(/secrets\.RELEASE_APP_PRIVATE_KEY/g);
      if (!uses) continue;
      const tokenSteps = job.steps.filter(
        (step) =>
          /^actions\/create-github-app-token@[0-9a-f]{40}$/.test(step.uses) &&
          step.with["private-key"] === "${{ secrets.RELEASE_APP_PRIVATE_KEY }}",
      );
      expect(tokenSteps.length, `${file} ${id}`).toBe(uses.length);
      expect(job.environment, `${file} ${id}`).toBe("trusted-main-automation");
      expect(
        Object.keys(workflow.on).filter(
          (event) =>
            !["push", "schedule", "workflow_dispatch"].includes(event),
        ),
        file,
      ).toEqual([]);
      readers.push(`${file} ${id}`);
    }
  }
  expect(readers.sort()).toEqual([
    "monthly-release.yml release",
    "release-please.yml release-please",
  ]);
});
