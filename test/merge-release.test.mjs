import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { parse } from "yaml";
import { expect, test, vi } from "vitest";

const read = (file) =>
  readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// Intent: the release key switch keeps dry-run safety, release identity, checks,
// the exact-head merge and a red run on a blocked release, and lets no pull
// request, tag or non-main branch run reach the key.

// Execute the actual shared action body, without a checkout of caller code.
const action = parse(read(".github/actions/merge-release/action.yml"));
const script = action.runs.steps[0].with.script;
// Read from GitHub for this repository's own release pull request.
const reading = JSON.parse(read("test/fixtures/merge-release/release-pr.json"));
const release = reading.pr;
const sha = release.head.sha;
const [owner, name] = release.head.repo.full_name.split("/");
const repo = { owner, repo: name };
// Compiled once: a context per run keeps thousands of them alive and exhausts
// the worker's heap in the all-combinations test.
const merger = runInNewContext(
  `(async ({ github, core, context, fetch, process }) => { ${script}\n })`,
);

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
  await merger({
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
    expect.objectContaining({ ref: sha, filter: "all" }),
  );
});

// Release rerun rule: the newest start per app and name decides, even when
// the older run finishes last. A higher ID only decides simultaneous starts.
test("the newest run decides even when an older success or failure finishes last", async () => {
  const original = {
    id: 2,
    app: { slug: "github-actions" },
    name: "Full suite",
    status: "completed",
    started_at: "2026-12-29T06:49:30Z",
    completed_at: "2026-12-29T06:51:24Z",
  };
  const overlap = {
    ...original,
    id: 1,
    started_at: "2026-12-29T06:50:00Z",
    completed_at: "2026-12-29T06:51:00Z",
  };
  for (const previous of ["success", "failure", "cancelled"]) {
    const older = { ...original, conclusion: previous };
    for (const conclusion of ["success", "failure", "cancelled", null]) {
      const newer =
        conclusion === null
          ? {
              ...overlap,
              status: "queued",
              started_at: null,
              completed_at: null,
              conclusion,
            }
          : { ...overlap, conclusion };
      const green = conclusion === "success";
      const bothGreen = green && previous === "success";
      for (const [run, allowed] of [
        [newer, green],
        [{ ...newer, id: 3 }, green],
        [{ ...newer, id: 3, started_at: older.started_at }, green],
        [{ ...newer, app: { slug: "other-ci" } }, bothGreen],
        [{ ...newer, name: "CI gate" }, bothGreen],
      ]) {
        for (const checks of [
          [older, run],
          [run, older],
        ]) {
          const result = await execute({ checks });
          const label = JSON.stringify(checks);
          expect(result.merge.mock.calls.length, label).toBe(allowed ? 1 : 0);
          expect(result.failed.mock.calls.length, label).toBe(allowed ? 0 : 1);
        }
      }
    }
  }
});

const failing = { name: "CI", status: "completed", conclusion: "failure" };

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

// The conditions and inputs use only syntax JavaScript evaluates the same way,
// once dashed names are indexed.
const evaluate = (expression, context) =>
  runInNewContext(
    expression
      .replace(/^\$\{\{|\}\}$/g, "")
      .replace(/\.([a-z_]+(?:-[a-z_]+)+)/gi, '["$1"]'),
    { toJSON: JSON.stringify, cancelled: () => false, ...context },
  );
const interpolate = (text, context) =>
  text.replace(/\$\{\{(.*?)\}\}/g, (_, expression) =>
    evaluate(expression, context),
  );

