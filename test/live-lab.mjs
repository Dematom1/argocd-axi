// Quarterly live lab: argocd-axi against a real, disposable Argo CD on kind.
// Not part of `npm test` (tests never touch a live server; see CONTRIBUTING).
//
//   npm run build
//   node test/live-lab.mjs [--version v3.3.6] [--record] [--keep]
//
// Needs docker, kind, kubectl, the argocd CLI, jq-free network access to
// github.com, and optionally `dibs` (used to lease and expire the cluster).
// --record rewrites test/fixtures/live/ from what the server says, with times and
// counters normalized so an unchanged server leaves no diff.
// The cluster, port-forward and scratch HOME are removed on exit unless --keep;
// if deleting the cluster fails they are kept and the script exits 1.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const version = args.includes("--version")
  ? args[args.indexOf("--version") + 1]
  : "v3.3.6";
const record = flag("--record");
const keep = flag("--keep");
// One fixed folder: the test reads it, and a changed file in the diff after a
// re-record is the signal that Argo CD's output shape moved.
const fixtureDir = join(root, "test", "fixtures", "live");
const port = 18000 + Math.floor(Math.random() * 1000);
const work = mkdtempSync(join(tmpdir(), "argocd-axi-live-lab-"));
const home = join(work, "home");
const bareHome = join(work, "bare");
const argocdConfig = join(home, ".config", "argocd", "config");
mkdirSync(join(home, ".config", "argocd"), { recursive: true });
mkdirSync(join(home, ".config", "argocd-axi"), { recursive: true });
mkdirSync(join(bareHome, ".config", "argocd-axi"), { recursive: true });
writeFileSync(
  join(home, ".config", "argocd-axi", "config"),
  `writable-contexts: ["localhost:${port}"]\n`,
);
writeFileSync(
  join(bareHome, ".config", "argocd-axi", "config"),
  `writable-contexts: ["localhost:${port}"]\n`,
);

let kubeconfig;
let lease;
let clusterName;
let forward;
const results = [];

function run(cmd, cmdArgs, { env = {}, allowFail = false, input } = {}) {
  const out = spawnSync(cmd, cmdArgs, {
    encoding: "utf8",
    input,
    env: { ...process.env, ...env },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (out.status !== 0 && !allowFail)
    throw new Error(
      `${cmd} ${cmdArgs.join(" ")} exited ${out.status}\n${out.stderr}`,
    );
  return { stdout: out.stdout, stderr: out.stderr, status: out.status };
}
const kubectl = (a, o) =>
  run("kubectl", a, { env: { KUBECONFIG: kubeconfig }, ...o });
const argocd = (a, o = {}) =>
  run("argocd", a, {
    ...o,
    env: { HOME: home, ARGOCD_OPTS: `--config ${argocdConfig}`, ...o.env },
  });
const axi = (a, o = {}) =>
  run("node", [join(root, "dist", "bin", "argocd-axi.js"), ...a], {
    allowFail: true,
    ...o,
    env: { HOME: home, ARGOCD_OPTS: `--config ${argocdConfig}`, ...o.env },
  });

function check(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`FAIL ${name}\n     ${String(error.message).split("\n")[0]}`);
  }
}

let cleanupFailed = false;
function cleanup() {
  forward?.kill();
  if (keep) return console.log(`kept: ${work} (KUBECONFIG=${kubeconfig})`);
  const removal = lease
    ? run("dibs", ["release", lease, "--confirm"], { allowFail: true })
    : clusterName
      ? run("kind", ["delete", "cluster", "--name", clusterName], {
          allowFail: true,
        })
      : { status: 0 };
  if (removal.status !== 0) {
    // The kubeconfig in the scratch folder is the way back into the cluster.
    cleanupFailed = true;
    console.error(
      `cluster deletion failed; kept ${work} (KUBECONFIG=${kubeconfig})\n${removal.stderr}`,
    );
    return;
  }
  rmSync(work, { recursive: true, force: true });
}
for (const [signal, code] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
])
  process.on(signal, () => (cleanup(), process.exit(code)));

