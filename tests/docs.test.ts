import { DIAGNOSTICS_HELP } from "../src/diagnostics";
import { describe, expect, test } from "bun:test";
import { readFile, stat } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { MINIMUM_BD_VERSION } from "../src/guard";
import { SUPPORTED_OPENCODE_RANGE } from "../src/host-admission";

const indexDestinations = [
  "README.md",
  "docs/user-guide.md",
  "docs/diagnostics.md",
  "docs/opencode-sdk-contract.md",
  "docs/beads-artifact-policy.md",
  "docs/native-release-probe.md",
  "docs/compatibility-evidence.md",
  "openspec/specs/workflow-access/spec.md",
  "openspec/specs/work-continuity/spec.md",
  "openspec/specs/upstream-review/spec.md",
  "assets/oc-beads/SKILL.md",
  "assets/oc-beads/resources/CODE_MODE.md",
  "assets/oc-beads/resources/TROUBLESHOOTING.md",
];

const noticeFile = "assets/oc-beads/THIRD_PARTY_NOTICES.md";
const artifactFiles = [
  "AGENTS.md",
  "CHANGELOG.md",
  "docs/README.md",
  ...indexDestinations,
  "assets/oc-beads/resources/WORKTREES.md",
  "assets/oc-beads/resources/CLI_REFERENCE.md",
  "assets/oc-beads/resources/RESUMABILITY.md",
  noticeFile,
];

const manifest = (await Bun.file("package.json").json()) as {
  name: string;
  version: string;
  contributors: Array<{ name: string; url: string }>;
  beads: { minimum: string; validated: string };
  peerDependencies: Record<string, string>;
  peerDependenciesMeta: Record<string, { optional?: boolean }>;
  devDependencies: Record<string, string>;
};
const sdk = "@opencode/plugin";
const peerRange = manifest.peerDependencies[sdk] ?? "";
const developmentVersion = manifest.devDependencies[sdk] ?? "";
const repository = "https://github.com/snarkipus/opencode-beads";

// The pinned Bun runtime provides Markdown rendering, which the older pinned type package omits.
const { markdown: markdownRenderer } = Bun as typeof Bun & {
  markdown: {
    html(source: string): string;
    render(
      source: string,
      callbacks: {
        link(text: string, info: { href: string }): string;
        heading(text: string): string;
        code(text: string, info?: { language?: string }): string;
      },
    ): string;
  };
};

function isExternal(href: string): boolean {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href);
}

function localDestination(file: string, href: string): string {
  if (isExternal(href)) return href;
  const [path, fragment] = href.split("#", 2);
  const destination = path
    ? relative(".", resolve(dirname(file), decodeURIComponent(path)))
        .split(sep)
        .join("/")
    : file;
  return fragment ? `${destination}#${decodeURIComponent(fragment)}` : destination;
}

async function readMarkdown(file: string) {
  const markdown = await readFile(file, "utf8");
  const links = new Set<string>();
  const headings: string[] = [];
  const anchors = new Set<string>();
  const codeBlocks: Array<{ text: string; language?: string }> = [];

  const visibleText = markdownRenderer.render(markdown, {
    link(text, { href }) {
      // Bun supplies bare email autolinks without the mailto: scheme.
      const target = href === text && /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(href) ? `mailto:${href}` : href;
      links.add(localDestination(file, target));
      return text;
    },
    heading(text) {
      headings.push(text);
      const slug = text
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "")
        .replaceAll(" ", "-");
      let anchor = slug;
      for (let suffix = 1; anchors.has(anchor); suffix++) anchor = `${slug}-${suffix}`;
      anchors.add(anchor);
      return text;
    },
    code(text, info) {
      if (info) codeBlocks.push({ text, language: info.language });
      return text;
    },
  });

  const html = markdownRenderer.html(markdown);
  for (const [, id] of html.matchAll(/<[^>]+\sid=["']([^"']+)["']/g)) {
    if (id) anchors.add(id);
  }
  return { links, headings, anchors, codeBlocks, visibleText, html };
}

const documents = new Map(
  await Promise.all(artifactFiles.map(async (file) => [file, await readMarkdown(file)] as const)),
);

