import { describe, expect, it } from "vitest";
import { createToken, readToken } from "@/lib/session";

describe("session tokens", () => {
  it("reads back the user it was issued for", () => {
    expect(readToken(createToken("u_alice"))).toBe("u_alice");
  });

  it("rejects a token edited to name another user", () => {
    expect(readToken(createToken("u_alice").replace("u_alice", "u_bob"))).toBeNull();
  });

  it("rejects expired and malformed tokens", () => {
    expect(readToken(createToken("u_alice", 0))).toBeNull();
    for (const token of ["", "u_alice", "a.b", "a.b.c"]) expect(readToken(token)).toBeNull();
  });
});