const sleepSync = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

async function main() {
  const dibs = run("dibs", ["--version"], { allowFail: true }).status === 0;
  if (dibs) {
    const made = JSON.parse(
      run("dibs", [
        "create",
        "--adapter",
        "kind",
        "--ttl",
        "3h",
        "--resources",
        "2 CPUs, argocd-axi live lab",
        "--json",
      ]).stdout,
    );
    lease = made.lease.id;
    kubeconfig = made.lease.kubeconfig;
  } else {
    clusterName = `argocd-axi-lab-${process.pid}`;
    kubeconfig = join(work, "kubeconfig");
    run("kind", [
      "create",
      "cluster",
      "--name",
      clusterName,
      "--kubeconfig",
      kubeconfig,
    ]);
  }
  console.log(`cluster ready, installing Argo CD ${version}`);
  kubectl(["create", "namespace", "argocd"]);
  kubectl([
    "apply",
    "-n",
    "argocd",
    "--server-side",
    "--force-conflicts",
    "-f",
    `https://raw.githubusercontent.com/argoproj/argo-cd/${version}/manifests/install.yaml`,
  ]);
  kubectl([
    "-n",
    "argocd",
    "rollout",
    "status",
    "deploy/argocd-server",
    "--timeout=400s",
  ]);
  kubectl([
    "-n",
    "argocd",
    "rollout",
    "status",
    "statefulset/argocd-application-controller",
    "--timeout=400s",
  ]);

  forward = spawn(
    "kubectl",
    ["-n", "argocd", "port-forward", "svc/argocd-server", `${port}:443`],
    { env: { ...process.env, KUBECONFIG: kubeconfig }, stdio: "ignore" },
  );
  await new Promise((r) => setTimeout(r, 4000));
  const password = Buffer.from(
    kubectl([
      "-n",
      "argocd",
      "get",
      "secret",
      "argocd-initial-admin-secret",
      "-o",
      "jsonpath={.data.password}",
    ]).stdout,
    "base64",
  ).toString();
  argocd([
    "login",
    `localhost:${port}`,
    "--username",
    "admin",
    "--password",
    password,
    "--insecure",
    "--grpc-web",
  ]);

  kubectl(["apply", "-f", "-"], {
    input: `apiVersion: argoproj.io/v1alpha1
kind: AppProject
metadata: {name: lab, namespace: argocd}
spec:
  sourceRepos: ['*']
  destinations: [{server: https://kubernetes.default.svc, namespace: '*'}]
  clusterResourceWhitelist: [{group: '*', kind: '*'}]
  orphanedResources: {warn: true}
  syncWindows:
  - {kind: deny, schedule: '* * * * *', duration: 1h, applications: ['blocked'], manualSync: false}
`,
  });
  for (const name of ["guestbook", "blocked", "other"])
    argocd([
      "app",
      "create",
      name,
      "--project",
      "lab",
      "--repo",
      "https://github.com/argoproj/argocd-example-apps.git",
      "--path",
      "guestbook",
      "--dest-server",
      "https://kubernetes.default.svc",
      "--dest-namespace",
      name === "guestbook" ? "guestbook" : name,
      "--sync-option",
      "CreateNamespace=true",
    ]);
  argocd(["app", "sync", "guestbook"]);
  kubectl([
    "-n",
    "guestbook",
    "create",
    "configmap",
    "stray",
    "--from-literal=a=b",
  ]);
  kubectl(["-n", "guestbook", "scale", "deploy/guestbook-ui", "--replicas=3"]);
  await new Promise((r) => setTimeout(r, 10000));

  // Restricted account: may sync only lab/guestbook.
  kubectl([
    "-n",
    "argocd",
    "patch",
    "cm",
    "argocd-cm",
    "--type",
    "merge",
    "-p",
    '{"data":{"accounts.agent":"apiKey"}}',
  ]);
  kubectl([
    "-n",
    "argocd",
    "patch",
    "cm",
    "argocd-rbac-cm",
    "--type",
    "merge",
    "-p",
    JSON.stringify({
      data: {
        "policy.csv":
          "p, agent, applications, get, lab/*, allow\np, agent, applications, sync, lab/guestbook, allow\np, agent, projects, get, lab, allow\n",
      },
    }),
  ]);
  await new Promise((r) => setTimeout(r, 5000));
  const token = argocd([
    "account",
    "generate-token",
    "--account",
    "agent",
    "--expires-in",
    "1h",
  ]).stdout.trim();
  const expired = argocd([
    "account",
    "generate-token",
    "--account",
    "agent",
    "--expires-in",
    "2s",
  ]).stdout.trim();
  await new Promise((r) => setTimeout(r, 4000));
  const tokenEnv = (t) => ({
    HOME: bareHome,
    ARGOCD_SERVER: `localhost:${port}`,
    ARGOCD_AUTH_TOKEN: t,
    ARGOCD_OPTS: "--insecure --grpc-web",
  });

  // 1. app get / list JSON coverage
  const list = JSON.parse(argocd(["app", "list", "-o", "json"]).stdout);
  const get = JSON.parse(
    argocd(["app", "get", "guestbook", "-o", "json"]).stdout,
  );
  check("app list/get JSON carries the fields the CLI reads", () => {
    for (const app of [...list, get]) {
      assert.ok(app.metadata?.name && app.spec?.project, "metadata/spec");
      assert.ok(
        app.status?.sync?.status && app.status?.health?.status,
        "status",
      );
    }
    assert.ok(get.status.resources?.length, "status.resources");
    assert.ok(
      get.status.conditions?.some((c) => c.type === "OrphanedResourceWarning"),
    );
  });
  check("apps lists every app and flags the orphan warning", () => {
    const out = axi(["apps"]).stdout;
    assert.match(out, /count: 3 of 3 total/);
    assert.match(out, /OrphanedResourceWarning/);
  });

  // 2. diff and orphaned text layout
  const diff = argocd(["app", "diff", "guestbook"], { allowFail: true }).stdout;
  const orphaned = argocd([
    "app",
    "resources",
    "guestbook",
    "--orphaned",
  ]).stdout;
  check("app diff header and orphaned table keep their layout", () => {
    assert.match(diff, /^={5} apps\/Deployment guestbook\/guestbook-ui ={6}$/m);
    assert.match(orphaned, /^GROUP +KIND +NAMESPACE +NAME +ORPHANED$/m);
    const d = axi(["apps", "diff", "guestbook"]).stdout;
    assert.match(d, /Deployment,guestbook-ui,guestbook,modify/);
    assert.match(
      axi(["apps", "resources", "guestbook", "--orphaned"]).stdout,
      /ConfigMap,stray,guestbook/,
    );
  });

  // 3. actions list and proj windows JSON
  const actions = JSON.parse(
    argocd([
      "app",
      "actions",
      "list",
      "guestbook",
      "--kind",
      "Deployment",
      "--resource-name",
      "guestbook-ui",
      "-o",
      "json",
    ]).stdout,
  );
  const windows = JSON.parse(
    argocd(["proj", "windows", "list", "lab", "-o", "json"]).stdout,
  );
  check("actions list and proj windows JSON keep their shape", () => {
    assert.deepEqual(Object.keys(actions[0]).sort(), [
      "Action",
      "Disabled",
      "Group",
      "Kind",
      "Name",
    ]);
    assert.equal(windows[0].kind, "deny");
    assert.ok(windows[0].schedule && windows[0].duration);
    assert.match(
      axi(["apps", "actions", "guestbook"]).stdout,
      /Deployment,guestbook-ui,restart,no/,
    );
    assert.match(
      axi(["projects", "windows", "lab"]).stdout,
      /deny,\* \* \* \* \*,1h,UTC,yes/,
    );
  });

  // 4. sync-window block and expired session
  const blocked = argocd(
    ["app", "sync", "blocked", "--async", "--info", "initiated-by=argocd-axi"],
    { allowFail: true },
  ).stderr;
  const expiredErr = argocd(["app", "get", "guestbook"], {
    allowFail: true,
    env: tokenEnv(expired),
  }).stderr;
  const rbacErr = argocd(
    ["app", "sync", "other", "--async", "--info", "initiated-by=argocd-axi"],
    { allowFail: true, env: tokenEnv(token) },
  ).stderr;
  check("sync-window block, expired session and RBAC denial are mapped", () => {
    const sync = axi(["apps", "sync", "blocked", "--confirm"]).stdout;
    assert.match(sync, /code: REFUSED/);
    assert.match(sync, /blocked by sync window/);
    const exp = axi(["apps"], { env: tokenEnv(expired) }).stdout;
    assert.match(exp, /code: AUTH_EXPIRED/);
    const denied = axi(["apps", "sync", "other", "--confirm"], {
      env: tokenEnv(token),
    }).stdout;
    assert.match(denied, /code: REFUSED/);
  });

  // 5. --info under restricted RBAC
  check(
    "--info initiated-by is accepted and recorded under restricted RBAC",
    () => {
      argocd(
        [
          "app",
          "sync",
          "guestbook",
          "--async",
          "--info",
          "initiated-by=argocd-axi",
        ],
        { env: tokenEnv(token) },
      );
      // --async returns before the controller records the new operation.
      let info = "";
      for (let i = 0; i < 30 && !/"initiated-by"/.test(info); i++) {
        if (i) sleepSync(1000);
        info = kubectl([
          "-n",
          "argocd",
          "get",
          "app",
          "guestbook",
          "-o",
          "jsonpath={.status.operationState.operation.info}",
        ]).stdout;
      }
      assert.match(info, /"initiated-by"/);
    },
  );

  if (record) {
    mkdirSync(fixtureDir, { recursive: true });
    const strip = (app) => {
      delete app.metadata.managedFields;
      delete app.metadata.uid;
      delete app.metadata.resourceVersion;
      return app;
    };
    // Timestamps carry the run time and the maintainer's UTC offset; the
    // generation counter and token issue times differ on every run.
    const normalize = (text) =>
      text
        .replace(
          /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)/g,
          "2026-01-01T00:00:00Z",
        )
        .replace(/"generation": \d+/g, '"generation": 1');
    const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
    const files = {
      "app-guestbook.json": json(strip(get)),
      "app-blocked.json": json(
        strip(
          JSON.parse(argocd(["app", "get", "blocked", "-o", "json"]).stdout),
        ),
      ),
      "app-list.json": json(list.map(strip)),
      "diff-guestbook.txt": diff,
      "orphaned.txt": orphaned,
      "actions-guestbook.json": json(actions),
      "windows-lab.json": json(windows),
      "proj-lab.json": json(
        strip(JSON.parse(argocd(["proj", "get", "lab", "-o", "json"]).stdout)),
      ),
      "stderr-sync-window.txt": blocked,
      "stderr-expired-session.txt": expiredErr,
      "stderr-rbac-denied.txt": rbacErr,
    };
    files["ARGOCD_VERSION"] = `${version}\n`;
    for (const [file, text] of Object.entries(files))
      writeFileSync(join(fixtureDir, file), normalize(text));
    console.log(
      `recorded ${Object.keys(files).length} fixtures in ${fixtureDir}`,
    );
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  results.push({ name: "lab setup", ok: false, error });
} finally {
  cleanup();
}
const failed = results.filter((r) => !r.ok);
console.log(
  `${results.length - failed.length}/${results.length} checks passed`,
);
process.exit(failed.length || cleanupFailed ? 1 : 0);