// The gate's own shell, run as the runner would. A dispatch keeps the answer
// independent of today's date.
function gate(ref) {
  const [step] = workflows.get("monthly-release.yml").jobs.gate.steps;
  const directory = mkdtempSync(join(tmpdir(), "release-gate-"));
  try {
    const output = join(directory, "output");
    execFileSync("bash", ["--noprofile", "--norc", "-c", step.run], {
      env: {
        HOME: directory,
        PATH: process.env.PATH,
        EVENT: "workflow_dispatch",
        GITHUB_REF: ref,
        GITHUB_OUTPUT: output,
      },
    });
    return readFileSync(output, "utf8").match(/^run=(.*)$/m)[1];
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("only a real merge on main reaches the keyed job", () => {
  const { preview, release: merge } = workflows.get("monthly-release.yml").jobs;
  const reached = [];
  for (const ref of [
    "refs/heads/main",
    "refs/heads/Main",
    "refs/heads/next",
    "refs/tags/v1.0.0",
    "refs/pull/7/merge",
  ]) {
    const run = gate(ref);
    for (const event of [
      "schedule",
      "workflow_dispatch",
      "push",
      "pull_request",
      "pull_request_target",
      "workflow_run",
      "repository_dispatch",
    ])
      for (const dryRun of [true, false, null]) {
        const context = {
          needs: { gate: { outputs: { run } } },
          // Actions ignores case in ==, and every literal here is lower case.
          github: { ref: ref.toLowerCase(), event_name: event },
          inputs: { "dry-run": dryRun },
        };
        for (const [job, condition] of [
          ["preview", preview.if],
          ["merge", merge.if],
        ])
          if (evaluate(condition, context))
            reached.push([job, ref, event, dryRun]);
      }
  }
  expect(reached).toEqual([
    ["merge", "refs/heads/main", "schedule", true],
    ["merge", "refs/heads/main", "schedule", false],
    ["merge", "refs/heads/main", "schedule", null],
    ["preview", "refs/heads/main", "workflow_dispatch", true],
    ["merge", "refs/heads/main", "workflow_dispatch", false],
  ]);
  expect(merge.environment).toBe("trusted-main-automation");
  expect(preview.environment).toBeUndefined();
  expect(JSON.stringify(preview)).not.toMatch(
    /secrets|create-github-app-token/,
  );
});

// What one monthly job's action step hands the script, with stand-in values for
// what only a runner knows.
function handOff(jobId) {
  const job = workflows.get("monthly-release.yml").jobs[jobId];
  const mint = job.steps.find((step) =>
    step.uses?.startsWith("actions/create-github-app-token@"),
  );
  const call = job.steps.find(
    (step) => step.uses === "./.github/actions/merge-release",
  );
  const context = {
    github: { token: "job-token" },
    vars: { RELEASE_APP_BOT_LOGIN: release.user.login },
    steps: mint && {
      [mint.id]: {
        outputs: {
          token: "app-token",
          "app-slug": release.user.login.replace("[bot]", ""),
        },
      },
    },
  };
  const inputs = {};
  for (const [key, input] of Object.entries(action.inputs))
    inputs[key] = interpolate(call.with[key] ?? input.default ?? "", context);
  const [step] = action.runs.steps;
  const env = {};
  for (const [key, value] of Object.entries(step.env))
    env[key] = interpolate(value, { inputs });
  return {
    env,
    readToken: interpolate(step.with["github-token"], { inputs }),
  };
}

test.each([
  ["preview", "true", "", "", 0],
  ["release", "false", "app-token", "Bearer app-token", 1],
])(
  "the %s job hands the script its own tokens and mode",
  async (jobId, dryRun, token, authorization, merges) => {
    const { env, readToken } = handOff(jobId);
    expect(readToken).toBe("job-token");
    // Before execute, whose defaults would stand in for a missing export.
    expect(env).toEqual({
      DRY_RUN: dryRun,
      RELEASE_AUTHOR: release.user.login,
      RELEASE_TOKEN: token,
    });
    const result = await execute({
      dryRun: env.DRY_RUN,
      token: env.RELEASE_TOKEN,
      author: env.RELEASE_AUTHOR,
    });
    expect(result.failed).not.toHaveBeenCalled();
    expect(result.merge).toHaveBeenCalledTimes(merges);
    expect(result.merge.mock.calls[0]?.[1].headers.authorization ?? "").toBe(
      authorization,
    );
    expect(result.summary).toMatch(merges ? /merged=true/ : /Dry run/);
  },
);

test("a tag recovery skips the keyed job and keeps a keyless build", () => {
  const { jobs } = workflows.get("release-please.yml");
  const reaches = (job, ref, event) =>
    Boolean(
      evaluate(job.if, {
        github: { ref, event_name: event },
        needs: { "release-please": { outputs: { release_created: "" } } },
      }),
    );
  for (const [ref, event, keyed, build] of [
    ["refs/heads/main", "push", true, false],
    ["refs/heads/main", "schedule", true, false],
    ["refs/tags/v1.0.0", "workflow_dispatch", false, true],
  ]) {
    expect(reaches(jobs["release-please"], ref, event), event).toBe(keyed);
    expect(reaches(jobs.build, ref, event), event).toBe(build);
  }
  for (const job of [jobs.build, jobs.publish]) {
    expect(job.environment).toBeUndefined();
    expect(JSON.stringify(job)).not.toMatch(/secrets|create-github-app-token/);
  }
});

// Only literal job-level reads; the infrastructure release gate judges indirect
// and workflow-level ones.
test("jobs that name the release App key pass it only to a protected token step", () => {
  const readers = [];
  for (const [file, workflow] of workflows) {
    expect(JSON.stringify(workflow), file).not.toContain('"secrets":"inherit"');
    for (const [id, job] of Object.entries(workflow.jobs)) {
      const uses = JSON.stringify(job).match(
        /secrets\.RELEASE_APP_PRIVATE_KEY/g,
      );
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
          (event) => !["push", "schedule", "workflow_dispatch"].includes(event),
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
