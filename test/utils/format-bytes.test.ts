import { describe, expect, test } from "vitest";
import { formatBytes } from "~/utils/format-bytes";

describe("formatBytes", () => {
  test.each([
    [0, "0 B"],
    [999, "999 B"],
    [1000, "1 KB"],
    [2048, "2 KB"],
    [1_250_000, "1.3 MB"],
    [999_999, "1 MB"],
    [1_200_000_000, "1.2 GB"],
    [5_000_000_000_000_000, "5000 TB"],
  ])("formats %d as %s", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});