function document(file: string) {
  const markdown = documents.get(file);
  if (!markdown) throw new Error(`Missing document under test: ${file}`);
  return markdown;
}

const documentedVersion = document("CHANGELOG.md")
  .headings.map((heading) => heading.replace(/^\[([^\]]+)\]$/, "$1"))
  .find((heading) => /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(heading));
if (!documentedVersion) throw new Error("CHANGELOG.md must identify the latest documented release");
const documentedPackageIdentity = `${manifest.name}@${documentedVersion}`;

function expectLinks(file: string, destinations: readonly string[]) {
  for (const destination of destinations) {
    const { links } = document(file);
    const linked =
      links.has(destination) ||
      (!isExternal(destination) &&
        !destination.includes("#") &&
        [...links].some((link) => link.startsWith(`${destination}#`)));
    expect(linked, `${file} must link to ${destination}`).toBeTrue();
  }
}

function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .trim();
}

function compatibilityRows(file: string): string[][] {
  return [...document(file).html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([row]) =>
    [...row.matchAll(/<td>([\s\S]*?)<\/td>/g)].map(([, cell = ""]) => plainText(cell)),
  );
}

function compatibilityRow(file: string, component: string): string[] {
  const rows = compatibilityRows(file).filter(([name]) => name === component);
  expect(rows, `${file} must document one compatibility row for ${component}`).toHaveLength(1);
  return rows[0] ?? [];
}

