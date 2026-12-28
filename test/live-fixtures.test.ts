import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeHome, ROOT, runCli } from "./helpers.js";

/**
 * Intent: ROADMAP "real verification pass". These fixtures were recorded from
 * a disposable Argo CD v3.3.6 on kind by `test/live-lab.mjs`; the tests prove
 * the CLI reads real argocd output, not only hand-written fixtures.
 */
const LIVE = join(ROOT, "test", "fixtures", "live");
const live = (file: string) => join(LIVE, file);
const stderrOf = (file: string) => readFileSync(live(file), "utf8");

function liveScenario(responses: unknown[]): string {
  const dir = mkdtempSync(join(tmpdir(), "argocd-axi-live-"));
  const path = join(dir, "scenario.json");
  writeFileSync(path, JSON.stringify({ responses }));
  return path;
}

const reads = [
  { argv: ["app", "list"], stdoutFile: live("app-list.json") },
  { argv: ["app", "get", "guestbook"], stdoutFile: live("app-guestbook.json") },
  { argv: ["app", "get", "blocked"], stdoutFile: live("app-blocked.json") },
  {
    argv: ["app", "diff", "guestbook"],
    stdoutFile: live("diff-guestbook.txt"),
  },
  {
    argv: ["app", "resources", "guestbook", "--orphaned"],
    stdoutFile: live("orphaned.txt"),
  },
  {
    argv: ["app", "actions", "list", "guestbook"],
    stdoutFile: live("actions-guestbook.json"),
  },
  { argv: ["proj", "windows", "list"], stdoutFile: live("windows-lab.json") },
];

describe("recorded from real Argo CD 3.3.6", () => {
  it("lists apps and flags the one with an orphaned-resource warning", async () => {
    const { stdout } = await runCli(["apps"], {
      scenario: liveScenario(reads),
    });
    expect(stdout).toContain("count: 3 of 3 total (3 need attention)");
    expect(stdout).toContain(
      "OrphanedResourceWarning: Application has 1 orphaned resources",
    );
  });

  it("summarises a drifted resource from the real diff header", async () => {
    const { stdout } = await runCli(["apps", "diff", "guestbook"], {
      scenario: liveScenario(reads),
    });
    expect(stdout).toContain("count: 1 resource differs");
    expect(stdout).toContain("Deployment,guestbook-ui,guestbook,modify");
  });

  it("reads the real diff section header when a revision is compared", async () => {
    const { stdout } = await runCli(
      ["apps", "diff", "guestbook", "--revision", "HEAD"],
      { scenario: liveScenario(reads) },
    );
    expect(stdout).toContain("Deployment,guestbook-ui,guestbook");
  });

  it("reads the real orphaned-resources table", async () => {
    const { stdout } = await runCli(
      ["apps", "resources", "guestbook", "--orphaned"],
      { scenario: liveScenario(reads) },
    );
    expect(stdout).toContain("count: 1 of 1 orphaned");
    expect(stdout).toContain('ConfigMap,stray,guestbook,""');
  });

  it("lists real resource actions, including disabled ones", async () => {
    const { stdout } = await runCli(["apps", "actions", "guestbook"], {
      scenario: liveScenario(reads),
    });
    expect(stdout).toContain("Deployment,guestbook-ui,resume,yes");
    expect(stdout).toContain("Deployment,guestbook-ui,restart,no");
  });

  it("reads real sync windows that omit manualSync and timeZone", async () => {
    const { stdout } = await runCli(["projects", "windows", "lab"], {
      scenario: liveScenario([
        ...reads,
        {
          argv: ["proj", "get", "lab"],
          stdoutFile: live("proj-lab.json"),
        },
      ]),
    });
    expect(stdout).toContain("deny,* * * * *,1h,UTC,yes");
    expect(stdout).toContain("manual: blocked");
  });

  // Intent: the sync preview listed project lab's deny window, scoped to app
  // blocked, when previewing guestbook.
  it("previews only the sync windows that apply to the app", async () => {
    const home = makeHome();
    mkdirSync(join(home, ".config", "argocd-axi"), { recursive: true });
    writeFileSync(
      join(home, ".config", "argocd-axi", "config"),
      'writable-contexts: ["prod"]',
    );
    const preview = (app: string) =>
      runCli(["apps", "sync", app, "--context", "prod"], {
        home,
        scenario: liveScenario(reads),
      });
    const guestbook = await preview("guestbook");
    expect(guestbook.exitCode).toBe(0);
    expect(guestbook.stdout).toContain("syncWindows: []");
    expect(guestbook.stdout).not.toContain("applications[1]: blocked");
    // Apps in other namespaces are addressed as namespace/name, but Argo CD
    // matches the window against metadata.name alone.
    for (const app of ["blocked", "argocd/blocked"]) {
      const blocked = await runCli(["apps", "sync", app, "--context", "prod"], {
        home,
        scenario: liveScenario([
          ...reads,
          {
            argv: ["app", "get", "argocd/blocked"],
            stdoutFile: live("app-blocked.json"),
          },
          {
            argv: ["app", "diff", "argocd/blocked"],
            stdoutFile: live("diff-guestbook.txt"),
          },
        ]),
      });
      expect(blocked.exitCode, app).toBe(0);
      expect(blocked.stdout, app).toContain("syncWindows[1]:");
      expect(blocked.stdout, app).toContain("applications[1]: blocked");
    }
  });

  it("keeps the server's reason when a sync window blocks a sync", async () => {
    const home = makeHome();
    mkdirSync(join(home, ".config", "argocd-axi"), { recursive: true });
    writeFileSync(
      join(home, ".config", "argocd-axi", "config"),
      'writable-contexts: ["prod"]',
    );
    const { stdout, exitCode } = await runCli(
      ["apps", "sync", "blocked", "--context", "prod", "--confirm"],
      {
        home,
        scenario: liveScenario([
          ...reads,
          { argv: ["account", "can-i"], stdout: "yes\n" },
          {
            argv: ["app", "sync", "blocked"],
            exit: 20,
            stderr: stderrOf("stderr-sync-window.txt"),
          },
        ]),
      },
    );
    expect(exitCode).toBe(1);
    expect(stdout).toContain("code: REFUSED");
    expect(stdout).toContain("cannot sync: blocked by sync window");
  });

  it("reports an expired session as AUTH_EXPIRED", async () => {
    const { stdout, exitCode } = await runCli(["apps"], {
      scenario: liveScenario([
        {
          argv: ["app", "list"],
          exit: 20,
          stderr: stderrOf("stderr-expired-session.txt"),
        },
      ]),
    });
    expect(exitCode).toBe(1);
    expect(stdout).toContain("code: AUTH_EXPIRED");
    expect(stdout).toContain("token is expired");
  });

  it("reports an RBAC-denied permission error as FORBIDDEN", async () => {
    const { stdout, exitCode } = await runCli(["apps"], {
      scenario: liveScenario([
        {
          argv: ["app", "list"],
          exit: 20,
          stderr: stderrOf("stderr-rbac-denied.txt"),
        },
      ]),
    });
    expect(exitCode).toBe(1);
    expect(stdout).toContain("code: FORBIDDEN");
  });
});
