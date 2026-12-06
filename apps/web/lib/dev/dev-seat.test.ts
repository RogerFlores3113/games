import { afterEach, describe, expect, it, vi } from "vitest";
import { devSeatFromSearch, devSeatKey, heldSeats, nextSeatTab, seatTabHref } from "./dev-seat";

function storageOf(entries: Record<string, string>) {
  const keys = Object.keys(entries);
  return { getItem: (k: string) => entries[k] ?? null, key: (i: number) => keys[i] ?? null, length: keys.length };
}

describe("dev seat tabs", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads a seat tab from the address, ignoring anything odd", () => {
    expect(devSeatFromSearch("")).toBeNull();
    expect(devSeatFromSearch("?seat=2")).toBe("2");
    expect(devSeatFromSearch("?x=1&seat=bob")).toBe("bob");
    expect(devSeatFromSearch("?seat=")).toBeNull();
    expect(devSeatFromSearch("?seat=a:b")).toBeNull();
    expect(devSeatFromSearch("?seat=0123456789abc")).toBeNull();
  });

  it("keys and links each seat tab apart from the main seat", () => {
    expect(devSeatKey("ABCDEF", null)).toBe("room:ABCDEF");
    expect(devSeatKey("ABCDEF", "2")).toBe("room:ABCDEF@2");
    expect(seatTabHref("ABCDEF", null)).toBe("/room/ABCDEF");
    expect(seatTabHref("ABCDEF", "3")).toBe("/room/ABCDEF?seat=3");
  });

  it("lists the seats this browser holds in a room, main first, with their names", () => {
    const storage = storageOf({
      "room:ABCDEF@10": "t10",
      "room:ABCDEF@2": "t2",
      "room:ABCDEF@2:displayName": "Two",
      "room:ABCDEF": "t1",
      "room:ABCDEF:displayName": "Roger",
      "room:ABCDEF:dev-bots": "1",
      "room:OTHER1": "x",
    });
    expect(heldSeats(storage, "ABCDEF")).toEqual([
      { seat: null, name: "Roger" },
      { seat: "2", name: "Two" },
      { seat: "10", name: null },
    ]);
  });

  describe("seatTokenKey", () => {
    afterEach(() => {
      delete (globalThis as { window?: unknown }).window;
    });
    const at = (search: string) => {
      (globalThis as { window?: unknown }).window = { location: { search } };
    };

    it("uses the seat tab's key in a dev build", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const { seatTokenKey } = await import("../seat-token");
      at("?seat=2");
      expect(seatTokenKey("ABCDEF")).toBe("room:ABCDEF@2");
      at("");
      expect(seatTokenKey("ABCDEF")).toBe("room:ABCDEF");
    });

    it("ignores ?seat= in a production build", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("NEXT_PUBLIC_DEV_MODE", "");
      const { seatTokenKey } = await import("../seat-token");
      at("?seat=2");
      expect(seatTokenKey("ABCDEF")).toBe("room:ABCDEF");
    });
  });

  it("picks the next free numbered tab", () => {
    expect(nextSeatTab([{ seat: null, name: null }], null)).toBe("2");
    expect(nextSeatTab([{ seat: null, name: null }, { seat: "2", name: null }], "3")).toBe("4");
  });
});