describe("documentation integrity", () => {
  test("required artifacts exist and checked-in links resolve", async () => {
    const linkedDocuments = new Map(documents);
    for (const [file, { links }] of documents) {
      for (const destination of links) {
        if (isExternal(destination)) continue;
        const [path = "", fragment] = destination.split("#", 2);
        await stat(path);
        if (fragment && path.endsWith(".md")) {
          const linked = linkedDocuments.get(path) ?? (await readMarkdown(path));
          linkedDocuments.set(path, linked);
          expect(linked.anchors.has(fragment), `${file} → ${destination}`).toBeTrue();
        }
      }
    }
  });

  test("readers can reach the index, guides, and normative requirements", () => {
    expectLinks("AGENTS.md", ["docs/README.md"]);
    expectLinks("docs/README.md", indexDestinations);
    expectLinks("README.md", [
      "docs/README.md",
      "docs/user-guide.md",
      "docs/user-guide.md#upgrading",
      "docs/diagnostics.md",
      "docs/compatibility-evidence.md",
      noticeFile,
    ]);
    expectLinks("docs/user-guide.md", [
      "docs/diagnostics.md",
      "docs/compatibility-evidence.md#opencode-245-native-qualification",
      "assets/oc-beads/resources/CODE_MODE.md",
      "scripts/bd-contract.ts",
      noticeFile,
    ]);
    expectLinks("docs/opencode-sdk-contract.md", [
      "docs/compatibility-evidence.md",
      "openspec/specs/workflow-access/spec.md#requirement-explicit-native-availability-and-fallback",
    ]);
    expectLinks("assets/oc-beads/resources/WORKTREES.md", [
      "assets/oc-beads/resources/CLI_REFERENCE.md#synchronization",
    ]);
    expectLinks("assets/oc-beads/resources/CODE_MODE.md", [
      "https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/codemode/src/codemode/tool-runtime.ts#L444-L495",
      "https://github.com/snarkipus/opencode-beads/blob/cf208404ad47ff4b30a9b44406e7cce4a7534eb6/docs/compatibility-evidence.md#opencode-245-native-qualification",
    ]);
  });

  test("copyable installation and options examples pin the latest changelog release", async () => {
    for (const [file, plugin] of [
      ["README.md", documentedPackageIdentity],
      [
        "docs/user-guide.md",
        expect.objectContaining({ package: documentedPackageIdentity, options: expect.any(Object) }),
      ],
    ] as const) {
      const examples: unknown[] = document(file)
        .codeBlocks.filter(({ language }) => language?.toLowerCase() === "json")
        .map(({ text }) => JSON.parse(text));
      const config = examples.find(
        (example) => typeof example === "object" && example !== null && "plugins" in example,
      );
      expect(config, `${file} must contain a JSON plugin config with the changelog release pin`).toHaveProperty(
        "plugins",
        [plugin],
      );
      expect(config).not.toHaveProperty("plugin");
      const text = await Bun.file(file).text();
      for (const occurrence of text.split(`${manifest.name}@`).slice(1)) {
        const pin = occurrence.match(/^\d+\.\d+\.\d+(?:-[\w.-]+)?/)?.[0];
        if (pin) expect(pin, `${file} package pin`).toBe(documentedVersion);
      }
    }
  });

  test("runtime compatibility declarations agree with the manifest", () => {
    expect(manifest.beads.minimum).toBe(MINIMUM_BD_VERSION);
    expect(peerRange).toBe(SUPPORTED_OPENCODE_RANGE);
    expect(developmentVersion).toBe(peerRange);
    expect(DIAGNOSTICS_HELP).toContain(`OpenCode ${peerRange} is supported`);
  });

  test("the README and guide agree with the changelog release and manifest compatibility ranges", () => {
    const readRange = (file: string, component: string) => {
      const [, range = ""] = compatibilityRow(file, component);
      return range
        .split(/\s*\|\|\s*|\s*,\s*(?:or\s+)?|\s+or\s+/i)
        .map((piece) => piece.trim())
        .sort();
    };
    const guide = "docs/user-guide.md";
    const documentedRange = readRange(guide, `OpenCode (${documentedVersion})`);

    const candidateRange = peerRange.split(" || ").sort();
    expect(readRange("README.md", "OpenCode")).toEqual(candidateRange);
    const reconciled = manifest.version === documentedVersion && documentedRange.join(",") === candidateRange.join(",");
    const candidateComponent = `OpenCode (${manifest.version} candidate)`;
    const candidateRows = compatibilityRows(guide)
      .map(([name]) => name)
      .filter((name) => name?.startsWith("OpenCode (") && name.endsWith(" candidate)"));
    expect(candidateRows, "the guide must only list an active candidate").toEqual(
      reconciled ? [] : [candidateComponent],
    );
    if (!reconciled) expect(readRange(guide, candidateComponent)).toEqual(candidateRange);
  });

  test("user-facing Beads values match the manifest", () => {
    for (const file of ["README.md", "docs/user-guide.md"]) {
      const [, supported = "", baseline = ""] = compatibilityRow(file, "bd CLI");
      const versions = /\b\d+\.\d+\.\d+\b/g;
      expect(supported.match(versions), `${file} Beads supported minimum`).toEqual([manifest.beads.minimum]);
      expect(baseline.match(versions), `${file} Beads validated baseline`).toEqual([manifest.beads.validated]);
    }
  });

  test("the SDK package declaration names the manifest peer range and development pin", () => {
    expect(manifest.peerDependenciesMeta[sdk]?.optional).toBeTrue();
    expect(developmentVersion).toMatch(/^\d+\.\d+\.\d+$/);
    // The declaration groups the SDK package and peer selector with its separate typing pin.
    const declaration = [...document("docs/opencode-sdk-contract.md").html.matchAll(/<(li|p)>([\s\S]*?)<\/\1>/g)]
      .map(([, , block = ""]) => [...block.matchAll(/<code>([^<]*)<\/code>/g)].map(([, code = ""]) => plainText(code)))
      .find((tokens) => tokens.includes(sdk) && tokens.includes(peerRange));
    expect(declaration, "SDK package declaration must include the manifest peer range").toBeDefined();
    expect(declaration?.filter((token) => /^\d+\.\d+\.\d+$/.test(token))).toEqual([developmentVersion]);
  });

  test("the changelog keys each current release link to its heading", () => {
    const { headings, html } = document("CHANGELOG.md");
    const releases = headings
      .map((heading) => heading.replace(/^\[([^\]]+)\]$/, "$1"))
      .filter((heading) => /^(?:unreleased|\d+\.\d+\.\d+(?:-[\w.-]+)?)$/i.test(heading));
    expect(new Set(releases.map((heading) => heading.toLowerCase())).size).toBe(releases.length);
    const headingsWithLinks = [...html.matchAll(/<h[1-6]>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h[1-6]>/g)];
    for (const [label, destination] of [
      ["Unreleased", `${repository}/compare/v${documentedVersion}...HEAD`],
      [documentedVersion, `${repository}/releases/tag/v${documentedVersion}`],
    ] as const) {
      const links = headingsWithLinks
        .filter(([, , heading = ""]) => plainText(heading).toLowerCase() === label.toLowerCase())
        .map(([, href]) => href);
      expect(links, `CHANGELOG.md heading ${label}`).toEqual([destination]);
    }
  });

  test("compatibility evidence links to the original immutable receipts", () => {
    const revision = "592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c";
    const rows = [...document("docs/compatibility-evidence.md").html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)];
    for (const [host, report] of [
      ["2.3.0", "opencode-23-qualification-xwq"],
      ["2.4.1", "opencode-241-qualification"],
      ["2.4.2", "opencode-242-qualification"],
    ]) {
      const matching = rows
        .map(([row]) => row)
        .filter((row) => plainText(row.match(/<td>(.*?)<\/td>/)?.[1] ?? "") === host);
      expect(matching, `qualification row for ${host}`).toHaveLength(1);
      expect(matching[0]).toContain(`href="${repository}/blob/${revision}/docs/${report}.md"`);
    }
  });

  test("keeps critical upstream and recovery destinations discoverable", () => {
    expectLinks("README.md", [
      "https://github.com/gastownhall/beads/blob/main/docs/getting-started/installation.md",
      "https://github.com/anomalyco/opencode/issues/57424",
    ]);
    const recovery = "https://github.com/gastownhall/beads/blob/v1.2.2/docs/RECOVERY-1.2.1.md";
    expectLinks("docs/user-guide.md", [recovery]);
    const upgrade = "https://github.com/gastownhall/beads/releases/tag/v1.5.0";
    for (const file of [
      "README.md",
      "docs/user-guide.md",
      "docs/diagnostics.md",
      "assets/oc-beads/resources/TROUBLESHOOTING.md",
    ]) {
      expectLinks(file, [upgrade]);
    }
  });

  test("retains literal invocation and report identifiers in the relevant references", () => {
    const codeMode = document("assets/oc-beads/resources/CODE_MODE.md").visibleText;
    for (const field of ["items", "remaining", "next.offset", "complete"]) {
      expect(codeMode).toContain(field);
    }

    const diagnostics = document("docs/diagnostics.md").visibleText;
    for (const token of ["/oc-beads:diagnostics details remote", "BEGIN_DIAGNOSTIC_REPORT", "END_DIAGNOSTIC_REPORT"]) {
      expect(diagnostics).toContain(token);
    }

    const { codeBlocks } = document("assets/oc-beads/resources/CLI_REFERENCE.md");
    const syncExample = codeBlocks
      .flatMap(({ text }) => text.replace(/\\\r?\n/g, " ").split(/\r?\n/))
      .some(
        (line) =>
          /^bd sync\s/.test(line.trim()) &&
          /(?:^|\s)--no-adopt(?:\s|$)/.test(line) &&
          /(?:^|\s)--actor(?:=|\s+)['"]<executor-actor>['"](?:\s|$)/.test(line) &&
          /(?:^|\s)--sandbox(?:\s|$)/.test(line),
      );
    expect(syncExample, "CLI_REFERENCE.md must show a bounded sync invocation with an executor actor").toBeTrue();
    expect(document("assets/oc-beads/resources/WORKTREES.md").visibleText).toContain("bd federation sync");
    const restore = document("assets/oc-beads/resources/RESUMABILITY.md").visibleText;
    expect(restore).toContain("bd restore");
    expect(restore).toContain("--apply");
  });

  test("retains original project credit and the Beads copyright notice", () => {
    const contributor = { name: "Josh Thomas", url: "https://github.com/joshuadavidthomas" };
    expect(manifest.contributors).toContainEqual(expect.objectContaining(contributor));
    expectLinks("README.md", [`${contributor.url}/opencode-beads`, "LICENSE"]);
    expect(document("README.md").visibleText).toContain(contributor.name);
    expect(document(noticeFile).visibleText).toContain("Copyright (c) 2025 Beads Contributors");
  });
});
