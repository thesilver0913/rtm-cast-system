import { expect, test } from "vitest";
import { compareVersions, githubRepoOf, isReleaseTag } from "./release.ts";

test("版の比較: 数字ごとに比較（文字列順ではない）、v の有無は無視", () => {
  expect(compareVersions("v1.10.0", "1.9.3")).toBeGreaterThan(0);
  expect(compareVersions("v0.0.1", "v0.1.0")).toBeLessThan(0);
  expect(compareVersions("v1.2.0", "1.2.0")).toBe(0);
  expect(compareVersions("v2.0.0-beta.1", "v1.9.9")).toBeGreaterThan(0);
});

test("リポジトリの特定: HTTPS と SSH の remote から owner/name、GitHub 以外は null", () => {
  expect(githubRepoOf("https://github.com/someone/rtm-cast-system.git")).toBe("someone/rtm-cast-system");
  expect(githubRepoOf("git@github.com:someone/rtm-cast-system.git\n")).toBe("someone/rtm-cast-system");
  expect(githubRepoOf("https://github.com/someone/repo")).toBe("someone/repo");
  expect(githubRepoOf("https://gitlab.com/someone/repo.git")).toBeNull();
});

test("リリースのタグ: v と 3 つの数字のみ受理（git の引数への混入の防止）", () => {
  expect(isReleaseTag("v1.2.3")).toBe(true);
  expect(isReleaseTag("v1.2.3-rc.1")).toBe(true);
  expect(isReleaseTag("1.2.3")).toBe(false);
  expect(isReleaseTag("v1.2.3; rm -rf /")).toBe(false);
  expect(isReleaseTag("--upload-pack=x")).toBe(false);
});
